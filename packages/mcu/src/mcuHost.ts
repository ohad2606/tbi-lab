/**
 * The host-neutral MCU interface (PLAN-UNO §3 "Decide now" #1, modelled on ADR-011).
 *
 * ONE shape for every microcontroller host, so parts, peripherals and future boards plug in once:
 *   - the in-browser AVR Worker (this package, `avr/unoHost.ts`) implements it today;
 *   - the server-side QEMU host (`runtime/host`) is expected to implement the same shape
 *     (to be agreed with tbi-runtime-dev; nothing in the engine API is forked or changed here).
 *
 * Rules every host follows:
 *   1. Time is VIRTUAL time in nanoseconds since `load`, as a JS number (exact to 0.5 ns for more
 *      than 100 days). It only moves inside `runUntil` and never goes backwards, also not on reset.
 *   2. MCU -> circuit: every change of what a pad drives is reported once through `onPad`, stamped
 *      with the virtual time of the instruction that caused it. The host knows nothing about volts:
 *      the electrical meaning of a drive (levels, output resistance, pull-up value) belongs to the
 *      board's pad model in the engine.
 *   3. Circuit -> MCU: the engine decides the logic level from the solved node voltage and the
 *      board's thresholds and schedules it with `scheduleInput` at a virtual time that is not in the
 *      past. `runUntil` never runs past a scheduled input without applying it first, also when
 *      it was scheduled from inside a callback during that `runUntil` (a sensor answering a pulse).
 *      A level of 'undefined' changes nothing in the MCU: the input keeps the last defined level it
 *      had (0 after power-on). That value means nothing, so whoever schedules 'undefined' on a pad
 *      the program reads must also tell the user (the engine's "input undefined" finding).
 *   4. Serial: bytes the MCU sends arrive through `onSerial`, stamped with the START of each frame
 *      on the wire; `writeSerial` sends bytes to the MCU one frame after another at the baud rate
 *      the program configured. A byte sent while the receiver is off is lost, as on the real chip.
 *   5. What a host cannot do correctly it refuses with `McuHostError` (a stable code, no user text;
 *      the UI maps codes to HE + EN messages). A host never guesses.
 *   6. Analog: the engine keeps the host up to date with the solved node voltage on each analog
 *      pad (`setAnalog`, effective at the current virtual time). The host converts with the ideal
 *      transfer function of its ADC and tells every conversion through `onAnalogRead`. The host
 *      does NOT model the ADC's sampling capacitor, so the source resistance changes no result:
 *      it is passed back in the event, and the engine owns the note to the user when it is above
 *      what the chip's datasheet allows (10 kohm on the ATmega328P). A pad the engine never set
 *      converts as 0 V and the event says `volts: null`: like 'undefined' in rule 3 that value
 *      means nothing (a floating analog input), and the engine must tell the user.
 *   7. Waveforms: `onPad` still carries every edge. In addition, when an output pad repeats
 *      (two equal periods in a row, within the host's time-stamp tolerance) the host reports the waveform once through `onPwm`,
 *      and `wave: null` when it stops repeating (at most two periods after the last rising edge).
 *      This is what `analogWrite` produces, and equally `tone` or a regular blink: the consumer
 *      decides from `periodNs` whether to treat it as PWM (the engine's time-average path) or to
 *      follow the edges. While a waveform stands, the pad's edges add no information.
 *      (Note for the QEMU/ESP32 host: LEDC already delivers exact waveforms; it can fill the same
 *      event from them. Nothing in the ESP32 code uses this yet.)
 *   8. I2C, MCU as controller, byte by byte (DEC-61 item 3): the chip needs the ACK of the address
 *      and of each byte before it can go on, so the host asks per byte, never for a whole transfer.
 *      After each address byte the host asks `i2cTarget` for the device; `null` = not acknowledged
 *      (NACK), as an absent device. Otherwise it calls the device's `begin`, then `writeByte` /
 *      `readByte` per data byte and `end` once, exactly as the engine's `I2cBus` does. Each call
 *      comes at the end of its byte on the bus (9 SCL periods per byte at the program's clock), so
 *      `timeNs` read inside it is that moment. The electrical preconditions (pull-ups, a powered
 *      part) belong to whoever answers `i2cTarget`. Not modelled by any host so far: clock
 *      stretching, arbitration, the MCU as an I2C peripheral (refused, rule 5).
 */

/** Board pad name as printed on the board: Uno `D0`..`D13`, `A0`..`A5`; ESP32 `GPIO4`. */
export type PadId = string;

/** What the MCU does with a pad. `input-pullup` is a real resistor to VDD in the pad model. */
export type PadDrive = 'input' | 'input-pullup' | 'output-low' | 'output-high';

export interface PadEvent {
  readonly pad: PadId;
  readonly drive: PadDrive;
  readonly timeNs: number;
}

/** A repeating two-level output (rule 7). Same figures as the engine's `PwmPadFigures`. */
export interface PwmWave {
  /** Rising edge to rising edge. */
  readonly periodNs: number;
  /** Time driven high in each period: duty = highNs / periodNs. */
  readonly highNs: number;
  /**
   * Both figures are measured from the host's edge time stamps. Periods that differ by no more
   * than this count as the same waveform, and the figures can be off by about this much.
   * 0 = the host's stamps are exact.
   */
  readonly toleranceNs: number;
}
export interface PwmEvent {
  readonly pad: PadId;
  /** `null` = the pad no longer repeats; its drive is the one last reported through `onPad`. */
  readonly wave: PwmWave | null;
  /** The rising edge that confirmed the waveform, or the moment it was withdrawn. */
  readonly timeNs: number;
}

/** The program started an analog-to-digital conversion on `pad` (rule 6). */
export interface AnalogReadEvent {
  readonly pad: PadId;
  /** The voltage converted, and the source resistance given with it; `null` = never set. */
  readonly volts: number | null;
  readonly sourceOhm: number | null;
  readonly timeNs: number;
}

/** Logic level seen by an input. `undefined` = between the thresholds or floating. */
export type InputLevel = 0 | 1 | 'undefined';

/**
 * A device on an I2C bus, seen from the MCU as controller (rule 8). The same shape as the engine's
 * `I2cTarget` (packages/engine/src/peripherals/i2c.ts) without its address, so an engine target can
 * be handed over as it is.
 */
export interface McuI2cTarget {
  /** Its address byte matched: return true to acknowledge. */
  begin(direction: 'write' | 'read'): boolean;
  /** The controller wrote a byte: return true to acknowledge it. */
  writeByte(byte: number): boolean;
  /** The controller reads a byte (the target drives SDA). */
  readByte(): number;
  /** STOP, or a repeated START (to any address), or the MCU was reset or stopped mid-transfer. */
  end(): void;
}

/** The MCU sent an address byte after a START (rule 8). */
export interface I2cAddressEvent {
  /** The MCU's I2C controller (0 on the Uno; the ESP32 has 0 and 1). */
  readonly bus: number;
  /** 7-bit address. */
  readonly address: number;
  readonly direction: 'write' | 'read';
  /** The SCL frequency the program set, Hz (for a part's maximum clock). */
  readonly sclHz: number;
  /** End of the address byte on the bus (its ACK clock). */
  readonly timeNs: number;
}

/** Callbacks from the host. They run synchronously inside `runUntil` / `reset` / `stop`. */
export interface McuHostEvents {
  onPad(event: PadEvent): void;
  onSerial?(bytes: Uint8Array, timeNs: number): void;
  /** The device at an address, or `null` when none answers (rule 8). Absent = no device at all. */
  i2cTarget?(event: I2cAddressEvent): McuI2cTarget | null;
  onPwm?(event: PwmEvent): void;
  onAnalogRead?(event: AnalogReadEvent): void;
}

export type McuHostErrorCode =
  | 'mcu_not_loaded'
  | 'mcu_stopped'
  | 'mcu_image_too_large'
  | 'mcu_time_in_past'
  | 'mcu_unknown_pad'
  /** A voltage or resistance that is not a number the model can use. */
  | 'mcu_bad_value'
  /** The host does not model this yet: an explicit refusal instead of a wrong result. */
  | 'mcu_unsupported_analog'
  /** SPI: no SPI device is modelled (or the MCU is an SPI peripheral). The run stops. */
  | 'mcu_unsupported_spi'
  /** A timer's input capture (the time of an edge on the capture pin). The run stops. */
  | 'mcu_unsupported_input_capture'
  /** The MCU as an I2C peripheral (it has an address of its own). The run stops. */
  | 'mcu_unsupported_twi_peripheral'
  /** The watchdog timer (its timeout reset or interrupt). The run stops. */
  | 'mcu_unsupported_watchdog'
  /** The analog comparator (its output, interrupt or capture trigger). The run stops. */
  | 'mcu_unsupported_analog_comparator';

export class McuHostError extends Error {
  constructor(
    readonly code: McuHostErrorCode,
    detail = '',
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'McuHostError';
  }
}

export interface McuHost {
  /** Virtual time, ns. */
  readonly timeNs: number;
  /** Load a program image (the board's native format, e.g. the flash bytes) and reset. Time = 0. */
  load(image: Uint8Array): void;
  /**
   * Run until virtual time reaches `timeNs`. May overshoot by at most one MCU instruction.
   * Returns early if `stop()` is called from inside a callback.
   */
  runUntil(timeNs: number): void;
  /** Engine -> MCU: the logic level on a pad from virtual time `atNs` on. */
  scheduleInput(pad: PadId, level: InputLevel, atNs: number): void;
  /** Terminal -> MCU: bytes for the MCU's serial receiver (rule 4). Lost while the MCU is stopped. */
  writeSerial(bytes: Uint8Array): void;
  /**
   * Optional. Cumulative bytes passed to `writeSerial` that did not reach the MCU: `stopped` =
   * the board was stopped or held in reset, `overflow` = the host's input backlog was full.
   * Lets the app say "N bytes were not delivered". Hosts that cannot tell leave it out.
   */
  readonly serialInputDropped?: { readonly stopped: number; readonly overflow: number };
  /**
   * Engine -> MCU: the solved node voltage on an analog pad from now on, and the source (Thevenin)
   * resistance behind it (rule 6). Refuses a pad without an analog input with `mcu_unknown_pad`.
   */
  setAnalog(pad: PadId, volts: number, sourceOhm: number): void;
  /**
   * Reset as the RESET button does: every pad goes high-impedance (reported through `onPad`), the
   * program restarts from its first instruction. Virtual time keeps counting. Also restarts a
   * stopped host.
   */
  reset(): void;
  /**
   * Stop: the MCU is held in reset, so every pad is high-impedance (reported through `onPad`).
   * `runUntil` then refuses with `mcu_stopped` until `reset()` or `load()`.
   */
  stop(): void;
}

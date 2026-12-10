/**
 * The avr8js adapter (DEC-40). THE ONLY FILE THAT IMPORTS avr8js; `tests/boundary.test.ts` enforces
 * it. Everything else sees `AvrCore`, so the emulator can be replaced by our own later.
 *
 * avr8js 0.21.1, UNMODIFIED (0 changed lines), MIT, Copyright (c) 2019-2025 Uri Shaked; the
 * licence text is in `packages/mcu/THIRD-PARTY-NOTICES.md`. Only its public API is used.
 */
import {
  ADCMuxInputType,
  ADCReference,
  AVRADC,
  AVREEPROM,
  AVRSPI,
  AVRTWI,
  AVRIOPort,
  AVRTimer,
  AVRUSART,
  CPU,
  PinState,
  adcConfig,
  avrInstruction,
  eepromConfig,
  portBConfig,
  portCConfig,
  portDConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  twiConfig,
  usart0Config,
} from 'avr8js';

export const ATMEGA328P_FLASH_BYTES = 0x8000;
/** The Uno's 16 MHz resonator. */
export const ATMEGA328P_CLOCK_HZ = 16_000_000;
/** AVcc on the Uno is tied to the 5 V rail (through an inductor); the board model's VCC. */
export const ATMEGA328P_AVCC_V = 5;
/** The internal bandgap reference, `analogReference(INTERNAL)`: 1.1 V typical (1.0-1.2 V per chip). */
export const ATMEGA328P_BANDGAP_V = 1.1;
/** Data EEPROM size of the ATmega328P. */
export const ATMEGA328P_EEPROM_BYTES = 1024;
/** ADC0-ADC5 are the pads A0-A5. ADC6/ADC7 exist only on the 32-pin packages, not on the Uno. */
export const ATMEGA328P_ADC_PADS = 6;

/**
 * The ideal 10-bit transfer function of the ATmega328P ADC: code = Vin * 1024 / Vref, with the
 * code transitions half an LSB below each multiple (the datasheet defines the offset error
 * against a first transition "at 0.5 LSB"), saturating at 0 and 1023. A real chip adds up to
 * +-2 LSB absolute error (datasheet "ADC Characteristics"); that error is not modelled.
 */
export function adcCode(volts: number, referenceV: number): number {
  return Math.min(1023, Math.max(0, Math.round((volts / referenceV) * 1024)));
}

/** Why the core refused to go on: it never guesses a conversion result. */
export type AvrUnsupported =
  /** `analogReference(EXTERNAL)`: the voltage on the AREF pin is not part of the model. */
  | 'adc_reference_external'
  /** ADC6/ADC7 (not on the Uno) or the internal temperature sensor. */
  | 'adc_input'
  /** An SPI byte as controller: no SPI device is modelled, so the byte read back has no value. */
  | 'spi_no_device'
  /** SPI enabled as a peripheral (MSTR = 0): nothing outside would ever clock it. */
  | 'spi_peripheral_role'
  /** Timer 1 input capture (ICIE1, ICES1/ICNC1, or ICR1 read while it is not the TOP value). */
  | 'timer1_input_capture'
  /** TWI as a peripheral (`Wire.begin(address)` writes TWAR): only the controller role exists. */
  | 'twi_peripheral_role';

export type AvrPortName = 'B' | 'C' | 'D';
export type AvrPinState = 'low' | 'high' | 'input' | 'input-pullup';
export interface AvrPinChange {
  readonly port: AvrPortName;
  readonly bit: number;
  readonly state: AvrPinState;
  /** CPU cycle count (monotonic across resets) at the start of the instruction that wrote the port. */
  readonly cycle: number;
  /**
   * The pin is a timer's compare output (OCnx with its COMnx bits set), so the edge comes from the
   * timer and its stamp is exact to a few cycles. `false`: code wrote the port (also from an
   * interrupt routine, as `tone` and Servo do), and the stamp carries the interrupt latency.
   */
  readonly timer: boolean;
}

/** Callbacks from a core. They run synchronously inside `runUntilCycle` / `reset`. */
export interface AvrCoreEvents {
  onPinChange(change: AvrPinChange): void;
  /**
   * USART0 started to send a byte: `cycle` is the instruction that wrote UDR0, i.e. the START of
   * the frame on the wire; the frame ends `10 * 16e6 / baud` cycles later (8N1).
   */
  onSerialByte?(byte: number, cycle: number): void;
  /** The byte accepted by `serialReceive` is now in UDR0 (the receiver is free for the next one). */
  onSerialReceived?(): void;
  /** The program started an ADC conversion on ADC`channel` (0-5); the voltage is taken now. */
  onAnalogRead?(channel: number, cycle: number): void;
  /** The program asked for something that is not modelled. The core has halted; do not run it on. */
  onUnsupported?(reason: AvrUnsupported): void;
}

/** `disabled` = the sketch has not enabled the receiver: on real hardware that byte is lost. */
export type AvrSerialReceive = 'accepted' | 'busy' | 'disabled';

/** The emulator-neutral surface of an ATmega328P core. */
export interface AvrCore {
  /** CPU cycles executed since construction. Monotonic: a reset does not rewind it. */
  readonly cycles: number;
  /** Execute instructions until `cycles >= target` (overshoots by at most one instruction). */
  runUntilCycle(target: number): void;
  /** Make a running `runUntilCycle` return after the current instruction. */
  halt(): void;
  /**
   * Make a running `runUntilCycle` return once `cycles >= target`, if that is earlier than the
   * target it was given (never later). For an input scheduled from inside a callback.
   */
  shortenRun(target: number): void;
  /**
   * Power-on state: registers, RAM and peripherals cleared; every pin an input; PC = 0. The
   * external levels set with `setInput` are forgotten too: the caller applies them again.
   */
  reset(): void;
  /** The logic level the outside world puts on a pin (what PINx reads while the pin is an input). */
  setInput(port: AvrPortName, bit: number, high: boolean): void;
  /**
   * The voltage on ADC`channel` (0-5) from now on. A conversion takes the value present when it
   * starts (the chip samples 1.5 ADC clocks = 12 us later at the Arduino prescaler; not modelled)
   * and delivers the result 13 ADC clocks after the start (25 for the first one after enabling):
   * 104 us at the Arduino core's prescaler of 128.
   */
  setAnalogInput(channel: number, volts: number): void;
  /** Start shifting one byte into USART0 at the baud rate the sketch configured. */
  serialReceive(byte: number): AvrSerialReceive;
  /** The real USART0 baud rate from UBRR0 / U2X0 (9600 is really 9615, 115200 really 117647). */
  readonly serialBaud: number;
}

const STATE: Record<PinState, AvrPinState> = {
  [PinState.Low]: 'low',
  [PinState.High]: 'high',
  [PinState.Input]: 'input',
  [PinState.InputPullUp]: 'input-pullup',
};
/**
 * The ATmega328P compare outputs: port bit -> TCCRnA address and the shift of its COMnx bits
 * (datasheet "Register Description" of timers 0, 1, 2). Read from the data space, public API.
 */
const COMPARE_OUTPUTS: Record<string, { tccra: number; shift: number }> = {
  D6: { tccra: 0x44, shift: 6 }, // OC0A
  D5: { tccra: 0x44, shift: 4 }, // OC0B
  B1: { tccra: 0x80, shift: 6 }, // OC1A
  B2: { tccra: 0x80, shift: 4 }, // OC1B
  B3: { tccra: 0xb0, shift: 6 }, // OC2A
  D3: { tccra: 0xb0, shift: 4 }, // OC2B
};
const SPCR_SPE = 0x40;
const SPCR_MSTR = 0x10;
const TIMSK1_ICIE1 = 0x20;
const TCCR1B_ICNC1 = 0x80;
const TCCR1B_ICES1 = 0x40;
/** Timer 1 waveform modes whose TOP is ICR1 (datasheet table 15-5). */
const ICR1_IS_TOP = new Set([8, 10, 12, 14]);

/** Run `check` before the hook avr8js already put on `addr` (public `writeHooks`). */
function chainWriteHook(cpu: CPU, addr: number, check: (value: number) => void): void {
  const next = cpu.writeHooks[addr];
  cpu.writeHooks[addr] = (value, oldValue, address, mask) => {
    check(value);
    return next ? next(value, oldValue, address, mask) : false;
  };
}

const PORTS = [
  { name: 'B', config: portBConfig },
  { name: 'C', config: portCConfig },
  { name: 'D', config: portDConfig },
] as const;

/**
 * ATmega328P: CPU, GPIO ports B/C/D, timers 0/1/2 (`millis`, `delay`, PWM on the OCnx pins),
 * USART0, the data EEPROM, the ADC, TWI as controller with no device (NACK), and SPI / input
 * capture / TWI peripheral role as explicit refusals (single conversions on ADC0-5 against AVcc or the 1.1 V bandgap).
 *
 * Known limits of avr8js 0.21.1 that this adapter does not hide:
 *  - USART0 does not take over the D0/D1 pads, so no pad event shows the serial line itself.
 *  - The receiver has no second buffer level and no overrun flag: a sketch that keeps interrupts
 *    off for longer than one frame loses the older byte silently (the Arduino core reads in time).
 *  - `serialReceive` assumes the sender uses the frame format the sketch configured.
 *  - Timer pin changes are applied at instruction boundaries: an OCnx edge can be reported a few
 *    cycles late (the chip's are exact). `UnoHost` allows for it when it measures a waveform.
 *  - Fast PWM (timer 0: D5, D6 with `analogWrite`) is high for OCR counts per 256; the datasheet
 *    says OCR + 1 (the compare takes effect one timer clock after the match). So D5/D6 are one
 *    timer count (4 us of 1024 us, 0.39 % duty) narrower than on the chip. Measured with the
 *    `pwm_out` fixture; not corrected here (it would need a change in the fork).
 *  - The ADC has no auto trigger (ADATE, free-running mode): only conversions the program starts
 *    by setting ADSC happen. `analogRead` works that way; a free-running sketch gets one result.
 *  - TWI (Wire) as controller has no device on the bus yet: every address is not acknowledged
 *    (NACK), so `endTransmission()` returns 2 and `requestFrom()` 0. The bus steps take no time
 *    (on the chip a NACK'd address costs about 100 us at 100 kHz); byte timing comes with the
 *    I2C host bridge (Phase 6 S4). SDA/SCL show no edges: only the pull-ups `Wire.begin` sets.
 *  - SPI, Timer 1 input capture and the TWI peripheral role stop the core (`onUnsupported`).
 *    Input capture is found from the registers a sketch writes or reads (see `guardInputCapture`);
 *    a sketch that only polls ICF1 in TIFR1 with the default settings is not found.
 *  - EEPROM: an erase-and-write takes 2 x 1.8 ms = 3.6 ms (avr8js adds the erase and the write
 *    times); the datasheet gives 3.4 ms for the atomic operation. Erase-only and write-only modes
 *    take 1.8 ms, as on the chip. No wear-out and no power-loss corruption are modelled.
 *  - The ADC does not model the sample-and-hold capacitor: the source resistance and a channel
 *    change shortly before a conversion have no effect on the result (see `McuHost.setAnalog`).
 */
export class Avr8jsCore implements AvrCore {
  private cpu!: CPU;
  private cycleBase = 0;
  private limit = 0;
  private readonly states = new Map<string, AvrPinState>();
  private ports!: Record<AvrPortName, AVRIOPort>;
  private usart!: AVRUSART;
  /** Volts on ADC0-5. They belong to the circuit, so they outlive `reset` (unlike `setInput`). */
  private readonly analog: number[] = new Array<number>(ATMEGA328P_ADC_PADS).fill(0);

  /**
   * `eeprom` is the chip's data EEPROM (1024 bytes, 0xFF = erased). It is used, not copied: the
   * owner keeps it across cores, so it survives reset and loading a new program.
   */
  constructor(
    private readonly flash: Uint8Array,
    private readonly events: AvrCoreEvents,
    private readonly eeprom: Uint8Array = new Uint8Array(ATMEGA328P_EEPROM_BYTES).fill(0xff),
  ) {
    if (flash.length !== ATMEGA328P_FLASH_BYTES) throw new Error('avr_flash_size');
    if (eeprom.length !== ATMEGA328P_EEPROM_BYTES) throw new Error('avr_eeprom_size');
    this.build();
  }

  get cycles(): number {
    return this.cycleBase + this.cpu.cycles;
  }

  runUntilCycle(target: number): void {
    const cpu = this.cpu;
    this.limit = target - this.cycleBase;
    // `cpu` is captured: a reset from inside a callback ends this loop through `limit`.
    while (cpu.cycles < this.limit && cpu === this.cpu) {
      avrInstruction(cpu);
      cpu.tick();
    }
  }

  halt(): void {
    this.limit = 0;
  }

  shortenRun(target: number): void {
    this.limit = Math.min(this.limit, target - this.cycleBase);
  }

  reset(): void {
    this.cycleBase += this.cpu.cycles;
    this.limit = 0;
    this.build();
    // Pins the old program left driven are inputs again: report each one.
    for (const [key, state] of this.states) {
      if (state === 'input') continue;
      this.states.set(key, 'input');
      const port = key[0] as AvrPortName;
      this.events.onPinChange({
        port,
        bit: Number(key.slice(1)),
        state: 'input',
        cycle: this.cycles,
        timer: false,
      });
    }
  }

  setInput(port: AvrPortName, bit: number, high: boolean): void {
    this.ports[port].setPin(bit, high);
  }

  setAnalogInput(channel: number, volts: number): void {
    if (!Number.isInteger(channel) || channel < 0 || channel >= ATMEGA328P_ADC_PADS)
      throw new Error('avr_adc_channel');
    this.analog[channel] = volts;
  }

  serialReceive(byte: number): AvrSerialReceive {
    if (!this.usart.rxEnable) return 'disabled';
    if (this.usart.rxBusy) return 'busy';
    this.usart.writeByte(byte);
    return 'accepted';
  }

  get serialBaud(): number {
    return this.usart.baudRate;
  }

  /** Stop here, with the conversion unfinished: the caller reports it instead of a made-up value. */
  private refuse(reason: AvrUnsupported): void {
    this.limit = 0;
    this.events.onUnsupported?.(reason);
  }

  /**
   * Timer 1 input capture needs the ICP1 pin (D8) edge time, which avr8js does not model. Writing
   * ICIE1, ICES1 or ICNC1, or reading ICR1 while ICR1 is not the timer's TOP (WGM 8, 10, 12, 14),
   * stops the core. Chained after avr8js's own timer hooks, which still run.
   */
  private guardInputCapture(cpu: CPU): void {
    const { TIMSK, TCCRA, TCCRB, ICR } = timer1Config;
    const refuse = (): void => {
      if (cpu === this.cpu) this.refuse('timer1_input_capture');
    };
    chainWriteHook(cpu, TIMSK, (value) => {
      if (value & TIMSK1_ICIE1) refuse();
    });
    chainWriteHook(cpu, TCCRB, (value) => {
      if (value & (TCCR1B_ICNC1 | TCCR1B_ICES1)) refuse();
    });
    const read = (addr: number): number => {
      const wgm = (cpu.data[TCCRA]! & 3) | ((cpu.data[TCCRB]! >> 1) & 0x0c);
      if (!ICR1_IS_TOP.has(wgm)) refuse();
      return cpu.data[addr]!;
    };
    cpu.readHooks[ICR] = read;
    cpu.readHooks[ICR + 1] = read;
  }

  /** A fresh CPU with fresh peripherals: avr8js `CPU.reset()` alone keeps RAM and timer state. */
  private build(): void {
    // avr8js takes the program as 16-bit little-endian words; copy so a run cannot alter `flash`.
    const cpu = new CPU(new Uint16Array(this.flash.slice().buffer));
    const ports = {} as Record<AvrPortName, AVRIOPort>;
    for (const { name, config } of PORTS) {
      const port = new AVRIOPort(cpu, config);
      ports[name] = port;
      port.addListener(() => {
        if (cpu !== this.cpu) return;
        for (let bit = 0; bit < 8; bit++) {
          const state = STATE[port.pinState(bit)];
          const key = `${name}${bit}`;
          if ((this.states.get(key) ?? 'input') === state) continue;
          this.states.set(key, state);
          const out = COMPARE_OUTPUTS[key];
          const timer = !!out && ((cpu.data[out.tccra]! >> out.shift) & 3) !== 0;
          this.events.onPinChange({ port: name, bit, state, cycle: this.cycles, timer });
        }
      });
    }
    new AVRTimer(cpu, timer0Config);
    new AVRTimer(cpu, timer1Config);
    new AVRTimer(cpu, timer2Config);
    const usart = new AVRUSART(cpu, usart0Config, ATMEGA328P_CLOCK_HZ);
    usart.onByteTransmit = (byte) => {
      if (cpu === this.cpu) this.events.onSerialByte?.(byte, this.cycles);
    };
    usart.onRxComplete = () => {
      if (cpu === this.cpu) this.events.onSerialReceived?.();
    };
    const eeprom = this.eeprom;
    // The same cell semantics as the avr8js memory backend: a write can only clear bits (the
    // Arduino core's `EEPROM.write` erases first), an erase sets the cell to 0xFF.
    new AVREEPROM(
      cpu,
      {
        readMemory: (addr) => eeprom[addr]!,
        writeMemory: (addr, value) => {
          eeprom[addr]! &= value;
        },
        eraseMemory: (addr) => {
          eeprom[addr] = 0xff;
        },
      },
      eepromConfig,
    );
    // No device on the I2C bus yet: avr8js's default handler answers NACK to every address.
    new AVRTWI(cpu, twiConfig, ATMEGA328P_CLOCK_HZ);
    cpu.writeHooks[twiConfig.TWAR] = () => {
      if (cpu === this.cpu) this.refuse('twi_peripheral_role');
      return true;
    };
    const spi = new AVRSPI(cpu, spiConfig, ATMEGA328P_CLOCK_HZ);
    spi.onByte = () => {
      // The transfer never completes: the core stops inside this instruction.
      if (cpu === this.cpu) this.refuse('spi_no_device');
    };
    chainWriteHook(cpu, spiConfig.SPCR, (value) => {
      if (value & SPCR_SPE && !(value & SPCR_MSTR) && cpu === this.cpu)
        this.refuse('spi_peripheral_role');
    });
    this.guardInputCapture(cpu);
    const adc = new AVRADC(cpu, adcConfig);
    // Our own conversion instead of the avr8js default (which floors, reads 0 V on unknown inputs
    // and invents a temperature): same public hook, same timing (`sampleCycles`).
    adc.onADCRead = (input) => {
      if (cpu !== this.cpu) return;
      const reference = adc.referenceVoltageType;
      let referenceV: number;
      if (reference === ADCReference.AVCC) referenceV = ATMEGA328P_AVCC_V;
      else if (reference === ADCReference.Internal1V1) referenceV = ATMEGA328P_BANDGAP_V;
      else return this.refuse('adc_reference_external');
      let volts: number;
      if (input.type === ADCMuxInputType.Constant) volts = input.voltage;
      else if (input.type === ADCMuxInputType.SingleEnded && input.channel < ATMEGA328P_ADC_PADS) {
        volts = this.analog[input.channel]!;
        this.events.onAnalogRead?.(input.channel, this.cycles);
        if (cpu !== this.cpu) return; // reset from inside the callback: this conversion is gone
      } else return this.refuse('adc_input');
      const code = adcCode(volts, referenceV);
      cpu.addClockEvent(() => adc.completeADCRead(code), adc.sampleCycles);
    };
    this.ports = ports;
    this.usart = usart;
    this.cpu = cpu;
  }
}

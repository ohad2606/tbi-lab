/**
 * Arduino Uno (ATmega328P, 16 MHz) as a `McuHost`. Knows pad names and time; knows nothing about
 * avr8js (it gets an `AvrCore` from a factory) and nothing about volts.
 */
import {
  McuHostError,
  type InputLevel,
  type McuHost,
  type McuHostErrorCode,
  type McuHostEvents,
  type McuI2cTarget,
  type PadDrive,
  type PadId,
} from '../mcuHost.js';
import { PwmWatch } from '../pwmWatch.js';
import {
  ATMEGA328P_CLOCK_HZ,
  ATMEGA328P_EEPROM_BYTES,
  ATMEGA328P_FLASH_BYTES,
  Avr8jsCore,
  type AvrCore,
  type AvrCoreEvents,
  type AvrPinChange,
  type AvrPinState,
  type AvrPortName,
  type AvrUnsupported,
} from './avr8jsAdapter.js';

export const UNO_F_CPU_HZ = ATMEGA328P_CLOCK_HZ;
/** 62.5 ns per CPU cycle: virtual time is exact. */
const NS_PER_CYCLE = 1e9 / UNO_F_CPU_HZ;

/** Uno header pads: D0-7 = PD0-7, D8-13 = PB0-5, A0-5 = PC0-5. PB6/PB7 (crystal) and PC6 (reset) are not pads. */
export function unoPadOf(port: 'B' | 'C' | 'D', bit: number): PadId | null {
  if (port === 'D') return `D${bit}`;
  if (port === 'B') return bit <= 5 ? `D${8 + bit}` : null;
  return bit <= 5 ? `A${bit}` : null;
}

/** The port bit behind a header pad, or `null` when the name is not a Uno pad. */
export function unoPinOf(pad: PadId): { port: AvrPortName; bit: number } | null {
  const match = /^([DA])(\d{1,2})$/.exec(pad);
  if (!match) return null;
  const n = Number(match[2]);
  if (match[1] === 'A') return n <= 5 ? { port: 'C', bit: n } : null;
  if (n <= 7) return { port: 'D', bit: n };
  return n <= 13 ? { port: 'B', bit: n - 8 } : null;
}

/** What `onPwm` watches: the level an output drives; an input (with or without pull-up) is no waveform. */
const OUTPUT_LEVEL: Record<PadDrive, 0 | 1 | null> = {
  'output-low': 0,
  'output-high': 1,
  input: null,
  'input-pullup': null,
};

/**
 * avr8js applies a timer's pin change at the first instruction boundary at or after its true
 * cycle (and one queued timer event per instruction), so an edge's time stamp can be a few CPU
 * cycles late; the real chip's compare outputs are exact. Measured on the `pwm_out` fixture: 0 or
 * 1 cycle late. 8 cycles = 500 ns is the allowance for longer instructions and interrupt entry
 * [estimate, not a proven bound: a larger lateness shows as a withdrawn and re-reported waveform].
 * It must stay below one step of `analogWrite` on D5/D6 (one Timer 0 count = 64 cycles).
 */
const PWM_STAMP_SLACK_CYCLES = 8;
/**
 * Edges that code writes from an interrupt routine (`tone` on Timer 2, Servo on Timer 1) start
 * late by however long another interrupt (Timer 0's `millis` tick, Serial) keeps theirs waiting;
 * on the real chip too. Measured on the `tone_out` fixture (2026-12-10, virtual time): periods
 * within -10/+12 cycles of nominal at 440 Hz, and single periods off by -62, -40 and +40 cycles
 * at 1000 Hz (Timer 0's overflow routine in the way). 128 cycles = 8 us is twice the largest
 * measured lateness, so a second interrupt in a row still fits [estimate, not a proven bound].
 * Reported as the waveform's `toleranceNs` for such pads.
 */
const CODE_STAMP_SLACK_CYCLES = 128;

/** Each refusal of the core under its stable host code (McuHost rule 5). */
const UNSUPPORTED_CODE: Record<AvrUnsupported, McuHostErrorCode> = {
  adc_reference_external: 'mcu_unsupported_analog',
  adc_input: 'mcu_unsupported_analog',
  spi_no_device: 'mcu_unsupported_spi',
  spi_peripheral_role: 'mcu_unsupported_spi',
  timer1_input_capture: 'mcu_unsupported_input_capture',
  twi_peripheral_role: 'mcu_unsupported_twi_peripheral',
  watchdog: 'mcu_unsupported_watchdog',
  analog_comparator: 'mcu_unsupported_analog_comparator',
};

const DRIVE: Record<AvrPinState, PadDrive> = {
  low: 'output-low',
  high: 'output-high',
  input: 'input',
  'input-pullup': 'input-pullup',
};

export type AvrCoreFactory = (
  flash: Uint8Array,
  events: AvrCoreEvents,
  eeprom: Uint8Array,
) => AvrCore;
const defaultCore: AvrCoreFactory = (flash, events, eeprom) =>
  new Avr8jsCore(flash, events, eeprom);

interface ScheduledInput {
  readonly pad: PadId;
  readonly level: InputLevel;
  readonly cycle: number;
}

/**
 * Most bytes the host keeps waiting for the receiver. The real chip holds 1 byte in UDR0 plus
 * the Arduino core's 64-byte ring; a person types or pastes a line or two. 4096 bytes (about
 * 4 s of 9600-baud traffic) covers any sensible paste and bounds memory on a weak PC; the rest
 * is dropped and counted in `serialInputDropped.overflow`, never silently.
 */
export const SERIAL_RX_BACKLOG_MAX = 4096;

export class UnoHost implements McuHost {
  private core: AvrCore | null = null;
  private cycleOrigin = 0;
  private stopped = false;
  private readonly driven = new Map<PadId, PadDrive>();
  /** The last defined level the circuit put on each pad: it outlives reset, stop and load. */
  private readonly levels = new Map<PadId, 0 | 1>();
  /** The cycle the current `runUntilCycle` stretch ends at; `null` outside `runUntil`. */
  private stretchEnd: number | null = null;
  /** Inputs that are due later, in the order they apply. */
  private scheduled: ScheduledInput[] = [];
  /** Bytes waiting for the receiver; `rxHead` is the next one (no O(n) `shift`). */
  private rxQueue: number[] = [];
  private rxHead = 0;
  private rxBusy = false;
  private droppedStopped = 0;
  private droppedOverflow = 0;
  /** What the circuit put on A0-A5 (index = ADC channel): it outlives reset, stop and load. */
  private readonly analog: ({ volts: number; sourceOhm: number } | undefined)[] = [];
  /**
   * The chip's data EEPROM, erased (0xFF) when the host is created. It outlives reset, stop and
   * load: for the Worker that owns this host that is until the page is reloaded (DEC-61 item 4).
   */
  private readonly eeprom = new Uint8Array(ATMEGA328P_EEPROM_BYTES).fill(0xff);
  /** The I2C device the current transfer addressed (acknowledged), until STOP or a new START. */
  private i2cCurrent: McuI2cTarget | null = null;
  /** Set by the core when the program asked for something that is not modelled. */
  private unsupported: AvrUnsupported | null = null;
  /** Pads whose last edge came from a timer's compare output (exact stamps). */
  private readonly timerPads = new Set<PadId>();
  private readonly slackOf = (pad: PadId): number =>
    this.timerPads.has(pad) ? PWM_STAMP_SLACK_CYCLES : CODE_STAMP_SLACK_CYCLES;
  /** Ticks are core cycles; a new core (load) starts with no pad driven, so no state carries over. */
  private readonly pwm = new PwmWatch(
    (pad, wave, cycle) =>
      this.events.onPwm?.({
        pad,
        wave: wave && {
          periodNs: wave.periodTicks * NS_PER_CYCLE,
          highNs: wave.highTicks * NS_PER_CYCLE,
          toleranceNs: this.slackOf(pad) * NS_PER_CYCLE,
        },
        timeNs: (cycle - this.cycleOrigin) * NS_PER_CYCLE,
      }),
    this.slackOf,
  );

  constructor(
    private readonly events: McuHostEvents,
    private readonly createCore: AvrCoreFactory = defaultCore,
  ) {}

  get timeNs(): number {
    return this.core ? (this.core.cycles - this.cycleOrigin) * NS_PER_CYCLE : 0;
  }

  /** `image` = flash bytes (see `parseIntelHex`), at most 32 KB; shorter images are padded with 0xFF. */
  load(image: Uint8Array): void {
    if (image.length > ATMEGA328P_FLASH_BYTES) throw new McuHostError('mcu_image_too_large');
    const flash = new Uint8Array(ATMEGA328P_FLASH_BYTES).fill(0xff);
    flash.set(image);
    this.core?.halt();
    this.endI2c();
    this.releasePads();
    // Time restarts at 0, so what was scheduled on the old time line takes effect now.
    for (const input of this.scheduled.splice(0)) this.applyInput(input.pad, input.level);
    this.dropSerialInput();
    this.core = this.createCore(
      flash,
      {
        onPinChange: (change) => this.pinChanged(change),
        onSerialByte: (byte, cycle) =>
          this.events.onSerial?.(Uint8Array.of(byte), (cycle - this.cycleOrigin) * NS_PER_CYCLE),
        onSerialReceived: () => {
          this.rxBusy = false;
          this.pumpSerialInput();
        },
        onAnalogRead: (channel, cycle) => {
          const set = this.analog[channel];
          this.events.onAnalogRead?.({
            pad: `A${channel}`,
            volts: set ? set.volts : null,
            sourceOhm: set ? set.sourceOhm : null,
            timeNs: (cycle - this.cycleOrigin) * NS_PER_CYCLE,
          });
        },
        onUnsupported: (reason) => {
          this.unsupported = reason;
        },
        onTwiAddress: (address, read, sclHz, cycle) => {
          // A repeated START ends the transfer to the device addressed before (as STOP would).
          this.endI2c();
          const direction = read ? 'read' : 'write';
          const target =
            this.events.i2cTarget?.({
              bus: 0,
              address,
              direction,
              sclHz,
              timeNs: (cycle - this.cycleOrigin) * NS_PER_CYCLE,
            }) ?? null;
          if (!target?.begin(direction)) return false;
          this.i2cCurrent = target;
          return true;
        },
        onTwiWrite: (byte) => this.i2cCurrent?.writeByte(byte) ?? false,
        // The chip reads only after an acknowledged address, so a device is always there.
        onTwiRead: () => this.i2cCurrent?.readByte() ?? 0xff,
        onTwiStop: () => this.endI2c(),
      },
      this.eeprom,
    );
    this.cycleOrigin = this.core.cycles;
    this.stopped = false;
    this.unsupported = null;
    this.applyLevels();
  }

  runUntil(timeNs: number): void {
    const core = this.requireCore();
    if (this.stopped) throw new McuHostError('mcu_stopped');
    const target = this.cycleOrigin + Math.ceil(timeNs / NS_PER_CYCLE);
    try {
      this.runStretches(core, target);
    } finally {
      this.stretchEnd = null;
    }
  }

  private runStretches(core: AvrCore, target: number): void {
    for (;;) {
      const next = this.scheduled[0];
      this.stretchEnd = Math.min(target, next ? next.cycle : target, this.pwm.deadline);
      core.runUntilCycle(this.stretchEnd);
      // A callback may have shortened the stretch (`scheduleInput`): read it back.
      const until = this.stretchEnd;
      if (this.unsupported) {
        // An explicit stop instead of a made-up value or a silent hang (rule 5).
        const reason = this.unsupported;
        this.unsupported = null;
        if (core === this.core) this.stop();
        throw new McuHostError(UNSUPPORTED_CODE[reason], reason);
      }
      if (core === this.core) this.pwm.expire(core.cycles);
      // Ended early: stop(), reset() or load() was called from inside a callback.
      if (core !== this.core || core.cycles < until) return;
      // Scheduled inputs apply before the first instruction that starts at or after their time.
      while (this.scheduled[0] && this.scheduled[0].cycle <= core.cycles) {
        const input = this.scheduled.shift()!;
        this.applyInput(input.pad, input.level);
      }
      if (core.cycles >= target) return;
    }
  }

  scheduleInput(pad: PadId, level: InputLevel, atNs: number): void {
    const core = this.requireCore();
    if (!unoPinOf(pad)) throw new McuHostError('mcu_unknown_pad', pad);
    const cycle = this.cycleOrigin + Math.ceil(atNs / NS_PER_CYCLE);
    if (cycle < core.cycles) throw new McuHostError('mcu_time_in_past');
    if (cycle === core.cycles) return this.applyInput(pad, level);
    let i = this.scheduled.length;
    while (i > 0 && this.scheduled[i - 1]!.cycle > cycle) i--;
    this.scheduled.splice(i, 0, { pad, level, cycle });
    // Called from inside a callback with a time inside the running stretch (e.g. a sensor model
    // answering a trigger edge): end the stretch there, so the loop applies it on time.
    if (this.stretchEnd !== null && cycle < this.stretchEnd) {
      this.stretchEnd = cycle;
      core.shortenRun(cycle);
    }
  }

  writeSerial(bytes: Uint8Array): void {
    this.requireCore();
    if (this.stopped) {
      this.droppedStopped += bytes.length; // held in reset: the receiver is off, the bytes are lost
      return;
    }
    // Appended one by one: spreading a huge paste into `push(...)` overflows the call stack.
    for (let i = 0; i < bytes.length; i++) {
      if (this.rxQueue.length - this.rxHead >= SERIAL_RX_BACKLOG_MAX) {
        this.droppedOverflow += bytes.length - i; // the rest of this paste does not fit
        break;
      }
      this.rxQueue.push(bytes[i]!);
    }
    this.pumpSerialInput();
  }

  /** Cumulative bytes typed to the board that never reached it, by reason (see `McuHost`). */
  get serialInputDropped(): { readonly stopped: number; readonly overflow: number } {
    return { stopped: this.droppedStopped, overflow: this.droppedOverflow };
  }

  /** The real baud rate of USART0 as the sketch configured it (see `AvrCore.serialBaud`). */
  get serialBaud(): number {
    return this.requireCore().serialBaud;
  }

  /** A0-A5 only. Effective at once: the next conversion the sketch starts converts `volts`. */
  setAnalog(pad: PadId, volts: number, sourceOhm: number): void {
    this.requireCore();
    const pin = unoPinOf(pad);
    if (!pin || pin.port !== 'C') throw new McuHostError('mcu_unknown_pad', pad);
    if (!Number.isFinite(volts) || !(sourceOhm >= 0)) throw new McuHostError('mcu_bad_value', pad);
    this.analog[pin.bit] = { volts, sourceOhm };
    this.core!.setAnalogInput(pin.bit, volts);
  }

  reset(): void {
    this.requireCore().reset();
    this.endI2c();
    this.stopped = false;
    this.dropSerialInput();
    this.applyLevels();
  }

  stop(): void {
    const core = this.requireCore();
    if (this.stopped) return;
    this.stopped = true;
    core.halt();
    this.endI2c();
    // Held in reset: the chip tri-states its pins. `core.reset()` reports each driven pin as input.
    core.reset();
    this.dropSerialInput();
    this.applyLevels();
  }

  private requireCore(): AvrCore {
    if (!this.core) throw new McuHostError('mcu_not_loaded');
    return this.core;
  }

  private applyInput(pad: PadId, level: InputLevel): void {
    if (level === 'undefined') return; // rule 3: the input keeps its last defined level
    this.levels.set(pad, level);
    const pin = unoPinOf(pad)!;
    this.core?.setInput(pin.port, pin.bit, level === 1);
  }

  /** A fresh or reset core reads 0 everywhere: put the circuit's levels and voltages back. */
  private applyLevels(): void {
    for (const [pad, level] of this.levels) this.applyInput(pad, level);
    this.analog.forEach((set, channel) => {
      if (set) this.core!.setAnalogInput(channel, set.volts);
    });
  }

  /** One frame after another; a byte that meets a disabled receiver is lost. */
  private pumpSerialInput(): void {
    while (!this.rxBusy && this.rxHead < this.rxQueue.length) {
      const result = this.core!.serialReceive(this.rxQueue[this.rxHead]!);
      if (result === 'busy') return;
      this.rxHead++;
      this.rxBusy = result === 'accepted';
    }
    if (this.rxHead === this.rxQueue.length) this.dropSerialInput(); // drained: reuse the array
  }

  /**
   * The transfer is over: STOP, a new START, or the controller is gone (reset, stop, load). On a
   * reset the chip releases SDA and SCL with no defined STOP; a device would wait for the next
   * START, which ends the transfer for it in the same way.
   */
  private endI2c(): void {
    const target = this.i2cCurrent;
    this.i2cCurrent = null;
    target?.end();
  }

  /** A reset ends the frame on the wire and whatever waited behind it. */
  private dropSerialInput(): void {
    this.rxQueue = [];
    this.rxHead = 0;
    this.rxBusy = false;
  }

  private pinChanged(change: AvrPinChange): void {
    const pad = unoPadOf(change.port, change.bit);
    if (!pad) return;
    const drive = DRIVE[change.state];
    if (drive === 'input') this.driven.delete(pad);
    else this.driven.set(pad, drive);
    if (change.timer) this.timerPads.add(pad);
    else this.timerPads.delete(pad);
    const timeNs = (change.cycle - this.cycleOrigin) * NS_PER_CYCLE;
    this.events.onPad({ pad, drive, timeNs });
    this.pwm.edge(pad, OUTPUT_LEVEL[drive], change.cycle);
  }

  /** A new program replaces the old one: its driven pads are released at the current time. */
  private releasePads(): void {
    const timeNs = this.timeNs;
    for (const pad of [...this.driven.keys()]) {
      this.driven.delete(pad);
      this.events.onPad({ pad, drive: 'input', timeNs });
      this.pwm.edge(pad, null, this.core!.cycles);
    }
  }
}

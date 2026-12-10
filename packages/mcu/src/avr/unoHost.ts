/**
 * Arduino Uno (ATmega328P, 16 MHz) as a `McuHost`. Knows pad names and time; knows nothing about
 * avr8js (it gets an `AvrCore` from a factory) and nothing about volts.
 */
import {
  McuHostError,
  type InputLevel,
  type McuHost,
  type McuHostEvents,
  type PadDrive,
  type PadId,
} from '../mcuHost.js';
import {
  ATMEGA328P_CLOCK_HZ,
  ATMEGA328P_FLASH_BYTES,
  Avr8jsCore,
  type AvrCore,
  type AvrCoreEvents,
  type AvrPinChange,
  type AvrPinState,
  type AvrPortName,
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

const DRIVE: Record<AvrPinState, PadDrive> = {
  low: 'output-low',
  high: 'output-high',
  input: 'input',
  'input-pullup': 'input-pullup',
};

export type AvrCoreFactory = (flash: Uint8Array, events: AvrCoreEvents) => AvrCore;
const defaultCore: AvrCoreFactory = (flash, events) => new Avr8jsCore(flash, events);

interface ScheduledInput {
  readonly pad: PadId;
  readonly level: InputLevel;
  readonly cycle: number;
}

export class UnoHost implements McuHost {
  private core: AvrCore | null = null;
  private cycleOrigin = 0;
  private stopped = false;
  private readonly driven = new Map<PadId, PadDrive>();
  /** The last defined level the circuit put on each pad: it outlives reset, stop and load. */
  private readonly levels = new Map<PadId, 0 | 1>();
  /** Inputs that are due later, in the order they apply. */
  private scheduled: ScheduledInput[] = [];
  private rxQueue: number[] = [];
  private rxBusy = false;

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
    this.releasePads();
    // Time restarts at 0, so what was scheduled on the old time line takes effect now.
    for (const input of this.scheduled.splice(0)) this.applyInput(input.pad, input.level);
    this.dropSerialInput();
    this.core = this.createCore(flash, {
      onPinChange: (change) => this.pinChanged(change),
      onSerialByte: (byte, cycle) =>
        this.events.onSerial?.(Uint8Array.of(byte), (cycle - this.cycleOrigin) * NS_PER_CYCLE),
      onSerialReceived: () => {
        this.rxBusy = false;
        this.pumpSerialInput();
      },
    });
    this.cycleOrigin = this.core.cycles;
    this.stopped = false;
    this.applyLevels();
  }

  runUntil(timeNs: number): void {
    const core = this.requireCore();
    if (this.stopped) throw new McuHostError('mcu_stopped');
    const target = this.cycleOrigin + Math.ceil(timeNs / NS_PER_CYCLE);
    for (;;) {
      const next = this.scheduled[0];
      const until = next && next.cycle < target ? next.cycle : target;
      core.runUntilCycle(until);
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
  }

  writeSerial(bytes: Uint8Array): void {
    this.requireCore();
    if (this.stopped) return; // held in reset: the receiver is off, the bytes are lost
    this.rxQueue.push(...bytes);
    this.pumpSerialInput();
  }

  /** The real baud rate of USART0 as the sketch configured it (see `AvrCore.serialBaud`). */
  get serialBaud(): number {
    return this.requireCore().serialBaud;
  }

  setAnalog(_pad: PadId, _volts: number, _sourceOhm: number): void {
    throw new McuHostError('mcu_unsupported_analog', 'the ADC arrives in Phase 5');
  }

  reset(): void {
    this.requireCore().reset();
    this.stopped = false;
    this.dropSerialInput();
    this.applyLevels();
  }

  stop(): void {
    const core = this.requireCore();
    if (this.stopped) return;
    this.stopped = true;
    core.halt();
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

  /** A fresh or reset core reads 0 everywhere: put the circuit's levels back. */
  private applyLevels(): void {
    for (const [pad, level] of this.levels) this.applyInput(pad, level);
  }

  /** One frame after another; a byte that meets a disabled receiver is lost. */
  private pumpSerialInput(): void {
    while (!this.rxBusy && this.rxQueue.length > 0) {
      const result = this.core!.serialReceive(this.rxQueue[0]!);
      if (result === 'busy') return;
      this.rxQueue.shift();
      this.rxBusy = result === 'accepted';
    }
  }

  /** A reset ends the frame on the wire and whatever waited behind it. */
  private dropSerialInput(): void {
    this.rxQueue = [];
    this.rxBusy = false;
  }

  private pinChanged(change: AvrPinChange): void {
    const pad = unoPadOf(change.port, change.bit);
    if (!pad) return;
    const drive = DRIVE[change.state];
    if (drive === 'input') this.driven.delete(pad);
    else this.driven.set(pad, drive);
    const timeNs = (change.cycle - this.cycleOrigin) * NS_PER_CYCLE;
    this.events.onPad({ pad, drive, timeNs });
  }

  /** A new program replaces the old one: its driven pads are released at the current time. */
  private releasePads(): void {
    const timeNs = this.timeNs;
    for (const pad of [...this.driven.keys()]) {
      this.driven.delete(pad);
      this.events.onPad({ pad, drive: 'input', timeNs });
    }
  }
}

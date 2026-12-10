/**
 * The Uno Worker's message protocol and its handler, free of any Worker global so it is unit
 * tested in Node. The AVR core and the solver live together here: a pad edge is solved by the
 * engine before the CPU continues. No network, no server session.
 *
 * Fault codes are stable identifiers, not user text; the UI maps them to HE + EN messages.
 */
import {
  McuHostError,
  type InputLevel,
  type PadDrive,
  type PadEvent,
  type PadId,
} from '../mcuHost.js';
import { RunLoop, type RunLoopClock } from '../runLoop.js';
import { ATMEGA328P_FLASH_BYTES } from './avr8jsAdapter.js';
import { HexError, parseIntelHex } from './intelHex.js';
import { BUTTON_PAD, LED_PAD, UnoBench, type Bench } from './unoBench.js';
import { UnoHost } from './unoHost.js';

export type UnoWorkerRequest =
  | { readonly type: 'start'; readonly hex: string }
  | { readonly type: 'reset' }
  | { readonly type: 'stop' }
  /** Press or release the bench push button (D2 to GND). */
  | { readonly type: 'button'; readonly pressed: boolean }
  /** Bytes typed into the serial terminal, for the sketch's `Serial.read()`. */
  | { readonly type: 'serial'; readonly bytes: Uint8Array };

export type UnoWorkerMessage =
  | { readonly type: 'pad'; readonly pad: PadId; readonly drive: PadDrive; readonly timeNs: number }
  /**
   * The solved bench circuit after a change on a bench pad or the button. `buttonLevel` is what
   * the sketch's input sees; 'undefined' = floating or between the thresholds: `digitalRead`
   * then returns a value that means nothing, and the UI must say so.
   */
  | {
      readonly type: 'circuit';
      readonly timeNs: number;
      readonly padV: number;
      readonly ledA: number;
      readonly buttonV: number;
      readonly buttonLevel: InputLevel;
    }
  /**
   * Bytes the sketch sent since the previous message (at most one run slice). `timeNs` is the start
   * of the first byte's frame; `baud` is the real rate from the chip's registers (9600 -> 9615).
   */
  | {
      readonly type: 'serial';
      readonly bytes: Uint8Array;
      readonly timeNs: number;
      readonly baud: number;
    }
  | { readonly type: 'state'; readonly state: 'running' | 'stopped'; readonly timeNs: number }
  /** Virtual seconds per wall second; below 1 the machine is slower than real time. */
  | { readonly type: 'speed'; readonly speed: number; readonly timeNs: number }
  | { readonly type: 'fault'; readonly code: string; readonly timeNs: number };

export { BUTTON_PAD, LED_PAD };

/** A message this version does not know, or one with the wrong fields: never guessed at. */
function isRequest(request: unknown): request is UnoWorkerRequest {
  if (typeof request !== 'object' || request === null) return false;
  const r = request as { type?: unknown; hex?: unknown; pressed?: unknown; bytes?: unknown };
  if (r.type === 'start') return typeof r.hex === 'string';
  if (r.type === 'button') return typeof r.pressed === 'boolean';
  if (r.type === 'serial') return r.bytes instanceof Uint8Array;
  return r.type === 'reset' || r.type === 'stop';
}

export class UnoWorkerSession {
  private readonly host: UnoHost;
  private readonly loop: RunLoop;
  private loaded = false;
  private serialOut: number[] = [];
  private serialAtNs = 0;
  /** A fault was posted while handling the current request: do not start running after it. */
  private failed = false;

  constructor(
    private readonly post: (message: UnoWorkerMessage) => void,
    clock: RunLoopClock,
    private readonly bench: Bench = new UnoBench(),
  ) {
    this.host = new UnoHost({
      onPad: (event) => this.onPad(event),
      onSerial: (bytes, timeNs) => {
        if (this.serialOut.length === 0) this.serialAtNs = timeNs;
        this.serialOut.push(...bytes);
      },
      // The Phase 4 bench has nothing on the analog pads: a conversion there has no meaning yet.
      // Stops the CPU inside that instruction, so no reading reaches the sketch.
      onAnalogRead: (event) => {
        if (event.volts === null) this.fault('mcu_unsupported_analog');
      },
    });
    this.loop = new RunLoop(this.host, clock, {
      onSpeed: (speed, timeNs) => this.post({ type: 'speed', speed, timeNs }),
      onYield: () => this.flushSerial(),
      onError: (error) => this.fault(faultCode(error)),
    });
  }

  /** `request` comes from `postMessage`, so it is checked: anything unknown is an explicit fault. */
  handle(request: UnoWorkerRequest): void {
    this.failed = false;
    try {
      if (!isRequest(request)) {
        this.fault('unknown_request');
      } else if (request.type === 'start') {
        this.loop.pause();
        this.flushSerial();
        this.host.load(parseIntelHex(request.hex, ATMEGA328P_FLASH_BYTES));
        this.loaded = true;
        this.solve(this.host.timeNs); // the bench before the sketch has touched a pad
        if (!this.failed) this.run();
      } else if (!this.loaded) {
        this.fault('mcu_not_loaded');
      } else if (request.type === 'reset') {
        this.loop.pause();
        this.flushSerial();
        this.host.reset();
        if (!this.failed) this.run();
      } else if (request.type === 'stop') {
        this.halt();
      } else if (request.type === 'button') {
        this.bench.setButton(request.pressed);
        this.solve(this.host.timeNs);
      } else {
        this.host.writeSerial(request.bytes);
      }
    } catch (error) {
      this.fault(faultCode(error));
    }
  }

  private run(): void {
    this.post({ type: 'state', state: 'running', timeNs: this.host.timeNs });
    this.loop.start();
  }

  private halt(): void {
    this.loop.pause();
    this.flushSerial();
    this.host.stop();
    this.post({ type: 'state', state: 'stopped', timeNs: this.host.timeNs });
  }

  private flushSerial(): void {
    if (this.serialOut.length === 0) return;
    const bytes = Uint8Array.from(this.serialOut);
    this.serialOut = [];
    this.post({ type: 'serial', bytes, timeNs: this.serialAtNs, baud: this.host.serialBaud });
  }

  /** A fault ends the run: an explicit stop is better than a result we cannot stand behind. */
  private fault(code: string): void {
    this.failed = true;
    this.post({ type: 'fault', code, timeNs: this.host.timeNs });
    if (this.loaded) this.halt();
  }

  private faulting = false;
  private onPad(event: PadEvent): void {
    this.post({ type: 'pad', ...event });
    if (event.pad !== LED_PAD && event.pad !== BUTTON_PAD) return;
    this.bench.setDrive(event.pad, event.drive);
    this.solve(event.timeNs);
  }

  /**
   * The closed loop: solve the bench, publish it, and hand the button pad's logic level to the
   * MCU at the same virtual instant (the next instruction already reads it).
   */
  private solve(timeNs: number): void {
    if (this.faulting) return;
    try {
      const solution = this.bench.solve();
      this.post({ type: 'circuit', timeNs, ...solution });
      this.host.scheduleInput(BUTTON_PAD, solution.buttonLevel, timeNs);
    } catch (error) {
      // Runs inside host.runUntil: stop the CPU now. The pad releases while halting are not solved.
      this.faulting = true;
      try {
        this.fault(faultCode(error, 'solve_failed'));
      } finally {
        this.faulting = false;
      }
    }
  }
}

function faultCode(error: unknown, fallback = 'internal_error'): string {
  if (error instanceof HexError || error instanceof McuHostError) return error.code;
  if (error instanceof Error && error.message === 'pad_current_over_abs_max') return error.message;
  return fallback;
}

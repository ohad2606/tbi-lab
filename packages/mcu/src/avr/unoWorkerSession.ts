/**
 * The Uno Worker's message protocol and its handler, free of any Worker global so it is unit
 * tested in Node. The AVR core and the solver live together here: a pad edge is solved by the
 * engine before the CPU continues. No network, no server session.
 *
 * Fault codes are stable identifiers, not user text; the UI maps them to HE + EN messages.
 */
import { McuHostError, type PadDrive, type PadEvent, type PadId } from '../mcuHost.js';
import { RunLoop, type RunLoopClock } from '../runLoop.js';
import { ATMEGA328P_FLASH_BYTES } from './avr8jsAdapter.js';
import { HexError, parseIntelHex } from './intelHex.js';
import { LedBench } from './ledBench.js';
import { UnoHost } from './unoHost.js';

export type UnoWorkerRequest =
  | { readonly type: 'start'; readonly hex: string }
  | { readonly type: 'reset' }
  | { readonly type: 'stop' };

export type UnoWorkerMessage =
  | { readonly type: 'pad'; readonly pad: PadId; readonly drive: PadDrive; readonly timeNs: number }
  /** The solved slice-1 circuit after a change on the LED pad. */
  | {
      readonly type: 'circuit';
      readonly timeNs: number;
      readonly padV: number;
      readonly ledA: number;
    }
  | { readonly type: 'state'; readonly state: 'running' | 'stopped'; readonly timeNs: number }
  /** Virtual seconds per wall second; below 1 the machine is slower than real time. */
  | { readonly type: 'speed'; readonly speed: number; readonly timeNs: number }
  | { readonly type: 'fault'; readonly code: string; readonly timeNs: number };

/** The pad wired to the slice-1 LED circuit. */
export const LED_PAD: PadId = 'D13';

export class UnoWorkerSession {
  private readonly bench = new LedBench();
  private readonly host: UnoHost;
  private readonly loop: RunLoop;
  private loaded = false;

  constructor(
    private readonly post: (message: UnoWorkerMessage) => void,
    clock: RunLoopClock,
  ) {
    this.host = new UnoHost({ onPad: (event) => this.onPad(event) });
    this.loop = new RunLoop(this.host, clock, {
      onSpeed: (speed, timeNs) => this.post({ type: 'speed', speed, timeNs }),
    });
  }

  handle(request: UnoWorkerRequest): void {
    try {
      if (request.type === 'start') {
        this.loop.pause();
        this.host.load(parseIntelHex(request.hex, ATMEGA328P_FLASH_BYTES));
        this.loaded = true;
        this.run();
      } else if (!this.loaded) {
        this.fault('mcu_not_loaded');
      } else if (request.type === 'reset') {
        this.loop.pause();
        this.host.reset();
        this.run();
      } else {
        this.halt();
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
    this.host.stop();
    this.post({ type: 'state', state: 'stopped', timeNs: this.host.timeNs });
  }

  /** A fault ends the run: an explicit stop is better than a result we cannot stand behind. */
  private fault(code: string): void {
    this.post({ type: 'fault', code, timeNs: this.host.timeNs });
    if (this.loaded) this.halt();
  }

  private faulting = false;
  private onPad(event: PadEvent): void {
    this.post({ type: 'pad', ...event });
    if (event.pad !== LED_PAD || this.faulting) return;
    try {
      const { padV, ledA } = this.bench.solve(event.drive);
      this.post({ type: 'circuit', timeNs: event.timeNs, padV, ledA });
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
  if (error instanceof Error && error.message === 'pad_pullup_unsupported') return error.message;
  return fallback;
}

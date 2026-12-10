/**
 * Finds the repeating waveform on output pads from their edges alone (McuHost rule 7), so it works
 * for every host and every way a program makes a waveform (a timer's compare output, or code).
 * Time is in integer host ticks (CPU cycles on the Uno).
 *
 * A waveform is reported when two periods in a row (rising edge to rising edge) have the same
 * length and the same high time, each within the slack (the host's edge time-stamp jitter; a
 * number, or per pad when the host knows that some pads' edges are stamped more exactly).
 * It is withdrawn (`null`) at the first period that differs from the REPORTED one by more than
 * the slack (so small differences cannot add up), when no rising edge comes within two periods of
 * the last one, or when the pad stops being an output.
 */
import type { PadId } from './mcuHost.js';

export interface TickWave {
  readonly periodTicks: number;
  readonly highTicks: number;
}

interface PadState {
  level: 0 | 1;
  rise: number;
  fall: number;
  /** The last complete period seen. */
  last: TickWave | null;
  reported: boolean;
}

export class PwmWatch {
  private readonly pads = new Map<PadId, PadState>();
  private due = Infinity;

  constructor(
    private readonly report: (pad: PadId, wave: TickWave | null, tick: number) => void,
    slack: number | ((pad: PadId) => number) = 0,
  ) {
    this.slackOf = typeof slack === 'number' ? () => slack : slack;
  }
  private readonly slackOf: (pad: PadId) => number;

  /** The tick at which `expire` has work to do (`Infinity` when no waveform is reported). */
  get deadline(): number {
    return this.due;
  }

  /** The level an output pad drives from `tick` on; `null` = the pad is not an output any more. */
  edge(pad: PadId, level: 0 | 1 | null, tick: number): void {
    const state = this.pads.get(pad);
    if (level === null) {
      if (!state) return;
      this.pads.delete(pad);
      if (state.reported) this.withdraw(pad, tick);
      return;
    }
    if (!state) {
      this.pads.set(pad, {
        level,
        rise: level === 1 ? tick : -1,
        fall: -1,
        last: null,
        reported: false,
      });
      return;
    }
    if (state.level === level) return;
    state.level = level;
    if (level === 0) {
      state.fall = tick;
      return;
    }
    if (state.rise >= 0 && state.fall > state.rise) {
      const wave: TickWave = { periodTicks: tick - state.rise, highTicks: state.fall - state.rise };
      // While reported, `state.last` stays the reported wave: every period is compared with it.
      const slack = this.slackOf(pad);
      const repeats =
        state.last !== null &&
        Math.abs(state.last.periodTicks - wave.periodTicks) <= slack &&
        Math.abs(state.last.highTicks - wave.highTicks) <= slack;
      if (!(repeats && state.reported)) state.last = wave;
      state.rise = tick;
      if (repeats && !state.reported) {
        state.reported = true;
        this.report(pad, wave, tick);
      } else if (!repeats && state.reported) {
        state.reported = false;
        this.report(pad, null, tick);
      }
      this.updateDeadline();
      return;
    }
    state.rise = tick;
  }

  /** Withdraw every reported waveform whose next rising edge is overdue at `tick`. */
  expire(tick: number): void {
    if (tick < this.due) return;
    for (const [pad, state] of this.pads) {
      if (!state.reported || state.rise + 2 * state.last!.periodTicks > tick) continue;
      const at = state.rise + 2 * state.last!.periodTicks;
      state.reported = false;
      state.last = null;
      this.report(pad, null, at);
    }
    this.updateDeadline();
  }

  private withdraw(pad: PadId, tick: number): void {
    this.report(pad, null, tick);
    this.updateDeadline();
  }

  private updateDeadline(): void {
    let due = Infinity;
    for (const state of this.pads.values())
      if (state.reported) due = Math.min(due, state.rise + 2 * state.last!.periodTicks);
    this.due = due;
  }
}

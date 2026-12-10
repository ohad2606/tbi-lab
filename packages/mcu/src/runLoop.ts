/**
 * The paced run loop: virtual time follows wall time, in slices, yielding between slices so the
 * thread (a Web Worker in the product) can take messages. Host-neutral and clock-injected, so it
 * is tested in Node with a fake clock.
 *
 * When the machine is too slow, virtual time simply advances slower than wall time (it stays
 * exact); the lag is dropped at the end of each slice instead of being caught up later, and the
 * measured speed is reported so the UI can show it.
 */
import type { McuHost } from './mcuHost.js';

export interface RunLoopClock {
  /** Wall time, ms (e.g. `performance.now()`). */
  now(): number;
  /** Call `fn` after about `ms` wall milliseconds (e.g. `setTimeout`). */
  defer(fn: () => void, ms: number): void;
}

export interface RunLoopOptions {
  /** Longest uninterrupted run before yielding, wall ms. */
  readonly sliceMs?: number;
  /** Virtual time between wall-clock checks, ns. */
  readonly stepNs?: number;
  /** Wall ms between speed reports. */
  readonly reportMs?: number;
  /** `speed` = virtual seconds per wall second since the previous report (1 = real time). */
  readonly onSpeed?: (speed: number, timeNs: number) => void;
  /** Called at the end of every slice, before the thread yields (e.g. to flush batched output). */
  readonly onYield?: () => void;
  /**
   * The host refused to go on (it threw inside `runUntil`). The loop is already paused. Without
   * this handler the error is thrown from the slice.
   */
  readonly onError?: (error: unknown) => void;
}

export class RunLoop {
  private generation = 0;
  private running = false;

  constructor(
    private readonly host: McuHost,
    private readonly clock: RunLoopClock,
    private readonly options: RunLoopOptions = {},
  ) {}

  get isRunning(): boolean {
    return this.running;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const generation = ++this.generation;
    const { sliceMs = 12, stepNs = 1e6, reportMs = 500, onSpeed, onYield, onError } = this.options;
    const { host, clock } = this;
    let anchorWallMs = clock.now();
    let anchorNs = host.timeNs;
    let reportWallMs = anchorWallMs;
    let reportNs = anchorNs;

    const slice = (): void => {
      if (generation !== this.generation) return;
      const sliceStart = clock.now();
      let now = sliceStart;
      let caughtUp = false;
      while (now - sliceStart <= sliceMs) {
        const targetNs = anchorNs + (now - anchorWallMs) * 1e6;
        if (host.timeNs >= targetNs) {
          caughtUp = true;
          break;
        }
        // Whole steps: virtual time may lead wall time by at most one step, and then the loop idles.
        try {
          host.runUntil(host.timeNs + stepNs);
        } catch (error) {
          this.pause();
          if (!onError) throw error;
          onError(error);
          return onYield?.();
        }
        if (generation !== this.generation) return onYield?.(); // paused or stopped from a callback
        now = clock.now();
      }
      if (!caughtUp) {
        // Too slow for real time: drop the lag, keep virtual time exact.
        anchorWallMs = now;
        anchorNs = host.timeNs;
      }
      if (onSpeed && now - reportWallMs >= reportMs) {
        onSpeed((host.timeNs - reportNs) / 1e6 / (now - reportWallMs), host.timeNs);
        reportWallMs = now;
        reportNs = host.timeNs;
      }
      onYield?.();
      clock.defer(slice, caughtUp ? 1 : 0);
    };
    slice();
  }

  /** Stop scheduling slices. The host is untouched; `start()` resumes from the current virtual time. */
  pause(): void {
    this.running = false;
    this.generation++;
  }
}

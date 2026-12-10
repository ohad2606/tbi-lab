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

/** Optional handle returned by a clock: cancels the scheduled callback. */
export type CancelYield = () => void;

export interface RunLoopClock {
  /** Wall time, ms (e.g. `performance.now()`). */
  now(): number;
  /**
   * Call `fn` after about `ms` wall milliseconds (e.g. `setTimeout`). Used to sleep when virtual
   * time has caught up with wall time, and as the yield when `soon` is missing.
   */
  defer(fn: () => void, ms: number): CancelYield | void;
  /**
   * Call `fn` in a new task as soon as the thread is free, without the ~4 ms clamp that browsers
   * put on nested `setTimeout(fn, 0)` (e.g. a MessageChannel self-post). Used only between slices
   * while the run is behind real time; never to wait.
   */
  soon?(fn: () => void): CancelYield | void;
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
  private cancelPending: CancelYield | undefined;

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
      this.cancelPending = undefined;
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
      if (generation !== this.generation) return; // paused from onYield
      // Behind real time: yield (other tasks, e.g. incoming messages, still run) but do not lose
      // the timer clamp. Caught up: sleep, never spin.
      const next =
        !caughtUp && clock.soon ? clock.soon(slice) : clock.defer(slice, caughtUp ? 1 : 0);
      this.cancelPending = typeof next === 'function' ? next : undefined;
    };
    slice();
  }

  /** Stop scheduling slices. The host is untouched; `start()` resumes from the current virtual time. */
  pause(): void {
    this.running = false;
    this.generation++;
    const cancel = this.cancelPending;
    this.cancelPending = undefined;
    cancel?.();
  }
}

/** The parts of a browser global (Window or Worker) that `createTaskClock` uses. */
export interface TaskClockScope {
  performance: { now(): number };
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
  MessageChannel?: new () => {
    port1: { onmessage: ((event: { data: unknown }) => void) | null; close(): void };
    port2: { postMessage(message: unknown): void; close(): void };
  };
}

export interface TaskClockOptions {
  /**
   * Every n-th consecutive `soon` goes through `setTimeout(fn, 0)` instead. A Worker has nothing to
   * render: leave it at Infinity. On the main thread use a small n (e.g. 4) so rendering and input
   * get a timer turn at least every n slices even while the run is behind real time.
   */
  readonly timerYieldEvery?: number;
}

export interface TaskClock extends RunLoopClock {
  /** Drop every pending callback, clear the timers and close the message ports. */
  dispose(): void;
}

/**
 * The run loop's clock for a browser thread: `performance.now`, `setTimeout` for sleeping, and a
 * MessageChannel self-post for the unclamped yield (`setTimeout(fn, 0)` where MessageChannel is
 * missing). One channel per clock, created on first use.
 */
export function createTaskClock(scope: TaskClockScope, options: TaskClockOptions = {}): TaskClock {
  const timerYieldEvery = options.timerYieldEvery ?? Infinity;
  const timers = new Set<unknown>();
  const queued = new Map<number, () => void>();
  let channel: InstanceType<NonNullable<TaskClockScope['MessageChannel']>> | undefined;
  let nextId = 0;
  let unclampedInARow = 0;
  let disposed = false;

  const defer = (fn: () => void, ms: number): CancelYield => {
    unclampedInARow = 0;
    if (disposed) return () => {};
    const id = scope.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return () => {
      if (timers.delete(id)) scope.clearTimeout(id);
    };
  };

  const soon = (fn: () => void): CancelYield => {
    if (disposed) return () => {};
    if (!scope.MessageChannel || unclampedInARow + 1 >= timerYieldEvery) return defer(fn, 0);
    unclampedInARow++;
    if (!channel) {
      channel = new scope.MessageChannel();
      channel.port1.onmessage = (event) => {
        const id = event.data as number;
        const run = queued.get(id);
        queued.delete(id);
        run?.();
      };
    }
    const id = nextId++;
    queued.set(id, fn);
    channel.port2.postMessage(id);
    return () => void queued.delete(id);
  };

  return {
    now: () => scope.performance.now(),
    defer,
    soon,
    dispose: () => {
      disposed = true;
      for (const id of timers) scope.clearTimeout(id);
      timers.clear();
      queued.clear();
      if (channel) {
        channel.port1.onmessage = null;
        channel.port1.close();
        channel.port2.close();
        channel = undefined;
      }
    },
  };
}

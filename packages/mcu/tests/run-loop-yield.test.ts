/**
 * The run loop's yield between slices (UNO-SPEED lever 1): unclamped (`soon`) while behind real
 * time, a timed sleep once caught up, pending yields cancelled on pause, and the browser task clock
 * (MessageChannel self-post, `setTimeout` fallback, forced timer turn, dispose). Deterministic:
 * fake host, fake clock, fake browser scope.
 */
import { MessageChannel as NodeMessageChannel } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import {
  RunLoop,
  UnoWorkerSession,
  createTaskClock,
  type McuHost,
  type RunLoopClock,
  type TaskClockScope,
  type UnoWorkerMessage,
} from '../src/index.js';
import { FakeClock, MS, blinkHexText } from './helpers.js';

/** A host whose `runUntil` costs `costMsPerMs` wall ms per virtual ms on the given clock. */
function fakeHost(clock: { t: number }, costMsPerMs: number): McuHost {
  const host = {
    timeNs: 0,
    runUntil(timeNs: number) {
      clock.t += ((timeNs - host.timeNs) / MS) * costMsPerMs;
      host.timeNs = timeNs;
    },
  };
  return host as unknown as McuHost;
}

/** Records which path each yield took; runs callbacks only when told to. */
class RecordingClock implements RunLoopClock {
  t = 0;
  calls: string[] = [];
  cancelled = 0;
  next: (() => void) | undefined;
  now(): number {
    return this.t;
  }
  defer(fn: () => void, ms: number) {
    this.calls.push(`defer ${ms}`);
    this.next = fn;
    return () => void this.cancelled++;
  }
  soon(fn: () => void) {
    this.calls.push('soon');
    this.next = fn;
    return () => void this.cancelled++;
  }
  step(gapMs = 0): void {
    const fn = this.next!;
    this.next = undefined;
    this.t += gapMs;
    fn();
  }
}

describe('RunLoop yield between slices', () => {
  it('behind real time: yields through the unclamped path, never the timer', () => {
    const clock = new RecordingClock();
    const loop = new RunLoop(fakeHost(clock, 2), clock); // 2x slower than real time
    loop.start(); // at wall 0 there is nothing to catch up yet: a sleep
    for (let i = 0; i < 5; i++) clock.step(0.5); // each yield takes 0.5 ms of wall time
    expect(clock.calls).toEqual(['defer 1', 'soon', 'soon', 'soon', 'soon', 'soon']);
  });

  it('ahead of real time: sleeps with a timed defer, does not spin', () => {
    const clock = new RecordingClock();
    const host = fakeHost(clock, 0.01); // a fast PC
    const loop = new RunLoop(host, clock);
    loop.start();
    // First slice: virtual time catches wall time within one step, then the loop sleeps.
    expect(clock.calls).toEqual(['defer 1']);
    expect(host.timeNs).toBeLessThanOrEqual(clock.t * MS + MS);
    for (let i = 0; i < 20; i++) clock.step(1);
    expect(clock.calls.every((c) => c === 'defer 1')).toBe(true);
    expect(host.timeNs / MS).toBeLessThanOrEqual(clock.t + 1);
  });

  it('without `soon` the clock is used as before: setTimeout(fn, 0) when behind', () => {
    const clock = new RecordingClock();
    (clock as { soon?: unknown }).soon = undefined;
    new RunLoop(fakeHost(clock, 2), clock).start();
    clock.step(0.5);
    clock.step(0.5);
    expect(clock.calls).toEqual(['defer 1', 'defer 0', 'defer 0']);
  });

  it('pause() cancels the pending yield; a stale callback does nothing', () => {
    const clock = new RecordingClock();
    const host = fakeHost(clock, 2);
    const loop = new RunLoop(host, clock);
    loop.start();
    clock.step(0.5);
    expect(clock.calls).toEqual(['defer 1', 'soon']);
    const stale = clock.next!;
    loop.pause();
    expect(clock.cancelled).toBe(1);
    const t = host.timeNs;
    stale();
    expect(host.timeNs).toBe(t);
    expect(clock.calls).toEqual(['defer 1', 'soon']);
    loop.pause(); // twice is harmless
    expect(clock.cancelled).toBe(1);
  });

  it('a Blink run is identical whether the clock yields with `soon` or with setTimeout(0)', () => {
    class SoonClock extends FakeClock {
      soon(fn: () => void): void {
        this.defer(fn, 0);
      }
    }
    const run = (clock: FakeClock) => {
      const out: UnoWorkerMessage[] = [];
      const session = new UnoWorkerSession((m) => out.push(m), clock);
      session.handle({ type: 'start', hex: blinkHexText() });
      clock.runUntil(2600);
      session.handle({ type: 'stop' });
      return out.filter((m) => m.type === 'pad' || m.type === 'circuit' || m.type === 'state');
    };
    const plain = run(new FakeClock(2));
    expect(plain.filter((m) => m.type === 'pad').length).toBeGreaterThan(1);
    expect(run(new SoonClock(2))).toEqual(plain);
  });
});

/** A fake Window/Worker global: timers and message ports run only when flushed. */
function fakeScope(withChannel = true) {
  const tasks: { kind: 'timer' | 'message'; id: number; fn: () => void; ms: number }[] = [];
  let ids = 0;
  const log = { channels: 0, closed: 0, cleared: 0 };
  const scope: TaskClockScope = {
    performance: { now: () => 0 },
    setTimeout: (fn, ms) => {
      const id = ++ids;
      tasks.push({ kind: 'timer', id, fn, ms });
      return id;
    },
    clearTimeout: (id) => {
      const i = tasks.findIndex((t) => t.kind === 'timer' && t.id === id);
      if (i >= 0) tasks.splice(i, 1);
      log.cleared++;
    },
  };
  if (withChannel) {
    scope.MessageChannel = class {
      port1 = {
        onmessage: null as ((event: { data: unknown }) => void) | null,
        close: () => void log.closed++,
      };
      port2 = {
        postMessage: (data: unknown) =>
          tasks.push({
            kind: 'message',
            id: ++ids,
            ms: 0,
            fn: () => this.port1.onmessage?.({ data }),
          }),
        close: () => void log.closed++,
      };
      constructor() {
        log.channels++;
      }
    };
  }
  const flush = () => {
    while (tasks.length) tasks.shift()!.fn();
  };
  return { scope, tasks, log, flush };
}

describe('createTaskClock', () => {
  it('soon posts a message (no timer); defer uses setTimeout with its delay', () => {
    const { scope, tasks, log, flush } = fakeScope();
    const clock = createTaskClock(scope);
    const ran: string[] = [];
    clock.soon!(() => ran.push('a'));
    clock.soon!(() => ran.push('b'));
    clock.defer(() => ran.push('c'), 1);
    expect(tasks.map((t) => `${t.kind} ${t.ms}`)).toEqual(['message 0', 'message 0', 'timer 1']);
    expect(log.channels).toBe(1); // one channel per clock, reused
    flush();
    expect(ran).toEqual(['a', 'b', 'c']);
  });

  it('falls back to setTimeout(fn, 0) where MessageChannel is missing', () => {
    const { scope, tasks, flush } = fakeScope(false);
    const clock = createTaskClock(scope);
    let ran = 0;
    clock.soon!(() => ran++);
    expect(tasks.map((t) => `${t.kind} ${t.ms}`)).toEqual(['timer 0']);
    flush();
    expect(ran).toBe(1);
  });

  it('timerYieldEvery: every n-th consecutive yield is a timer turn (main thread)', () => {
    const { scope, tasks } = fakeScope();
    const clock = createTaskClock(scope, { timerYieldEvery: 4 });
    for (let i = 0; i < 8; i++) clock.soon!(() => {});
    expect(tasks.map((t) => t.kind)).toEqual([
      ...['message', 'message', 'message', 'timer'],
      ...['message', 'message', 'message', 'timer'],
    ]);
  });

  it('cancel drops a pending yield or timer; dispose clears timers and closes the ports', () => {
    const { scope, tasks, log, flush } = fakeScope();
    const clock = createTaskClock(scope);
    let ran = 0;
    const cancelSoon = clock.soon!(() => ran++) as () => void;
    const cancelTimer = clock.defer(() => ran++, 1) as () => void;
    cancelSoon();
    cancelTimer();
    expect(tasks.filter((t) => t.kind === 'timer')).toEqual([]);
    flush();
    expect(ran).toBe(0);
    clock.soon!(() => ran++);
    clock.defer(() => ran++, 5);
    clock.dispose();
    expect(log.cleared).toBe(2);
    expect(log.closed).toBe(2);
    flush();
    expect(ran).toBe(0);
    clock.soon!(() => ran++); // after dispose: nothing is scheduled
    expect(tasks).toEqual([]);
  });

  it('a paused RunLoop on a task clock leaves nothing pending', () => {
    const { scope, tasks } = fakeScope();
    let t = 0;
    scope.performance.now = () => t;
    const clock = createTaskClock(scope);
    const host = fakeHost(
      {
        get t() {
          return t;
        },
        set t(v) {
          t = v;
        },
      },
      2,
    );
    const loop = new RunLoop(host, clock);
    loop.start();
    expect(tasks.map((x) => x.kind)).toEqual(['timer']); // nothing to catch up at wall 0: a sleep
    t += 1;
    tasks.shift()!.fn();
    expect(tasks.map((x) => x.kind)).toEqual(['message']); // behind: the unclamped yield
    loop.pause();
    tasks.shift()!.fn(); // the message itself is already in flight; its callback was dropped
    expect(tasks).toEqual([]);
    expect(host.timeNs / MS).toBeGreaterThan(0);
  });

  it('works with a real MessageChannel and closes it on dispose', async () => {
    const scope: TaskClockScope = {
      performance,
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
      MessageChannel: NodeMessageChannel as unknown as TaskClockScope['MessageChannel'],
    };
    const clock = createTaskClock(scope);
    const order: number[] = [];
    await new Promise<void>((resolve) => {
      clock.soon!(() => order.push(1));
      clock.soon!(() => {
        order.push(2);
        resolve();
      });
    });
    expect(order).toEqual([1, 2]);
    clock.dispose();
  });
});

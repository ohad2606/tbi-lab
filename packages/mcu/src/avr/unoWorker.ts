/**
 * Web Worker entry for the in-browser Arduino Uno (PLAN-UNO Phase 4): the AVR core and the solver
 * in one Worker, so the main thread stays responsive. All logic is in `unoWorkerSession.ts`.
 * The Worker global is typed structurally so this package needs no DOM / WebWorker lib.
 *
 * Clock: between slices the run loop yields with a MessageChannel self-post while it is behind
 * real time (a nested `setTimeout(fn, 0)` is clamped to ~4 ms: a quarter of the wall time lost,
 * design/UNO-SPEED.md §3a) and sleeps with `setTimeout` once it has caught up. Each yield is a
 * separate task, so the Worker's `onmessage` (stop, reset, inputs) still runs between slices.
 * A Worker renders nothing, so no forced timer turn is needed (`timerYieldEvery` stays Infinity).
 */
import { createTaskClock, type TaskClockScope } from '../runLoop.js';
import {
  UnoWorkerSession,
  type UnoWorkerMessage,
  type UnoWorkerRequest,
} from './unoWorkerSession.js';

interface WorkerScope extends TaskClockScope {
  onmessage: ((event: { data: UnoWorkerRequest }) => void) | null;
  postMessage(message: UnoWorkerMessage): void;
}
const scope = globalThis as unknown as WorkerScope;

const session = new UnoWorkerSession(
  (message) => scope.postMessage(message),
  createTaskClock(scope),
);
scope.onmessage = (event) => session.handle(event.data);

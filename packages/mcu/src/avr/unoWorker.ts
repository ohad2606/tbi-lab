/**
 * Web Worker entry for the in-browser Arduino Uno (PLAN-UNO Phase 4): the AVR core and the solver
 * in one Worker, so the main thread stays responsive. All logic is in `unoWorkerSession.ts`.
 * The Worker global is typed structurally so this package needs no DOM / WebWorker lib.
 */
import {
  UnoWorkerSession,
  type UnoWorkerMessage,
  type UnoWorkerRequest,
} from './unoWorkerSession.js';

interface WorkerScope {
  onmessage: ((event: { data: UnoWorkerRequest }) => void) | null;
  postMessage(message: UnoWorkerMessage): void;
  setTimeout(fn: () => void, ms: number): unknown;
  performance: { now(): number };
}
const scope = globalThis as unknown as WorkerScope;

const session = new UnoWorkerSession((message) => scope.postMessage(message), {
  now: () => scope.performance.now(),
  defer: (fn, ms) => void scope.setTimeout(fn, ms),
});
scope.onmessage = (event) => session.handle(event.data);

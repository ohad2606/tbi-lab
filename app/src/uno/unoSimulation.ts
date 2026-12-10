/**
 * The Uno run host (PLAN-UNO Phase 7 S1, dev only). It owns at most ONE module Worker running the
 * ATmega328P (packages/mcu, via the `@tbi-lab/mcu/uno-worker` export), never touches the network and
 * never logs hex, circuit, serial or identity (R12: fault codes only).
 *
 *   stopped --run--> starting --state:running--> running --stop--> stopped
 *                       |                           |
 *                       +-- no `state` in 5 s -> worker terminated, fault worker_timeout
 *                       +-- load error / worker fault / crash -> failed (Stop and Run still work)
 *
 * Run always sends `start`, which reloads the program: the board restarts from power-on (LED off).
 * Reset on a running board restarts it in place; on a stopped board it only clears the LED. The Worker is reused
 * (20 Run/Reset cycles = 1 Worker); it is terminated on dispose and after a crash or timeout.
 */
import type { ProjectDocument } from '@tbi-lab/domain';
import type { UnoCircuit, UnoWorkerMessage, UnoWorkerRequest } from '@tbi-lab/mcu';
import { hasUnoBoard, isUnoCircuitError, toUnoCircuit } from './toUnoCircuit.js';

export interface UnoWorkerLike {
  postMessage(message: UnoWorkerRequest): void;
  terminate(): void;
  onmessage: ((event: { data: UnoWorkerMessage }) => void) | null;
  onerror: ((event: { preventDefault?: () => void }) => void) | null;
}

export type UnoStatus = 'stopped' | 'starting' | 'running' | 'failed';

export interface UnoView {
  readonly status: UnoStatus;
  /** The on-board L LED (D13) is driven high. */
  readonly ledOn: boolean;
  /** Stable fault code while `status` is `failed`. */
  readonly fault: string | null;
}

export interface UnoSimulationDeps {
  createWorker: () => UnoWorkerLike;
  /** The program (Intel HEX text). Rejecting = `hex_unavailable`. */
  loadHex: () => Promise<string>;
  /** No `state` message this long after `start`: the Worker is terminated (R10). */
  startTimeoutMs?: number;
}

export const START_TIMEOUT_MS = 5000;
const LED_PAD = 'D13';

export class UnoSimulation {
  private viewValue: UnoView = { status: 'stopped', ledOn: false, fault: null };
  private listeners = new Set<() => void>();
  private worker: UnoWorkerLike | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Bumped by every Run/Stop/dispose: a late `loadHex` of an older request is dropped. */
  private epoch = 0;
  private disposed = false;

  constructor(private readonly deps: UnoSimulationDeps) {}

  get view(): UnoView {
    return this.viewValue;
  }

  get active(): boolean {
    return this.viewValue.status === 'starting' || this.viewValue.status === 'running';
  }

  /** Test and diagnostics: is a Worker alive. */
  get hasWorker(): boolean {
    return this.worker !== null;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private set(next: Partial<UnoView>): void {
    const view = { ...this.viewValue, ...next };
    if (
      view.status === this.viewValue.status &&
      view.ledOn === this.viewValue.ledOn &&
      view.fault === this.viewValue.fault
    )
      return;
    this.viewValue = view;
    for (const l of this.listeners) l();
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private killWorker(): void {
    this.clearTimer();
    const w = this.worker;
    this.worker = null;
    if (w) {
      w.onmessage = null;
      w.onerror = null;
      w.terminate();
    }
  }

  private fail(code: string): void {
    this.epoch++;
    this.set({ status: 'failed', ledOn: false, fault: code });
  }

  private ensureWorker(): UnoWorkerLike {
    if (this.worker) return this.worker;
    const w = this.deps.createWorker();
    w.onmessage = (e) => this.onMessage(w, e.data);
    w.onerror = (e) => {
      e.preventDefault?.();
      if (this.worker !== w) return;
      this.killWorker();
      this.fail('worker_crashed');
    };
    this.worker = w;
    return w;
  }

  private onMessage(from: UnoWorkerLike, m: UnoWorkerMessage): void {
    if (from !== this.worker) return;
    if (m.type === 'state') {
      this.clearTimer();
      if (m.state === 'running') this.set({ status: 'running', fault: null });
      else if (this.viewValue.status !== 'failed') this.set({ status: 'stopped' });
    } else if (m.type === 'pad') {
      // Only while running: a pad edge in flight after Stop must not move the frozen LED.
      if (m.pad === LED_PAD && this.viewValue.status === 'running')
        this.set({ ledOn: m.drive === 'output-high' });
    } else if (m.type === 'fault') {
      this.clearTimer();
      this.fail(m.code);
    }
  }

  /**
   * With a project document that holds an Uno board, the student's circuit is solved (S2a); without
   * one the S1 board box runs alone. A document the circuit cannot be built from fails with
   * `circuit_<code>` (no_board is not reachable here: the document has a board).
   */
  async run(doc?: ProjectDocument): Promise<void> {
    if (this.disposed || this.active) return;
    const epoch = ++this.epoch;
    this.set({ status: 'starting', ledOn: false, fault: null });
    let circuit: UnoCircuit | undefined;
    if (doc && hasUnoBoard(doc)) {
      const built = toUnoCircuit(doc);
      if (isUnoCircuitError(built)) return this.fail(`circuit_${built.error}`);
      circuit = built;
    }
    let hex: string;
    try {
      hex = await this.deps.loadHex();
    } catch {
      if (epoch === this.epoch) this.fail('hex_unavailable');
      return;
    }
    if (epoch !== this.epoch || this.disposed) return; // stopped while loading
    const worker = this.ensureWorker();
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.killWorker();
      this.fail('worker_timeout');
    }, this.deps.startTimeoutMs ?? START_TIMEOUT_MS);
    worker.postMessage(circuit ? { type: 'start', hex, circuit } : { type: 'start', hex });
  }

  /** Stop always works: the view freezes at once, whatever the Worker is doing. */
  stop(): void {
    this.epoch++;
    this.clearTimer();
    this.worker?.postMessage({ type: 'stop' });
    this.set({ status: 'stopped', fault: null });
  }

  /** Power-on state: the LED is off; a running program restarts from its first instruction. */
  reset(): void {
    this.set({
      ledOn: false,
      ...(this.viewValue.status === 'failed' ? { status: 'stopped' as const, fault: null } : {}),
    });
    if (this.viewValue.status === 'running' && this.worker)
      this.worker.postMessage({ type: 'reset' });
  }

  dispose(): void {
    this.disposed = true;
    this.epoch++;
    this.killWorker();
    this.listeners.clear();
    this.viewValue = { status: 'stopped', ledOn: false, fault: null };
  }
}

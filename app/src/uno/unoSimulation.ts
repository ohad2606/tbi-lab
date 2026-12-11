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
import type {
  UnoCircuit,
  UnoI2cDisplayState,
  UnoWorkerMessage,
  UnoWorkerRequest,
} from '@tbi-lab/mcu';
import { EMPTY_SERIAL, SerialBuffer, baudText, type SerialSnapshot } from './serialBuffer.js';
import { NO_INPUT_DROPPED, sameDropped, takeDropped, type InputDropped } from './serialDropped.js';
import { positionPercent, type PotCircuit } from './potCircuit.js';
import { wholeDegrees } from './servoModel.js';
import { hasUnoBoard, isUnoCircuitError, toUnoCircuit } from './toUnoCircuit.js';

export interface UnoWorkerLike {
  postMessage(message: UnoWorkerRequest): void;
  terminate(): void;
  onmessage: ((event: { data: UnoWorkerMessage }) => void) | null;
  onerror: ((event: { preventDefault?: () => void }) => void) | null;
}

/** The student's circuit as the engine solved it (circuit runs only); what the canvas parts show. */
export type UnoSolved = Pick<
  Extract<UnoWorkerMessage, { type: 'solved' }>,
  'components' | 'warnings' | 'pads'
>;

export type UnoStatus = 'stopped' | 'starting' | 'running' | 'failed';

export interface UnoView {
  readonly status: UnoStatus;
  /** The on-board L LED (D13) is driven high. */
  readonly ledOn: boolean;
  /** Stable fault code while `status` is `failed`. */
  readonly fault: string | null;
  /** I2C LCD modules of the circuit (empty without one), at most ~10 updates a second. */
  readonly displays: readonly UnoI2cDisplayState[];
  /** Serial monitor text (USART0 TX), updated at most 20 times a second. */
  readonly serial: SerialSnapshot;
  /** The rate the sketch configured ("9600"), or null while Serial is not begun. */
  readonly baud: string | null;
  /** Typed bytes that did not reach the board in this run (cumulative); reset by Run. */
  readonly inputDropped: InputDropped;
  /** The servo horn of the circuit, whole degrees (0-180); null while there is no run or no report yet. */
  readonly servoDeg: number | null;
  /** Virtual seconds per wall second, one decimal; null before the first report. Below 1 = slow. */
  readonly speed: number | null;
  /** Latest solved circuit (at most ~10 updates a second); null for the bare board and when not running. */
  readonly solved: UnoSolved | null;
}

export interface UnoSimulationDeps {
  createWorker: () => UnoWorkerLike;
  /** The program (Intel HEX text). Rejecting = `hex_unavailable`. */
  loadHex: () => Promise<string>;
  /** No `state` message this long after `start`: the Worker is terminated (R10). */
  startTimeoutMs?: number;
}

export const START_TIMEOUT_MS = 5000;
/** The solved circuit reaches the canvas at most 10 times a second (a PWM pad would solve far oftener). */
export const SOLVED_INTERVAL_MS = 100;
/** Serial text reaches the view in batches, at most 20 a second (50 ms). */
export const SERIAL_INTERVAL_MS = 50;
/** The Worker may post a display change every run slice; the view takes one per 100 ms (10 Hz). */
export const DISPLAY_INTERVAL_MS = 100;
const LED_PAD = 'D13';

const INITIAL_VIEW: UnoView = {
  status: 'stopped',
  ledOn: false,
  fault: null,
  displays: [],
  serial: EMPTY_SERIAL,
  baud: null,
  inputDropped: NO_INPUT_DROPPED,
  servoDeg: null,
  speed: null,
  solved: null,
};

export class UnoSimulation {
  private viewValue: UnoView = INITIAL_VIEW;
  private listeners = new Set<() => void>();
  private worker: UnoWorkerLike | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Bumped by every Run/Stop/dispose: a late `loadHex` of an older request is dropped. */
  private epoch = 0;
  private disposed = false;
  private displayAt = Number.NEGATIVE_INFINITY;
  private displayPending: readonly UnoI2cDisplayState[] | null = null;
  private displayTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly serialBuffer = new SerialBuffer();
  private serialDirty = false;
  private serialTimer: ReturnType<typeof setTimeout> | null = null;
  /** The bench potentiometer of the current run (analog programs) and the last control revision. */
  private pot: { id: string; revision: number; tenths: number; sent: number } | null = null;
  private solvedAt = Number.NEGATIVE_INFINITY;
  private solvedPending: UnoSolved | null = null;
  private solvedTimer: ReturnType<typeof setTimeout> | null = null;
  /** The current run solves the student's circuit (so button input is meaningful). */
  private circuitRun = false;

  constructor(private readonly deps: UnoSimulationDeps) {}

  get view(): UnoView {
    return this.viewValue;
  }

  get active(): boolean {
    return this.viewValue.status === 'starting' || this.viewValue.status === 'running';
  }

  /** The current run solves the student's canvas circuit (so a first solve is still to come). */
  get solvesCircuit(): boolean {
    return this.circuitRun;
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
      view.fault === this.viewValue.fault &&
      view.displays === this.viewValue.displays &&
      view.serial === this.viewValue.serial &&
      view.baud === this.viewValue.baud &&
      view.inputDropped === this.viewValue.inputDropped &&
      view.servoDeg === this.viewValue.servoDeg &&
      view.speed === this.viewValue.speed &&
      view.solved === this.viewValue.solved
    )
      return;
    this.viewValue = view;
    for (const l of this.listeners) l();
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private clearDisplayThrottle(): void {
    if (this.displayTimer !== null) clearTimeout(this.displayTimer);
    this.displayTimer = null;
    this.displayPending = null;
  }

  /** Leading edge at once, then the LAST state of each 100 ms window (the glass is never stale). */
  private takeDisplays(displays: readonly UnoI2cDisplayState[]): void {
    const wait = this.displayAt + DISPLAY_INTERVAL_MS - Date.now();
    if (wait <= 0) {
      this.clearDisplayThrottle();
      this.displayAt = Date.now();
      this.set({ displays });
      return;
    }
    this.displayPending = displays;
    if (this.displayTimer !== null) return;
    this.displayTimer = setTimeout(() => {
      this.displayTimer = null;
      const p = this.displayPending;
      this.displayPending = null;
      if (p && this.viewValue.status === 'running') {
        this.displayAt = Date.now();
        this.set({ displays: p });
      }
    }, wait);
  }

  private clearSolvedThrottle(): void {
    if (this.solvedTimer !== null) clearTimeout(this.solvedTimer);
    this.solvedTimer = null;
    this.solvedPending = null;
  }

  /** Leading edge at once, then the LAST solve of each 100 ms window (the canvas is never stale). */
  private takeSolved(solved: UnoSolved): void {
    const wait = this.solvedAt + SOLVED_INTERVAL_MS - Date.now();
    if (wait <= 0) {
      this.clearSolvedThrottle();
      this.solvedAt = Date.now();
      this.set({ solved });
      return;
    }
    this.solvedPending = solved;
    if (this.solvedTimer !== null) return;
    this.solvedTimer = setTimeout(() => {
      this.solvedTimer = null;
      const p = this.solvedPending;
      this.solvedPending = null;
      if (p && this.viewValue.status === 'running') {
        this.solvedAt = Date.now();
        this.set({ solved: p });
      }
    }, wait);
  }

  /**
   * A push button of the circuit is pressed or released (transient input, never saved). False when
   * no circuit run is going: nothing is queued for later.
   */
  momentary(component: string, pressed: boolean): boolean {
    if (this.viewValue.status !== 'running' || !this.worker || !this.circuitRun) return false;
    this.worker.postMessage({ type: 'momentary', component, pressed });
    return true;
  }

  /**
   * A live control of the circuit (the potentiometer's wiper), already saved by the browser at
   * `projectRevision`. False when no circuit run is going: the next Run simply uses the saved value.
   */
  control(component: string, control: { params: Record<string, number> }, rev: number): boolean {
    if (this.viewValue.status !== 'running' || !this.worker || !this.circuitRun) return false;
    this.worker.postMessage({ type: 'control', component, control, projectRevision: rev });
    return true;
  }

  /** Tell subscribers that something outside the view changed (the host's held buttons). */
  touch(): void {
    for (const l of this.listeners) l();
  }

  /** Bytes go into the ring at once; the view takes one snapshot per 50 ms (leading and trailing). */
  private takeSerial(bytes: Uint8Array, baud: number): void {
    this.serialBuffer.push(bytes);
    this.serialDirty = true;
    const b = baudText(baud);
    if (b !== this.viewValue.baud) this.set({ baud: b });
    if (this.serialTimer !== null) return;
    this.flushSerial();
    this.armSerialWindow();
  }

  /** After a flush the next one waits a full window; a trailing flush opens a new window. */
  private armSerialWindow(): void {
    this.serialTimer = setTimeout(() => {
      this.serialTimer = null;
      if (this.serialDirty && this.viewValue.status === 'running') {
        this.flushSerial();
        this.armSerialWindow();
      }
    }, SERIAL_INTERVAL_MS);
  }

  private flushSerial(): void {
    this.serialDirty = false;
    this.set({ serial: this.serialBuffer.snapshot() });
  }

  private clearSerialThrottle(): void {
    if (this.serialTimer !== null) clearTimeout(this.serialTimer);
    this.serialTimer = null;
    this.serialDirty = false;
  }

  /** The student empties the monitor (or a new run begins). */
  clearSerial(): void {
    this.clearSerialThrottle();
    this.serialBuffer.clear();
    this.set({ serial: EMPTY_SERIAL });
  }

  /**
   * Typed text for the sketch's `Serial.read()` (ASCII plus a newline, like the Arduino monitor's
   * "Newline" setting). Returns false when no program is running: nothing is queued for later.
   */
  sendSerial(text: string): boolean {
    if (this.viewValue.status !== 'running' || !this.worker) return false;
    const bytes = new TextEncoder().encode(`${text}\n`);
    this.worker.postMessage({ type: 'serial', bytes });
    return true;
  }

  private killWorker(): void {
    this.clearSerialThrottle();
    this.clearDisplayThrottle();
    this.clearSolvedThrottle();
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
    this.clearDisplayThrottle();
    this.clearSolvedThrottle();
    if (this.serialDirty) this.flushSerial(); // what the sketch printed before the fault stays readable
    this.clearSerialThrottle();
    this.set({ status: 'failed', ledOn: false, fault: code, servoDeg: null, solved: null });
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
      if (m.state === 'running') {
        this.set({ status: 'running', fault: null });
        this.sendPot(); // a slider moved while the board was starting
      } else if (this.viewValue.status !== 'failed') {
        if (this.serialDirty) this.flushSerial();
        this.clearSolvedThrottle();
        this.set({ status: 'stopped', speed: null, servoDeg: null, solved: null });
      }
    } else if (m.type === 'pad') {
      // Only while running: a pad edge in flight after Stop must not move the frozen LED.
      if (m.pad === LED_PAD && this.viewValue.status === 'running')
        this.set({ ledOn: m.drive === 'output-high' });
    } else if (m.type === 'solved') {
      // Like a pad edge: a solve in flight after Stop must not move the frozen canvas.
      if (this.viewValue.status === 'running')
        this.takeSolved({ components: m.components, warnings: m.warnings, pads: m.pads });
    } else if (m.type === 'i2cDisplays') {
      // Like a pad edge: a message in flight after Stop must not move the frozen glass.
      if (this.viewValue.status === 'running') this.takeDisplays(m.displays);
    } else if (m.type === 'serial') {
      if (this.viewValue.status === 'running') this.takeSerial(m.bytes, m.baud);
    } else if (m.type === 'serialInputDropped') {
      // Kept after Stop too: the student may read it then. Same totals = no new view.
      const d = takeDropped(m);
      if (!sameDropped(d, this.viewValue.inputDropped)) this.set({ inputDropped: d });
    } else if (m.type === 'servos') {
      // Like a pad edge: a message in flight after Stop must not move the frozen horn. Whole degrees
      // only, so a slew posts at most 180 view changes and an unchanged angle posts none.
      const first = m.servos[0];
      if (this.viewValue.status === 'running' && first) {
        const deg = wholeDegrees(first.angleDeg);
        if (deg !== this.viewValue.servoDeg) this.set({ servoDeg: deg });
      }
    } else if (m.type === 'speed') {
      // One decimal: the notice must not flicker on every slice.
      const speed = Math.round(m.speed * 10) / 10;
      if (this.viewValue.status === 'running') this.set({ speed });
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
  async run(doc?: ProjectDocument, bench?: PotCircuit | { circuit: UnoCircuit }): Promise<void> {
    if (this.disposed || this.active) return;
    const epoch = ++this.epoch;
    this.clearDisplayThrottle();
    this.displayAt = Number.NEGATIVE_INFINITY;
    this.clearSolvedThrottle();
    this.solvedAt = Number.NEGATIVE_INFINITY;
    this.circuitRun = false;
    this.clearSerialThrottle();
    this.serialBuffer.clear();
    this.set({
      status: 'starting',
      solved: null,
      ledOn: false,
      fault: null,
      displays: [],
      serial: EMPTY_SERIAL,
      baud: null,
      inputDropped: NO_INPUT_DROPPED,
      servoDeg: null,
      speed: null,
    });
    let circuit: UnoCircuit | undefined;
    this.pot =
      bench && 'potId' in bench
        ? { id: bench.potId, revision: bench.revision, tenths: bench.tenths, sent: bench.tenths }
        : null;
    if (bench)
      circuit = bench.circuit; // the program's own bench circuit wins over the student's
    else if (doc && hasUnoBoard(doc)) {
      const built = toUnoCircuit(doc);
      if (isUnoCircuitError(built)) return this.fail(`circuit_${built.error}`);
      circuit = built;
      this.circuitRun = true;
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

  /**
   * Analog programs: the bench potentiometer moved to `tenths` of a volt (0 to 50). Only a running board
   * gets it; at other times the slider's value is simply used by the next Run. Never throws.
   */
  setPot(tenths: number): void {
    if (!this.pot) return;
    this.pot.tenths = tenths;
    this.sendPot();
  }

  /** Sends the slider's value when the board runs and it differs from what the circuit holds. */
  private sendPot(): void {
    const p = this.pot;
    if (!p || p.tenths === p.sent || this.viewValue.status !== 'running' || !this.worker) return;
    p.sent = p.tenths;
    p.revision += 1;
    this.worker.postMessage({
      type: 'control',
      component: p.id,
      control: { params: { position: positionPercent(p.tenths) } },
      projectRevision: p.revision,
    });
  }

  /** Stop always works: the view freezes at once, whatever the Worker is doing. */
  stop(): void {
    this.epoch++;
    this.clearTimer();
    this.clearDisplayThrottle();
    this.clearSolvedThrottle();
    // The text stays readable after Stop: show what arrived so far.
    if (this.serialDirty) this.flushSerial();
    this.clearSerialThrottle();
    this.worker?.postMessage({ type: 'stop' });
    this.set({ status: 'stopped', fault: null, speed: null, servoDeg: null, solved: null });
  }

  /** Power-on state: the LED is off; a running program restarts from its first instruction. */
  reset(): void {
    this.clearDisplayThrottle();
    this.displayAt = Number.NEGATIVE_INFINITY;
    this.set({
      ledOn: false,
      displays: [],
      servoDeg: null,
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
    this.viewValue = INITIAL_VIEW;
  }
}

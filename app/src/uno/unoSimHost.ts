/**
 * PLAN-UNO Phase 7 S2 part 2 (dev flag): the Uno run as a `SimulationHost`, so the canvas, the notice
 * bar and the inspector show the student's Uno circuit through the SAME path as any other run: they read
 * `state.sim` (status, `outcome.components`, `pressed`) and the store's `press()` reaches `momentary`.
 * No second rendering path: this only translates what the Worker solved into a `SolveSuccess`.
 *
 *   Uno `stopped` / `failed`       -> `stopped` (the bench shows the fault itself, as an alert)
 *   Uno `starting`, or `running` before the first solve -> `starting`
 *   Uno `running` with a solve     -> `running` with the solved parts and the pressed buttons
 *
 * The solved parts keep the engine's numbers unchanged; rating rows come from the Worker (which knows
 * the board's per-pin limits) and are registered for the outcome, so `warningsFor` returns them.
 */
import type { ProjectDocument } from '@tbi-lab/domain';
import type { LiveControl, SolveSuccess } from '@tbi-lab/engine';
import type { SimState, SimulationHost } from '../sim/controller.js';
import { presetWarnings } from '../sim/ratings.js';
import type { UnoSimulation, UnoSolved } from './unoSimulation.js';

const NOTHING_SOLVED: UnoSolved = { components: {}, warnings: [], pads: [] };

/** Runs a callback on the next animation frame; `cancel` drops it. Injectable for tests. */
export interface FrameScheduler {
  request(fn: () => void): unknown;
  cancel(handle: unknown): void;
}

const defaultFrames: FrameScheduler = {
  request: (fn) =>
    typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(() => fn())
      : setTimeout(fn, 16),
  cancel: (h) =>
    typeof cancelAnimationFrame === 'function' && typeof h === 'number'
      ? cancelAnimationFrame(h)
      : clearTimeout(h as ReturnType<typeof setTimeout>),
};

export class UnoSimHost implements SimulationHost {
  private readonly pressed = new Set<string>();
  private revision = 0;
  private potentiometers = new Map<string, boolean>();
  private solves = 0;
  private cache: { solved: UnoSolved | null; pressed: string; state: SimState } | null = null;

  /** Slider moves wait here until the next animation frame; the last value per part wins. */
  private pendingControls = new Map<string, { position: number; revision: number }>();
  private frame: unknown = null;

  constructor(
    readonly sim: UnoSimulation,
    private readonly frames: FrameScheduler = defaultFrames,
  ) {}

  get active(): boolean {
    return this.sim.active;
  }

  get state(): SimState {
    const v = this.sim.view;
    if (v.status === 'starting') return { status: 'starting' };
    if (v.status !== 'running') {
      this.cache = null;
      return { status: 'stopped' };
    }
    // A canvas-circuit run waits for its first solve. A run with no circuit to show (the bare board, the
    // bench's own pot or servo circuit before its first solve) is simply running: it never gets stuck
    // at 'starting' (day1039 QA minor).
    if (!v.solved && this.sim.solvesCircuit) return { status: 'starting' };
    const pressed = [...this.pressed];
    const key = pressed.join('\n');
    if (this.cache && this.cache.solved === v.solved && this.cache.pressed === key)
      return this.cache.state;
    this.solves++;
    const solved = v.solved ?? NOTHING_SOLVED;
    const outcome = this.outcomeOf(solved);
    presetWarnings(outcome, [...solved.warnings]);
    const state: SimState = {
      status: 'running',
      outcome,
      timings: {
        workerStartMs: null,
        requestTransferMs: 0,
        solveMs: 0,
        resultTransferMs: 0,
        totalMs: 0,
      },
      solves: this.solves,
      pressed,
    };
    this.cache = { solved: v.solved, pressed: key, state };
    return state;
  }

  private outcomeOf(s: UnoSolved): SolveSuccess {
    return {
      ok: true,
      snapshotId: 'uno',
      snapshotRevision: this.revision,
      appliedRevision: this.revision,
      engineVersion: 'uno',
      netVoltages: {},
      components: { ...s.components },
      notConnected: [],
      stats: {
        unknowns: 0,
        newtonIterations: 0,
        activeSetIterations: 0,
        maxKclResidualA: 0,
        maxBranchResidualV: 0,
        maxBranchResidualA: 0,
      },
    };
  }

  subscribe(listener: () => void): () => void {
    return this.sim.subscribe(listener);
  }

  async run(doc: ProjectDocument): Promise<void> {
    this.dropPending();
    this.pressed.clear(); // a new run starts with every button released
    this.revision = doc.revision.localRevision;
    this.potentiometers = new Map(
      doc.components.filter((c) => c.type === 'component.potentiometer').map((c) => [c.id, true]),
    );
    await this.sim.run(doc);
  }

  /**
   * The canvas potentiometer's wiper (`params.position`, percent) reaches the running circuit through the
   * bench's own `control` message. Refused (false) for any other part or control, for a revision that is
   * not newer than the last one applied (the store's revision rule), and when no circuit run is going.
   * `true` means accepted and queued, not yet applied: the solve runs in `flushControls` at the next
   * animation frame, and a stop or a new run before that frame drops it (`dropPending`).
   */
  control(component: string, control: LiveControl, projectRevision: number): boolean {
    const position = control.params?.position;
    // A wiper position is a percent: NaN, infinities and anything outside 0..100 are refused.
    if (typeof position !== 'number' || !Number.isFinite(position)) return false;
    if (position < 0 || position > 100) return false;
    if (Object.keys(control).length !== 1 || Object.keys(control.params ?? {}).length !== 1)
      return false;
    if (this.potentiometers.get(component) !== true) return false;
    if (projectRevision <= this.revision) return false;
    if (this.sim.view.status !== 'running') return false;
    // At most one solve per animation frame: the newest value of each part is sent when the frame comes.
    this.pendingControls.set(component, { position, revision: projectRevision });
    this.frame ??= this.frames.request(() => this.flushControls());
    this.revision = projectRevision;
    this.cache = null;
    return true;
  }

  private flushControls(): void {
    this.frame = null;
    const pending = [...this.pendingControls];
    this.pendingControls.clear();
    for (const [component, { position, revision }] of pending)
      this.sim.control(component, { params: { position } }, revision);
  }

  private dropPending(): void {
    if (this.frame !== null) this.frames.cancel(this.frame);
    this.frame = null;
    this.pendingControls.clear();
  }

  momentary(component: string, pressed: boolean): boolean {
    if (this.pressed.has(component) === pressed) return this.sim.view.status === 'running';
    if (!this.sim.momentary(component, pressed)) return false;
    if (pressed) this.pressed.add(component);
    else this.pressed.delete(component);
    this.cache = null;
    // The held-key set is part of the state: tell the store (the Worker's solve follows).
    this.sim.touch();
    return true;
  }

  stop(): void {
    this.dropPending();
    this.pressed.clear();
    this.sim.stop();
  }

  dispose(): void {
    this.dropPending();
    this.sim.dispose();
  }
}

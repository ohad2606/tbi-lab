/**
 * PLAN-UNO Phase 6 S3 (HC-SR04 half), DEC-59: HC-SR04 modules of the student's circuit on the
 * in-browser Uno, read by the sketch with `pulseIn` (no NewPing). Nothing here is estimated:
 *
 *   - supply: the engine part's own `powered` state (VCC above its GND >= 4.5 V, engine
 *     parts/ultrasonic.ts). Unpowered, the module neither reads TRIG nor answers;
 *   - TRIG: the solved potential of TRIG above the module's GND, read with the part's TTL
 *     thresholds and hold band (`hcsr04TrigLevel`: 2.0 V / 0.8 V), at the exact virtual time of the
 *     pad event that caused each solve (one CPU cycle = 62.5 ns);
 *   - timing: `hcsr04Echo` (engine peripherals/hcsr04.ts, Elecfreaks datasheet): a trigger of at
 *     least 10 us, ECHO high 200 us after the trigger falls (end of the 8-cycle 40 kHz burst) for
 *     2 d / c, c = 331.3 + 0.606 T m/s, from the part's live `distance` and `airTemperature`;
 *     outside 2 cm - 4 m or with a short trigger there is no echo (no no-target pulse is invented);
 *   - levels: what the Uno's pads read while the module drives ECHO high or low comes from solving
 *     the circuit in that output state (series resistors, dividers and supply all act), as the
 *     ESP32 Session Host does (runtime/host/devices.ts). The edges reach the AVR through the host's
 *     `scheduleInput` from inside the pad callback, so they apply at their own cycle (#250).
 *
 * A trigger while the previous echo is still pending is ignored (the module is busy): the datasheet
 * recommends a cycle over 60 ms but specifies nothing shorter, so nothing else is invented (the
 * ESP32 rule, runtime/host/devices.ts).
 *
 * The planned levels assume the circuit stays as it is. Any later solve while a response is pending
 * plans the remaining edges again from the circuit as it is then; the host applies inputs for the
 * same cycle in the order they were scheduled, so the newest plan is the one the AVR reads.
 * A response that would put a pad between V_IL and V_IH (where it was defined) or exceed an
 * absolute maximum rating is not given: the bench throws and the run stops before it.
 */
import {
  hcsr04Echo,
  hcsr04TrigLevel,
  type ComponentResult,
  type EngineSession,
  type SolveSuccess,
} from '@tbi-lab/engine';
import type { SimulationSnapshot } from '@tbi-lab/domain';
import type { InputLevel, PadId } from '../mcuHost.js';

/** The last trigger the module saw and what it did about it. */
export type DistanceSensorResponse =
  | 'echo'
  /** Shorter than the model's 10 us minimum. */
  | 'short_trigger'
  /** Target outside the module's 2 cm - 4 m. */
  | 'out_of_range'
  /** A trigger while the previous echo was pending. */
  | 'busy';

export interface UnoDistanceSensorState {
  readonly id: string;
  /** Supplied with at least 4.5 V (the part model). */
  readonly powered: boolean;
  /** What ECHO drives: 'off' when unpowered (nothing attached). */
  readonly output: 'high' | 'low' | 'off';
  /** The last trigger's outcome; null before the first one. */
  readonly response: DistanceSensorResponse | null;
  /** Width of the last echo the module gave, us (2 d / c); null before the first. */
  readonly echoUs: number | null;
}

/** An input level the bench asks the MCU host to apply at a later virtual time. */
export interface SessionScheduledInput {
  readonly pad: PadId;
  readonly level: InputLevel;
  readonly atNs: number;
}

/** A pad as one solve leaves it. */
export interface PadReading {
  readonly level: InputLevel;
  readonly volts: number;
}

/** What the bench does for the bridge: check an outcome as it checks its own, and read the pads. */
export interface BridgeBench {
  readonly session: EngineSession;
  /** The solve's result, refused (throws) the way the bench refuses its own solves. */
  checked(outcome: ReturnType<EngineSession['solve']>): SolveSuccess;
  pads(outcome: SolveSuccess): ReadonlyMap<PadId, PadReading>;
  /** Refuse a response that would leave `pad` between the thresholds (throws). */
  undefinedLevel(component: string, pad: PadId, volts: number, atNs: number): never;
}

type Token = 'high' | 'low';

interface Step {
  readonly atNs: bigint;
  readonly token: Token;
}

interface Tracked {
  readonly id: string;
  powered: boolean;
  trig: 0 | 1;
  riseNs: bigint | null;
  busyUntil: bigint;
  /** The output state applied to the engine now. */
  token: Token;
  pending: Step[];
  response: DistanceSensorResponse | null;
  echoUs: number | null;
}

/** Virtual time (ns, a multiple of 62.5) to the model's integer nanoseconds, never earlier. */
const toNs = (timeNs: number): bigint => BigInt(Math.ceil(timeNs));

export class UnoDistanceSensorBridge {
  private readonly sensors: Tracked[] = [];

  constructor(
    snapshot: SimulationSnapshot,
    private readonly bench: BridgeBench,
  ) {
    for (const c of snapshot.components)
      if (c.type === 'sensor.hc_sr04')
        this.sensors.push({
          id: c.id,
          powered: false,
          trig: 0,
          riseNs: null,
          busyUntil: -1n,
          token: 'low',
          pending: [],
          response: null,
          echoUs: null,
        });
  }

  get empty(): boolean {
    return this.sensors.length === 0;
  }

  /** Before a solve at `timeNs`: put every output change due by then into the engine. */
  advance(timeNs: number): void {
    const t = toNs(timeNs);
    for (const s of this.sensors)
      while (s.pending[0] && s.pending[0].atNs <= t) this.apply(s, s.pending.shift()!.token);
  }

  /**
   * After a solve at `timeNs` (`outcome`, the pads it gave): what each module saw on TRIG. Returns
   * the plan of every pending response as inputs for the MCU (empty when nothing is pending).
   */
  observe(
    timeNs: number,
    outcome: SolveSuccess,
    now: ReadonlyMap<PadId, PadReading>,
  ): SessionScheduledInput[] {
    if (this.empty) return [];
    const t = toNs(timeNs);
    for (const s of this.sensors) this.observeOne(s, t, outcome.components[s.id]);
    return this.plan(now);
  }

  states(): UnoDistanceSensorState[] {
    return this.sensors.map((s) => ({
      id: s.id,
      powered: s.powered,
      output: s.powered ? s.token : 'off',
      response: s.response,
      echoUs: s.echoUs,
    }));
  }

  private observeOne(s: Tracked, t: bigint, r: ComponentResult | undefined): void {
    const terminals = r?.terminals;
    s.powered = r?.state?.powered === true;
    const v =
      terminals?.trig != null && terminals.gnd != null ? terminals.trig - terminals.gnd : null;
    const prev = s.trig;
    s.trig = hcsr04TrigLevel(s.powered ? v : null, prev);
    if (prev === 0 && s.trig === 1) {
      s.riseNs = t;
      return;
    }
    if (!(prev === 1 && s.trig === 0) || s.riseNs === null) return;
    const widthUs = Number(t - s.riseNs) / 1000;
    s.riseNs = null;
    if (!s.powered) return;
    if (t < s.busyUntil) {
      s.response = 'busy';
      return;
    }
    const session = this.bench.session;
    const echo = hcsr04Echo(
      t,
      widthUs,
      session.liveQuantity(s.id, 'distance') ?? 0,
      session.liveQuantity(s.id, 'airTemperature') ?? 20,
    );
    if (!echo) {
      s.response = widthUs < 10 ? 'short_trigger' : 'out_of_range';
      return;
    }
    s.pending.push({ atNs: echo.riseNs, token: 'high' }, { atNs: echo.fallNs, token: 'low' });
    s.busyUntil = echo.fallNs;
    s.response = 'echo';
    s.echoUs = echo.widthUs;
  }

  /**
   * Solve the circuit at each pending output change, in time order (several modules compose), and
   * schedule every wired pad's level there. The engine is put back into the present state after.
   */
  private plan(now: ReadonlyMap<PadId, PadReading>): SessionScheduledInput[] {
    const steps = this.sensors
      .flatMap((s) => s.pending.map((step) => ({ s, ...step })))
      .sort((a, b) => (a.atNs < b.atNs ? -1 : a.atNs > b.atNs ? 1 : 0));
    if (steps.length === 0) return [];
    const out: SessionScheduledInput[] = [];
    try {
      for (const step of steps) {
        this.setToken(step.s.id, step.token);
        const pads = this.bench.pads(this.bench.checked(this.bench.session.solve()));
        for (const [pad, reading] of pads) {
          if (reading.level === 'undefined' && now.get(pad)?.level !== 'undefined')
            this.bench.undefinedLevel(step.s.id, pad, reading.volts, Number(step.atNs));
          out.push({ pad, level: reading.level, atNs: Number(step.atNs) });
        }
      }
    } finally {
      for (const s of this.sensors) this.setToken(s.id, s.token);
      this.bench.session.solve();
    }
    return out;
  }

  private apply(s: Tracked, token: Token): void {
    s.token = token;
    this.setToken(s.id, token);
  }

  private setToken(id: string, token: Token): void {
    const error = this.bench.session.setPartRuntime(id, 'echo', token);
    if (error) throw new Error(`hc-sr04 runtime input refused: ${error.code}`);
  }
}

/**
 * Sprint 21 (Phase 3, logic power and input modelling): GUARANTEE BOUNDS for a settled logic
 * operating point.
 *
 * The DC solve gives each logic part's levels from NOMINAL model values: input current exactly 0,
 * the quiescent supply current I_CC not in the solve, ESP32 pads at their model voltage, gate
 * outputs on the characteristic interpolated between the guaranteed test points. The real part
 * may differ from each of these by an amount the manufacturers bound. This module re-checks every
 * conclusion the solve drew (supply row, each input level, each output current) against those
 * bounds, and refuses when one is not guaranteed — or when a quantity it depends on has NO bound.
 *
 * Bounded quantities ("perturbations"), each a current injection with a datasheet range:
 * - `icc`: a logic part's quiescent supply current, from its V_CC pin to its GND pin, 0 … I_CC
 *   max — ONLY with its inputs under the I_CC row's test condition (logic/lvc1g.ts `quiescentAt`;
 *   1G sheets §5.5 I_CC "V_I = 5.5V or GND, I_O = 0"; SN74LVC08A SCAS283W §5.7 "V_I = V_CC or
 *   GND, I_O = 0", 3.6 V). Elsewhere it has no bound (`range: null`). A LOADED output (I_O ≠ 0)
 *   adds its output current, which is in the solve: owner decision S22-F4, derived from the
 *   sheets' power rule (1G §8.2.1.1 "Power Considerations": the supply must source all output
 *   current plus the maximum static supply current I_CC). §8.2.1.1 is used only for that
 *   combination; it is NEVER a bound for inputs off the test voltages (owner decision S22-Q1).
 *   "At" a test voltage means within RAIL_V = 1 mV: an engineering assumption (S22-F3), not a
 *   datasheet figure.
 * - `ii`: each input's leakage, ±I_I, entering at the input pin and returning through the part's
 *   GND pin OR its V_CC pin (the sheets do not say which: both paths are alternatives of ONE
 *   current, the adverse one applied — Sprint 22 review F5/F6), where the I_I row's supply
 *   condition holds (1G §5.5: V_CC 0–5.5 V; 08A §5.7: V_CC = 3.6 V only). Applied over the whole
 *   0–5.5 V input range as the manufacturer's own pull-resistor design method does (1G §8.2.1.2:
 *   "leakage current into the device (as specified in the Electrical Characteristics) ... limits
 *   the resistor size"; 1G §7.3.3 / 08A §7.3.2 worst-case input resistance from the maximum input
 *   leakage) — owner confirmation S21-Q3.
 * - `ioff`: an UNPOWERED single gate's pins, ±I_off (1G §5.5, V_CC = 0).
 * - `pad`: an ESP32 output pad's level within its guarantee: HIGH in [V_OH min = 0.8 × VDD, VDD],
 *   LOW in [0, V_OL max = 0.1 × VDD] (ESP32 Series Datasheet v5.3, Table 5-3, as pinned in
 *   esp32Gpio.ts) — the pad replaced in a corner by an IDEAL SOURCE at either end (never a shift
 *   through the typical drive resistance; Sprint 22 review F2). Relied on only while the pad
 *   carries at most 100 µA (padLoad, owner decision S30-L1; Q7 before); two drivers on one node with
 *   nothing between them are refused (`parallel_outputs`).
 * - `padleak`: an ESP32 input pad's leakage, ±50 nA (Table 5-3 I_IH/I_IL), on top of the model's
 *   leakage conductance.
 * - PLAN-UNO Phase 2 slice 4: `pad`, `padleak`, the pad input thresholds and the light-load
 *   envelope are read from the session board's `PadBounds` (below; default the ESP32, whose
 *   figures are the ones named above). The Arduino Uno uses the ATmega328P's own (DS40002061B
 *   Table 30-1 at 5 V: V_OH ≥ 4.2 V, V_OL ≤ 0.9 V, V_IH 0.6 VCC, V_IL 0.3 VCC, I_IL/I_IH 1 µA).
 * - `ogap`: a gate output's voltage within its guarantee at the solved current: between the
 *   guaranteed bound of the next test point (logic/lvc1g.ts `outputGuaranteeAt`) and its own rail
 *   (Q5), the stage replaced in a corner by an ideal source at either end.
 *
 * Checks (margins that must stay ≥ 0 over every perturbation in its range):
 * - supply: V_CC stays inside the input row(s) it is in, and inside the output model's domain
 *   (exactly the tabulated supply, the PM-1 class, or the ranged row);
 * - inputs: HIGH stays ≥ V_IH(V_CC); LOW stays ≤ V_IL(V_CC) (the 0–5.5 V range is checked on the
 *   solved value, decision S21-D4);
 * - outputs: the current stays within the largest guaranteed point and never flows the wrong way;
 * - I_CC conditions: when a part's I_CC bound is relied on (its supply path has resistance, or a
 *   supply's current limit carries it), its inputs must stay at the I_CC test voltages and its
 *   supply in the I_CC row;
 * - supplies in CV stay below their current limit, counting every perturbation (Sprint 22, owner
 *   decision Q1, strict: an I_CC outside its test condition is unbounded, so such a limit is
 *   refused by name — after every other check has held).
 *
 * Method: the response to each perturbation is linear to first order (J⁻¹·b at the solution,
 * Circuit.sensitivity; an output band's response per volt of its source, read with every band
 * replaced by an ideal source at its operating value — Sprint 22 review F1); for each check the
 * ADVERSE end of every relevant range is chosen, that corner is SOLVED exactly, re-linearised and
 * re-chosen until stable (else `not_monotone`). Every check is one-sided. A supply's current limit
 * is checked first, with the supply held at its setpoint (the worst DEMANDED current). A corner
 * whose supplies are in another mode (constant voltage ↔ current limit) than at the operating point
 * is not one linear piece with it: refused (`supply_mode`), never assumed. A perturbation with NO
 * range that any check depends on (sensitivity above the numerical resolution) is refused by name.
 */
import type { LogicCard } from './lvc1g.js';
import {
  inputRowAt,
  outputGuaranteeAt,
  outputStageAt,
  DELTA_ICC_BAND_V,
  iccZones,
  quiescentAt,
  RAIL_V,
  TABULATED_VCC_TOLERANCE_V,
} from './lvc1g.js';
import { V_IH_V, V_IL_V } from '../esp32Gpio.js';
import { boardDef, type BoardId } from '@tbi-lab/domain';

/** What a logic part exposes for the bounds (from its settled state). */
export interface LogicBoundSpec {
  component: string;
  part: string;
  card: LogicCard;
  vccNode: string;
  gndNode: string;
  /** Settled supply V_CC − GND (V). */
  vcc: number;
  /** Powered and evaluated (levels below); false: unpowered with I_off (outputs off). */
  powered: boolean;
  inputs: readonly { pin: string; node: string; level: 'high' | 'low' }[];
  outputs: readonly {
    pin: string;
    node: string;
    /** The output stage's device key. */
    key: string;
    level: 'high' | 'low';
  }[];
  /** Unpowered (I_off) pins: every input and output. */
  offPins?: { pin: string; node: string }[];
}

export type PertKind = 'icc' | 'ii' | 'ioff' | 'pad' | 'padleak' | 'padpull' | 'ogap';

/** A gate output stage whose voltage is bounded by its datasheet guarantee (`ogap`). */
export interface StageRef {
  /** The PwlLoad device key of the stage (replaced in a corner solve). */
  key: string;
  level: 'high' | 'low';
  card: LogicCard;
  vcc: number;
  vccNode: string;
  gndNode: string;
  yNode: string;
  /** The stage's solved current at x0 (A, forward). */
  i0: number;
}

/**
 * One bounded (or unbounded) quantity. For current perturbations: `amps` out of `from` into `to`
 * within `range`. For `ogap` (a gate output's guaranteed band): `from`/`to` is the unit injection
 * that RAISES Y (used only to read the sign of the response at x0); the corner replaces the stage
 * by an ideal source at its guaranteed bound or at its rail (`stage`).
 */
export interface Perturbation {
  id: string;
  kind: PertKind;
  from: string;
  to: string;
  /** Datasheet range (A), or null: no bound exists (the refusal below then applies). */
  range: readonly [number, number] | null;
  /** `ogap` only: the stage, and the largest Y excursion it can make (V, for relevance). */
  stage?: StageRef;
  swingV?: number;
  /** The part / pin / pad it belongs to (for refusals and the explanation). */
  component?: string;
  pin?: string;
  gpio?: number;
  padLevel?: 'high' | 'low';
  /**
   * PLAN-UNO Phase 2 slice 4: the cause token family of a `pad` band (`mcu_voh` / `mcu_vol`) when
   * the pad is not the ESP32's; absent for the ESP32 (`esp32_voh` / `esp32_vol`, unchanged).
   */
  padCause?: 'mcu';
  /** `pad` (an output pad's level band): the pad replaced by an ideal source plus → minus at its
   *  guaranteed level (`bound`) or its rail (`rail`), volts. */
  band?: { key: string; plus: string; minus: string; bound: number; rail: number };
  /** Leakage alternatives of ONE current (an input's I_I through its GND or its V_CC pin): only
   *  one member of a group is applied at a corner (Sprint 22 review F6). */
  group?: string;
  /** For `null` ranges: the refusal when anything depends on it. */
  refusal?: { code: string; param?: string; detail: Record<string, unknown> };
}

export type CheckKind =
  'supply' | 'iccCondition' | 'iccLoad' | 'input' | 'output' | 'psu' | 'padInput' | 'padLoad';

export interface Check {
  id: string;
  kind: CheckKind;
  /** S29-A3 (review M2): the strict margin a leakage-tolerated check must meet without leakage. */
  leakageVerify?: (x: readonly number[]) => number;
  /** Volts or amperes: the numerical resolution below which a change is zero. */
  unit: 'V' | 'A';
  component: string;
  part?: string;
  pin?: string;
  /** Margin (≥ 0 = holds) at a solution vector. */
  margin(x: readonly number[]): number;
  /** The quantity reported as the worst value (V_I, V_CC, current), at a solution vector. */
  value(x: readonly number[]): number;
  /** Perturbations this check never considers. */
  excludes?(p: Perturbation): boolean;
  /** Extra detail for the refusal. */
  detail: Record<string, unknown>;
  /** The refusal code when this check fails (default by kind). */
  code?: string;
  /** Output checks: the device key of the check's own output stage. */
  ownStage?: string;
  /** A source held at every corner of this check (a supply at its setpoint, Sprint 22 F1). */
  forced?: { key: string; plus: string; minus: string; volts: number };
  /** Further components the refusal names (e.g. the supply whose limit needs the bound). */
  alsoNames?: string[];
}

/** Numerical resolution of a margin (a change below it is zero): 1 nV, 1 pA. */
export const EPS = { V: 1e-9, A: 1e-12 } as const;
/** Probe magnitude for an unbounded perturbation (A): only whether anything responds matters. */
export const PROBE_A = 1e-3;
/** Step for the finite difference of a margin along a sensitivity (A, or V for a source). */
const H = 1e-6;
/** Re-linearisation rounds at a corner before the worst case is declared not established. */
const MAX_ROUNDS = 4;
/** Bracket steps of a stage held at its guarantee (its current may move to the next point). */
const MAX_BRACKETS = 6;

/** Checks whose margin reads only node voltages (a solved corner's x is enough to evaluate). */
const NODE_ONLY: ReadonlySet<CheckKind> = new Set(['supply', 'iccCondition', 'input', 'padInput']);

/** A unit current injection between nodes, or a unit change of a corner source's voltage. */
export type Injection = { from: string; to: string } | { branch: string };

/** A corner: current injections plus stages replaced by ideal sources (`volts` = drop/rise). */
export interface CornerSpec {
  sinks: { from: string; to: string; amps: number }[];
  stages: { key: string; plus: string; minus: string; volts: number }[];
}

export interface CornerResult {
  x: readonly number[];
  /** dx per unit injection, linearised at this corner (null: singular). */
  sensitivity(injections: readonly Injection[]): number[][] | null;
  /** The current OUT of a replaced stage's Y pin while HIGH / INTO it while LOW (A). */
  stageCurrent(key: string): number;
  /** Re-prepare the main circuit (call after every evaluation at this corner). */
  release(): void;
  /** The supplies' modes at this corner (device key → 'CV' | 'CC'). */
  modes?: ReadonlyMap<string, string>;
}

export interface BoundsSolver {
  x0: readonly number[];
  /** The supplies' modes at x0 (device key → 'CV' | 'CC'). */
  x0Modes?: ReadonlyMap<string, string>;
  /** The electrical node a circuit node belongs to (nodes joined by closed switches are one). */
  nodeRoot?: (node: string) => string;
  /** Node name → index in x (ground has no entry). */
  nodeIndex: ReadonlyMap<string, number>;
  /** dx per unit injection (linearised at x0), or null when the matrix is singular. */
  sensitivity(injections: readonly Injection[]): number[][] | null;
  /** The exact operating point of a corner, or null if it cannot be solved and verified. */
  corner(spec: CornerSpec): CornerResult | null;
}

export interface BoundFailure {
  code: string;
  components: string[];
  param?: string;
  detail: Record<string, unknown>;
}

const add = (x: readonly number[], d: readonly number[], k: number) =>
  x.map((v, i) => v + d[i]! * k);

/** The causes a set of perturbations stands for (language-neutral tokens). */
function causesOf(perts: readonly Perturbation[]): { causes: string[]; pads: number[] } {
  const causes = new Set<string>();
  const pads = new Set<number>();
  for (const p of perts) {
    if (p.kind === 'icc') causes.add('supply_current');
    else if (p.kind === 'ii' || p.kind === 'ioff' || p.kind === 'padleak') causes.add('leakage');
    else if (p.kind === 'ogap') causes.add('output_guarantee');
    else if (p.kind === 'pad')
      causes.add(`${p.padCause ?? 'esp32'}_${p.padLevel === 'high' ? 'voh' : 'vol'}`);
    if ((p.kind === 'pad' || p.kind === 'padleak') && p.gpio !== undefined) pads.add(p.gpio);
  }
  return { causes: [...causes].sort(), pads: [...pads].sort((a, b) => a - b) };
}

const notEstablished = (reason: string, c?: Check): BoundFailure => ({
  code: 'logic_bound_not_established',
  components: c ? [c.component] : [],
  ...(c?.pin ? { param: c.pin } : {}),
  detail: { reason, ...(c?.part ? { part: c.part } : {}) },
});

/** A chosen corner: per bounded perturbation index, an amps value or a stage mode. */
type Choice = Map<number, number | 'bound' | 'rail'>;
const keyOf = (c: Choice) => JSON.stringify([...c].sort((a, b) => a[0] - b[0]));

/** Output-band perturbations: a gate output (`ogap`) or an ESP32 output pad (`pad`). */
const isBand = (p: Perturbation) => p.kind === 'ogap' || (p.kind === 'pad' && !!p.band);
const bandLevel = (p: Perturbation) => (p.kind === 'ogap' ? p.stage!.level : p.padLevel!);
const bandKey = (p: Perturbation) => (p.kind === 'ogap' ? p.stage!.key : p.band!.key);
/** The node a band moves (Y, or the pad's node). */
const bandNode = (p: Perturbation) => (p.kind === 'ogap' ? p.stage!.yNode : p.band!.plus);
/** d(node voltage) / d(source volts) of a band replaced by its source: HIGH stage −1 (the source
 *  is the drop V_CC − Y), LOW stage +1 (Y − GND), pad +1 (the pad's own voltage). */
const bandSign = (p: Perturbation) => (p.kind === 'ogap' && p.stage!.level === 'high' ? -1 : 1);

/**
 * Evaluate the checks under the perturbations. Returns the first failure (in check order, after
 * any unbounded perturbation something depends on), or null when every conclusion is guaranteed.
 * `extraChecks(relied, limitOnly)` adds checks once it is known which perturbations are relied on
 * (`limitOnly`: relied on only by a supply's current limit → that supply's id).
 */
export function evaluateBounds(
  solver: BoundsSolver,
  perts: readonly Perturbation[],
  baseChecks: readonly Check[],
  extraChecks: (relied: ReadonlySet<string>, limitOnly: ReadonlyMap<string, string>) => Check[],
): BoundFailure | null {
  if (!perts.length || !baseChecks.length) return null;
  const inj = perts.map((p) => ({ from: p.from, to: p.to }));
  const dx0 = solver.sensitivity(inj);
  const allParts = () => [...new Set(perts.map((p) => p.component!).filter(Boolean))];
  if (!dx0) return { ...notEstablished('singular'), components: allParts() };
  const x0 = solver.x0;
  const vAt = (x: readonly number[], n: string) => {
    const k = solver.nodeIndex.get(n);
    return k === undefined ? 0 : (x[k] ?? 0);
  };

  // Sprint 22 review F1: the response of a check to an output band is read PER VOLT OF THE
  // BAND'S SOURCE, with every band replaced by an ideal source at its x0 value (the same operating
  // point). A unit current injection at Y divided by Y's own response vanishes when Y is pinned
  // (a supply in current limit feeding the stage): the band's effect was then never explored.
  const bandIdx = perts.flatMap((p, j) => (isBand(p) ? [j] : []));
  const sourceAt = (p: Perturbation, x: readonly number[]) => {
    if (p.kind === 'pad')
      return {
        key: p.band!.key,
        plus: p.band!.plus,
        minus: p.band!.minus,
        volts: vAt(x, p.band!.plus) - vAt(x, p.band!.minus),
      };
    const st = p.stage!;
    return st.level === 'high'
      ? {
          key: st.key,
          plus: st.vccNode,
          minus: st.yNode,
          volts: vAt(x, st.vccNode) - vAt(x, st.yNode),
        }
      : {
          key: st.key,
          plus: st.yNode,
          minus: st.gndNode,
          volts: vAt(x, st.yNode) - vAt(x, st.gndNode),
        };
  };
  const parallelRefusal = (keys: readonly string[], c?: Check): BoundFailure => {
    const named = keys.map((k) => {
      const q = perts.find((p) => isBand(p) && bandKey(p) === k)!;
      return q.kind === 'pad' ? q.component! : q.component!;
    });
    const pads = keys.flatMap((k) => {
      const q = perts.find((p) => isBand(p) && bandKey(p) === k)!;
      return q.kind === 'pad' && q.gpio !== undefined ? [q.gpio] : [];
    });
    return {
      code: 'logic_bound_not_established',
      components: [...new Set(named)],
      detail: {
        reason: 'parallel_outputs',
        ...(c?.part ? { part: c.part } : {}),
        ...(pads.length ? { pads } : {}),
      },
    };
  };
  const sensOf = new Map<string, number[]>();
  const sensFor = (cs: readonly Check[]): BoundFailure | null => {
    for (const c of cs) {
      const m0 = c.margin(x0);
      sensOf.set(
        c.id,
        perts.map((p, j) => {
          if (isBand(p) || c.excludes?.(p)) return 0;
          // S29: two-sided. At a kink — an output stage at zero current, forward-only (pwl.ts) —
          // one side of the step sees the open reverse segment and no response; the side with the
          // larger response (and its sign) is the one a corner must be able to choose.
          const up = (c.margin(add(x0, dx0[j]!, H)) - m0) / H;
          const down = (m0 - c.margin(add(x0, dx0[j]!, -H))) / H;
          return Math.abs(down) > Math.abs(up) ? down : up;
        }),
      );
    }
    if (!bandIdx.length || !cs.length) return null;
    // Two drivers (gate outputs, ESP32 output pads) on one node, nothing between them: how they
    // share the current is characterized by no datasheet (Sprint 22 review F2/F7).
    const byNode = new Map<string, number>();
    for (const j of bandIdx) {
      // One electrical node: the same node, or nodes joined by a closed switch (a 0 V branch).
      const n = solver.nodeRoot?.(bandNode(perts[j]!)) ?? bandNode(perts[j]!);
      const k = byNode.get(n);
      if (k !== undefined) return parallelRefusal([bandKey(perts[k]!), bandKey(perts[j]!)]);
      byNode.set(n, j);
    }
    const corner = solver.corner({
      sinks: [],
      stages: bandIdx.map((j) => sourceAt(perts[j]!, x0)),
    });
    if (!corner)
      return {
        ...notEstablished('corner_unsolved'),
        components: [...new Set(bandIdx.map((j) => perts[j]!.component!).filter(Boolean))],
      };
    try {
      const d = corner.sensitivity(bandIdx.map((j) => ({ branch: bandKey(perts[j]!) })));
      if (!d) return { ...notEstablished('singular'), components: allParts() };
      for (const c of cs) {
        const m = c.margin(corner.x);
        const row = sensOf.get(c.id)!;
        bandIdx.forEach((j, k) => {
          if (c.excludes?.(perts[j]!)) return;
          row[j] = (bandSign(perts[j]!) * (c.margin(add(corner.x, d[k]!, H)) - m)) / H;
        });
      }
    } finally {
      corner.release();
    }
    return null;
  };
  // For a band NOT replaced at a corner: its response per volt of its node (injection / gain).
  const nodeGain = (p: Perturbation, dx: readonly number[]) => vAt(dx, bandNode(p));
  const scale = (p: Perturbation) =>
    isBand(p)
      ? (p.swingV ?? 0)
      : p.range
        ? Math.max(Math.abs(p.range[0]), Math.abs(p.range[1]))
        : PROBE_A;
  // Sprint 22 Q1 (owner decision, strict): every check counts every perturbation it responds to,
  // the supply's current-limit check included. An I_CC outside its datasheet test condition is
  // unbounded, so a current limit that the gate's own supply current flows through is refused by
  // name (never left out; off its test condition never bounded by ΔI_CC or by §8.2.1.1).
  const isRelevant = (c: Check, p: Perturbation, s: number) => Math.abs(s) * scale(p) > EPS[c.unit];

  let checks = [...baseChecks];
  const f0 = sensFor(checks);
  if (f0) return f0;
  // Relied-on perturbations (any check depends on them; Q1 strict: the supply's current-limit
  // check too, so an I_CC bound it relies on brings its own test conditions as checks).
  const relied = new Set<string>();
  const reliedElsewhere = new Set<string>();
  const reliedByLimit = new Map<string, string>();
  for (const c of checks)
    perts.forEach((p, j) => {
      if ((p.range || isBand(p)) && isRelevant(c, p, sensOf.get(c.id)![j]!)) {
        relied.add(p.id);
        if (c.kind !== 'psu') reliedElsewhere.add(p.id);
        else if (!reliedByLimit.has(p.id)) reliedByLimit.set(p.id, c.component);
      }
    });
  // Relied on by a supply's current limit only (its refusal names that limit).
  const limitOnly = new Map([...reliedByLimit].filter(([id]) => !reliedElsewhere.has(id)));
  const extra = extraChecks(relied, limitOnly);
  const f1 = sensFor(extra);
  if (f1) return f1;
  checks = [...checks, ...extra];

  // 1. An unbounded quantity that a conclusion depends on: refused by name (first in order).
  // Q1: an unbounded I_CC that only a supply's current limit depends on is refused AFTER every
  // other check (step 2) has held: a level that is itself not guaranteed is the more specific
  // reason, and is reported first. Those limit checks are not evaluated (their corner would
  // leave the unbounded current out).
  let deferred: BoundFailure | null = null;
  const deferredChecks = new Set<string>();
  for (const [j, p] of perts.entries()) {
    if (p.range || isBand(p)) continue;
    const dependent = checks.filter((c) => isRelevant(c, p, sensOf.get(c.id)![j]!));
    if (!dependent.length) continue;
    // Q1: when only a supply's current limit depends on it, the refusal says so (that supply is
    // named too): the levels themselves would be guaranteed, the supply current is not.
    const limitCheck =
      (p.kind === 'icc' || p.kind === 'ii') && dependent.every((c) => c.kind === 'psu')
        ? dependent[0]!
        : null;
    const refusal: BoundFailure = {
      code: p.refusal!.code,
      components: [
        ...(p.component ? [p.component] : []),
        ...(limitCheck ? [limitCheck.component] : []),
      ],
      ...(p.refusal!.param ? { param: p.refusal!.param } : {}),
      detail: {
        ...p.refusal!.detail,
        ...(limitCheck ? { check: 'limit', psu: limitCheck.component } : {}),
      },
    };
    if (!limitCheck) return refusal;
    deferred ??= refusal;
    for (const c of dependent) deferredChecks.add(c.id);
  }

  // 2. Each check at its adverse corner (exact solve, re-linearised until the corner is stable).
  const choose = (c: Check, s: readonly number[], prev?: Choice): Choice => {
    const out: Choice = new Map();
    const weight = new Map<number, number>();
    perts.forEach((p, j) => {
      if (!(p.range || isBand(p))) return;
      if (!isRelevant(c, p, s[j]!)) {
        // No (numerically) resolvable response here — e.g. a leakage current into a node the
        // corner holds with a source: a side chosen before stays chosen (its sign cannot be
        // re-read here, and flipping it on a zero would be arbitrary — it pushed a LOW stage's
        // current backwards before this fix).
        if (prev?.has(j)) out.set(j, prev.get(j)!);
        return;
      }
      weight.set(j, Math.abs(s[j]!) * scale(p));
      // Final review B1: `s` is dMargin / dV(band node rising). The adverse side lowers the node
      // when s > 0. A HIGH band lowers it toward its guaranteed minimum ('bound') and raises it
      // to its rail; a LOW band raises it toward its guaranteed maximum ('bound') and lowers it to
      // its rail.
      if (isBand(p)) {
        const lower = s[j]! > 0;
        out.set(j, lower === (bandLevel(p) === 'high') ? 'bound' : 'rail');
      } else out.set(j, s[j]! > 0 ? p.range![0] : p.range![1]);
    });
    // Sprint 22 review F6: ONE leakage current per input, whichever pin it returns through (its
    // GND or its V_CC pin): of a group, only the member with the larger effect is applied.
    const best = new Map<string, number>();
    perts.forEach((p, j) => {
      if (!p.group || !weight.has(j)) return;
      const b = best.get(p.group);
      if (b === undefined || weight.get(j)! > weight.get(b)!) best.set(p.group, j);
    });
    perts.forEach((p, j) => {
      if (!p.group || !out.has(j)) return;
      const b = best.get(p.group);
      if (
        b !== undefined ? b !== j : perts.some((q, k) => k < j && q.group === p.group && out.has(k))
      )
        out.delete(j);
    });
    return out;
  };
  const failure = (
    c: Check,
    worst: number,
    adverse: Perturbation[],
    extraDetail: Record<string, unknown> = {},
  ): BoundFailure => {
    const { causes, pads } = causesOf(adverse);
    const code =
      c.code ??
      (c.kind === 'input'
        ? 'logic_input_not_guaranteed'
        : c.kind === 'output'
          ? 'logic_output_uncharacterized'
          : c.kind === 'iccCondition'
            ? 'logic_supply_current_uncharacterized'
            : 'logic_supply_not_guaranteed');
    return {
      code,
      components: [c.component, ...(c.alsoNames ?? [])],
      ...(c.pin ? { param: c.pin } : {}),
      detail: {
        ...(c.part ? { part: c.part } : {}),
        ...c.detail,
        ...(c.kind === 'output' || c.kind === 'padLoad'
          ? { value: worst }
          : c.kind === 'psu'
            ? { value: worst, worst }
            : { worst }),
        causes,
        ...(pads.length ? { pads } : {}),
        ...extraDetail,
      },
    };
  };
  const modeChange = (modes: ReadonlyMap<string, string> | undefined, forced?: string) => {
    if (!modes || !solver.x0Modes) return null;
    for (const [k, m] of solver.x0Modes)
      if (k !== forced && modes.has(k) && modes.get(k) !== m) return k;
    return null;
  };

  const cache = new Map<
    string,
    {
      x: readonly number[];
      dxc: number[][];
      stageOf: Map<number, number>;
      deviceMargins: { m: number; at: number[]; atDown: number[]; v: number } | null;
      modes?: ReadonlyMap<string, string>;
    }
  >();
  // Sprint 22 review F1: the supplies' current limits first. Each is checked with its supply held
  // at its setpoint (constant voltage), so the worst DEMANDED current is what is compared with the
  // limit (and reported). Once they hold, no corner can take a supply into its current limit.
  // The no-sinking checks last (review 3): a corner with a supply absorbing current changes no
  // supply mode (the solve keeps it in constant voltage), so the level checks may come first and
  // a level that is not guaranteed is reported as such.
  const isSink = (c: Check) => c.kind === 'psu' && c.pin === 'sink';
  const ordered = [
    ...checks.filter((c) => c.kind === 'psu' && !isSink(c)),
    ...checks.filter((c) => c.kind !== 'psu'),
    ...checks.filter(isSink),
  ];
  for (const c of ordered) {
    if (deferredChecks.has(c.id)) continue;
    // A deferred Q1 refusal (an unbounded I_CC a limit needs) precedes the no-sinking checks.
    if (isSink(c) && deferred) return deferred;
    const s0 = sensOf.get(c.id)!;
    let choice = choose(c, s0);
    // Sprint 22 (Q5): an output's OWN band in its current check. A unit injection at Y measures
    // the network, not the stage: it lowers the stage's own current. The stronger side of the
    // stage itself (less drop: Y toward its rail) is the adverse one; the corner's
    // re-linearisation (through the replaced stage's source value) confirms or corrects it.
    if (c.ownStage !== undefined) {
      const j = perts.findIndex((p) => p.kind === 'ogap' && p.stage?.key === c.ownStage);
      if (j >= 0) choice.set(j, 'rail');
    }
    const m0 = c.margin(x0);
    // Verification B1: a conclusion that does not hold at the operating point itself (e.g. an
    // ESP32 input reading a gate output at an UNDEFINED level, a pad carrying more than leakage)
    // is refused whether or not any perturbation moves it — never skipped (every check kind).
    if (!(m0 >= 0)) return failure(c, c.value(x0), []);
    if (!choice.size && !c.forced) continue;
    const adverseOf = (ch: Choice) => [...ch.keys()].map((j) => perts[j]!);
    // No linear shortcut in either direction: every check with a relevant perturbation is solved
    // at its corner, so the refusal reports the exact worst value (N3; Sprint 22).

    let accepted = false;
    const visited = new Map<string, number>();
    let lastX: readonly number[] = x0;
    // Sprint 22 review 3: a failing corner is followed to the stable (worst) corner; the most
    // adverse failure seen is reported (never the first one met on the way).
    let worstFail: { m: number; f: BoundFailure } | null = null;
    // Item 15: a check that reads only node voltages reuses a corner another check already
    // solved with the same choice (its x and its re-linearisation are plain numbers).
    const nodeOnly = NODE_ONLY.has(c.kind);
    for (let round = 0; round < MAX_ROUNDS && !accepted; round++) {
      const key = keyOf(choice);
      let solved = nodeOnly ? cache.get(key) : undefined;
      if (!solved) {
        const r = solveCorner(solver, perts, choice, c.forced);
        if (r.kind === 'unsolved') return notEstablished('corner_unsolved', c);
        if (r.kind === 'parallel') return parallelRefusal(r.keys, c);
        if (r.kind === 'beyond') {
          // The driving output itself would leave its guarantee at this corner (past its largest
          // test point, or a current the wrong way — e.g. another driver tied onto it): that
          // output is the root cause, refused by name with the current it would carry.
          const st = perts.find((p) => p.stage?.key === r.output)!;
          const { causes, pads } = causesOf(adverseOf(choice));
          return {
            code: 'logic_output_uncharacterized',
            components: [st.component!],
            param: st.pin!,
            detail: {
              part: st.stage!.card.partNumber,
              vcc: st.stage!.vcc,
              value: Math.abs(r.current),
              limit: outputStageAt(st.stage!.card, st.stage!.vcc).validA,
              ...(r.current < 0 ? { reverse: true } : {}),
              causes,
              ...(pads.length ? { pads } : {}),
            },
          };
        }
        const { corner, stageOf } = r;
        try {
          // Item 8: re-linearise at the corner; every chosen side must still be adverse, and no
          // perturbation idle at x0 may have become active.
          const injections: Injection[] = perts.map((p, j) =>
            stageOf.has(j) ? { branch: bandKey(p) } : { from: p.from, to: p.to },
          );
          const dxc = corner.sensitivity(injections);
          if (!dxc) return notEstablished('singular', c);
          // A device-reading check is evaluated here, while the corner's devices are prepared.
          const deviceMargins = nodeOnly
            ? null
            : {
                m: c.margin(corner.x),
                at: dxc.map((d) => c.margin(add(corner.x, d, H))),
                // S29: two-sided at the corner too (a kink, e.g. an off transistor or a stage at
                // zero current, gives one side no response and flips the chosen side otherwise).
                atDown: dxc.map((d) => c.margin(add(corner.x, d, -H))),
                v: c.value(corner.x),
              };
          solved = { x: [...corner.x], dxc, stageOf, deviceMargins, modes: corner.modes };
          if (nodeOnly) cache.set(key, solved);
        } finally {
          corner.release();
        }
      }
      const { x, dxc, stageOf, deviceMargins, modes } = solved;
      lastX = x;
      const m = deviceMargins ? deviceMargins.m : c.margin(x);
      if (!(m >= 0)) {
        if (!worstFail || m < worstFail.m)
          worstFail = {
            m,
            f: failure(c, deviceMargins ? deviceMargins.v : c.value(x), adverseOf(choice)),
          };
      }
      // Sprint 22 review F1: the corner's supplies in another mode (constant voltage ↔ current
      // limit) than at the operating point: the response is not one linear piece across that
      // change, so the worst case is not established — refused by name, never assumed.
      const flipped = worstFail ? null : modeChange(modes, c.forced?.key);
      // A refusal already due (an unbounded current a limit needs) is the more specific one.
      if (flipped && deferred) return deferred;
      if (flipped) {
        const { causes, pads } = causesOf(adverseOf(choice));
        return {
          code: 'logic_bound_not_established',
          components: [c.component, flipped],
          detail: {
            reason: 'supply_mode',
            psu: flipped,
            ...(c.part ? { part: c.part } : {}),
            causes,
            ...(pads.length ? { pads } : {}),
          },
        };
      }
      const sc = perts.map((p, j) => {
        if (c.excludes?.(p)) return 0;
        const up = ((deviceMargins ? deviceMargins.at[j]! : c.margin(add(x, dxc[j]!, H))) - m) / H;
        const down =
          (m - (deviceMargins ? deviceMargins.atDown[j]! : c.margin(add(x, dxc[j]!, -H)))) / H;
        const d = Math.abs(down) > Math.abs(up) ? down : up;
        if (!isBand(p)) return d;
        const sign = stageOf.get(j);
        // A replaced band: dm per volt of its source, as a rise of its node.
        if (sign !== undefined) return sign * d;
        const g = nodeGain(p, dxc[j]!);
        return g > 0 ? d / g : 0;
      });
      const next = choose(c, sc, choice);
      if (c.ownStage !== undefined) {
        const j = perts.findIndex((p) => p.kind === 'ogap' && p.stage?.key === c.ownStage);
        if (j >= 0 && !next.has(j)) next.set(j, choice.get(j) ?? 'rail');
      }
      if (keyOf(next) === keyOf(choice)) accepted = true;
      else {
        // S29: a cycle between corners whose margins all hold and differ by less than the bounds'
        // numerical resolution (e.g. a LOW output's band end against its rail, into an off
        // transistor: femtoamperes) is that resolution, not a non-monotone worst case: the worst
        // margin seen stands. Any other cycle stays not established.
        visited.set(keyOf(choice), m);
        const back = visited.get(keyOf(next));
        if (back !== undefined) {
          const ms = [...visited.values()];
          const spread = Math.max(...ms) - Math.min(...ms);
          if (Math.min(...ms) >= 0 && spread <= 10 * EPS[c.unit]) accepted = true;
          else choice = next;
        } else choice = next;
      }
    }
    if (worstFail) return worstFail.f;
    if (!accepted) return notEstablished('not_monotone', c);
    // Review M2 (S29-A3): a supply that sinks at its worst corner within the leakage budget is
    // accepted only if, without the leakage currents, that corner makes it sink nothing.
    if (c.leakageVerify && !(c.leakageVerify(lastX) >= 0)) {
      const r = solveCorner(solver, perts, withoutLeakage(perts, choice), c.forced);
      if (r.kind !== 'ok') return notEstablished('corner_unsolved', c);
      const held = c.leakageVerify(r.corner.x) >= 0;
      const v = c.value(r.corner.x);
      r.corner.release();
      if (!held) return failure(c, v, adverseOf(choice), { cause: 'not_leakage' });
    }
  }
  return deferred;
}

type CornerOutcome =
  | { kind: 'ok'; corner: CornerResult; stageOf: Map<number, number> }
  | { kind: 'unsolved' }
  | { kind: 'parallel'; keys: string[] }
  | { kind: 'beyond'; output: string; current: number };

/**
 * Solve one corner. A stage at its guarantee starts at the bound of its NOMINAL current's test
 * point; when the corner current passes that point the next point's bound applies (item 7), and
 * beyond the largest guaranteed point there is no bound at all. An ESP32 pad at its band is an
 * ideal source at its guaranteed level or its rail (Sprint 22 review F2: never a typical drive
 * resistance). `forced`: a source held for this check (a supply at its setpoint).
 */
/**
 * Owner decision S29-A3 (leakage-level tolerance): the largest current that datasheet leakages
 * alone can make flow anywhere in the circuit — the sum, over every leakage current (an input's
 * I_I counted once whichever pin it returns through, I_off, ESP32 pad I_IH/I_IL), of its
 * magnitude. A gate output (held at its rail, S22-Q5) or a CV bench supply whose reverse current at
 * a corner is no larger than this is evaluated at that corner, not refused; anything larger (two
 * drivers fighting, a load back-feeding a supply) stays refused. An engineering assumption, not a
 * datasheet figure.
 */
export function leakageBudget(perts: readonly Perturbation[]): number {
  const seen = new Set<string>();
  let sum = 0;
  for (const p of perts) {
    if (!(p.kind === 'ii' || p.kind === 'ioff' || p.kind === 'padleak') || !p.range) continue;
    const key = p.group ?? p.id;
    if (seen.has(key)) continue;
    seen.add(key);
    sum += Math.max(Math.abs(p.range[0]), Math.abs(p.range[1]));
  }
  return sum;
}

/** The datasheet leakage currents (S29-A3: the only currents the reverse tolerance covers). */
const isLeakage = (p: Perturbation) => p.kind === 'ii' || p.kind === 'ioff' || p.kind === 'padleak';

/** The same corner with every leakage current removed (review M2: is a reverse leakage-driven?). */
const withoutLeakage = (perts: readonly Perturbation[], choice: Choice): Choice =>
  new Map([...choice].filter(([j]) => !isLeakage(perts[j]!)));

/**
 * `tolerate`: S29-A3 for output stages. 'verify' (default) tolerates a leakage-level reverse
 * current only after checking that the SAME corner without the leakage currents drives no stage
 * backwards (review M2: a small reverse current from another cause — fighting drivers, a back-fed
 * load, a quiescent current — is never tolerated); 'none' tolerates nothing (that check);
 * 'trusted' tolerates without re-checking (the verified re-solve).
 */
function solveCorner(
  solver: BoundsSolver,
  perts: readonly Perturbation[],
  choice: Choice,
  forced?: CornerSpec['stages'][number],
  tolerate: 'verify' | 'none' | 'trusted' = 'verify',
): CornerOutcome {
  const sinks: CornerSpec['sinks'] = [];
  const stages = new Map<
    number,
    { st: StageRef; mode: 'bound' | 'rail'; atA: number; volts: number }
  >();
  const padSources: CornerSpec['stages'] = [];
  const budget = leakageBudget(perts);
  const stageOf = new Map<number, number>();
  const outNode = new Map<string, string>();
  const parallel: string[] = [];
  const claim = (raw: string, key: string) => {
    const node = solver.nodeRoot?.(raw) ?? raw;
    const other = outNode.get(node);
    if (other !== undefined && parallel.length === 0) parallel.push(other, key);
    outNode.set(node, key);
  };
  for (const [j, v] of choice) {
    const p = perts[j]!;
    if (p.kind === 'ogap') {
      const st = p.stage!;
      claim(st.yNode, st.key);
      stageOf.set(j, bandSign(p));
      if (v === 'rail') stages.set(j, { st, mode: 'rail', atA: Infinity, volts: 0 });
      else {
        // A nominal current at (numerical) zero or the wrong way starts from the first test point:
        // the corner itself then shows the real current (Sprint 22 review 3: a wrong-way refusal
        // reports that current, never a picoampere of numerical noise).
        const g = outputGuaranteeAt(st.card, st.vcc, st.level, Math.max(st.i0, 0));
        if (!g) return { kind: 'beyond', output: st.key, current: st.i0 };
        stages.set(j, {
          st,
          mode: 'bound',
          atA: g.atA,
          volts: st.level === 'high' ? st.vcc - g.volts : g.volts,
        });
      }
    } else if (isBand(p)) {
      const b = p.band!;
      claim(b.plus, b.key);
      stageOf.set(j, 1);
      padSources.push({
        key: b.key,
        plus: b.plus,
        minus: b.minus,
        volts: v === 'bound' ? b.bound : b.rail,
      });
    } else if (v !== 0) sinks.push({ from: p.from, to: p.to, amps: v as number });
  }
  if (parallel.length) return { kind: 'parallel', keys: parallel };
  for (let step = 0; step < MAX_BRACKETS; step++) {
    const spec: CornerSpec = {
      sinks,
      stages: [
        ...[...stages.values()].map(({ st, volts }) =>
          st.level === 'high'
            ? { key: st.key, plus: st.vccNode, minus: st.yNode, volts }
            : { key: st.key, plus: st.yNode, minus: st.gndNode, volts },
        ),
        ...padSources,
        ...(forced ? [forced] : []),
      ],
    };
    const corner = solver.corner(spec);
    if (!corner) return { kind: 'unsolved' };
    let moved = false;
    for (const s of stages.values()) {
      const i = corner.stageCurrent(s.st.key);
      if (i < -1e-12) {
        // Current the wrong way. Held at its guaranteed bound, the stage would have to push
        // current backwards: it does not sit there — with no forward current it has no drop (the
        // approved characteristic passes through the origin, EF-D4 A), so it falls back to its
        // own rail. Wrong way even there: something forces Y past the rail (another driver, a
        // higher supply) — no characteristic covers that: refused naming this output.
        if (s.volts !== 0) {
          s.volts = 0;
          moved = true;
          continue;
        }
        // S29-A3: a leakage-level reverse current leaves the output at its rail (evaluated) —
        // once it is shown to be leakage-driven (review M2).
        if (tolerate !== 'none' && -i <= budget + 1e-12) {
          if (tolerate === 'trusted') continue;
          corner.release();
          const strict = solveCorner(solver, perts, withoutLeakage(perts, choice), forced, 'none');
          if (strict.kind === 'ok') strict.corner.release();
          else if (strict.kind === 'beyond')
            return { kind: 'beyond', output: s.st.key, current: i };
          else return strict;
          return solveCorner(solver, perts, choice, forced, 'trusted');
        }
        corner.release();
        return { kind: 'beyond', output: s.st.key, current: i };
      }
      if (s.mode !== 'bound' || s.volts === 0) continue;
      if (i > s.atA + 1e-15) {
        const g = outputGuaranteeAt(s.st.card, s.st.vcc, s.st.level, i);
        if (!g) {
          corner.release();
          return { kind: 'beyond', output: s.st.key, current: i };
        }
        s.atA = g.atA;
        s.volts = s.st.level === 'high' ? s.st.vcc - g.volts : g.volts;
        moved = true;
      }
    }
    if (!moved) return { kind: 'ok', corner, stageOf };
    corner.release();
  }
  return { kind: 'unsolved' };
}

// ---- Building the perturbations and checks from the settled parts --------------------------

/**
 * ESP32 Series Datasheet v5.3, Table 5-3 "DC Characteristics (3.3 V, 25 °C)": V_OL max 0.1 × VDD
 * (esp32Gpio.ts header). V_OH min 0.8 × VDD is `V_OH_CHAR_V`.
 */
export const ESP32_V_OL_MAX_V = boardDef('board.esp32_devkitc_wroom32').logic.volV;
/** Table 5-3 I_IH / I_IL max 50 nA (esp32Gpio.ts header). */
export const ESP32_INPUT_LEAKAGE_A = 50e-9;
/**
 * Owner decision S30-L1 (light-load pad envelope, an engineering assumption, not a datasheet
 * figure): Table 5-3 V_OH min 0.8 × VDD / V_OL max 0.1 × VDD (stated with no test current) are
 * relied on while the pad carries at most 100 µA — the JEDEC LVCMOS / TI "CMOS load" test current
 * (TI's own light-load V_OH row is at I_OH = −100 µA), 1/400 of the TYPICAL 40 mA drive and 1/290
 * of the multi-pin ~29 mA (Table 5-3 notes 2–3). Above it the level is not guaranteed (refused by
 * name, logic_mcu_output_uncharacterized). Replaces the Sprint 22 leakage-level rule (Q7).
 */
export const ESP32_PAD_LIGHT_LOAD_A = 100e-6;

export interface BoundsAccess {
  v(x: readonly number[], node: string): number;
  /** A part element's device current at x (PwlLoad: forward current a → b). */
  device(x: readonly number[], key: string): number;
  /** An ESP32 pad's current at x (its device convention; the magnitude is what is used). */
  pad(x: readonly number[], gpio: number): number;
  /** A bench supply's delivered current at x (A, positive out of its + terminal). */
  supply(x: readonly number[], key: string): number;
}

/** ESP32 Table 5-3 input thresholds as the approved pad model pins them (esp32Gpio.ts). */
export const ESP32_V_IH_V = V_IH_V;
export const ESP32_V_IL_V = V_IL_V;

/**
 * PLAN-UNO Phase 2 slice 4: the facts of an MCU pad the guarantee bounds use, per board. Every
 * figure is the board's datasheet value from its BoardDef (packages/domain boards/boardDef.ts):
 * - `vihV` / `vilV`: the guaranteed input thresholds (`padInput` checks);
 * - `vohMinV` / `volMaxV`: the output level bands HIGH [V_OH min, VDD], LOW [0, V_OL max] (`pad`);
 * - `inputLeakageA`: ±I_IH / I_IL (`padleak`, and an output pad's own leakage in `padLoad`);
 * - `lightLoadA`: the S30-L1 envelope the band is relied on up to — an ENGINEERING ASSUMPTION
 *   (owner decision S30-L1 for the ESP32, whose V_OH / V_OL carry no test current), applied to
 *   every board. The ATmega328P states its V_OH 4.2 V / V_OL 0.9 V AT 20 mA (DS40002061B Table
 *   30-1, notes 3-4): relying on that band only up to 100 µA is the conservative reading (a
 *   lighter load than the test point; the same reading of a driver as lvc1g.ts
 *   `outputGuaranteeAt`). Widening it to the 20 mA test condition is a decision, not made here.
 * - `causePrefix`: the language-neutral cause token family of the band (`esp32_voh` for the
 *   ESP32, unchanged; `mcu_voh` for any other board, so no ESP32 figure is named for it).
 * For the ESP32 every value is the very double bounds.ts used before (tests/uno-bounds.test.ts
 * checks them with Object.is; the ESP32 golden suite proves the results bit-identical).
 */
export interface PadBounds {
  board: BoardId;
  vddV: number;
  vihV: number;
  vilV: number;
  vohMinV: number;
  volMaxV: number;
  inputLeakageA: number;
  lightLoadA: number;
  causePrefix: 'esp32' | 'mcu';
}

const ESP32_BOARD: BoardId = 'board.esp32_devkitc_wroom32';

/** The pad bounds of a registered board, from its BoardDef. */
export function padBoundsFor(id: BoardId): PadBounds {
  const def = boardDef(id);
  return {
    board: id,
    vddV: def.vddV,
    vihV: def.logic.vihV,
    vilV: def.logic.vilV,
    vohMinV: def.logic.vohV,
    volMaxV: def.logic.volV,
    inputLeakageA: def.inputLeakageA,
    lightLoadA: ESP32_PAD_LIGHT_LOAD_A,
    causePrefix: id === ESP32_BOARD ? 'esp32' : 'mcu',
  };
}

/** The classic ESP32's pad bounds (the default of `buildBounds`). */
export const ESP32_PAD_BOUNDS: PadBounds = padBoundsFor(ESP32_BOARD);

export function buildBounds(
  specs: readonly LogicBoundSpec[],
  pads: readonly {
    gpio: number;
    node: string;
    mode: string;
    /** The part terminal the pad is attached to (for the refusal). */
    component: string;
    /** A logic output reaches the pad's net (through wires, switches, resistors). */
    readsLogic: boolean;
    /** The pad's device key in the circuit (replaced by a source in a corner). */
    key: string;
  }[],
  psus: readonly {
    id: string;
    key: string;
    limitA: number;
    cv: boolean;
    plus: string;
    minus: string;
    setpointV: number;
  }[],
  access: BoundsAccess,
  x0: readonly number[],
  ref: string,
  /** S29-D1: parts bounded on the ΔI_CC basis (re-evaluated after a strict test-condition refusal). */
  deltaBasis: ReadonlySet<string> = new Set(),
  /** PLAN-UNO Phase 2 slice 4: the session board's pad facts (default: the classic ESP32). */
  pb: PadBounds = ESP32_PAD_BOUNDS,
): {
  perts: Perturbation[];
  checks: Check[];
  extra: (relied: ReadonlySet<string>, limitOnly: ReadonlyMap<string, string>) => Check[];
} {
  const perts: Perturbation[] = [];
  const checks: Check[] = [];
  const V = access.v;
  const vccAt = (s: LogicBoundSpec, x: readonly number[]) => V(x, s.vccNode) - V(x, s.gndNode);
  const vin = (s: LogicBoundSpec, node: string, x: readonly number[]) =>
    V(x, node) - V(x, s.gndNode);

  for (const s of specs) {
    const card = s.card;
    if (!s.powered) {
      for (const p of s.offPins ?? [])
        if (card.ioffA !== undefined)
          perts.push({
            id: `ioff:${s.component}:${p.pin}`,
            kind: 'ioff',
            from: p.node,
            to: s.gndNode,
            range: [-card.ioffA, card.ioffA],
            component: s.component,
            pin: p.pin,
          });
      continue;
    }
    // Quiescent supply current: bounded only under its own test conditions.
    const q = quiescentAt(
      card,
      s.vcc,
      s.inputs.map((i) => vin(s, i.node, x0)),
      deltaBasis.has(s.component),
    );
    const leakIn =
      s.vcc >= card.iiVcc[0] - TABULATED_VCC_TOLERANCE_V &&
      s.vcc <= card.iiVcc[1] + TABULATED_VCC_TOLERANCE_V;
    perts.push({
      id: `icc:${s.component}`,
      kind: 'icc',
      from: s.vccNode,
      to: s.gndNode,
      // Sprint 22 review F5/F6: I_CC alone; each input's leakage is its own perturbation below,
      // returning through either supply pin (never counted twice).
      range: 'iccMaxA' in q && leakIn ? [0, q.iccMaxA] : null,
      component: s.component,
      refusal: {
        code: 'logic_supply_current_uncharacterized',
        param: 'vcc',
        detail: {
          part: s.part,
          vcc: s.vcc,
          condition: 'iccCondition' in q ? q.iccCondition : 'notLeakage',
        },
      },
    });
    // Sprint 22 review F5/F6: an input's leakage ±I_I enters (or leaves) at the input pin and
    // returns through the part's GND pin or its V_CC pin — the sheets do not say which, so both
    // paths are alternatives of ONE current (a group): the adverse one is applied, never both.
    for (const i of s.inputs)
      for (const via of ['gnd', 'vcc'] as const)
        perts.push({
          id: via === 'gnd' ? `ii:${s.component}:${i.pin}` : `iiv:${s.component}:${i.pin}`,
          kind: 'ii',
          from: i.node,
          to: via === 'gnd' ? s.gndNode : s.vccNode,
          range: leakIn ? [-card.inputLeakageA, card.inputLeakageA] : null,
          component: s.component,
          pin: i.pin,
          group: `ii:${s.component}:${i.pin}`,
          refusal: {
            code: 'logic_input_leakage_uncharacterized',
            param: i.pin,
            detail: { part: s.part, vcc: s.vcc, iiVcc: [...card.iiVcc] },
          },
        });
    // The output's guarantee band (downstream checks only): Y between the guaranteed bound at its
    // current (logic/lvc1g.ts `outputGuaranteeAt`) and its own rail. Review item 1: the corner holds
    // Y ITSELF at that bound (an ideal source replacing the stage), never a Norton shift whose
    // effect a load would divide down.
    for (const o of s.outputs)
      perts.push({
        id: `ogap:${s.component}:${o.pin}`,
        kind: 'ogap',
        from: ref,
        to: o.node,
        range: null,
        stage: {
          key: o.key,
          level: o.level,
          card,
          vcc: s.vcc,
          vccNode: s.vccNode,
          gndNode: s.gndNode,
          yNode: o.node,
          i0: Math.abs(access.device(x0, o.key)),
        },
        swingV: s.vcc,
        component: s.component,
        pin: o.pin,
      });
  }
  // Sprint 22 review F2: an output pad's level band as an IDEAL-SOURCE interval — HIGH anywhere in
  // [V_OH min, VDD], LOW in [0, V_OL max] (Table 5-3) — never a shift through the typical drive
  // resistance (R_DRIVE from the typical 40 mA / 28 mA). Its own current is then bounded only by
  // the 100 µA light-load trust of S30-L1 (padLoad below).
  for (const p of pads) {
    if (p.mode === 'output-high' || p.mode === 'output-low') {
      const high = p.mode === 'output-high';
      perts.push({
        id: `pad:${p.gpio}`,
        kind: 'pad',
        from: ref,
        to: p.node,
        range: null,
        band: {
          key: p.key,
          plus: p.node,
          minus: ref,
          bound: high ? pb.vohMinV : pb.volMaxV,
          rail: high ? pb.vddV : 0,
        },
        swingV: high ? pb.vddV - pb.vohMinV : pb.volMaxV,
        gpio: p.gpio,
        padLevel: high ? 'high' : 'low',
        ...(pb.causePrefix === 'esp32' ? {} : { padCause: pb.causePrefix }),
        component: p.component,
      });
    } else {
      perts.push({
        id: `padleak:${p.gpio}`,
        kind: 'padleak',
        from: p.node,
        to: ref,
        range: [-pb.inputLeakageA, pb.inputLeakageA],
        gpio: p.gpio,
      });
      // Review item 4: the internal pull resistor is given ONLY as typical (Table 5-3: R_PU /
      // R_PD typ 45 kΩ, no min/max): no bound. A level that depends on it is refused.
      if (p.mode === 'input-pullup' || p.mode === 'input-pulldown')
        perts.push({
          id: `padpull:${p.gpio}`,
          kind: 'padpull',
          from: p.node,
          to: ref,
          range: null,
          gpio: p.gpio,
          component: p.component,
          refusal: {
            code: 'logic_mcu_pull_uncharacterized',
            param: `gpio${p.gpio}`,
            // Final review S1: the remedy differs — an ESP32 input READING a logic output is
            // loaded by its own pull (turn it off); a pull HOLDING a logic input needs an
            // external resistor.
            detail: { gpio: p.gpio, mode: p.mode, role: p.readsLogic ? 'reads' : 'holds' },
          },
        });
    }
  }
  for (const s of specs) {
    if (!s.powered) continue;
    const card = s.card;
    const vcc0 = s.vcc;
    // Supply: inside the input row(s) it is in, and the output model's own domain.
    const rows = card.inputRows.filter((r) => vcc0 >= r.vcc[0] - 1e-9 && vcc0 <= r.vcc[1] + 1e-9);
    const lo = Math.max(...rows.map((r) => r.vcc[0]), card.vccOperating[0]) - 1e-9;
    const hi = Math.min(...rows.map((r) => r.vcc[1]), card.vccOperating[1]) + 1e-9;
    const stage = outputStageAt(card, vcc0);
    const tab = card.outputRows.find((r) => Math.abs(r.vcc - vcc0) <= TABULATED_VCC_TOLERANCE_V);
    const cls = card.outputRows.find((r) => r.classVcc)?.classVcc;
    const [mlo, mhi] =
      stage.model === 'tabulated' && tab
        ? [tab.vcc - TABULATED_VCC_TOLERANCE_V, tab.vcc + TABULATED_VCC_TOLERANCE_V]
        : stage.model === 'class' && cls
          ? [cls[0] - TABULATED_VCC_TOLERANCE_V, cls[1] + TABULATED_VCC_TOLERANCE_V]
          : [card.rangedOutput.vcc[0], card.rangedOutput.vcc[1]];
    const sLo = s.outputs.length ? Math.max(lo, mlo) : lo;
    const sHi = s.outputs.length ? Math.min(hi, mhi) : hi;
    // Sprint 22 review: two ONE-SIDED checks (min(V − lo, hi − V) is not monotone: its corner
    // could pick the side away from the nearer limit).
    for (const side of ['low', 'high'] as const)
      checks.push({
        id: `supply:${s.component}${side === 'high' ? ':high' : ''}`,
        kind: 'supply',
        unit: 'V',
        component: s.component,
        part: s.part,
        pin: 'vcc',
        margin: (x) => {
          const v = vccAt(s, x);
          return side === 'low' ? v - sLo : sHi - v;
        },
        value: (x) => vccAt(s, x),
        detail: { vcc: vcc0, model: stage.model, range: [sLo, sHi] },
      });
    for (const i of s.inputs) {
      const th = (x: readonly number[]) => inputRowAt(card, vccAt(s, x));
      checks.push({
        id: `input:${s.component}:${i.pin}`,
        kind: 'input',
        unit: 'V',
        component: s.component,
        part: s.part,
        pin: i.pin,
        margin: (x) => {
          const r = th(x);
          const v = vin(s, i.node, x);
          if (!r) return -1;
          // The LEVEL is what the bounds re-check. The recommended V_I range (0–5.5 V) is
          // checked on the solved value (classifyInput); the excursion of a pulled input by
          // ±I_I × R around its rail is not counted as leaving that range: the sheets' own
          // recommended 10 kΩ pull-down (1G §7.3.3) does exactly that (decision S21-D4).
          return i.level === 'high' ? v - r.vih : r.vil - v;
        },
        value: (x) => vin(s, i.node, x),
        detail: {
          level: i.level,
          value: vin(s, i.node, x0),
          vcc: vcc0,
          ...(i.level === 'high'
            ? { vih: inputRowAt(card, vcc0)?.vih }
            : { vil: inputRowAt(card, vcc0)?.vil }),
        },
      });
    }
    for (const o of s.outputs) {
      checks.push({
        id: `output:${s.component}:${o.pin}`,
        kind: 'output',
        unit: 'A',
        component: s.component,
        part: s.part,
        pin: o.pin,
        // The FORWARD current (sourced while HIGH, sunk while LOW) against the largest guaranteed
        // point. The wrong-way case is refused on the solved value (nextState); in the bounds the
        // adverse side of every perturbation is the one that raises the forward current, so an
        // output stage is never driven backwards here (its reverse side has no characteristic).
        ownStage: o.key,
        margin: (x) => stage.validA + 1e-12 - access.device(x, o.key),
        value: (x) => Math.abs(access.device(x, o.key)),
        // Sprint 22 (Q5): every output band counts, this output's OWN included. Its stronger side
        // is bounded by its own rail: the HIGH level is produced from V_CC and the LOW level from
        // GND (1G sheets §8.2.1.3 "The positive supply voltage is used to produce the output HIGH
        // voltage … The ground voltage is used to produce the output LOW voltage"; §5.3 V_O 0 to
        // V_CC), so a real output — however strong — puts at most its rail on Y. The current a
        // load draws with Y at that rail must stay within the largest guaranteed point.

        detail: { vcc: vcc0, limit: stage.validA },
      });
    }
  }
  for (const p of psus)
    if (p.cv)
      checks.push({
        id: `psu:${p.id}`,
        kind: 'psu',
        unit: 'A',
        component: p.id,
        pin: 'limit',
        margin: (x) => p.limitA - Math.abs(access.supply(x, p.key)) - 1e-12,
        value: (x) => Math.abs(access.supply(x, p.key)),
        // Sprint 22 review F1/F7: held at its setpoint at every corner of this check, so the
        // current compared (and reported) is the worst DEMANDED current, not the limit itself.
        forced: { key: p.key, plus: p.plus, minus: p.minus, volts: p.setpointV },
        detail: { limit: p.limitA },
      });
  // Sprint 22 review 3: the bench-supply model cannot SINK current (devices.ts LabPsu: "no
  // current sinking"). A CV supply that would have to absorb current at any corner — a µA of
  // leakage returning into it included — is refused by name. Signed: the delivered current.
  let budget: number | undefined;
  for (const p of psus)
    if (p.cv)
      checks.push({
        id: `psu-sink:${p.id}`,
        kind: 'psu',
        unit: 'A',
        component: p.id,
        pin: 'sink',
        // S29-A3: a supply absorbing no more than the circuit's datasheet leakages is evaluated
        // (the leakage-level tolerance); any larger current into it stays refused.
        margin: (x) => access.supply(x, p.key) + (budget ??= leakageBudget(perts)) + 1e-12,
        value: (x) => -access.supply(x, p.key),
        forced: { key: p.key, plus: p.plus, minus: p.minus, volts: p.setpointV },
        detail: { tolerance: 'leakage' },
        // Review M2: the tolerance holds only for a leakage-DRIVEN sink (checked at its corner).
        leakageVerify: (x) => access.supply(x, p.key) + 1e-12,
      });

  // Review item 3: an ESP32 input that reads a logic output must read a GUARANTEED level against
  // its own thresholds (Table 5-3: V_IH ≥ 0.75 × VDD, V_IL ≤ 0.25 × VDD, esp32Gpio.ts).
  for (const p of pads) {
    if (p.mode.startsWith('output') || !p.readsLogic) continue;
    const v0 = V(x0, p.node);
    const level = v0 >= pb.vihV ? 'high' : v0 <= pb.vilV ? 'low' : 'undefined';
    checks.push({
      id: `padInput:${p.gpio}`,
      kind: 'padInput',
      unit: 'V',
      component: p.component,
      pin: `gpio${p.gpio}`,
      code: 'logic_mcu_input_not_guaranteed',
      margin: (x) => {
        const v = V(x, p.node);
        return level === 'high' ? v - pb.vihV : level === 'low' ? pb.vilV - v : -1;
      },
      value: (x) => V(x, p.node),
      detail: {
        gpio: p.gpio,
        level,
        value: v0,
        ...(level === 'low'
          ? { vil: pb.vilV }
          : level === 'high'
            ? { vih: pb.vihV }
            : { vil: pb.vilV, vih: pb.vihV }),
      },
    });
  }

  // Review item 5: the ESP32 V_OH ≥ 0.8 × VDD / V_OL ≤ 0.1 × VDD minimum/maximum is stated with NO
  // load current (Table 5-3; the 40 mA / 28 mA figures are TYPICAL, at 25 °C). It is relied on only
  // while the pad carries no more than leakage-level current: the guaranteed leakage of every
  // input in the circuit (Σ I_I, I_off, 50 nA per pad), never a resistive load.
  // Sprint 22 review F8: the leakage that can flow on the pad's OWN node (each input's I_I once,
  // whichever pin it returns through; I_off; the pads' 50 nA).
  const leakageAt = (node: string) => {
    const seen = new Set<string>();
    let sum = 0;
    for (const p of perts) {
      if (!p.range || p.from !== node) continue;
      if (!(p.kind === 'ii' || p.kind === 'ioff' || p.kind === 'padleak')) continue;
      if (p.group) {
        if (seen.has(p.group)) continue;
        seen.add(p.group);
      }
      sum += Math.max(Math.abs(p.range[0]), Math.abs(p.range[1]));
    }
    // An output pad's own input leakage (Table 5-3 I_IH/I_IL).
    return sum + pb.inputLeakageA;
  };
  // S30-L1: the pad's level is relied on up to the light-load envelope (never below the node's own
  // guaranteed leakage, which a pad always carries).
  const padLimit = (node: string) => Math.max(pb.lightLoadA, leakageAt(node));
  // Sprint 30 review B1: two ONE-SIDED checks (+I and −I), never |I|: |I| has a kink at I = 0, so a
  // pad whose nominal current is zero (its node pulled to the pad's own level by something else)
  // gave the corner search no adverse direction and its band end (2.64 V / 0.33 V) — where it may
  // source or sink a large current — was never examined (the S29 icc-load fix, applied here).
  const padLoad = (relied: ReadonlySet<string>): Check[] =>
    pads
      .filter((p) => p.mode.startsWith('output') && relied.has(`pad:${p.gpio}`))
      .flatMap((p) =>
        ([1, -1] as const).map((dir) => ({
          id: `padLoad:${p.gpio}${dir > 0 ? '' : ':reverse'}`,
          kind: 'padLoad' as const,
          unit: 'A' as const,
          component: p.component,
          pin: `gpio${p.gpio}`,
          code: 'logic_mcu_output_uncharacterized',
          margin: (x: readonly number[]) => padLimit(p.node) + 1e-15 - dir * access.pad(x, p.gpio),
          value: (x: readonly number[]) => Math.abs(access.pad(x, p.gpio)),
          // Sprint 22 review F2: its own level band counts too (the pad's guaranteed level is an
          // ideal-source interval; the current it then carries must stay within the 100 µA
          // envelope, S30-L1).
          detail: {
            gpio: p.gpio,
            limit: padLimit(p.node),
            level: p.mode === 'output-high' ? 'high' : 'low',
          },
        })),
      );
  // When a part's I_CC bound is relied on, its own test conditions must hold at every corner.
  const extra = (relied: ReadonlySet<string>, limitOnly: ReadonlyMap<string, string>): Check[] => [
    ...padLoad(relied),
    ...specs
      .filter((s) => s.powered && relied.has(`icc:${s.component}`))
      .flatMap((s) => {
        const card = s.card;
        // Q1: an I_CC bound that only a supply's current limit relies on is refused as that
        // limit's (the levels do not depend on it).
        const psu = limitOnly.get(`icc:${s.component}`);
        const limitOf = (_sp: LogicBoundSpec) => (psu ? { check: 'limit', psu } : {});
        const names = psu ? { alsoNames: [psu] } : {};
        const high = card.iccInputHigh === 'vcc' ? null : card.iccInputHigh;
        // S29-D1: with the ΔI_CC bound, the supply must stay in both rows and every input in its
        // zone (the bound counts every zoned input; a corner may move one within its zone).
        const v0 = s.inputs.map((i) => vin(s, i.node, x0));
        const q0 = quiescentAt(card, s.vcc, v0, deltaBasis.has(s.component));
        const delta = 'iccBasis' in q0 && q0.iccBasis === 'deltaIcc';
        const zones = delta ? iccZones(card, s.vcc!, v0) : null;
        const vccLo = delta ? Math.max(card.iccVcc[0], card.deltaIccVcc[0]) : card.iccVcc[0];
        const vccHi = delta ? Math.min(card.iccVcc[1], card.deltaIccVcc[1]) : card.iccVcc[1];
        const out: Check[] = (['low', 'high'] as const).map((side) => ({
          id: `icc-supply:${s.component}${side === 'high' ? ':high' : ''}`,
          kind: 'iccCondition' as const,
          unit: 'V' as const,
          component: s.component,
          ...names,
          part: s.part,
          pin: 'vcc',
          margin: (x: readonly number[]) => {
            const v = vccAt(s, x);
            return side === 'low'
              ? v - (vccLo - TABULATED_VCC_TOLERANCE_V)
              : vccHi + TABULATED_VCC_TOLERANCE_V - v;
          },
          value: (x: readonly number[]) => vccAt(s, x),
          detail: { vcc: s.vcc, condition: 'notSupply', ...limitOf(s) },
        }));
        if (zones)
          for (const [k, i] of s.inputs.entries()) {
            const z = zones[k]!;
            // Bounds of the zone, as functions of the corner (the high band follows V_CC).
            const lo = (x: readonly number[]) =>
              z === 'test'
                ? high! - RAIL_V
                : z === 'low'
                  ? -DELTA_ICC_BAND_V
                  : vccAt(s, x) - DELTA_ICC_BAND_V;
            // S30-A4: a part tested at 5.5 V keeps an input bounded up to that voltage (+ RAIL_V);
            // otherwise the corner may reach V_CC + 0.6 V by leakage across a resistance (D3).
            const hi = (x: readonly number[]) =>
              z === 'test'
                ? high! + RAIL_V
                : z === 'low'
                  ? DELTA_ICC_BAND_V
                  : Math.max(
                      vccAt(s, x) + DELTA_ICC_BAND_V,
                      high !== null && high > vccAt(s, x) ? high + RAIL_V : -Infinity,
                    );
            for (const side of [1, -1])
              out.push({
                id: `icc-input:${s.component}:${i.pin}:${side > 0 ? 'up' : 'down'}`,
                kind: 'iccCondition',
                unit: 'V',
                component: s.component,
                ...names,
                part: s.part,
                pin: i.pin,
                margin: (x) => (side > 0 ? hi(x) - vin(s, i.node, x) : vin(s, i.node, x) - lo(x)),
                value: (x) => vin(s, i.node, x),
                detail: { vcc: s.vcc, condition: 'notInputs', ...limitOf(s) },
              });
          }
        else
          for (const i of s.inputs) {
            const low = Math.abs(vin(s, i.node, x0)) <= RAIL_V;
            const target = (x: readonly number[]) => (low ? 0 : (high ?? vccAt(s, x)));
            // Two one-sided checks (each monotone; |V_I − target| is not, and its corner could pick
            // the side a driving output cannot reach): first the side INTO the input range (a LOW
            // input rising, a HIGH input falling — where a driving gate's band lies), then the side
            // beyond the rail (only a resistance with leakage moves it there).
            const sides = low ? [1, -1] : [-1, 1];
            for (const side of sides)
              out.push({
                id: `icc-input:${s.component}:${i.pin}:${side > 0 ? 'up' : 'down'}`,
                kind: 'iccCondition',
                unit: 'V',
                component: s.component,
                ...names,
                part: s.part,
                pin: i.pin,
                margin: (x) => RAIL_V - side * (vin(s, i.node, x) - target(x)),
                value: (x) => vin(s, i.node, x),
                detail: { vcc: s.vcc, condition: 'notInputs', ...limitOf(s) },
              });
          }
        // Sprint 22 review 3: where the sheet has no power rule for a loaded output (the
        // SN74LVC08A: I_CC only at I_O = 0), every output must carry no current at every corner
        // (a downstream input's leakage is a load too); otherwise the I_CC bound is not
        // established — refused by name (owner question Q9).
        if (!card.iccLoadedRule)
          for (const o of s.outputs)
            // S29 (review of D1): two one-sided checks — |I| is not monotone at I = 0, so one
            // check could choose no adverse side and let a LOW output carry a downstream input's
            // leakage unrefused (exposed once D1 removed the earlier I_CC refusal).
            for (const dir of [1, -1] as const)
              out.push({
                id: `icc-load:${s.component}:${o.pin}${dir > 0 ? '' : ':reverse'}`,
                kind: 'iccLoad',
                unit: 'A',
                component: s.component,
                ...names,
                part: s.part,
                pin: o.pin,
                code: 'logic_supply_current_uncharacterized',
                margin: (x) => 1e-12 - dir * access.device(x, o.key),
                value: (x) => Math.abs(access.device(x, o.key)),
                detail: { vcc: s.vcc, condition: 'loaded', ...limitOf(s) },
              });
        return out;
      }),
  ];
  return { perts, checks, extra };
}

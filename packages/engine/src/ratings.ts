/**
 * Datasheet ABSOLUTE MAXIMUM RATINGS and the over-stress check (Sprint 5).
 *
 * These are not physics: the solver never uses them and never changes a number because of
 * them. They let the product say, honestly, "the solved operating point exceeds what the
 * manufacturer allows for this part; a real part would likely be damaged". Only parts whose
 * model card has a documented rating table are checked. Sprint 19B (F2): resistors carry the
 * rating of a verified datasheet series (resistorRating.ts), ¼ W by default.
 *
 * Every value is copied from the datasheet the model card already cites, at T_amb = 25 degC.
 */

import type { BoardDef, BoardId, SimulationSnapshot } from '@tbi-lab/domain';
import { boardDef } from '@tbi-lab/domain';
import {
  I_OL_A,
  I_OUTPUT_CUMULATIVE_MAX_A,
  V_PIN_MAX_V,
  V_PIN_MIN_V,
  typicalSourceA,
} from './esp32Gpio.js';
import { partModel } from './parts.js';
import { resistorRating, resistorSeriesRange } from './resistorRating.js';
import { DEFAULT_BOARD, sessionBoard, type McuOptions, type SolveSuccess } from './session.js';
import type { LimitKind } from './parts.js';

export interface AbsoluteMaximumRatings {
  /** Maximum DC forward current, amperes. */
  forwardCurrentA: number;
  /** Maximum reverse voltage (cathode above anode), volts. */
  reverseVoltageV: number;
  /** Maximum power dissipation, watts. */
  powerW: number;
  source: string;
}

export const MODEL_RATINGS: Readonly<Record<string, AbsoluteMaximumRatings>> = {
  'model.led.vishay_tlhr5400': {
    forwardCurrentA: 0.03,
    reverseVoltageV: 6,
    powerW: 0.1,
    source:
      'Vishay TLHR540./TLHY540. datasheet, Document 83012, Rev. 2.7 (25-Jan-2024), Absolute ' +
      'Maximum Ratings: V_R 6 V; DC forward current I_F 30 mA (T_amb <= 65 degC); power ' +
      'dissipation P_V 100 mW (T_amb <= 65 degC).',
  },
  'model.led.vishay_tlhy5400': {
    forwardCurrentA: 0.03,
    reverseVoltageV: 6,
    powerW: 0.1,
    source:
      'Vishay TLHR540./TLHY540. datasheet, Document 83012, Rev. 2.7 (25-Jan-2024), Absolute ' +
      'Maximum Ratings (TLHR540., TLHY540.): V_R 6 V; DC forward current I_F 30 mA ' +
      '(T_amb <= 65 degC); power dissipation P_V 100 mW (T_amb <= 65 degC).',
  },
  'model.led.vishay_tlhg4900': {
    forwardCurrentA: 0.03,
    reverseVoltageV: 6,
    powerW: 0.1,
    source:
      'Vishay TLHR4900, TLHG4900 datasheet, Document 83009, Rev. 2.7 (21-Jul-2022), Absolute ' +
      'Maximum Ratings: V_R 6 V; DC forward current I_F 30 mA (T_amb <= 60 degC); power ' +
      'dissipation P_V 100 mW (T_amb <= 60 degC).',
  },
  'model.diode.vishay_1n4148': {
    forwardCurrentA: 0.3,
    reverseVoltageV: 75,
    powerW: 0.5,
    source:
      'Vishay 1N4148 datasheet, Document 81857, Rev. 1.6 (07-Nov-2024), Absolute Maximum ' +
      'Ratings: forward continuous current I_F 300 mA; reverse voltage V_R 75 V; power ' +
      'dissipation P_tot 500 mW (l = 4 mm, T_L <= 25 degC).',
  },
};

export type RatingCode =
  | 'forward_current'
  | 'reverse_voltage'
  | 'power'
  /** Sprint 10 parts: a voltage or current beyond a documented maximum (a relay coil, a buzzer). */
  | 'voltage'
  | 'current'
  // Sprint 10: ESP32 pads (the board's datasheet drive specification, esp32Gpio.ts).
  /** An output-HIGH pad sources more than I_OH. */
  | 'gpio_source_current'
  /** An output-LOW pad sinks more than I_OL. */
  | 'gpio_sink_current'
  /** Two pads on one net drive opposite levels: the drivers fight. */
  | 'gpio_contention'
  /** An output-HIGH pad is wired straight to GND. */
  | 'gpio_short_ground'
  /** An output-LOW pad is wired straight to a supply's + terminal. */
  | 'gpio_short_supply'
  // Sprint 11 (R1): the pad's specified voltage range (datasheet Table 5-3, esp32Gpio.ts).
  /** An input pad's solved voltage is above VDD + 0.3 V or below -0.3 V (not 5 V tolerant). */
  | 'gpio_input_overvoltage'
  /** An output pad is forced beyond that range by the external circuit (current into the driver). */
  | 'gpio_output_overvoltage'
  /** Sprint 13 H2: the pads' total output current is above the Table 5-1 absolute maximum. */
  | 'gpio_cumulative_current'
  /**
   * Sprint 19B (F2 review): a resistor value the selected series is not made in: NO power or
   * voltage rating applies (value: the resistance; limit: the series bound it is beyond).
   */
  | 'resistance_outside_series'
  /**
   * Sprint POT-UNITS (review H1): a potentiometer track segment or its wiper carries more current
   * than the whole track does at its rated dissipation, I = sqrt(P_rated / R_total): more heat per
   * unit track length than in any rated condition (value: the current; limit: that current).
   */
  | 'track_current'
  /**
   * PLAN-UNO Phase 2 slice 3 (boards whose datasheet publishes sum limits, the ATmega328P): the
   * output pads of one port group together (`channel`: `IOH:` / `IOL:` and the port bits; an
   * operating limit), or all of them through the VCC or GND pin (`channel`: `VCC` / `GND`; an
   * absolute maximum).
   */
  | 'gpio_port_current';

/** The unit each warning's `value` and `limit` are in. */
export const RATING_UNIT: Readonly<Record<RatingCode, 'ampere' | 'volt' | 'watt' | 'ohm'>> = {
  forward_current: 'ampere',
  reverse_voltage: 'volt',
  power: 'watt',
  voltage: 'volt',
  current: 'ampere',
  gpio_source_current: 'ampere',
  gpio_sink_current: 'ampere',
  gpio_contention: 'ampere',
  gpio_short_ground: 'ampere',
  gpio_short_supply: 'ampere',
  gpio_input_overvoltage: 'volt',
  gpio_output_overvoltage: 'volt',
  gpio_cumulative_current: 'ampere',
  resistance_outside_series: 'ohm',
  track_current: 'ampere',
  gpio_port_current: 'ampere',
};

export interface RatingWarning {
  component: string;
  /** Sprint 13 H2: damage risk (`absolute`) or outside the specified operating range only. */
  kind: LimitKind;
  /** The model card, or for a board pad the board type. */
  model: string;
  code: RatingCode;
  /** The solved value (A, V or W; reverse voltage and sink current as positive numbers). */
  value: number;
  /** The datasheet limit in the same unit. */
  limit: number;
  /** Board pads only: the GPIO the row is about. */
  gpio?: number;
  /** Contention only: the other GPIO driving the same net. */
  otherGpio?: number;
  /** Sprint 10 parts: the element of the part the row is about (an RGB channel, a relay coil). */
  channel?: string;
  /**
   * Sprint 13 P2: present (true) when `value` comes from a pad operating beyond its characterized
   * point (PinResult.outsideModelRange): the condition is real, the number is an extrapolation of
   * the linear driver model and must not be presented as the physical value.
   */
  unreliable?: true;
}

/**
 * Parts whose solved operating point exceeds their datasheet absolute maximum ratings.
 *
 * PLAN-UNO Phase 2 slice 3: `mcu` is the attachment set the session was built with. Without it
 * (every caller before the Uno) the pad rows need the board component in the snapshot, exactly as
 * before; with it, the board is the session's (sessionBoard) and each pad's net is the net of the
 * terminal it is attached at, so a projection without the board component is checked too.
 */
export function ratingWarnings(
  snapshot: SimulationSnapshot,
  outcome: SolveSuccess,
  mcu?: McuOptions,
): RatingWarning[] {
  const out: RatingWarning[] = [];
  for (const c of snapshot.components) {
    const part = partModel(c.type);
    if (part) {
      // Sprint 10 parts: their own datasheet checks.
      const r = outcome.components[c.id];
      if (r && part.ratings)
        for (const x of part.ratings(c.params, r))
          out.push({
            component: c.id,
            model: String(c.params.model),
            kind: x.kind ?? 'absolute',
            code: x.code,
            value: x.value,
            limit: x.limit,
            ...(x.channel ? { channel: x.channel } : {}),
          });
      continue;
    }
    if (c.type === 'component.resistor') {
      // Sprint 19B (F2): power above the derated series rating is `unrated` (no damage threshold
      // is published); above the absolute-maximum working voltage, `absolute`.
      const rating = resistorRating(c.params);
      const r = outcome.components[c.id];
      if (!rating) {
        // A value the series is not made in: said by name (no rating borrowed, none silently
        // dropped), whatever the dissipation.
        const range = resistorSeriesRange(c.params);
        if (range)
          out.push({
            component: c.id,
            kind: 'unrated',
            model: range.series,
            code: 'resistance_outside_series',
            value: range.ohms,
            limit: range.ohms < range.rangeOhm[0] ? range.rangeOhm[0] : range.rangeOhm[1],
          });
        continue;
      }
      if (!r || r.current === null || r.voltage === null) continue;
      const power = Math.abs(r.voltage * r.current);
      if (power > rating.ratedW)
        out.push({
          component: c.id,
          kind: 'unrated',
          model: rating.series,
          code: 'power',
          value: power,
          limit: rating.ratedW,
        });
      if (Math.abs(r.voltage) > rating.card.maxWorkingV)
        out.push({
          component: c.id,
          kind: 'absolute',
          model: rating.series,
          code: 'voltage',
          value: Math.abs(r.voltage),
          limit: rating.card.maxWorkingV,
        });
      continue;
    }
    const model = c.params.model;
    if (typeof model !== 'string') continue;
    const rating = MODEL_RATINGS[model];
    const r = outcome.components[c.id];
    if (!rating || !r || r.current === null || r.voltage === null) continue;
    const add = (code: RatingCode, value: number, limit: number) =>
      out.push({ component: c.id, kind: 'absolute', model, code, value, limit });
    if (r.current > rating.forwardCurrentA)
      add('forward_current', r.current, rating.forwardCurrentA);
    if (-r.voltage > rating.reverseVoltageV)
      add('reverse_voltage', -r.voltage, rating.reverseVoltageV);
    const power = Math.abs(r.voltage * r.current);
    if (power > rating.powerW) add('power', power, rating.powerW);
  }
  return [...out, ...gpioWarnings(snapshot, outcome, mcu)];
}

/**
 * ESP32 pads in an electrically unsafe configuration (Sprint 10). The solved values are the
 * engine's, unchanged; this only classifies them against the datasheet drive specification the
 * pad model is built from (I_OH 40 mA source, I_OL 28 mA sink: esp32Gpio.ts). One row per pad,
 * the most specific that applies:
 * - two pads on one net driving opposite levels (contention);
 * - an output-HIGH pad on the GND net, or an output-LOW pad on a supply's + net (a short);
 * - an output pad forced beyond the specified pad voltage range by the external circuit (Sprint 11);
 * - otherwise a pad sourcing more than I_OH or sinking more than I_OL;
 * - an INPUT pad outside the specified voltage range (Sprint 11: e.g. a 5 V divider into a pin).
 * The range is the datasheet's (V_PIN_MIN_V ... V_PIN_MAX_V, esp32Gpio.ts). These are electrical
 * RISK warnings on an operating point that was solved; they never alter a value, and they are not
 * unsupported-simulation states (those refuse or stop the run instead).
 * Experimentation is not prevented: the circuit keeps running and showing what it solves.
 */
function gpioWarnings(
  snapshot: SimulationSnapshot,
  outcome: SolveSuccess,
  mcu?: McuOptions,
): RatingWarning[] {
  if (!outcome.pins?.length) return [];
  const boardComponent = snapshot.components.find((c) => c.type.startsWith('board.'));
  // Server sessions solve a projection without the board; the browser's snapshot has it.
  if (!boardComponent && !mcu) return [];
  const boardId = mcu ? sessionBoard(snapshot, mcu.board) : (boardComponent!.type as BoardId);
  // The rows name the board component; a projection without one names the board type.
  const board = { id: boardComponent?.id ?? boardId, type: boardComponent?.type ?? boardId };
  const netOfGpio = new Map<number, string>();
  if (mcu) {
    for (const a of mcu.pins) {
      const conn = snapshot.connections.find(
        (c) => c.component === a.component && c.terminal === a.terminal,
      );
      if (conn) netOfGpio.set(a.gpio, conn.net);
    }
  } else if (boardId === DEFAULT_BOARD) {
    for (const conn of snapshot.connections) {
      const m = conn.component === board.id ? /^gpio(\d+)$/.exec(conn.terminal) : null;
      if (m) netOfGpio.set(Number(m[1]), conn.net);
    }
  } else {
    const pinOf = new Map(boardDef(boardId).pins.map((p) => [p.terminal, p.mcuPin]));
    for (const conn of snapshot.connections) {
      const pin = conn.component === board.id ? pinOf.get(conn.terminal) : undefined;
      if (pin !== undefined) netOfGpio.set(pin, conn.net);
    }
  }
  const ground = new Set(snapshot.nets.filter((n) => n.role === 'ground').map((n) => n.id));
  const supplyPlus = new Set(
    snapshot.connections
      .filter((conn) => {
        const c = snapshot.components.find((x) => x.id === conn.component);
        return c?.type === 'instrument.lab_psu' && conn.terminal === 'positive';
      })
      .map((conn) => conn.net),
  );
  if (boardId !== DEFAULT_BOARD)
    return boardPadWarnings(boardDef(boardId), board, outcome, netOfGpio, ground, supplyPlus);
  const out: RatingWarning[] = [];
  // Sprint 13 H2: Table 5-3 values are characteristics with no per-pin absolute maximum
  // (Table 5-1): every per-pin row is `unrated` (damage threshold unknown, not safe).
  const unreliableGpio = new Set(
    outcome.pins.filter((p) => p.outsideModelRange).map((p) => p.gpio),
  );
  const add = (code: RatingCode, gpio: number, value: number, limit: number, other?: number) =>
    out.push({
      component: board.id,
      kind: 'unrated',
      model: board.type,
      code,
      value,
      limit,
      gpio,
      ...(other === undefined ? {} : { otherGpio: other }),
      ...(unreliableGpio.has(gpio) || (other !== undefined && unreliableGpio.has(other))
        ? { unreliable: true as const }
        : {}),
    });
  const outside = (v: number) => v > V_PIN_MAX_V || v < V_PIN_MIN_V;
  const limitFor = (v: number) => (v > V_PIN_MAX_V ? V_PIN_MAX_V : V_PIN_MIN_V);
  for (const pin of outcome.pins) {
    if (pin.mode === 'input' || pin.mode === 'input-pullup') {
      if (outside(pin.voltage))
        add('gpio_input_overvoltage', pin.gpio, pin.voltage, limitFor(pin.voltage));
      continue;
    }
    const high = pin.mode === 'output-high';
    const net = netOfGpio.get(pin.gpio);
    const limit = high ? typicalSourceA(pin.gpio) : I_OL_A;
    const magnitude = Math.abs(pin.current);
    const rival = outcome.pins.find(
      (q) =>
        q.gpio !== pin.gpio &&
        net !== undefined &&
        netOfGpio.get(q.gpio) === net &&
        q.mode === (high ? 'output-low' : 'output-high'),
    );
    if (rival) add('gpio_contention', pin.gpio, magnitude, limit, rival.gpio);
    else if (high && net !== undefined && ground.has(net))
      add('gpio_short_ground', pin.gpio, magnitude, limit);
    else if (!high && net !== undefined && supplyPlus.has(net))
      add('gpio_short_supply', pin.gpio, magnitude, limit);
    else if (outside(pin.voltage))
      add('gpio_output_overvoltage', pin.gpio, pin.voltage, limitFor(pin.voltage));
    else if (high && pin.current > limit) add('gpio_source_current', pin.gpio, pin.current, limit);
    else if (!high && -pin.current > I_OL_A)
      add('gpio_sink_current', pin.gpio, -pin.current, limit);
  }
  // Table 5-1 (absolute maximum): the cumulative IO output current, 1200 mA.
  const driven = outcome.pins.filter((p) => p.mode !== 'input' && p.mode !== 'input-pullup');
  const total = driven.reduce((a, p) => a + Math.abs(p.current), 0);
  if (total > I_OUTPUT_CUMULATIVE_MAX_A)
    out.push({
      component: board.id,
      kind: 'absolute',
      model: board.type,
      code: 'gpio_cumulative_current',
      value: total,
      limit: I_OUTPUT_CUMULATIVE_MAX_A,
      // A sum including an extrapolated pad current is not a physical total either (P2).
      ...(driven.some((p) => p.outsideModelRange) ? { unreliable: true as const } : {}),
    });
  return out;
}

/**
 * PLAN-UNO Phase 2 slice 3: the pad rows of a board other than the classic ESP32, from its
 * BoardDef (packages/domain boards/boardDef.ts; ATmega328P DS40002061B §30.1 and Table 30-1,
 * pp. 322-323). The same row choice as the ESP32 (contention, short, forced voltage, drive current,
 * input voltage), with the board's own limits and kinds:
 * - per pin: above `absMaxPinCurrentA` (40 mA) `absolute` (damage risk); above
 *   `testConditionPinCurrentA` (20 mA, the V_OH / V_OL test condition the datasheet does not ensure
 *   beyond) `operating`;
 * - the pad voltage range (-0.5 V ... VCC + 0.5 V) is an absolute maximum: `absolute`;
 * - each port group's summed I_OH / I_OL above its limit (`operating`, Table 30-1 notes 3-4), and
 *   the summed source (VCC pin) or sink (GND pin) current above `absMaxSupplyPinCurrentA`
 *   (`absolute`; a lower bound of the pin current: the MCU's own I_CC is not modelled, so a sum
 *   just under the limit is not proof of safety).
 * A board without these facts is a programming error (thrown), never checked with borrowed limits.
 */
function boardPadWarnings(
  def: BoardDef,
  board: { id: string; type: string },
  outcome: SolveSuccess,
  netOfGpio: ReadonlyMap<number, string>,
  ground: ReadonlySet<string>,
  supplyPlus: ReadonlySet<string>,
): RatingWarning[] {
  const absMax = def.absMaxPinCurrentA;
  const tested = def.testConditionPinCurrentA;
  if (absMax === undefined || tested === undefined)
    throw new Error(`${def.id}: no per-pin current limits in its BoardDef`);
  const pins = outcome.pins ?? [];
  const unreliableGpio = new Set(pins.filter((p) => p.outsideModelRange).map((p) => p.gpio));
  const out: RatingWarning[] = [];
  const add = (
    code: RatingCode,
    kind: LimitKind,
    gpio: number,
    value: number,
    limit: number,
    other?: number,
  ) =>
    out.push({
      component: board.id,
      kind,
      model: board.type,
      code,
      value,
      limit,
      gpio,
      ...(other === undefined ? {} : { otherGpio: other }),
      ...(unreliableGpio.has(gpio) || (other !== undefined && unreliableGpio.has(other))
        ? { unreliable: true as const }
        : {}),
    });
  /** A pad current against the per-pin limits: the stricter row that applies, or null. */
  const currentRow = (magnitude: number): { kind: LimitKind; limit: number } | null =>
    magnitude > absMax
      ? { kind: 'absolute', limit: absMax }
      : magnitude > tested
        ? { kind: 'operating', limit: tested }
        : null;
  const range = def.padRangeV;
  const outside = (v: number) => v > range.max || v < range.min;
  const limitFor = (v: number) => (v > range.max ? range.max : range.min);
  for (const pin of pins) {
    if (pin.mode === 'input' || pin.mode === 'input-pullup') {
      if (outside(pin.voltage))
        add('gpio_input_overvoltage', 'absolute', pin.gpio, pin.voltage, limitFor(pin.voltage));
      continue;
    }
    const high = pin.mode === 'output-high';
    const net = netOfGpio.get(pin.gpio);
    const magnitude = Math.abs(pin.current);
    // A fight or a short is reported whatever its size, against the limit it reaches.
    const fight = currentRow(magnitude) ?? { kind: 'operating' as const, limit: tested };
    const rival = pins.find(
      (q) =>
        q.gpio !== pin.gpio &&
        net !== undefined &&
        netOfGpio.get(q.gpio) === net &&
        q.mode === (high ? 'output-low' : 'output-high'),
    );
    if (rival) add('gpio_contention', fight.kind, pin.gpio, magnitude, fight.limit, rival.gpio);
    else if (high && net !== undefined && ground.has(net))
      add('gpio_short_ground', fight.kind, pin.gpio, magnitude, fight.limit);
    else if (!high && net !== undefined && supplyPlus.has(net))
      add('gpio_short_supply', fight.kind, pin.gpio, magnitude, fight.limit);
    else if (outside(pin.voltage))
      add('gpio_output_overvoltage', 'absolute', pin.gpio, pin.voltage, limitFor(pin.voltage));
    else {
      // Only the current in the pad's own drive direction (a HIGH pad sourcing, a LOW pad sinking).
      const own = high ? pin.current : -pin.current;
      const row = own > 0 ? currentRow(own) : null;
      if (row)
        add(high ? 'gpio_source_current' : 'gpio_sink_current', row.kind, pin.gpio, own, row.limit);
    }
  }
  // Sums: over the driven pads, each pad's current in its own direction.
  const driven = pins.filter((p) => p.mode !== 'input' && p.mode !== 'input-pullup');
  const padOf = new Map(def.pins.map((p) => [p.mcuPin, p.mcuPad]));
  const sum = (direction: 'source' | 'sink', pads?: readonly string[]) => {
    const members = driven.filter((p) => !pads || pads.includes(padOf.get(p.gpio) ?? ''));
    const total = members.reduce(
      (a, p) => a + Math.max(0, direction === 'source' ? p.current : -p.current),
      0,
    );
    return { total, unreliable: members.some((p) => p.outsideModelRange) };
  };
  const addSum = (
    kind: LimitKind,
    channel: string,
    s: { total: number; unreliable: boolean },
    limit: number,
  ) =>
    out.push({
      component: board.id,
      kind,
      model: board.type,
      code: 'gpio_port_current',
      value: s.total,
      limit,
      channel,
      ...(s.unreliable ? { unreliable: true as const } : {}),
    });
  for (const g of def.portGroups ?? []) {
    const s = sum(g.direction, g.pads);
    if (s.total > g.maxA)
      addSum(
        'operating',
        `${g.direction === 'source' ? 'IOH' : 'IOL'}:${g.pads.join(',')}`,
        s,
        g.maxA,
      );
  }
  const supplyMax = def.absMaxSupplyPinCurrentA;
  if (supplyMax !== undefined) {
    const src = sum('source');
    const snk = sum('sink');
    if (src.total > supplyMax) addSum('absolute', 'VCC', src, supplyMax);
    if (snk.total > supplyMax) addSum('absolute', 'GND', snk, supplyMax);
  }
  return out;
}

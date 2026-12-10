/**
 * PLAN-UNO Phase 2 slice 3: board selection in the session and the per-board pad ratings.
 *
 * The session's board comes from the caller (`mcu.board`), else from the snapshot's board
 * component, else the classic ESP32 (every caller before the Uno; the ESP32 golden suite proves it
 * bit-identical). An Uno session builds its pads from the ATmega328P pad model (5 V; 40 ohm high,
 * 45 ohm low: DS40002061B Table 30-1) and its ratings from the Uno BoardDef:
 *   per pin  > 40 mA absolute (§30.1), > 20 mA operating (Table 30-1 notes 3-4, test condition);
 *   pad range -0.5 ... 5.5 V absolute (§30.1);
 *   port groups: sum I_OH 150 mA, sum I_OL 100 mA (notes 3-4, operating); VCC / GND pin 200 mA (§30.1).
 *
 * Hand figures (TLHR5400 card anchored at V_F = 2.0 V, 20 mA):
 *   D13 HIGH -> 100 ohm -> LED: I = (5 - V_F) / 140 ohm. V_F is 2.0 V at 20 mA and rises with
 *   current. At 20 mA, V_F = 2.0 V would need (5 - 2.0) / 140 = 21.4 mA > 20 mA, so the operating
 *   point lies above 20 mA, where V_F >= 2.0 V and so I <= 21.43 mA: I in (20, 21.43] mA. Above the
 *   20 mA test condition, under the 40 mA absolute maximum, and the pad is past its characterised
 *   point (V < 4.2 V), so the value is an extrapolation.
 */
import { describe, expect, it } from 'vitest';
import type { BoardId } from '@tbi-lab/domain';
import {
  DEFAULT_BOARD,
  EngineSession,
  classifyPadInput,
  padModelForBoard,
  ratingWarnings,
  type McuPinAttachment,
  type RuntimePinMode,
  type SolveSuccess,
} from '../src/index.js';
import { Bench, boardBench } from './build.js';

const UNO: BoardId = 'board.arduino_uno_r3';

/** A bench without a board component (the Uno is not in the catalog yet) and its pad attachments. */
function unoBench(build: (b: Bench) => McuPinAttachment[]) {
  const b = new Bench();
  b.wire('PSU1.negative', 'GND1.ref');
  const pins = build(b);
  return { snap: b.snapshot(), pins };
}

function solve(
  bench: ReturnType<typeof unoBench>,
  modes: Record<number, RuntimePinMode>,
  board: BoardId | 'none' = UNO,
) {
  const s = new EngineSession(bench.snap, {
    pins: bench.pins,
    ...(board === 'none' ? {} : { board }),
  });
  for (const [g, m] of Object.entries(modes)) {
    const e = s.setPinMode(Number(g), m);
    if (e) throw new Error(JSON.stringify(e));
  }
  const o = s.solve();
  return { session: s, o };
}

function ok(o: ReturnType<EngineSession['solve']>): SolveSuccess {
  if (!o.ok) throw new Error(JSON.stringify(o.error));
  return o;
}

/** Pad -> R -> LED -> GND, for each listed pin (its own resistor and LED). PSU1 off. */
const ledsFrom = (pinsList: number[], ohms: number) =>
  unoBench((b) => {
    b.psu(5, 0.1, false);
    return pinsList.map((gpio) => {
      const r = b.add('component.resistor');
      const d = b.add('component.led');
      b.ohms(r, ohms).wire(`${r}.b`, `${d}.anode`).wire(`${d}.cathode`, 'GND1.ref');
      return { gpio, component: r, terminal: 'a' };
    });
  });

/** PSU1 5 V -> R -> LED -> pad (the pad sinks), for each listed pin. */
const ledsInto = (pinsList: number[], ohms: number) =>
  unoBench((b) => {
    b.psu(5, 1);
    return pinsList.map((gpio) => {
      const r = b.add('component.resistor');
      const d = b.add('component.led');
      b.ohms(r, ohms).wire('PSU1.positive', `${r}.a`).wire(`${r}.b`, `${d}.anode`);
      return { gpio, component: d, terminal: 'cathode' };
    });
  });

const mcu = (bench: ReturnType<typeof unoBench>, board: BoardId = UNO) => ({
  pins: bench.pins,
  board,
});
const high = (pins: number[]) => Object.fromEntries(pins.map((p) => [p, 'output-high' as const]));
const low = (pins: number[]) => Object.fromEntries(pins.map((p) => [p, 'output-low' as const]));

describe('session board selection', () => {
  it('defaults to the classic ESP32; a requested board is the session board', () => {
    const bench = ledsFrom([13], 220);
    expect(DEFAULT_BOARD).toBe('board.esp32_devkitc_wroom32');
    expect(new EngineSession(bench.snap, { pins: bench.pins }).board).toBe(DEFAULT_BOARD);
    expect(new EngineSession(bench.snap).board).toBe(DEFAULT_BOARD);
    expect(new EngineSession(bench.snap, mcu(bench)).board).toBe(UNO);
  });

  it('the board component in the snapshot selects the board when the caller names none', () => {
    const bb = boardBench((b, u) => {
      const r = b.add('component.resistor');
      b.ohms(r, 1000).wire(`${u}.gpio2`, `${r}.a`).wire(`${r}.b`, 'GND1.ref');
    });
    expect(new EngineSession(bb.full, { pins: bb.pins }).board).toBe(DEFAULT_BOARD);
  });

  it('a requested board that contradicts the snapshot board component is refused', () => {
    const bb = boardBench((b, u) => {
      const r = b.add('component.resistor');
      b.ohms(r, 1000).wire(`${u}.gpio2`, `${r}.a`).wire(`${r}.b`, 'GND1.ref');
    });
    const o = new EngineSession(bb.full, { pins: [], board: UNO }).solve();
    expect(o.ok).toBe(false);
    if (!o.ok) expect(o.error).toEqual({ code: 'invalid_attachment', detail: { board: UNO } });
  });

  it('an explicit ESP32 board solves bit-identically to the default session', () => {
    const bench = ledsFrom([2], 220);
    const a = solve(bench, { 2: 'output-high' }, 'none').o;
    const b = solve(bench, { 2: 'output-high' }, DEFAULT_BOARD).o;
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('the Uno accepts its offered pins only (D0-D13, A0-A5 = 14-19)', () => {
    for (const gpio of [0, 13, 19]) expect(solve(ledsFrom([gpio], 220), {}).o.ok).toBe(true);
    const o = solve(ledsFrom([20], 220), {}).o;
    expect(o.ok).toBe(false);
    if (!o.ok) expect(o.error.code).toBe('invalid_attachment');
    // The ESP32 range check is unchanged (GPIO 0-39; capabilities are the host's).
    expect(solve(ledsFrom([20], 220), {}, DEFAULT_BOARD).o.ok).toBe(true);
  });
});

describe('Uno pads at 5 V', () => {
  it('D13 HIGH -> 220 ohm -> LED: 5 V pad model, hand band, no rating row', () => {
    const bench = ledsFrom([13], 220);
    const o = ok(solve(bench, { 13: 'output-high' }).o);
    const pin = o.pins![0]!;
    expect(pin.current).toBeGreaterThan(11.54e-3);
    expect(pin.current).toBeLessThan(11.8e-3);
    // V = VCC - 40 ohm * I: the Uno chord, not the ESP32's 3.3 V / 16.5 ohm.
    expect(pin.voltage).toBeCloseTo(5 - 40 * pin.current, 9);
    expect(pin.outsideModelRange).toBeUndefined();
    expect(ratingWarnings(bench.snap, o, mcu(bench))).toEqual([]);
    // The same circuit on the ESP32 is a different (3.3 V) operating point.
    const esp = ok(solve(bench, { 13: 'output-high' }, DEFAULT_BOARD).o).pins![0]!;
    expect(esp.voltage).toBeLessThan(3.3);
    expect(esp.current).toBeLessThan(pin.current);
  });

  it('D13 HIGH -> 100 ohm -> LED warns: above the 20 mA test condition (operating), value extrapolated', () => {
    const bench = ledsFrom([13], 100);
    const o = ok(solve(bench, { 13: 'output-high' }).o);
    const pin = o.pins![0]!;
    expect(pin.current).toBeGreaterThan(0.02);
    expect(pin.current).toBeLessThan(3 / 140);
    expect(pin.outsideModelRange).toBe(true);
    expect(ratingWarnings(bench.snap, o, mcu(bench))).toEqual([
      {
        component: UNO,
        kind: 'operating',
        model: UNO,
        code: 'gpio_source_current',
        value: pin.current,
        limit: 0.02,
        gpio: 13,
        unreliable: true,
      },
    ]);
  });

  it('D13 HIGH -> 10 ohm -> GND is above the 40 mA absolute maximum', () => {
    const bench = unoBench((b) => {
      b.psu(5, 0.1, false);
      const r = b.add('component.resistor');
      b.ohms(r, 10).wire(`${r}.b`, 'GND1.ref');
      return [{ gpio: 13, component: r, terminal: 'a' }];
    });
    const o = ok(solve(bench, { 13: 'output-high' }).o);
    const w = ratingWarnings(bench.snap, o, mcu(bench));
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({
      kind: 'absolute',
      code: 'gpio_source_current',
      limit: 0.04,
      gpio: 13,
      unreliable: true,
    });
    expect(w[0]!.value).toBeCloseTo(5 / 50, 12);
  });

  it('a HIGH pad wired straight to GND is a short against the absolute maximum', () => {
    const bench = unoBench((b) => {
      b.psu(5, 0.1, false);
      return [{ gpio: 7, component: 'GND1', terminal: 'ref' }];
    });
    const o = ok(solve(bench, { 7: 'output-high' }).o);
    expect(ratingWarnings(bench.snap, o, mcu(bench))).toEqual([
      {
        component: UNO,
        kind: 'absolute',
        model: UNO,
        code: 'gpio_short_ground',
        value: expect.closeTo(5 / 40, 12),
        limit: 0.04,
        gpio: 7,
        unreliable: true,
      },
    ]);
  });

  it('PSU -> 100 ohm -> LED -> D7 LOW sinks above the 20 mA test condition', () => {
    const bench = ledsInto([7], 100);
    const o = ok(solve(bench, { 7: 'output-low' }).o);
    const pin = o.pins![0]!;
    expect(-pin.current).toBeGreaterThan(0.02);
    const w = ratingWarnings(bench.snap, o, mcu(bench));
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ kind: 'operating', code: 'gpio_sink_current', limit: 0.02 });
  });

  it('a 5 V input reads HIGH with no warning; 6 V is beyond VCC + 0.5 V (absolute)', () => {
    const input = (volts: number) =>
      unoBench((b) => {
        const r = b.add('component.resistor');
        b.psu(volts, 0.1).ohms(r, 1000).wire('PSU1.positive', `${r}.a`);
        return [{ gpio: 2, component: r, terminal: 'b' }];
      });
    const at5 = input(5);
    const o5 = ok(solve(at5, {}).o);
    expect(classifyPadInput(o5.pins![0]!.voltage, padModelForBoard(UNO).logic)).toBe(1);
    expect(ratingWarnings(at5.snap, o5, mcu(at5))).toEqual([]);
    const at6 = input(6);
    const o6 = ok(solve(at6, {}).o);
    const w = ratingWarnings(at6.snap, o6, mcu(at6));
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ kind: 'absolute', code: 'gpio_input_overvoltage', limit: 5.5 });
    // The same 5 V on an ESP32 pad is over its 3.6 V range (the existing warning).
    const e5 = ok(solve(at5, {}, DEFAULT_BOARD).o);
    expect(ratingWarnings(at5.snap, e5, mcu(at5, DEFAULT_BOARD))[0]).toMatchObject({
      code: 'gpio_input_overvoltage',
      limit: 3.3 + 0.3, // the ESP32 BoardDef expression (Table 5-3), bit for bit
    });
  });
});

describe('Uno port-group and supply-pin sums (DS40002061B Table 30-1 notes 3-4, §30.1)', () => {
  it('nine pads of the B0-B5, D5-D7 group sourcing ~21 mA each exceed 150 mA (operating)', () => {
    const group = [5, 6, 7, 8, 9, 10, 11, 12, 13];
    const bench = ledsFrom(group, 100);
    const o = ok(solve(bench, high(group)).o);
    const rows = ratingWarnings(bench.snap, o, mcu(bench)).filter(
      (w) => w.code === 'gpio_port_current',
    );
    const total = o.pins!.reduce((a, p) => a + p.current, 0);
    expect(total).toBeGreaterThan(0.15);
    expect(total).toBeLessThan(0.2);
    expect(rows).toEqual([
      {
        component: UNO,
        kind: 'operating',
        model: UNO,
        code: 'gpio_port_current',
        value: total,
        limit: 0.15,
        channel: 'IOH:PB0,PB1,PB2,PB3,PB4,PB5,PD5,PD6,PD7',
        unreliable: true,
      },
    ]);
  });

  it('more than 200 mA sourced in total exceeds the VCC pin absolute maximum', () => {
    const all = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
    const bench = ledsFrom(all, 100);
    const o = ok(solve(bench, high(all)).o);
    const rows = ratingWarnings(bench.snap, o, mcu(bench)).filter(
      (w) => w.code === 'gpio_port_current',
    );
    expect(rows.map((w) => [w.channel, w.kind, w.limit])).toEqual([
      ['IOH:PB0,PB1,PB2,PB3,PB4,PB5,PD5,PD6,PD7', 'operating', 0.15],
      ['VCC', 'absolute', 0.2],
    ]);
  });

  it('five D0-D4 pads sinking ~20.6 mA each exceed that group 100 mA sink limit', () => {
    const group = [0, 1, 2, 3, 4];
    const bench = ledsInto(group, 100);
    const o = ok(solve(bench, low(group)).o);
    const rows = ratingWarnings(bench.snap, o, mcu(bench)).filter(
      (w) => w.code === 'gpio_port_current',
    );
    expect(rows.map((w) => [w.channel, w.kind, w.limit])).toEqual([
      ['IOL:PD0,PD1,PD2,PD3,PD4', 'operating', 0.1],
    ]);
  });
});

describe('guarantee bounds next to a logic part', () => {
  it('an Uno pad driving a logic gate is bounded with the Uno levels (slice 4; was board_not_bounded)', () => {
    const bench = unoBench((b) => {
      const g = b.add('logic.gate_and');
      b.psu(5, 0.5);
      const hi = b.rail(5.5);
      b.wire('PSU1.positive', `${g}.vcc`)
        .wire(`${g}.gnd`, 'GND1.ref')
        .wire(`${g}.b`, `${hi}.positive`);
      b.bleed('PSU1');
      const r = b.add('component.resistor');
      b.ohms(r, 1_000_000).wire(`${g}.y`, `${r}.a`).wire(`${r}.b`, 'GND1.ref');
      return [{ gpio: 2, component: g, terminal: 'a' }];
    });
    const o = solve(bench, { 2: 'output-high' }).o;
    expect(o.ok).toBe(false);
    // Every level held (V_OH min 4.2 V >= V_IH 3.5 V); the input is off the I_CC test voltages, so
    // the bench supply's current limit is refused by name (the existing S22-Q1 / S29-D1 rule).
    if (!o.ok)
      expect(o.error).toMatchObject({
        code: 'logic_supply_current_uncharacterized',
        detail: { check: 'limit', worst: 4.2, causes: expect.arrayContaining(['mcu_voh']) },
      });
    // The same circuit on the ESP32 is checked against the ESP32 bounds.
    const e = solve(bench, { 2: 'output-high' }, DEFAULT_BOARD).o;
    if (!e.ok) expect(e.error.detail?.causes ?? []).not.toContain('mcu_voh');
  });
});

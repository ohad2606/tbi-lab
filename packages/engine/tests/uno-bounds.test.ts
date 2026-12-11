/**
 * PLAN-UNO Phase 2 slice 4: the guarantee bounds (logic/bounds.ts) and the input reading with the
 * Uno pad (ATmega328P at VCC = 5 V), and the ESP32 unchanged next to it.
 *
 * Datasheet figures (Microchip DS40002061B Table 30-1, TA = 85 degC rows, as in boards/boardDef.ts):
 *   V_IL max 0.3 VCC = 1.5 V, V_IH min 0.6 VCC = 3.0 V; V_OH min 4.2 V at I_OH = -20 mA, V_OL max
 *   0.9 V at I_OL = 20 mA; I_IL / I_IH max 1 uA.
 * SN74LVC1G08 (SCES217AA §5.3 / §5.5): V_IH 0.7 V_CC at 4.5-5.5 V (3.5 V at 5 V), V_IL 0.3 V_CC;
 *   V_OH >= V_CC - 0.1 V at |I_OH| <= 100 uA (1.65-5.5 V); V_OL <= 0.1 V at 100 uA.
 *
 * Hand checks:
 *   gate at 5 V, Y HIGH into an Uno input: guaranteed Y >= 4.9 V >= V_IH 3.0 V -> reads HIGH.
 *   gate at 3.3 V: Y >= 3.2 V >= 3.0 V -> HIGH (a 3.3 V CMOS HIGH is ABOVE the ATmega's 0.6 VCC).
 *   gate at 3.0 V: Y nominal 3.0 V = V_IH, guaranteed only 2.9 V < 3.0 V -> not guaranteed.
 *   gate at 2.7 V: Y nominal 2.7 V lies in the 1.5-3.0 V band -> undefined (the ESP32, V_IH
 *     0.75 x 3.3 = 2.475 V, reads the same gate HIGH: guaranteed 2.6 V >= 2.475 V).
 *   Uno pad HIGH into a 5 V gate input: band [4.2, 5.0] V >= V_IH 3.5 V; LOW band [0, 0.9] V <=
 *     V_IL 1.5 V: both levels held; the input is off the I_CC test voltages (5.5 V or GND) and off
 *     the ΔI_CC bands (within 0.6 V of a rail: 4.2 < 4.4, 0.9 > 0.6), so the bench supply's current
 *     limit is refused by name (the existing S22-Q1 / S29-D1 rule, unchanged).
 */
import { describe, expect, it } from 'vitest';
import type { BoardId } from '@tbi-lab/domain';
import {
  DEFAULT_BOARD,
  EngineSession,
  ESP32_PAD,
  padBoundsFor,
  padInputLevel,
  padModelForBoard,
  type McuPinAttachment,
  type RuntimePinMode,
  type SolveOutcome,
  type SolveSuccess,
} from '../src/index.js';
import {
  ESP32_INPUT_LEAKAGE_A,
  ESP32_PAD_LIGHT_LOAD_A,
  ESP32_V_IH_V,
  ESP32_V_IL_V,
  ESP32_V_OL_MAX_V,
} from '../src/logic/bounds.js';
import { VDD_V, V_OH_CHAR_V } from '../src/esp32Gpio.js';
import { Bench } from './build.js';

const UNO: BoardId = 'board.arduino_uno_r3';
const UNO_PAD = padModelForBoard(UNO);

const ok = (o: SolveOutcome): SolveSuccess => {
  if (!o.ok) throw new Error(`expected success, got ${JSON.stringify(o.error)}`);
  return o;
};
const fails = (o: SolveOutcome) => {
  if (o.ok) throw new Error('expected a refusal');
  return o.error;
};

function run(
  b: Bench,
  pins: McuPinAttachment[],
  modes: Record<number, RuntimePinMode>,
  board: BoardId = UNO,
) {
  const s = new EngineSession(b.snapshot(), { pins, board });
  for (const [g, m] of Object.entries(modes)) {
    const e = s.setPinMode(Number(g), m);
    if (e) throw new Error(JSON.stringify(e));
  }
  return { s, o: s.solve() };
}

/**
 * SN74LVC1G08 at `vcc` (PSU1, bled), input A at the 5.5 V rail (bled) and B at `b` ('rail' or
 * GND), Y -> the MCU pin 2 (input). Inputs at 5.5 V / GND: the I_CC test condition holds.
 */
function gateIntoPad(vcc: number, b: 'rail' | 'gnd') {
  const bench = new Bench();
  const g = bench.add('logic.gate_and');
  bench.psu(vcc, 0.1).wire('PSU1.negative', 'GND1.ref');
  bench.bleed('PSU1');
  const hi = bench.rail(5.5);
  bench.bleed(hi);
  bench
    .wire('PSU1.positive', `${g}.vcc`)
    .wire(`${g}.gnd`, 'GND1.ref')
    .wire(`${g}.a`, `${hi}.positive`)
    .wire(`${g}.b`, b === 'rail' ? `${hi}.positive` : 'GND1.ref');
  return { bench, g, pins: [{ gpio: 2, component: g, terminal: 'y' }] };
}

/** MCU pin 2 -> gate input A; B at the 5.5 V rail; gate at 5 V; Y -> 1 MOhm -> GND. */
function padIntoGate(loadOhm?: number) {
  const bench = new Bench();
  const g = bench.add('logic.gate_and');
  bench.psu(5, 0.5).wire('PSU1.negative', 'GND1.ref');
  bench.bleed('PSU1');
  const hi = bench.rail(5.5);
  bench.bleed(hi);
  bench
    .wire('PSU1.positive', `${g}.vcc`)
    .wire(`${g}.gnd`, 'GND1.ref')
    .wire(`${g}.b`, `${hi}.positive`);
  const r = bench.add('component.resistor');
  bench.ohms(r, 1_000_000).wire(`${g}.y`, `${r}.a`).wire(`${r}.b`, 'GND1.ref');
  if (loadOhm !== undefined) {
    const rl = bench.add('component.resistor');
    bench.ohms(rl, loadOhm).wire(`${g}.a`, `${rl}.a`).wire(`${rl}.b`, 'GND1.ref');
  }
  return { bench, g, pins: [{ gpio: 2, component: g, terminal: 'a' }] };
}

/** A bench source of `volts` through 1 kOhm into MCU pin 2 (input). */
function sourceIntoPad(volts: number) {
  const bench = new Bench();
  bench.wire('PSU1.negative', 'GND1.ref');
  const r = bench.add('component.resistor');
  bench.psu(volts, 0.1).ohms(r, 1000).wire('PSU1.positive', `${r}.a`);
  return { bench, pins: [{ gpio: 2, component: r, terminal: 'b' }] };
}

describe('pad bounds from the board definition', () => {
  it('the ESP32 bounds are the constants bounds.ts used before, bit for bit', () => {
    const b = padBoundsFor('board.esp32_devkitc_wroom32');
    expect(Object.is(b.vddV, VDD_V)).toBe(true);
    expect(Object.is(b.vihV, ESP32_V_IH_V)).toBe(true);
    expect(Object.is(b.vilV, ESP32_V_IL_V)).toBe(true);
    expect(Object.is(b.vohMinV, V_OH_CHAR_V)).toBe(true);
    expect(Object.is(b.volMaxV, ESP32_V_OL_MAX_V)).toBe(true);
    expect(Object.is(b.inputLeakageA, ESP32_INPUT_LEAKAGE_A)).toBe(true);
    expect(Object.is(b.lightLoadA, ESP32_PAD_LIGHT_LOAD_A)).toBe(true);
  });

  it('the Uno bounds are DS40002061B Table 30-1 at VCC = 5 V', () => {
    const b = padBoundsFor(UNO);
    expect(b).toMatchObject({
      board: UNO,
      vddV: 5,
      vohMinV: 4.2,
      volMaxV: 0.9,
      inputLeakageA: 1e-6,
    });
    expect(b.vihV).toBeCloseTo(3.0, 12);
    expect(b.vilV).toBeCloseTo(1.5, 12);
    // S30-L1 light-load envelope, reused (conservative: well inside the 20 mA test condition).
    expect(b.lightLoadA).toBe(100e-6);
  });
});

describe('an Uno input reading a logic output (5 V ATmega328P thresholds)', () => {
  it('a 5 V gate output HIGH reads HIGH; LOW reads LOW (both guaranteed)', () => {
    const hi = gateIntoPad(5, 'rail');
    const oh = ok(run(hi.bench, hi.pins, {}).o);
    expect(oh.components[hi.g]!.state).toMatchObject({ gateOutput: 'high', supplyV: 5 });
    expect(oh.pins![0]!.voltage).toBeGreaterThan(4.9);
    expect(padInputLevel(oh.pins![0]!, UNO_PAD)).toBe(1);

    const lo = gateIntoPad(5, 'gnd');
    const ol = ok(run(lo.bench, lo.pins, {}).o);
    expect(ol.components[lo.g]!.state).toMatchObject({ gateOutput: 'low' });
    expect(ol.pins![0]!.voltage).toBeLessThan(0.1);
    expect(padInputLevel(ol.pins![0]!, UNO_PAD)).toBe(0);
  });

  it('a 3.3 V gate output HIGH is guaranteed >= 3.2 V >= V_IH 3.0 V: reads HIGH', () => {
    const { bench, pins } = gateIntoPad(3.3, 'rail');
    const o = ok(run(bench, pins, {}).o);
    // 3.3 V less the drop of the pad's leakage load (< 1 mV).
    expect(o.pins![0]!.voltage).toBeGreaterThan(3.29);
    expect(o.pins![0]!.voltage).toBeLessThanOrEqual(3.3);
    expect(padInputLevel(o.pins![0]!, UNO_PAD)).toBe(1);
  });

  it('a 3.0 V gate output: nominal just under V_IH 3.0 V (the pad leakage load), guaranteed only 2.9 V: refused, never read', () => {
    const { bench, g, pins } = gateIntoPad(3.0, 'rail');
    const e = fails(run(bench, pins, {}).o);
    expect(e).toMatchObject({
      code: 'logic_mcu_input_not_guaranteed',
      components: [g],
      param: 'gpio2',
      detail: { gpio: 2, level: 'undefined' },
    });
    const d = e.detail as { vih: number; value: number };
    expect(d.vih).toBeCloseTo(3.0, 12);
    expect(d.value).toBeGreaterThan(2.99);
    expect(d.value).toBeLessThan(3.0);
  });

  it('a 2.7 V gate output lies in the undefined band (1.5-3.0 V): refused; the ESP32 reads it HIGH', () => {
    const { bench, g, pins } = gateIntoPad(2.7, 'rail');
    const e = fails(run(bench, pins, {}).o);
    expect(e).toMatchObject({
      code: 'logic_mcu_input_not_guaranteed',
      components: [g],
      param: 'gpio2',
      detail: { gpio: 2, level: 'undefined' },
    });
    expect((e.detail as { vil: number }).vil).toBeCloseTo(1.5, 12);
    expect((e.detail as { vih: number }).vih).toBeCloseTo(3.0, 12);
    // The same circuit on the ESP32: guaranteed >= 2.6 V >= V_IH 2.475 V.
    const esp = ok(run(bench, pins, {}, DEFAULT_BOARD).o);
    expect(padInputLevel(esp.pins![0]!, ESP32_PAD)).toBe(1);
  });
});

describe('an Uno output pad driving a logic input', () => {
  it('HIGH [4.2, 5] V and LOW [0, 0.9] V both hold against a 5 V gate; the supply limit is refused by name (inputs off the I_CC test voltages)', () => {
    const { bench, g, pins } = padIntoGate();
    for (const mode of ['output-high', 'output-low'] as const) {
      const e = fails(run(bench, pins, { 2: mode }).o);
      // Every level check held: only the current-limit check (deferred to the end) refuses.
      expect(e).toMatchObject({
        code: 'logic_supply_current_uncharacterized',
        components: [g, 'PSU1'],
        detail: { check: 'limit' },
      });
      expect(e.detail?.causes).toContain(mode === 'output-high' ? 'mcu_voh' : 'mcu_vol');
      expect(e.detail?.causes).not.toContain(mode === 'output-high' ? 'esp32_voh' : 'esp32_vol');
      expect((e.detail as { worst: number }).worst).toBe(mode === 'output-high' ? 4.2 : 0.9);
    }
  });

  it('a pad that also carries a 4.7 kOhm load is beyond the light-load envelope: refused by name', () => {
    const { bench, pins } = padIntoGate(4700);
    const e = fails(run(bench, pins, { 2: 'output-high' }).o);
    expect(e).toMatchObject({
      code: 'logic_mcu_output_uncharacterized',
      param: 'gpio2',
      detail: { gpio: 2, level: 'high', limit: 100e-6 },
    });
  });

  it('Uno LOW into a 3.3 V gate: guaranteed V_OL 0.9 V > V_IL 0.8 V (3.0-3.6 V row): refused, cause mcu_vol', () => {
    // The ATmega guarantees V_OL only at its 20 mA test point (0.9 V); TBI never assumes the
    // lighter-load level a real pad would show. HIGH [4.2, 5] V is inside the 5.5 V input range.
    const bench = new Bench();
    const g = bench.add('logic.gate_and');
    bench.psu(3.3, 0.5).wire('PSU1.negative', 'GND1.ref');
    bench.bleed('PSU1');
    const hi = bench.rail(5.5);
    bench.bleed(hi);
    bench
      .wire('PSU1.positive', `${g}.vcc`)
      .wire(`${g}.gnd`, 'GND1.ref')
      .wire(`${g}.b`, `${hi}.positive`);
    const r = bench.add('component.resistor');
    bench.ohms(r, 1_000_000).wire(`${g}.y`, `${r}.a`).wire(`${r}.b`, 'GND1.ref');
    const pins = [{ gpio: 2, component: g, terminal: 'a' }];
    const e = fails(run(bench, pins, { 2: 'output-low' }).o);
    expect(e).toMatchObject({
      code: 'logic_input_not_guaranteed',
      components: [g],
      param: 'a',
      detail: { level: 'low', causes: expect.arrayContaining(['mcu_vol']), pads: [2] },
    });
    expect(e.detail?.causes).not.toContain('esp32_vol');
    expect((e.detail as { vil: number }).vil).toBeCloseTo(0.8, 12);
  });
});

describe('an Uno input reading a plain source (no logic part: no bounds)', () => {
  it('3.3 V reads HIGH (>= 3.0 V); 2.5 V is undefined on the Uno and HIGH on the ESP32; 1.5 V reads LOW', () => {
    const level = (volts: number, board: BoardId) => {
      const { bench, pins } = sourceIntoPad(volts);
      const r = run(bench, pins, {}, board);
      const o = ok(r.o);
      // The engine solves and reports the voltage; the level is the board's classification.
      expect(o.pins![0]!.levelUndefined).toBeUndefined();
      return padInputLevel(o.pins![0]!, r.s.padModel);
    };
    expect(level(5, UNO)).toBe(1);
    expect(level(3.3, UNO)).toBe(1);
    expect(level(2.5, UNO)).toBe('undefined');
    expect(level(2.5, DEFAULT_BOARD)).toBe(1);
    expect(level(1.5, UNO)).toBe(0);
    expect(level(1.6, UNO)).toBe('undefined');
  });

  it('a floating Uno input has no level, whatever its numerical voltage', () => {
    const bench = new Bench();
    bench.wire('PSU1.negative', 'GND1.ref');
    const r = bench.add('component.resistor');
    bench.psu(5, 0.1, false).ohms(r, 1000);
    const pins = [{ gpio: 2, component: r, terminal: 'b' }];
    const run1 = run(bench, pins, {});
    const p = ok(run1.o).pins![0]!;
    expect(p.levelUndefined).toBe('floating');
    expect(padInputLevel(p, run1.s.padModel)).toBe('undefined');
  });

  it('the session exposes its board pad model (the ESP32 keeps its very instance)', () => {
    const { bench, pins } = sourceIntoPad(5);
    expect(new EngineSession(bench.snapshot(), { pins }).padModel).toBe(ESP32_PAD);
    expect(new EngineSession(bench.snapshot(), { pins, board: UNO }).padModel).toBe(UNO_PAD);
  });
});

describe('PLAN-UNO stream B: a logic refusal names a non-ESP32 board (detail.board)', () => {
  it('an Uno refusal carries board = the Uno; the same circuit on the ESP32 carries no board key', () => {
    const { bench, pins } = padIntoGate(4700);
    const uno = fails(run(bench, pins, { 2: 'output-high' }).o);
    expect(uno.code).toBe('logic_mcu_output_uncharacterized');
    expect(uno.detail).toMatchObject({ board: UNO, gpio: 2 });
    const esp = fails(run(bench, pins, { 2: 'output-high' }, DEFAULT_BOARD).o);
    expect(esp.code.startsWith('logic_')).toBe(true);
    expect(esp.detail).not.toHaveProperty('board');
  });

  it('an Uno floating-input refusal names the board next to its input-mode pads', () => {
    const { bench, pins } = padIntoGate();
    const e = fails(run(bench, pins, {}).o);
    expect(e).toMatchObject({ code: 'logic_input_floating', detail: { pads: [2], board: UNO } });
  });
});

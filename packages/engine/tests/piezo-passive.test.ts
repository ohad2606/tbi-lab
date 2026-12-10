/**
 * PLAN-UNO Phase 6 S3 (EX-05, DEC-60(3)): the passive piezo transducer (Same Sky CPT-3095C-300,
 * parts/piezo.ts). The datasheet gives a capacitance (21-39 nF) and a 30 Vp-p operating maximum,
 * no DC resistance: in the DC operating point it is open, and it never claims to sound there.
 */
import { describe, expect, it } from 'vitest';
import { CATALOG, CATALOG_ORDER } from '@tbi-lab/domain';
import {
  EngineSession,
  FIVE_VOLT_AUDIT,
  PIEZO_CPT_3095C_300,
  partModel,
  ratingWarnings,
  type SolveOutcome,
  type SolveSuccess,
} from '../src/index.js';
import { Bench } from './build.js';

const UNO = 'board.arduino_uno_r3' as const;
const ok = (o: SolveOutcome): SolveSuccess => {
  if (!o.ok) throw new Error(JSON.stringify(o.error));
  return o;
};

/** An Uno pad D8 on the piezo's positive lead; the negative lead to GND unless `float`. */
function onPad(float = false) {
  const b = new Bench();
  b.psu(5, 0.1, false).wire('PSU1.negative', 'GND1.ref');
  const pz = b.add('component.piezo_passive');
  if (!float) b.wire(`${pz}.negative`, 'GND1.ref');
  const snap = b.snapshot();
  const mcu = { pins: [{ gpio: 8, component: pz, terminal: 'positive' }], board: UNO };
  return { pz, snap, mcu, s: new EngineSession(snap, mcu) };
}

describe('passive piezo CPT-3095C-300: datasheet figures', () => {
  it('carries the datasheet values (p.1 and p.2)', () => {
    expect(PIEZO_CPT_3095C_300).toEqual({
      capacitanceF: [21e-9, 30e-9, 39e-9],
      maxVpp: 30,
      ratedHz: 2500,
      responseHz: [20, 20_000],
    });
  });

  it('is a catalog type that is NOT in the palette order, with a 5 V audit row', () => {
    expect(CATALOG['component.piezo_passive'].terminals.map((t) => t.id)).toEqual([
      'positive',
      'negative',
    ]);
    expect(CATALOG_ORDER).not.toContain('component.piezo_passive');
    expect(FIVE_VOLT_AUDIT['component.piezo_passive'].status).toBe('passive');
    expect(partModel('component.piezo_passive')?.timeDependent).toBeUndefined();
  });
});

describe('passive piezo at DC (open circuit)', () => {
  it('on an Uno pad driven HIGH: no current, the full pad voltage across it, silent', () => {
    const { pz, snap, mcu, s } = onPad();
    s.setPinMode(8, 'output-high');
    const o = ok(s.solve());
    const r = o.components[pz]!;
    const pin = o.pins!.find((p) => p.gpio === 8)!;
    expect(r.current).toBe(0);
    expect(r.voltage).toBe(pin.voltage);
    expect(r.voltage!).toBeGreaterThan(4.9); // an unloaded pad: no drop in the driver
    expect(Math.abs(pin.current)).toBeLessThan(1e-9);
    expect(r.state).toEqual({ sounding: false });
    expect(ratingWarnings(snap, o, mcu)).toEqual([]);
    s.setPinMode(8, 'output-low');
    const low = ok(s.solve()).components[pz]!;
    expect(Math.abs(low.voltage!)).toBeLessThan(1e-9);
    expect(low.state).toEqual({ sounding: false });
  });

  it('with the negative lead unconnected: no defined voltage across it (never a guess)', () => {
    const { pz, s } = onPad(true);
    s.setPinMode(8, 'output-high');
    const r = ok(s.solve()).components[pz]!;
    expect(r.terminals!.negative).toBeNull();
    expect(r.voltage).toBeNull();
    expect(r.current).toBe(0);
  });

  it('on an input pad (nothing drives the net): no defined voltage, not the numerical reference', () => {
    const { pz, s } = onPad();
    s.setPinMode(8, 'input');
    const r = ok(s.solve()).components[pz]!;
    expect(r.terminals!.positive).toBeNull();
    expect(r.voltage).toBeNull();
  });

  it('above the 30 Vp-p operating maximum: an unrated voltage row (no damage threshold published)', () => {
    // +20 V on the positive lead, -20 V on the negative lead (a second supply reversed): 40 V.
    const b = new Bench();
    b.psu(20, 0.1).wire('PSU1.negative', 'GND1.ref');
    const neg = b.add('instrument.lab_psu');
    b.set(neg, 'setpointVoltage', { value: 20, unit: 'volt' })
      .set(neg, 'currentLimit', { value: 0.1, unit: 'ampere' })
      .set(neg, 'outputEnabled', true);
    const pz = b.add('component.piezo_passive');
    b.wire('PSU1.positive', `${pz}.positive`).wire(`${neg}.positive`, 'GND1.ref');
    b.wire(`${neg}.negative`, `${pz}.negative`);
    b.bleed('PSU1');
    b.bleed(neg);
    const snap = b.snapshot();
    const o = ok(new EngineSession(snap).solve());
    expect(o.components[pz]!.voltage).toBeCloseTo(40, 9);
    const rows = ratingWarnings(snap, o).filter((w) => w.component === pz);
    expect(rows.map((w) => [w.code, w.kind, w.value, w.limit])).toEqual([
      ['voltage', 'unrated', o.components[pz]!.voltage, 30],
    ]);
  });

  it('the voltage row applies to either polarity and not at or below 30 V', () => {
    const ratings = partModel('component.piezo_passive')!.ratings!;
    const at = (voltage: number | null) =>
      ratings(
        {},
        { id: 'BZ1', type: 'component.piezo_passive', current: 0, voltage, terminals: {} },
      );
    expect(at(30)).toEqual([]);
    expect(at(-30)).toEqual([]);
    expect(at(null)).toEqual([]);
    expect(at(-31)).toEqual([{ kind: 'unrated', code: 'voltage', value: 31, limit: 30 }]);
  });
});

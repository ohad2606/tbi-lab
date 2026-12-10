/**
 * PLAN-UNO Phase 2 slice 3: the 5 V audit (src/fiveVoltAudit.ts, docs/design/FIVE-VOLT-AUDIT.md).
 * Every component type has a row; each row's supply range is the model's own (no number typed in
 * the table); a part the datasheet does not cover at 5 V is refused by name; and parts that are
 * valid at 5 V but draw more than a pin may give are flagged on the Uno pad, never solved silently.
 */
import { describe, expect, it } from 'vitest';
import { CATALOG } from '@tbi-lab/domain';
import { EngineSession, FIVE_VOLT_AUDIT, ratingWarnings } from '../src/index.js';
import { Bench } from './build.js';

const UNO = 'board.arduino_uno_r3' as const;

describe('5 V audit table', () => {
  it('has exactly one row per catalog component type', () => {
    expect(Object.keys(FIVE_VOLT_AUDIT).sort()).toEqual(Object.keys(CATALOG).sort());
  });

  it('valid-5v rows include 5 V in their datasheet supply range; refused-5v rows exclude it', () => {
    for (const [type, row] of Object.entries(FIVE_VOLT_AUDIT)) {
      if (row.status === 'valid-5v' || row.status === 'refused-5v') {
        expect(row.supplyV, type).toBeDefined();
        const [lo, hi] = row.supplyV!;
        expect(lo <= 5 && 5 <= hi, type).toBe(row.status === 'valid-5v');
      } else expect(row.supplyV, type).toBeUndefined();
    }
  });
});

describe('5 V behaviour of the flagged parts', () => {
  it('SN74LVC08A at a 5 V supply is refused (operating 1.65-3.6 V), not solved', () => {
    const b = new Bench();
    const q = b.add('logic.quad_and');
    b.psu(5, 0.1).wire('PSU1.negative', 'GND1.ref');
    b.wire('PSU1.positive', `${q}.vcc`).wire(`${q}.gnd`, 'GND1.ref');
    for (const i of ['a1', 'b1', 'a2', 'b2', 'a3', 'b3', 'a4', 'b4'])
      b.wire(`${q}.${i}`, 'GND1.ref');
    b.bleed('PSU1');
    const o = new EngineSession(b.snapshot()).solve();
    expect(o.ok).toBe(false);
    if (!o.ok) expect(o.error.code).toBe('logic_supply_uncharacterized');
  });

  /** Pad D8 HIGH straight into a two-terminal load to GND. */
  const fromPad = (type: 'component.buzzer' | 'component.relay', plus: string, minus: string) => {
    const b = new Bench();
    b.psu(5, 0.1, false).wire('PSU1.negative', 'GND1.ref');
    const p = b.add(type);
    b.wire(`${p}.${minus}`, 'GND1.ref');
    // The relay's contacts need a reference too (an unwired contact side is a floating island).
    if (type === 'component.relay') b.wire(`${p}.com`, 'GND1.ref');
    const snap = b.snapshot();
    const mcu = { pins: [{ gpio: 8, component: p, terminal: plus }], board: UNO };
    const s = new EngineSession(snap, mcu);
    s.setPinMode(8, 'output-high');
    const o = s.solve();
    if (!o.ok) throw new Error(JSON.stringify(o.error));
    return ratingWarnings(snap, o, mcu).filter((w) => w.gpio === 8);
  };

  it('a buzzer from an Uno pin draws above the 20 mA test condition: flagged (operating)', () => {
    const w = fromPad('component.buzzer', 'positive', 'negative');
    expect(w.map((x) => [x.code, x.kind, x.limit])).toEqual([
      ['gpio_source_current', 'operating', 0.02],
    ]);
  });

  it('a 5 V relay coil from an Uno pin exceeds the 40 mA absolute maximum: flagged', () => {
    const w = fromPad('component.relay', 'coil1', 'coil2');
    expect(w.map((x) => [x.code, x.kind, x.limit])).toEqual([
      ['gpio_source_current', 'absolute', 0.04],
    ]);
  });
});

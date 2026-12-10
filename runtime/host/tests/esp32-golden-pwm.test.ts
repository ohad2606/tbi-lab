/**
 * PLAN-UNO Phase 2: the ESP32 golden suite, PWM half (the engine half is
 * packages/engine/tests/esp32-golden.test.ts, same rules: bit-exact, a changed golden file is a
 * finding, never a quiet regeneration).
 *
 * The real PWM electrical path (runtime/host/pwmElectrical.ts, architecture A1): the engine's two
 * operating points of a pad switching an LED + resistor, combined by `combinePwm` at several
 * duties; plus a watched input pad that a PWM output moves through the V_IL..V_IH band (the
 * consumer of the input thresholds on the host side).
 */
import { describe, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { EngineSession, type SolveSuccess } from '@tbi-lab/engine';
import { combinePwm } from '../pwmElectrical.js';
import { Circuit } from './r1-support.js';
import { expectGolden } from '../../../packages/engine/tests/golden.js';

const GOLDEN = fileURLToPath(new URL('./golden/esp32-pwm.golden.json', import.meta.url));

function strip(o: SolveSuccess): Record<string, unknown> {
  const { snapshotId: _id, ...rest } = o;
  return rest;
}

/** Solve with every pad low and each pad high alone, then combine (as r4-electrical.test.ts). */
function points(c: Circuit, pads: { gpio: number; duty: number }[], watched: number[] = []) {
  const req = c.request('0'.repeat(64));
  const e = new EngineSession(req.circuit, { pins: req.attachments });
  const solve = (high: number[]) => {
    for (const p of pads)
      e.setPinMode(p.gpio, high.includes(p.gpio) ? 'output-high' : 'output-low');
    const o = e.solve();
    if (!o.ok) throw new Error(JSON.stringify(o.error));
    return o;
  };
  const low = solve([]);
  const single = pads.map((p) => solve([p.gpio]));
  const types = Object.fromEntries(req.circuit.components.map((x) => [x.id, x.type]));
  const r = combinePwm(
    pads.map((p) => ({ ...p, periodNs: 1e6, highNs: p.duty * 1e6 })),
    low,
    single,
    null,
    types,
    new Map(),
    undefined,
    undefined,
    (gpio) => watched.includes(gpio),
  );
  return { outcome: strip(r.outcome), problems: r.problems };
}

function record(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const duty of [0.1, 0.25, 0.5, 0.75]) {
    const c = new Circuit();
    const r = c.add('component.resistor');
    const d = c.add('component.led');
    c.ohms(r, 220).wire(`${r}.b`, `${d}.anode`).wire(`${d}.cathode`, 'GND1.ref').pad(2, `${r}.a`);
    out[`led220Duty${duty}`] = points(c, [{ gpio: 2, duty }]);
  }
  // GPIO18 PWM -> 1 k -> GPIO5 (watched input) -> 1 k -> GND: the high point puts GPIO5 near
  // 1.65 V (inside the band), the low point at 0 V.
  const c = new Circuit();
  const r1 = c.add('component.resistor');
  const r2 = c.add('component.resistor');
  c.ohms(r1, 1000).ohms(r2, 1000).wire(`${r1}.b`, `${r2}.a`).wire(`${r2}.b`, 'GND1.ref');
  c.pad(18, `${r1}.a`).pad(5, `${r1}.b`);
  out.watchedInputInBand = points(c, [{ gpio: 18, duty: 0.5 }], [5]);
  out.unwatchedInputInBand = points(c, [{ gpio: 18, duty: 0.5 }]);
  return out;
}

describe('ESP32 golden suite (PWM, host)', () => {
  it('every recorded PWM case is bit-identical to golden/esp32-pwm.golden.json', () => {
    expectGolden(GOLDEN, record());
  });
});

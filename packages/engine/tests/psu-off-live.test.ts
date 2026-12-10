/**
 * BACKLOG (day2202): switching a bench supply OFF live while a part with a constant-current supply
 * load is powered from it. The part's settled state from the previous solve (powered) must not
 * leave its supply sink on an island with no voltage reference: the circuit keeps solving, the
 * part is reported unpowered and its supply current is 0.
 */
import { describe, expect, it } from 'vitest';
import { EngineSession, type SolveOutcome, type SolveSuccess } from '../src/index.js';
import { Bench, boardBench } from './build.js';

const ok = (o: SolveOutcome): SolveSuccess => {
  if (!o.ok) throw new Error(`expected success, got ${o.error.code}`);
  return o;
};

/** PSU1 (5 V, 200 mA) + -> the part's supply pin; part GND and PSU1- -> GND1. */
function supplied(type: Parameters<Bench['add']>[0], vcc: string) {
  const b = new Bench();
  const p = b.add(type);
  b.psu(5, 0.2).wire('PSU1.positive', `${p}.${vcc}`).wire(`${p}.gnd`, 'GND1.ref');
  b.wire('PSU1.negative', 'GND1.ref');
  return { b, p };
}

const cases = [
  ['sensor.hc_sr04', 'vcc'],
  ['sensor.dht22', 'vdd'],
  ['sensor.pir_hc_sr501', 'vcc'],
  ['display.lcd1602_i2c', 'vcc'],
] as const;

describe('PSU output switched off live under a powered constant-current load', () => {
  for (const [type, vcc] of cases) {
    it(`${type}: keeps solving, reports the part unpowered, then powers it again`, () => {
      const { b, p } = supplied(type, vcc);
      const s = new EngineSession(b.snapshot());
      const on = ok(s.solve());
      expect(on.components[p]!.state).toMatchObject({ powered: true });
      expect(s.applyPsuControl('PSU1', { outputEnabled: false }, 1)).toBeNull();
      const off = ok(s.solve());
      expect(off.components[p]!.state).toMatchObject({ powered: false });
      expect(off.components[p]!.currents!.supply).toBe(0);
      expect(s.applyPsuControl('PSU1', { outputEnabled: true }, 2)).toBeNull();
      const back = ok(s.solve());
      expect(back.components[p]!.state).toMatchObject({ powered: true });
    });
  }

  it('HC-SR501 with motion (its output regulator fed from VCC, OUT open): keeps solving', () => {
    const { b, p } = supplied('sensor.pir_hc_sr501', 'vcc');
    b.set(p, 'motion', true);
    const s = new EngineSession(b.snapshot());
    expect(ok(s.solve()).components[p]!.state).toMatchObject({ powered: true });
    expect(s.applyPsuControl('PSU1', { outputEnabled: false }, 1)).toBeNull();
    const off = ok(s.solve());
    expect(off.components[p]!.state).toMatchObject({ powered: false });
    expect(off.components[p]!.currents!.supply).toBe(0);
  });
});

/** The curated ESP32 wiring: TRIG <- GPIO5; ECHO -> 1 kΩ -> GPIO18 -> 2 kΩ -> GND. */
function ultrasonicOnEsp32() {
  return boardBench((b, u) => {
    const s = b.add('sensor.hc_sr04');
    const r1 = b.add('component.resistor');
    const r2 = b.add('component.resistor');
    b.psu(5, 0.2).wire('PSU1.positive', `${s}.vcc`).wire(`${s}.gnd`, 'GND1.ref');
    b.wire(`${s}.trig`, `${u}.gpio5`).ohms(r1, 1000).ohms(r2, 2000);
    b.wire(`${s}.echo`, `${r1}.a`).wire(`${r1}.b`, `${u}.gpio18`);
    b.wire(`${r1}.b`, `${r2}.a`).wire(`${r2}.b`, 'GND1.ref');
  });
}

describe('HC-SR04 behind ESP32 pads: PSU output switched off live', () => {
  for (const echo of ['low', 'high'] as const) {
    it(`ECHO ${echo}: the module goes unpowered, ECHO is no longer driven, no singular stop`, () => {
      const bb = ultrasonicOnEsp32();
      const s = new EngineSession(bb.projected, { pins: bb.pins });
      s.setPinMode(5, 'output-low');
      expect(s.setPartRuntime('U2', 'echo', echo)).toBeNull();
      const on = ok(s.solve());
      expect(on.components.U2!.state).toEqual({ powered: true, output: echo });
      expect(s.applyPsuControl('PSU1', { outputEnabled: false }, 1)).toBeNull();
      const off = ok(s.solve());
      expect(off.components.U2!.state).toEqual({ powered: false, output: 'off' });
      expect(off.components.U2!.currents).toEqual({ supply: 0, output: 0 });
      expect(off.components.U2!.terminals!.vcc).toBeNull();
      // Nothing drives the ECHO divider any more: GPIO18 sits at GND through the 2 kΩ.
      expect(off.pins!.find((p) => p.gpio === 18)!.voltage).toBeCloseTo(0, 12);
      expect(off.components.PSU1!.mode).toBe('off');
      // The same circuit solved from scratch with the supply off gives the same result.
      const cold = new EngineSession(bb.projected, { pins: bb.pins });
      cold.setPinMode(5, 'output-low');
      cold.setPartRuntime('U2', 'echo', echo);
      expect(cold.applyPsuControl('PSU1', { outputEnabled: false }, 1)).toBeNull();
      const fresh = ok(cold.solve());
      expect(fresh.components.U2).toEqual(off.components.U2);
      expect(fresh.pins).toEqual(off.pins);
    });
  }
});

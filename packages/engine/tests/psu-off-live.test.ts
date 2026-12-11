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

/**
 * Follow-up (day2202 row, 2026-12-11): the supply rail also feeds a passive load — a power LED
 * through 330 Ω, or a 1 kΩ bleeder. Switched off (PSU output or a series toggle switch), the rail
 * still reaches GND through that load, so the module is not "isolated"; but only resistors, LEDs
 * and contacts are left on it, which can deliver no current: the rail sits at 0 V and the module is
 * unpowered. Before: the stale powered state forced its 15 mA working current backwards through
 * the reverse-biased LED: no_convergence. (The bleeder cases settled before too, through a
 * discarded pass with the rail 15 V below GND; they guard the new check. The ESP32-pad cases also
 * solved before; they guard that pads keep counting as sources.)
 */
describe('Supply switched off live, the rail still loaded by passive parts', () => {
  const loads = {
    'power LED + 330 Ω': (b: Bench, p: string, vcc: string) => {
      const r = b.add('component.resistor');
      const d = b.add('component.led');
      b.ohms(r, 330).wire(`${p}.${vcc}`, `${r}.a`).wire(`${r}.b`, `${d}.anode`);
      b.wire(`${d}.cathode`, 'GND1.ref');
    },
    '1 kΩ bleeder': (b: Bench, p: string, vcc: string) => {
      const r = b.add('component.resistor');
      b.ohms(r, 1000).wire(`${p}.${vcc}`, `${r}.a`).wire(`${r}.b`, 'GND1.ref');
    },
  };
  const build = (
    type: (typeof cases)[number][0],
    vcc: string,
    load: keyof typeof loads,
    sw: boolean,
  ) => {
    const b = new Bench();
    const p = b.add(type);
    b.psu(5, 0.2).wire(`${p}.gnd`, 'GND1.ref').wire('PSU1.negative', 'GND1.ref');
    let s = '';
    if (sw) {
      s = b.add('component.toggle_switch');
      b.set(s, 'closed', true).wire('PSU1.positive', `${s}.a`).wire(`${s}.b`, `${p}.${vcc}`);
    } else b.wire('PSU1.positive', `${p}.${vcc}`);
    loads[load](b, p, vcc);
    return { b, p, s };
  };
  const switchOff = (e: EngineSession, sw: string, rev: number) =>
    sw
      ? e.applyControl(sw, { closed: false }, rev)
      : e.applyPsuControl('PSU1', { outputEnabled: false }, rev);
  for (const [type, vcc] of cases)
    for (const load of Object.keys(loads) as (keyof typeof loads)[])
      for (const sw of [false, true])
        it(`${type}, ${load}, ${sw ? 'series switch opened' : 'PSU output off'}: unpowered at 0 V, as a cold solve`, () => {
          const { b, p, s } = build(type, vcc, load, sw);
          const live = new EngineSession(b.snapshot());
          expect(ok(live.solve()).components[p]!.state).toMatchObject({ powered: true });
          expect(switchOff(live, s, 1)).toBeNull();
          const off = ok(live.solve());
          expect(off.components[p]!.state).toMatchObject({ powered: false });
          expect(off.components[p]!.currents!.supply).toBe(0);
          expect(off.components[p]!.terminals![vcc]).toBe(0);
          const cold = new EngineSession(b.snapshot());
          expect(switchOff(cold, s, 1)).toBeNull();
          expect(ok(cold.solve()).components).toEqual(off.components);
          // Back on: powered again.
          expect(
            sw
              ? live.applyControl(s, { closed: true }, 2)
              : live.applyPsuControl('PSU1', { outputEnabled: true }, 2),
          ).toBeNull();
          expect(ok(live.solve()).components[p]!.state).toMatchObject({ powered: true });
        });
});

describe('HC-SR04 behind ESP32 pads, a power LED on its rail: PSU output switched off live', () => {
  for (const echo of ['low', 'high'] as const)
    it(`ECHO ${echo}: unpowered, ECHO undriven, GPIO18 at 0 V, as a cold solve`, () => {
      const bb = boardBench((b, u) => {
        const s = b.add('sensor.hc_sr04');
        const r1 = b.add('component.resistor');
        const r2 = b.add('component.resistor');
        const r3 = b.add('component.resistor');
        const d = b.add('component.led');
        b.psu(5, 0.2).wire('PSU1.positive', `${s}.vcc`).wire(`${s}.gnd`, 'GND1.ref');
        b.wire(`${s}.trig`, `${u}.gpio5`).ohms(r1, 1000).ohms(r2, 2000).ohms(r3, 330);
        b.wire(`${s}.echo`, `${r1}.a`).wire(`${r1}.b`, `${u}.gpio18`);
        b.wire(`${r1}.b`, `${r2}.a`).wire(`${r2}.b`, 'GND1.ref');
        b.wire(`${s}.vcc`, `${r3}.a`)
          .wire(`${r3}.b`, `${d}.anode`)
          .wire(`${d}.cathode`, 'GND1.ref');
      });
      const run = (live: boolean) => {
        const s = new EngineSession(bb.projected, { pins: bb.pins });
        s.setPinMode(5, 'output-low');
        expect(s.setPartRuntime('U2', 'echo', 'high')).toBeNull();
        if (live)
          expect(ok(s.solve()).components.U2!.state).toEqual({ powered: true, output: 'high' });
        expect(s.applyPsuControl('PSU1', { outputEnabled: false }, 1)).toBeNull();
        return ok(s.solve());
      };
      const off = run(true);
      expect(off.components.U2!.state).toEqual({ powered: false, output: 'off' });
      expect(off.components.U2!.currents).toEqual({ supply: 0, output: 0 });
      expect(off.pins!.find((p) => p.gpio === 18)!.voltage).toBeCloseTo(0, 12);
      const cold = run(false);
      expect(cold.components).toEqual(off.components);
      expect(cold.pins).toEqual(off.pins);
    });
});

/**
 * #288 QA minor: only provably passive rails make the module unsupplied. Anything on the rail that
 * can source current (a charged capacitor, an MCU pad driving through a resistor) keeps the old
 * behaviour; a potentiometer is resistive and, on an otherwise passive rail, is passive. (The
 * catalog has no battery part.)
 */
describe('Supply off live: what else on the rail decides powered vs unsupplied', () => {
  const dht = () => {
    const b = new Bench();
    const p = b.add('sensor.dht22');
    b.psu(5, 0.2).wire('PSU1.positive', `${p}.vdd`).wire(`${p}.gnd`, 'GND1.ref');
    b.wire('PSU1.negative', 'GND1.ref');
    return { b, p };
  };
  const off = (s: EngineSession) =>
    expect(s.applyPsuControl('PSU1', { outputEnabled: false }, 1)).toBeNull();

  it('a charged capacitor on the rail: not a passive rail, explicit stop, never "unsupplied"', () => {
    const { b, p } = dht();
    const c = b.add('component.capacitor');
    b.set(c, 'capacitance', { value: 1e-3, unit: 'farad' });
    b.wire(`${c}.a`, `${p}.vdd`).wire(`${c}.b`, 'GND1.ref');
    const s = new EngineSession(b.snapshot());
    expect(ok(s.solve()).components[p]!.state).toMatchObject({ powered: true });
    off(s);
    // Unchanged by #288 (the rail is not provably passive): the stale 1.5 mA draw has only a
    // capacitor (open at DC) to come from, so the solve stops explicitly; never a false "unpowered".
    const o = s.solve();
    expect(o.ok).toBe(false);
    if (!o.ok) expect(o.error.code).toBe('singular_circuit');
  });

  it('a potentiometer (A to the rail, B to GND, wiper open): passive, the module is unpowered', () => {
    const { b, p } = dht();
    const rv = b.add('component.potentiometer');
    b.set(rv, 'resistance', { value: 10_000, unit: 'ohm' }).set(rv, 'position', {
      value: 50,
      unit: 'percent',
    });
    b.wire(`${rv}.a`, `${p}.vdd`).wire(`${rv}.b`, 'GND1.ref');
    const s = new EngineSession(b.snapshot());
    expect(ok(s.solve()).components[p]!.state).toMatchObject({ powered: true });
    off(s);
    const o = ok(s.solve());
    expect(o.components[p]!.state).toMatchObject({ powered: false });
    expect(o.components[p]!.currents!.supply).toBe(0);
    expect(o.components[p]!.terminals!.vdd).toBe(0);
  });

  it('an MCU pad driving the rail through 330 Ω: the pad is a source, not declared unsupplied', () => {
    const bb = boardBench((b, u) => {
      const p = b.add('sensor.dht22');
      const r = b.add('component.resistor');
      b.psu(5, 0.2).wire('PSU1.positive', `${p}.vdd`).wire(`${p}.gnd`, 'GND1.ref');
      b.ohms(r, 330).wire(`${u}.gpio5`, `${r}.a`).wire(`${r}.b`, `${p}.vdd`);
    });
    const s = new EngineSession(bb.projected, { pins: bb.pins });
    s.setPinMode(5, 'output-high');
    expect(ok(s.solve()).components.U2!.state).toMatchObject({ powered: true });
    off(s);
    // Unchanged by #288: the 3.3 V pad is a source, so the module is not declared unsupplied. At
    // 3.3 V minus the drop it hunts around its 3.3 V minimum: reported, not settled.
    const o = s.solve();
    expect(o.ok).toBe(false);
    if (!o.ok) expect(o.error.code).toBe('no_steady_state');
  });
});

describe('DHT22 with a 10 kΩ pull-up VCC to DATA (DATA on no MCU), PSU output off', () => {
  const build = () => {
    const b = new Bench();
    const p = b.add('sensor.dht22');
    const r = b.add('component.resistor');
    b.psu(5, 0.2).wire('PSU1.positive', `${p}.vdd`).wire(`${p}.gnd`, 'GND1.ref');
    b.wire('PSU1.negative', 'GND1.ref').ohms(r, 10_000);
    b.wire(`${r}.a`, `${p}.vdd`).wire(`${r}.b`, `${p}.data`);
    return { b, p };
  };
  const failure = (o: SolveOutcome) => {
    if (o.ok) throw new Error('expected a failure');
    return o.error;
  };
  it('live and cold list only the real supply in outputOffSupplies', () => {
    const { b, p } = build();
    const live = new EngineSession(b.snapshot());
    ok(live.solve());
    expect(live.applyPsuControl('PSU1', { outputEnabled: false }, 1)).toBeNull();
    const cold = new EngineSession(b.snapshot());
    expect(cold.applyPsuControl('PSU1', { outputEnabled: false }, 1)).toBeNull();
    const l = failure(live.solve());
    const c = failure(cold.solve());
    expect(c.code).toBe('floating_circuit');
    expect(c.outputOffSupplies).toEqual(['PSU1']);
    expect(l.code).toBe('floating_circuit');
    expect(l.outputOffSupplies).toEqual(['PSU1']);
    expect(l.outputOffSupplies).not.toContain(p);
  });
});

/**
 * The live pre-pass keeps the module's stale powered elements, whose open part contacts (the
 * HC-SR04 output stage: one of HIGH/LOW is always open) were counted as "outputs switched off".
 * Only a bench supply is one, live or cold; a user switch left open is not either.
 */
describe('outputOffSupplies lists only bench supplies', () => {
  it('HC-SR04 (open output contact), 10 kΩ pull-up VCC to ECHO, a user switch open: [PSU1], live and cold', () => {
    const b = new Bench();
    const p = b.add('sensor.hc_sr04');
    const r = b.add('component.resistor');
    const sw = b.add('component.toggle_switch');
    b.psu(5, 0.2).wire('PSU1.positive', `${p}.vcc`).wire(`${p}.gnd`, 'GND1.ref');
    b.wire('PSU1.negative', 'GND1.ref').ohms(r, 10_000);
    b.wire(`${r}.a`, `${p}.vcc`).wire(`${r}.b`, `${sw}.a`).wire(`${sw}.b`, `${p}.echo`);
    b.set(sw, 'closed', false);
    const run = (live: boolean) => {
      const s = new EngineSession(b.snapshot());
      if (live) ok(s.solve());
      expect(s.applyPsuControl('PSU1', { outputEnabled: false }, 1)).toBeNull();
      const o = s.solve();
      if (o.ok) throw new Error('expected a failure');
      return o.error;
    };
    const cold = run(false);
    const live = run(true);
    expect(cold.code).toBe('floating_circuit');
    expect(cold.outputOffSupplies).toEqual(['PSU1']);
    expect(live.code).toBe('floating_circuit');
    expect(live.outputOffSupplies).toEqual(['PSU1']);
  });
});

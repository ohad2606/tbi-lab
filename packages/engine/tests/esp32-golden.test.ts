/**
 * PLAN-UNO Phase 2: the ESP32 golden suite (engine half; the PWM half is
 * runtime/host/tests/esp32-golden-pwm.test.ts).
 *
 * Records, bit for bit, what the engine computes today for the classic ESP32 pad model in
 * representative circuits: the pad constants, an LED + resistor from a GPIO (high, low, overloaded,
 * a VDD_SDIO pad), buttons with external pull-up and pull-down, the internal pulls of the pad model,
 * the input-threshold edges (V_IL / V_IH +- 1 mV, the undefined band, over-voltage), two pads in
 * contention, and a pad driving an SN74LVC1G08 input that feeds another pad (bounds.ts). Every
 * board / 5 V slice must leave golden/esp32-engine.golden.json byte-identical; a change is a
 * finding for the PM, never a quiet regeneration (see golden.ts).
 */
import { describe, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import {
  Circuit,
  EngineSession,
  ESP32_V_OL_MAX_V,
  G_INPUT_LEAKAGE_S,
  GpioPin,
  I_OH_A,
  I_OL_A,
  LabPsu,
  R_DRIVE_HIGH_OHM,
  R_DRIVE_LOW_OHM,
  R_PULL_OHM,
  Resistor,
  VDD_V,
  V_IH_V,
  V_IL_V,
  V_OH_CHAR_V,
  V_OL_CHAR_V,
  V_PIN_MAX_V,
  V_PIN_MIN_V,
  interpretDigitalInput,
  outsideCharacterizedRegion,
  ratingWarnings,
  type PinMode,
  type RuntimePinMode,
  type SolveOutcome,
} from '../src/index.js';
import { I_OH_SDIO_A } from '../src/esp32Gpio.js';
import { Bench, boardBench } from './build.js';
import { encode, expectGolden } from './golden.js';

const GOLDEN = fileURLToPath(new URL('./golden/esp32-engine.golden.json', import.meta.url));

/** The outcome without the snapshot id (a content hash that includes project timestamps). */
function strip(o: SolveOutcome): Record<string, unknown> {
  const { snapshotId: _id, ...rest } = o;
  return rest;
}

type BB = ReturnType<typeof boardBench>;
/** Solve a board bench with the given pad modes (and pressed buttons); record outcome + ratings. */
function run(bb: BB, modes: Record<number, RuntimePinMode>, pressed: string[] = []) {
  const s = new EngineSession(bb.projected, { pins: bb.pins });
  for (const [g, m] of Object.entries(modes)) {
    const e = s.setPinMode(Number(g), m);
    if (e) throw new Error(JSON.stringify(e));
  }
  for (const id of pressed) {
    const e = s.setMomentary(id, true);
    if (e) throw new Error(JSON.stringify(e));
  }
  const o = s.solve();
  const levels = o.ok
    ? Object.fromEntries(
        (o.pins ?? []).map((p) => [
          p.gpio,
          {
            prev0: interpretDigitalInput(p.voltage, 0),
            prev1: interpretDigitalInput(p.voltage, 1),
          },
        ]),
      )
    : null;
  return {
    outcome: strip(o),
    levels,
    ratings: o.ok ? ratingWarnings(bb.full, o) : null,
  };
}

/** Bleeder on every enabled supply (the bench supply cannot sink; logic-l1.test.ts). */
function bleedAll(b: Bench) {
  for (const c of b.doc.components)
    if (c.type === 'instrument.lab_psu' && c.params.outputEnabled === true) b.bleed(c.id);
}

function constants() {
  const modes: PinMode[] = ['output-high', 'output-low', 'input', 'input-pullup', 'input-pulldown'];
  return {
    VDD_V,
    V_IH_V,
    V_IL_V,
    V_OH_CHAR_V,
    V_OL_CHAR_V,
    V_PIN_MAX_V,
    V_PIN_MIN_V,
    R_DRIVE_HIGH_OHM,
    R_DRIVE_LOW_OHM,
    R_PULL_OHM,
    G_INPUT_LEAKAGE_S,
    I_OH_A,
    I_OH_SDIO_A,
    I_OL_A,
    ESP32_V_OL_MAX_V,
    thevenin: Object.fromEntries(modes.map((m) => [m, new GpioPin('P', 'n', m).thevenin()])),
    outsideCharacterized: Object.fromEntries(
      modes.map((m) => [
        m,
        [0, V_OL_CHAR_V, 1.65, V_OH_CHAR_V, VDD_V].map((v) => outsideCharacterizedRegion(m, v)),
      ]),
    ),
  };
}

/** GPIO -> R -> LED -> GND (PSU1 off, wired to GND as in mcu-pins.test.ts). */
function ledFromGpio(gpio: number, ohms: number) {
  return boardBench((b, u) => {
    const r = b.add('component.resistor');
    const d = b.add('component.led');
    b.ohms(r, ohms).psu(5, 0.1, false);
    b.wire(`${u}.gpio${gpio}`, `${r}.a`).wire(`${r}.b`, `${d}.anode`);
    b.wire(`${d}.cathode`, 'GND1.ref');
  });
}

/** External pull-up: 3.3 V (PSU1) -> 10 k -> GPIO4; button GPIO4 -> GND. */
const pullUpButton = () =>
  boardBench((b, u) => {
    const r = b.add('component.resistor');
    const sw = b.add('component.push_button');
    b.psu(3.3, 0.1).ohms(r, 10_000);
    b.wire('PSU1.positive', `${r}.a`).wire(`${r}.b`, `${u}.gpio4`);
    b.wire(`${r}.b`, `${sw}.a`).wire(`${sw}.b`, 'GND1.ref');
  });

/** External pull-down: 3.3 V (PSU1) -> button -> GPIO5; 10 k GPIO5 -> GND. */
const pullDownButton = () =>
  boardBench((b, u) => {
    const r = b.add('component.resistor');
    const sw = b.add('component.push_button');
    b.psu(3.3, 0.1).ohms(r, 10_000);
    b.wire('PSU1.positive', `${sw}.a`).wire(`${sw}.b`, `${u}.gpio5`);
    b.wire(`${sw}.b`, `${r}.a`).wire(`${r}.b`, 'GND1.ref');
  });

/** The internal pulls exist only in the pad model (RuntimePinMode excludes them): raw devices. */
function internalPulls() {
  const solve = (mode: PinMode, load: 'open' | 'gnd' | 'vdd') => {
    const c = new Circuit();
    c.add(new GpioPin('IO4', 'io4', mode));
    if (load === 'gnd') c.add(new Resistor('SW', 'io4', '0', 1)); // a closed contact, 1 ohm
    if (load === 'vdd') {
      c.add(new LabPsu('PSU1', 'p', '0', 3.3, 0.1));
      c.add(new Resistor('SW', 'p', 'io4', 1));
    }
    const r = c.solve();
    return { v: r.nodeVoltages.get('io4') ?? 0, i: r.deviceCurrents.get('IO4') };
  };
  return {
    pullupOpen: solve('input-pullup', 'open'),
    pullupPressedToGnd: solve('input-pullup', 'gnd'),
    pulldownOpen: solve('input-pulldown', 'open'),
    pulldownPressedToVdd: solve('input-pulldown', 'vdd'),
  };
}

/** PSU1 at `volts` -> 1 k -> GPIO35 (input-only pad). */
const thresholdBench = (volts: number) =>
  boardBench((b, u) => {
    const r = b.add('component.resistor');
    b.psu(volts, 0.1).ohms(r, 1000);
    b.wire('PSU1.positive', `${r}.a`).wire(`${r}.b`, `${u}.gpio35`);
  });

/** GPIO2 and GPIO4 on one net with 1 k to GND. */
const contention = () =>
  boardBench((b, u) => {
    const r = b.add('component.resistor');
    b.ohms(r, 1000).psu(5, 0.1, false);
    b.wire(`${u}.gpio2`, `${r}.a`).wire(`${u}.gpio4`, `${r}.a`).wire(`${r}.b`, 'GND1.ref');
  });

/** GPIO18 -> AND.a; AND.b at 5.5 V; AND.y -> GPIO4 and 220 + LED (logic-l1.test.ts x1). */
const gateBench = (vcc: number) =>
  boardBench((b, u) => {
    const g = b.add('logic.gate_and');
    const r = b.add('component.resistor');
    const d = b.add('component.led');
    b.psu(vcc, 0.5).ohms(r, 220);
    const hi = b.rail(5.5);
    b.wire('PSU1.positive', `${g}.vcc`)
      .wire(`${g}.gnd`, 'GND1.ref')
      .wire(`${g}.b`, `${hi}.positive`);
    b.wire(`${u}.gpio18`, `${g}.a`).wire(`${g}.y`, `${u}.gpio4`);
    b.wire(`${g}.y`, `${r}.a`).wire(`${r}.b`, `${d}.anode`).wire(`${d}.cathode`, 'GND1.ref');
    bleedAll(b);
  });

function record(): Record<string, unknown> {
  const thresholds: Record<string, unknown> = {};
  const edges: [string, number][] = [
    ['vil-1mV', V_IL_V - 1e-3],
    ['vil', V_IL_V],
    ['vil+1mV', V_IL_V + 1e-3],
    ['mid', 1.65],
    ['vih-1mV', V_IH_V - 1e-3],
    ['vih', V_IH_V],
    ['vih+1mV', V_IH_V + 1e-3],
    ['vdd', 3.3],
    ['vpinmax+0.1', 3.7],
    ['5V', 5],
  ];
  for (const [name, v] of edges) thresholds[name] = run(thresholdBench(v), {});
  return {
    constants: constants(),
    ledHigh220: run(ledFromGpio(2, 220), { 2: 'output-high' }),
    ledLow220: run(ledFromGpio(2, 220), { 2: 'output-low' }),
    ledInput220: run(ledFromGpio(2, 220), { 2: 'input' }),
    ledHigh10Overload: run(ledFromGpio(2, 10), { 2: 'output-high' }),
    ledHighSdio47: run(ledFromGpio(16, 47), { 16: 'output-high' }),
    pullUpReleased: run(pullUpButton(), {}),
    pullUpPressed: run(pullUpButton(), {}, ['SW1']),
    pullDownReleased: run(pullDownButton(), {}),
    pullDownPressed: run(pullDownButton(), {}, ['SW1']),
    internalPulls: internalPulls(),
    thresholds,
    contention: run(contention(), { 2: 'output-high', 4: 'output-low' }),
    gate30PadHigh: run(gateBench(3.0), { 4: 'input', 18: 'output-high' }),
    gate30PadLow: run(gateBench(3.0), { 4: 'input', 18: 'output-low' }),
    gate33PadHigh: run(gateBench(3.3), { 4: 'input', 18: 'output-high' }),
    gate33PadInput: run(gateBench(3.3), { 4: 'input', 18: 'input' }),
  };
}

describe('ESP32 golden suite (engine)', () => {
  it('every recorded circuit is bit-identical to golden/esp32-engine.golden.json', () => {
    expectGolden(GOLDEN, record());
  });

  it('the record is deterministic within one process (two builds, same bits)', () => {
    const a = JSON.stringify(encode(record()));
    const b = JSON.stringify(encode(record()));
    if (a !== b) throw new Error('golden record is not deterministic');
  });
});

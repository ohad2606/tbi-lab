/**
 * PLAN-UNO Phase 2 slice 2: the pad-model factory, and the Phase 2 exit criterion "an Uno pin sources
 * 5 V into LED + resistor with the correct current".
 *
 * The Uno pad (ATmega328P, DS40002061B Table 30-1 at VCC = 5 V) is a chord to the guaranteed points
 * V_OH >= 4.2 V at 20 mA and V_OL <= 0.9 V at 20 mA: 40 ohm high, 45 ohm low.
 *
 * Expected band for D13 HIGH -> 220 ohm -> red LED (TLHR5400 card) -> GND, by hand:
 *   I = (5 V - V_F) / (40 + 220) ohm. The card is anchored at V_F = 2.0 V at 20 mA (N = 1.9), so
 *   below 20 mA V_F < 2.0 V, and for I >= 5 mA V_F >= 2.0 - 1.9 * Vt * ln(4) = 1.932 V. Hence
 *   I lies in [(5 - 2.0) / 260, (5 - 1.932) / 260] = [11.54, 11.80] mA: under the 20 mA the
 *   datasheet guarantees, far under the 40 mA absolute maximum. The solver must also agree with an
 *   independent bisection of the same series equation.
 */
import { describe, expect, it } from 'vitest';
import { boardDef } from '@tbi-lab/domain';
import {
  Circuit,
  Diode,
  ESP32_PAD,
  G_INPUT_LEAKAGE_S,
  GpioPin,
  LED_TLHR5400,
  R_DRIVE_HIGH_OHM,
  R_DRIVE_LOW_OHM,
  R_PULL_OHM,
  Resistor,
  VDD_V,
  V_OH_CHAR_V,
  V_OL_CHAR_V,
  classifyPadInput,
  outsideCharacterizedRegion,
  padModelFor,
  padModelForBoard,
} from '../src/index.js';
import { thermalVoltage } from '../src/models.js';

const same = (a: number, b: number) => expect(Object.is(a, b), `${a} vs ${b}`).toBe(true);
const UNO = padModelForBoard('board.arduino_uno_r3');

/** Pad -> R -> LED -> GND on the engine's own Circuit. */
function ledBench(mode: 'output-high' | 'output-low', seriesOhm: number) {
  const c = new Circuit();
  c.add(new GpioPin('D13', 'pad', mode, UNO));
  c.add(new Resistor('R1', 'pad', 'led-a', seriesOhm));
  c.add(new Diode('D1', 'led-a', '0', LED_TLHR5400));
  const r = c.solve();
  return { padV: r.nodeVoltages.get('pad')!, ledA: r.deviceCurrents.get('D1')! };
}

/** Independent hand calculation: bisection of I = (VDD - V_F(I)) / (R_drive + R). */
function handCurrent(seriesOhm: number): number {
  const nVt = LED_TLHR5400.emissionCoefficient * thermalVoltage(LED_TLHR5400.temperatureK);
  const vf = (i: number) => nVt * Math.log(i / LED_TLHR5400.saturationCurrentA + 1);
  let lo = 1e-9;
  let hi = UNO.vddV / (UNO.rDriveHighOhm + seriesOhm);
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    if (mid * (UNO.rDriveHighOhm + seriesOhm) + vf(mid) > UNO.vddV) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

describe('pad-model factory', () => {
  it('ESP32: the factory reproduces the pre-factory pad constants bit for bit', () => {
    same(ESP32_PAD.vddV, VDD_V);
    same(ESP32_PAD.rDriveHighOhm, (3.3 - 2.64) / 0.04);
    same(ESP32_PAD.rDriveLowOhm, 0.495 / 0.028);
    same(ESP32_PAD.gLeakS, 50e-9 / 3.3);
    same(ESP32_PAD.rPullOhm, 45_000);
    same(ESP32_PAD.vohCharV, 2.64);
    same(ESP32_PAD.volCharV, 0.495);
    same(R_DRIVE_HIGH_OHM, ESP32_PAD.rDriveHighOhm);
    same(R_DRIVE_LOW_OHM, ESP32_PAD.rDriveLowOhm);
    same(G_INPUT_LEAKAGE_S, ESP32_PAD.gLeakS);
    same(R_PULL_OHM, ESP32_PAD.rPullOhm);
    same(V_OH_CHAR_V, ESP32_PAD.vohCharV);
    same(V_OL_CHAR_V, ESP32_PAD.volCharV);
    expect(ESP32_PAD.pullDown).toBe(true);
    expect(new GpioPin('P', 'n').kind).toBe('esp32-gpio-pin');
    expect(padModelFor(boardDef('board.esp32_devkitc_wroom32'))).toEqual(ESP32_PAD);
  });

  it('Uno: 5 V supply, 40 ohm / 45 ohm chords, 1 uA leakage, no pull-down', () => {
    same(UNO.vddV, 5);
    expect(UNO.rDriveHighOhm).toBeCloseTo(40, 12); // (5 - 4.2) / 0.02
    same(UNO.rDriveLowOhm, 45); // 0.9 / 0.02
    same(UNO.gLeakS, 1e-6 / 5);
    expect(UNO.pullDown).toBe(false);
    const open = new GpioPin('D13', 'n', 'output-high', UNO).thevenin();
    same(open.voltageV, 5);
    expect(new GpioPin('D2', 'n', 'input', UNO).kind).toBe('mcu-gpio-pin');
  });

  it('Uno: a pull-down the ATmega328P does not have is refused, never approximated', () => {
    expect(() => new GpioPin('D2', 'n', 'input-pulldown', UNO)).toThrow(/no internal pull-down/);
    const p = new GpioPin('D2', 'n', 'input', UNO);
    expect(() => p.setMode('input-pulldown')).toThrow(/no internal pull-down/);
    expect(p.getMode()).toBe('input');
  });

  it('Uno thresholds at 5 V: 1.4 V reads LOW, 3.1 V reads HIGH, 2.0 V is undefined', () => {
    expect(classifyPadInput(1.4, UNO.logic)).toBe(0);
    expect(classifyPadInput(3.1, UNO.logic)).toBe(1);
    expect(classifyPadInput(2.0, UNO.logic)).toBe('undefined');
    expect(classifyPadInput(1.5, UNO.logic)).toBe(0); // V_IL max is still LOW
    expect(classifyPadInput(3.0, UNO.logic)).toBe(1); // V_IH min is HIGH
    // The same 3.1 V at the ESP32 (V_IH 2.475 V) is HIGH too; 1.4 V is undefined there.
    expect(classifyPadInput(1.4, ESP32_PAD.logic)).toBe('undefined');
  });
});

describe('Uno D13 HIGH -> 220 ohm -> red LED -> GND (Phase 2 exit criterion)', () => {
  it('solves to the hand-calculated current, inside [11.54, 11.80] mA', () => {
    const { padV, ledA } = ledBench('output-high', 220);
    expect(ledA).toBeGreaterThan(3.0 / 260);
    expect(ledA).toBeLessThan(3.068 / 260);
    expect(Math.abs(ledA - handCurrent(220)) / ledA).toBeLessThan(1e-6);
    // KVL at the pad: 5 V minus the drop across the 40 ohm chord.
    expect(padV).toBeCloseTo(5 - UNO.rDriveHighOhm * ledA, 9);
    expect(padV).toBeGreaterThan(UNO.vohCharV); // inside the characterised region
    expect(outsideCharacterizedRegion('output-high', padV, UNO)).toBe(false);
    expect(ledA).toBeLessThan(boardDef('board.arduino_uno_r3').drive.highA);
  });

  it('LOW: the LED is off (no forward current from a 0 V pad)', () => {
    const { ledA } = ledBench('output-low', 220);
    expect(Math.abs(ledA)).toBeLessThan(1e-12);
  });

  it('no resistor (LED straight on the pad): beyond 20 mA, flagged outside the model range', () => {
    const { padV, ledA } = ledBench('output-high', 1e-3); // a wire, not a resistor
    expect(ledA).toBeGreaterThan(0.02);
    expect(outsideCharacterizedRegion('output-high', padV, UNO)).toBe(true);
  });
});

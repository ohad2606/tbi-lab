/**
 * PLAN-UNO Phase 2 slice 1: the board registry. The ESP32 BoardDef must carry exactly the doubles
 * the pad model used before the registry existed (Object.is, not toBeCloseTo), and its pins must be
 * the capability map's, derived rather than listed twice.
 */
import { describe, expect, it } from 'vitest';
import {
  ARDUINO_UNO_R3_BOARD,
  BOARDS,
  BOARDS_NOT_IN_CATALOG,
  CATALOG,
  ESP32_DEVKITC_BOARD,
  ESP32_DEVKITC_WROOM32,
  boardDef,
  boardPin,
  isBoardId,
} from '../src/index.js';

const same = (a: number, b: number) => expect(Object.is(a, b), `${a} vs ${b}`).toBe(true);

describe('board registry', () => {
  it('ESP32: the pre-registry constants, bit for bit (esp32Gpio.ts / bounds.ts before slice 1)', () => {
    const b = ESP32_DEVKITC_BOARD;
    same(b.vddV, 3.3);
    same(b.logic.vihV, 0.75 * 3.3);
    same(b.logic.vilV, 0.25 * 3.3);
    same(b.logic.vohV, 0.8 * 3.3);
    same(b.logic.volV, 0.1 * 3.3);
    same(b.padRangeV.max, 3.3 + 0.3);
    same(b.padRangeV.min, -0.3);
    same(b.pull.modelOhm, 45_000);
    // Why the expressions are kept: the literal is a different double.
    expect(Object.is(b.logic.vihV, 2.475)).toBe(false);
  });

  it('ESP32 pins: exactly the simulator-usable GPIOs of the capability map', () => {
    const usable = ESP32_DEVKITC_WROOM32.pins.filter(
      (p) => p.gpio !== null && p.simulatorSupport !== 'none',
    );
    expect(ESP32_DEVKITC_BOARD.pins.map((p) => p.mcuPin)).toEqual(usable.map((p) => p.gpio));
    for (const p of ESP32_DEVKITC_BOARD.pins) {
      expect(p.terminal).toBe(`gpio${p.mcuPin}`);
      expect(p.analogIn).toBe(false); // ADC is refused on the ESP32 runtime
      expect(p.i2c).toBeUndefined();
    }
    // Input-only pads: no driver, no PWM, no internal pull.
    for (const g of [34, 35, 36, 39])
      expect(boardPin(ESP32_DEVKITC_BOARD, g)).toMatchObject({
        digitalIn: true,
        digitalOut: false,
        pwm: false,
        pull: 'none',
      });
    expect(boardPin(ESP32_DEVKITC_BOARD, 2)).toMatchObject({
      digitalIn: true,
      digitalOut: true,
      pwm: true,
      pull: 'up-down',
    });
    // Flash and console pads are not offered.
    for (const g of [1, 3, 6, 7, 8, 9, 10, 11])
      expect(boardPin(ESP32_DEVKITC_BOARD, g)).toBeUndefined();
  });

  it('every board type in the catalog has a BoardDef; only the listed boards await a catalog entry', () => {
    const boardTypes = Object.keys(CATALOG).filter((t) => t.startsWith('board.'));
    expect([...boardTypes, ...BOARDS_NOT_IN_CATALOG].sort()).toEqual(Object.keys(BOARDS).sort());
    for (const t of BOARDS_NOT_IN_CATALOG) expect(Object.hasOwn(CATALOG, t)).toBe(false);
    for (const t of boardTypes) {
      expect(isBoardId(t)).toBe(true);
      expect(boardDef(t as keyof typeof BOARDS).id).toBe(t);
    }
    expect(isBoardId('component.resistor')).toBe(false);
    expect(isBoardId('toString')).toBe(false);
  });

  it('thresholds are ordered as a datasheet guarantees them', () => {
    for (const b of Object.values(BOARDS)) {
      expect(b.logic.volV).toBeLessThan(b.logic.vilV);
      expect(b.logic.vilV).toBeLessThan(b.logic.vihV);
      expect(b.logic.vihV).toBeLessThan(b.logic.vohV);
      expect(b.logic.vohV).toBeLessThan(b.vddV);
      expect(b.padRangeV.max).toBeGreaterThan(b.vddV);
      expect(b.sources.length).toBeGreaterThan(0);
    }
  });

  it('the registry lists both boards', () => {
    expect(Object.keys(BOARDS).sort()).toEqual([
      'board.arduino_uno_r3',
      'board.esp32_devkitc_wroom32',
    ]);
    expect(boardDef('board.arduino_uno_r3')).toBe(ARDUINO_UNO_R3_BOARD);
    expect(isBoardId('board.arduino_uno_r3')).toBe(true);
  });
});

describe('Arduino Uno R3 (ATmega328P, DS40002061B Table 30-1 at VCC = 5 V)', () => {
  const b = ARDUINO_UNO_R3_BOARD;

  it('supply, thresholds, drive points, pull range, pin current', () => {
    same(b.vddV, 5);
    same(b.logic.vilV, 1.5); // 0.3 VCC
    same(b.logic.vihV, 3); // 0.6 VCC
    same(b.logic.volV, 0.9);
    same(b.logic.vohV, 4.2);
    expect(b.padRangeV).toEqual({ min: -0.5, max: 5.5 });
    expect(b.pull).toMatchObject({ minOhm: 20_000, maxOhm: 50_000 });
    expect(b.pull.modelOhm).toBeGreaterThanOrEqual(b.pull.minOhm!);
    expect(b.pull.modelOhm).toBeLessThanOrEqual(b.pull.maxOhm!);
    expect(b.drive).toEqual({ highV: 4.2, highA: 0.02, lowV: 0.9, lowA: 0.02 });
    same(b.absMaxPinCurrentA!, 0.04);
    same(b.inputLeakageA, 1e-6);
  });

  it('pins: D0-D13 and A0-A5 (= digital 14-19), PWM 3 5 6 9 10 11, I2C on A4/A5, pull-up only', () => {
    expect(b.pins.map((p) => p.label)).toEqual([
      ...Array.from({ length: 14 }, (_, i) => `D${i}`),
      ...Array.from({ length: 6 }, (_, i) => `A${i}`),
    ]);
    expect(b.pins.map((p) => p.mcuPin)).toEqual(Array.from({ length: 20 }, (_, i) => i));
    expect(b.pins.filter((p) => p.pwm).map((p) => p.mcuPin)).toEqual([3, 5, 6, 9, 10, 11]);
    expect(b.pins.filter((p) => p.analogIn).map((p) => p.terminal)).toEqual([
      'a0',
      'a1',
      'a2',
      'a3',
      'a4',
      'a5',
    ]);
    expect(boardPin(b, 13)).toMatchObject({ terminal: 'd13', mcuPad: 'PB5', pull: 'up' });
    expect(boardPin(b, 0)?.mcuPad).toBe('PD0');
    expect(boardPin(b, 14)).toMatchObject({ terminal: 'a0', mcuPad: 'PC0' });
    expect(boardPin(b, 18)?.i2c).toBe('sda');
    expect(boardPin(b, 19)?.i2c).toBe('scl');
    for (const p of b.pins) {
      expect(p.digitalIn && p.digitalOut).toBe(true);
      expect(p.pull).toBe('up');
    }
    expect(boardPin(b, 20)).toBeUndefined();
  });
});

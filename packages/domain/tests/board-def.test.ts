/**
 * PLAN-UNO Phase 2 slice 1: the board registry. The ESP32 BoardDef must carry exactly the doubles
 * the pad model used before the registry existed (Object.is, not toBeCloseTo), and its pins must be
 * the capability map's, derived rather than listed twice.
 */
import { describe, expect, it } from 'vitest';
import {
  BOARDS,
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

  it('every board type in the catalog has a BoardDef, and nothing else is a board', () => {
    const boardTypes = Object.keys(CATALOG).filter((t) => t.startsWith('board.'));
    expect(boardTypes.sort()).toEqual(Object.keys(BOARDS).sort());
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
});

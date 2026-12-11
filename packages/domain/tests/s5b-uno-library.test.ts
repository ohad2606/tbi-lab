/**
 * PLAN-UNO Phase 6 S5b (EX-10): the I2C LCD library (LiquidCrystal_PCF8574 2.2.0) is a registry
 * entry for the Uno build profile too. Validated on the Uno with the real toolchain and the
 * PCF8574/HD44780 model (runtime/tests/s5b-uno-lcd.runtime.test.ts); the validated operations are
 * the same list as on the ESP32 (one shared list, every item run on both profiles).
 */
import { describe, expect, it } from 'vitest';
import {
  ESP32_ARDUINO_PROFILE,
  UNO_AVR_PROFILE,
  libraryIssues,
  managedLibrary,
  resolveLibraries,
  type ProgramSource,
} from '../src/index.js';
import { newDoc } from './helpers.js';

const LCD = 'arduino.liquidcrystal-pcf8574';

const uno = (text: string, libraries?: ProgramSource['libraries']): ProgramSource =>
  ({
    language: 'arduino-cpp',
    profile: UNO_AVR_PROFILE.id,
    text,
    ...(libraries ? { libraries } : {}),
  }) as ProgramSource;

describe('S5b: LiquidCrystal_PCF8574 on the Uno profile', () => {
  it('the registry entry names the Uno profile next to the ESP32 one; nothing else changes', () => {
    const lib = managedLibrary(LCD, '2.2.0')!;
    expect(lib.profiles).toEqual([ESP32_ARDUINO_PROFILE.id, UNO_AVR_PROFILE.id]);
    expect(lib.tree).toBe('53c31b649ae6d79870811a012ae51447094f8e7b2a7f3546c9b55e7ce86585db');
    expect(lib.dependencies).toEqual([]);
    expect(lib.validated).toEqual(['begin', 'setBacklight', 'clear', 'home', 'setCursor', 'print']);
    expect(lib.license.spdx).toBe('BSD-3-Clause');
  });

  it('an Uno sketch that includes the header pins the library; no issues', () => {
    const p = uno('#include <Wire.h>\n#include <LiquidCrystal_PCF8574.h>\nvoid setup(){}\n');
    expect(resolveLibraries(newDoc(), p)).toEqual([{ id: LCD, version: '2.2.0' }]);
    expect(libraryIssues(uno('', [{ id: LCD, version: '2.2.0' }]))).toEqual([]);
  });

  it('an unknown version stays an issue on the Uno too', () => {
    expect(libraryIssues(uno('', [{ id: LCD, version: '9.9.9' }]))).toEqual([
      { code: 'unknown_library', id: LCD, version: '9.9.9' },
    ]);
  });
});

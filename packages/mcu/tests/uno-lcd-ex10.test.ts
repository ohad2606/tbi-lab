/**
 * PLAN-UNO Phase 6 S5b (EX-10 I2C LCD): a HEX the Uno build profile made from the EX-10 sketch
 * (Wire + LiquidCrystal_PCF8574 2.2.0), run on avr8js against the engine's PCF8574 + HD44780
 * model. The HEX is never a file (DEC-64): runtime/tests/s5b-uno-lcd.runtime.test.ts builds it
 * with the real toolchain and hands it over in TBI_S5B_EX10_HEX (this package may not import the
 * build service, and the build service may not import this package: check-boundaries.mjs).
 * Skipped without it (every routine run).
 *
 * The electrical side of the module on the Uno session (5 V supply, pull-ups, bus wiring) is
 * S5a's; here the model is the bus target directly.
 */
import { describe, expect, it } from 'vitest';
import { I2cLcd, PCF8574_MAX_SCL_HZ } from '@tbi-lab/engine';
import { parseIntelHex, UnoHost, type McuI2cTarget } from '../src/index.js';
import { MS } from './helpers.js';

const HEX = process.env.TBI_S5B_EX10_HEX ?? '';

describe.skipIf(HEX === '')('S5b EX-10: the built HEX drives the I2C LCD model', () => {
  it('the 16x2 grid shows the printed text, backlight on, at the core 100 kHz clock', () => {
    const lcd = new I2cLcd(0x27, 16, 2);
    const clocks = new Set<number>();
    const addresses = new Set<number>();
    const target: McuI2cTarget = {
      begin: () => lcd.expander.begin(),
      writeByte: (b) => lcd.expander.writeByte(b),
      readByte: () => lcd.expander.readByte(),
      end: () => {},
    };
    const host = new UnoHost({
      onPad: () => {},
      onSerial: () => {},
      i2cTarget: (e) => {
        clocks.add(e.sclHz);
        addresses.add(e.address);
        return e.address === 0x27 ? target : null;
      },
    });
    host.load(parseIntelHex(HEX, 0x8000));
    host.runUntil(500 * MS);
    expect(lcd.text()).toEqual(['Hello, TBI Lab! ', 'Uno EX-10 42    ']);
    expect(lcd.backlight).toBe(true);
    expect([...addresses]).toEqual([0x27]);
    expect([...clocks]).toEqual([100_000]);
    expect(Math.max(...clocks)).toBeLessThanOrEqual(PCF8574_MAX_SCL_HZ);
  });
});

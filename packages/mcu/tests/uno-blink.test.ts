/**
 * PLAN-UNO Phase 4 slice 1: a real blink hex (arduino-cli, see fixtures/blink/README.md) runs on
 * the ATmega328P core behind the adapter and drives D13 -> 220 ohm -> LED on the product engine.
 * Every assertion is on virtual time.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { McuHostError, UnoHost, parseIntelHex, type PadEvent } from '../src/index.js';
import { LedBench } from '../src/avr/ledBench.js';
import { UNO_R_OH_OHM, UNO_VCC_V, unoPadThevenin } from '../src/avr/unoPad.js';
import { MS, blinkHexText } from './helpers.js';

const FLASH = 0x8000;
const image = (): Uint8Array => parseIntelHex(blinkHexText(), FLASH);

function blinkHost(): { host: UnoHost; d13: PadEvent[]; all: PadEvent[] } {
  const all: PadEvent[] = [];
  const d13: PadEvent[] = [];
  const host = new UnoHost({
    onPad: (e) => {
      all.push(e);
      if (e.pad === 'D13') d13.push(e);
    },
  });
  host.load(image());
  return { host, all, d13 };
}

describe('Uno blink on the AVR host (virtual time)', () => {
  it('the fixture is the documented build', () => {
    const sha = createHash('sha256').update(blinkHexText()).digest('hex');
    expect(sha).toBe('fca1d74f3e16ea45d3e7aaf7d3b89f0dabb462a645d241aa5cf74dce11fb84c3');
    expect(image().filter((b) => b !== 0xff).length).toBeGreaterThan(800); // 924 bytes, some are 0xFF
  });

  it('D13 toggles every 500 ms within 1 %, and only D13 is driven', () => {
    const { host, all, d13 } = blinkHost();
    host.runUntil(2600 * MS);
    expect(host.timeNs).toBeGreaterThanOrEqual(2600 * MS);
    expect(host.timeNs).toBeLessThan(2600 * MS + 500); // overshoot: at most one instruction
    expect(all.every((e) => e.pad === 'D13')).toBe(true);
    expect(d13.map((e) => e.drive)).toEqual([
      'output-low', // pinMode(13, OUTPUT): DDR set while PORT is still 0
      'output-high',
      'output-low',
      'output-high',
      'output-low',
      'output-high',
      'output-low',
    ]);
    expect(d13[1]!.timeNs).toBeLessThan(1 * MS); // setup finishes within the first millisecond
    for (let i = 2; i < d13.length; i++) {
      const halfPeriodMs = (d13[i]!.timeNs - d13[i - 1]!.timeNs) / MS;
      expect(Math.abs(halfPeriodMs - 500)).toBeLessThan(5);
    }
    // Timestamps are whole CPU cycles (62.5 ns).
    for (const e of d13) expect(Number.isInteger(e.timeNs / 62.5)).toBe(true);
  });

  it('the engine solves the LED: about 11.6 mA on, zero off, consistent with the pad model', () => {
    const { host, d13 } = blinkHost();
    host.runUntil(1100 * MS);
    const bench = new LedBench();
    for (const e of d13) {
      const { padV, ledA } = bench.solve(e.drive);
      if (e.drive === 'output-high') {
        // 5 V behind 40 ohm, 220 ohm, red LED (about 1.9-2.0 V): (5 - 1.97) / 260 = 11.6 mA.
        expect(ledA).toBeGreaterThan(0.0112);
        expect(ledA).toBeLessThan(0.012);
        // Kirchhoff on the pad's own Thevenin source, independent of the LED model.
        expect((UNO_VCC_V - padV) / UNO_R_OH_OHM).toBeCloseTo(ledA, 9);
      } else {
        expect(Math.abs(ledA)).toBeLessThan(1e-9);
        expect(Math.abs(padV)).toBeLessThan(1e-6);
      }
    }
    expect(Math.abs(bench.solve('input').ledA)).toBeLessThan(1e-9);
    expect(() => unoPadThevenin('input-pullup')).toThrow('pad_pullup_unsupported');
  });

  it('reset releases the pad, restarts the program and keeps virtual time running', () => {
    const { host, d13 } = blinkHost();
    host.runUntil(700 * MS); // LED is off since 500 ms
    const before = d13.length;
    const resetAt = host.timeNs;
    host.reset();
    expect(host.timeNs).toBe(resetAt);
    host.runUntil(1300 * MS);
    const after = d13.slice(before);
    expect(after.map((e) => e.drive)).toEqual(['input', 'output-low', 'output-high', 'output-low']);
    expect(after[0]!.timeNs).toBe(resetAt);
    // The program starts over: HIGH right after the reset, LOW 500 ms later (not at 1000 ms).
    expect(after[2]!.timeNs - resetAt).toBeLessThan(1 * MS);
    expect(Math.abs((after[3]!.timeNs - after[2]!.timeNs) / MS - 500)).toBeLessThan(5);
  });

  it('stop tri-states the pad and refuses to run until reset', () => {
    const { host, d13 } = blinkHost();
    host.runUntil(100 * MS); // LED on
    host.stop();
    expect(d13.at(-1)).toEqual({ pad: 'D13', drive: 'input', timeNs: host.timeNs });
    const count = d13.length;
    const t = host.timeNs;
    expect(() => host.runUntil(900 * MS)).toThrow(new McuHostError('mcu_stopped'));
    expect(host.timeNs).toBe(t);
    expect(d13.length).toBe(count);
    host.reset();
    host.runUntil(t + 10 * MS);
    expect(d13.at(-1)!.drive).toBe('output-high');
  });

  it('stop() from inside a pad callback ends runUntil at that instruction', () => {
    let highAt = -1;
    const host: UnoHost = new UnoHost({
      onPad: (e) => {
        if (e.drive === 'output-high' && highAt < 0) {
          highAt = e.timeNs;
          host.stop();
        }
      },
    });
    host.load(image());
    host.runUntil(2000 * MS);
    expect(highAt).toBeGreaterThan(0);
    expect(host.timeNs - highAt).toBeLessThan(500); // a few CPU cycles, not 2 s
  });

  it('refuses what it cannot do: no program, oversize image, inputs and analog (later slices)', () => {
    const host = new UnoHost({ onPad: () => {} });
    expect(() => host.runUntil(1)).toThrow(new McuHostError('mcu_not_loaded'));
    expect(() => host.load(new Uint8Array(FLASH + 1))).toThrow(McuHostError);
    host.load(image());
    expect(() => host.scheduleInput('D2', 1, 0)).toThrow(/mcu_unsupported_input/);
    expect(() => host.setAnalog('A0', 2.5, 1000)).toThrow(/mcu_unsupported_analog/);
  });
});

describe('DEC-40 boundary', () => {
  it('only src/avr/avr8jsAdapter.ts imports avr8js', () => {
    const root = new URL('../src/', import.meta.url);
    const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) =>
      f.endsWith('.ts'),
    );
    const importers = files.filter((f) =>
      /from\s+['"]avr8js/.test(readFileSync(new URL(f, root), 'utf8')),
    );
    expect(files.length).toBeGreaterThan(5);
    expect(importers.map((f) => f.replaceAll('\\', '/'))).toEqual(['avr/avr8jsAdapter.ts']);
  });
});

describe('Intel HEX', () => {
  const ok = ':0400000001020304F2\n:00000001FF\n';
  it('parses data records and leaves the rest erased', () => {
    const out = parseIntelHex(ok, 16);
    expect([...out.slice(0, 5)]).toEqual([1, 2, 3, 4, 0xff]);
  });
  it.each([
    ['hex_bad_checksum', ':0400000001020304F3\n:00000001FF\n'],
    ['hex_malformed_line', 'hello\n:00000001FF\n'],
    ['hex_malformed_line', ':0400000001020304\n:00000001FF\n'],
    ['hex_unsupported_record', ':020000040800F2\n:00000001FF\n'],
    ['hex_out_of_range', ':04000E0001020304E4\n:00000001FF\n'],
    ['hex_missing_eof', ':0400000001020304F2\n'],
    ['hex_empty', ':00000001FF\n'],
  ])('refuses %s', (code, text) => {
    expect(() => parseIntelHex(text, 16)).toThrow(code);
  });
});

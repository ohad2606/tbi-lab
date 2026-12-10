/**
 * PLAN-UNO Phase 6 slice S1 (design/PHASE6-LIBRARIES.md §2.10, DEC-61 item 4): EEPROM on a real
 * Arduino-core hex (fixtures/eeprom_rw). 1024 bytes, erased to 0xFF; the contents survive reset and
 * loading a program again for the life of the host (one Worker = one page load). Virtual time only.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { UnoHost, parseIntelHex } from '../src/index.js';
import { MS, fixtureHexText } from './helpers.js';

const image = (): Uint8Array => parseIntelHex(fixtureHexText('eeprom_rw'), 0x8000);

function rig(): { host: UnoHost; take(): string[] } {
  let text = '';
  const host = new UnoHost({
    onPad: () => {},
    onSerial: (bytes) => (text += String.fromCharCode(bytes[0]!)),
  });
  return {
    host,
    take: () => {
      const lines = text.split('\r\n').slice(0, -1);
      text = '';
      return lines;
    },
  };
}

describe('Uno EEPROM', () => {
  it('the fixture is the documented build', () => {
    expect(createHash('sha256').update(fixtureHexText('eeprom_rw')).digest('hex')).toBe(
      '2d72683e575043e181228047270c934310d1b5b1e1452df08b1d7932577f3185',
    );
  });

  it('fresh cells read 255; a written 42 survives reset and a new load in the same host', () => {
    const r = rig();
    r.host.load(image());
    r.host.runUntil(20 * MS);
    // Cell 0 erased, then 42 after the write; cell 1023 (the last one) erased.
    expect(r.take()).toEqual(['255', '42', '255']);
    r.host.reset();
    r.host.runUntil(r.host.timeNs + 20 * MS);
    expect(r.take()).toEqual(['42', '42', '255']);
    r.host.stop();
    r.host.load(image());
    r.host.runUntil(20 * MS);
    expect(r.take()).toEqual(['42', '42', '255']);
  });

  it('a new host (a new Worker, i.e. a page reload) starts erased', () => {
    const first = rig();
    first.host.load(image());
    first.host.runUntil(20 * MS);
    const second = rig();
    second.host.load(image());
    second.host.runUntil(20 * MS);
    expect(second.take()).toEqual(['255', '42', '255']);
  });

  it('the write takes the chip time: the read-back waits for it (3.6 ms in avr8js, 3.4 ms on the chip)', () => {
    let text = '';
    const at: number[] = [];
    const host = new UnoHost({
      onPad: () => {},
      onSerial: (bytes, timeNs) => {
        text += String.fromCharCode(bytes[0]!);
        if (bytes[0] === 0x0a) at.push(timeNs);
      },
    });
    host.load(image());
    host.runUntil(20 * MS);
    expect(text.split('\r\n').length).toBe(4);
    // Between the end of line 1 and line 2 lies the write: at least the 3.4 ms of the datasheet.
    expect(at[1]! - at[0]!).toBeGreaterThan(3.4 * MS);
  });
});

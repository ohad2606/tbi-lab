/**
 * PLAN-UNO Phase 6 slice S4: Wire (TWI) as controller, byte by byte against `McuI2cTarget`s
 * (McuHost rule 8, DEC-61 item 3), with 9 SCL periods per byte in virtual time
 * (design/PHASE6-LIBRARIES.md §2.4). Real Arduino-core hex (fixtures/twi_target).
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { UnoHost, parseIntelHex, type I2cAddressEvent, type McuI2cTarget } from '../src/index.js';
import { MS, fixtureHexText } from './helpers.js';

const US = 1000;
/** One byte at the Arduino core's 100 kHz: 9 SCL periods of 10 us. */
const BYTE_NS = 9 * 10 * US;

type Log = (string | number)[];

/** A fake device: records every call with the host's virtual time, answers `reply` to reads. */
class FakeTarget implements McuI2cTarget {
  readonly log: Log[] = [];
  host!: UnoHost;
  constructor(
    private readonly reply: number[] = [],
    private readonly ackData = true,
  ) {}
  begin(direction: 'write' | 'read'): boolean {
    this.log.push(['begin', direction, this.host.timeNs]);
    return true;
  }
  writeByte(byte: number): boolean {
    this.log.push(['write', byte, this.host.timeNs]);
    return this.ackData;
  }
  readByte(): number {
    const byte = this.reply.shift() ?? 0;
    this.log.push(['read', byte, this.host.timeNs]);
    return byte;
  }
  end(): void {
    this.log.push(['end', this.host.timeNs]);
  }
}

function rig(devices: Record<number, FakeTarget>): {
  host: UnoHost;
  lines(): string[];
  asked: I2cAddressEvent[];
} {
  let text = '';
  const asked: I2cAddressEvent[] = [];
  const host = new UnoHost({
    onPad: () => {},
    onSerial: (bytes) => (text += String.fromCharCode(bytes[0]!)),
    i2cTarget: (event) => {
      asked.push(event);
      return devices[event.address] ?? null;
    },
  });
  for (const device of Object.values(devices)) device.host = host;
  host.load(parseIntelHex(fixtureHexText('twi_target'), 0x8000));
  return { host, lines: () => text.split('\r\n').slice(0, -1), asked };
}

describe('Uno Wire as I2C controller, byte by byte', () => {
  it('the fixture is the documented build', () => {
    expect(createHash('sha256').update(fixtureHexText('twi_target')).digest('hex')).toBe(
      '871bd09a2f653671e22a16c2e6d0dbc02e0c61e90e56e5ffd0fd348d1c23ee5a',
    );
  });

  it('a device at 0x27: the scanner finds 0x27 and nothing else; writes return 0, reads its bytes', () => {
    const target = new FakeTarget([0xab, 0x5c]);
    const r = rig({ 0x27: target });
    r.host.runUntil(200 * MS);
    expect(r.lines()).toEqual([
      'found 0x27',
      'scan done',
      '0',
      expect.stringMatching(/^\d+$/),
      '2', // 0x28: nobody there
      '2',
      'AB',
      '5C',
      'done',
    ]);
    // Every address of the scan was asked once, at the SCL frequency the core set (TWBR = 72).
    const scan = r.asked.slice(0, 126);
    expect(scan.map((e) => e.address)).toEqual(Array.from({ length: 126 }, (_, i) => i + 1));
    expect(new Set(r.asked.map((e) => e.sclHz))).toEqual(new Set([100_000]));
    expect(new Set(r.asked.map((e) => e.bus))).toEqual(new Set([0]));
    // The device saw exactly the protocol of the engine's I2cBus: begin, bytes, end.
    expect(target.log.map((entry) => entry.slice(0, -1))).toEqual([
      ['begin', 'write'], // scanner: address only
      ['end'],
      ['begin', 'write'],
      ['write', 0x11],
      ['write', 0x22],
      ['write', 0x33],
      ['write', 0x44],
      ['end'],
      ['begin', 'read'],
      ['read', 0xab],
      ['read', 0x5c],
      ['end'],
    ]);
  });

  it('no device on the bus: the scanner finds nothing and endTransmission returns 2', () => {
    const r = rig({});
    r.host.runUntil(200 * MS);
    expect(r.lines()).toEqual(['scan done', '2', expect.stringMatching(/^\d+$/), '2', '0', 'done']);
  });

  it('a device that refuses a data byte: endTransmission returns 3 and the transfer ends', () => {
    const target = new FakeTarget([], false);
    const r = rig({ 0x27: target });
    r.host.runUntil(200 * MS);
    expect(r.lines().slice(0, 3)).toEqual(['found 0x27', 'scan done', '3']);
    expect(target.log.slice(2, 5).map((entry) => entry.slice(0, -1))).toEqual([
      ['begin', 'write'],
      ['write', 0x11],
      ['end'],
    ]);
  });

  it('a 4-byte write takes 5 bytes x 9 SCL periods of 10 us on the bus, plus the ISR time between bytes', () => {
    const target = new FakeTarget();
    const r = rig({ 0x27: target });
    r.host.runUntil(200 * MS);
    const times = target.log.slice(2, 8).map((entry) => entry.at(-1) as number);
    const address = r.asked.find((e) => e.address === 0x27 && e.timeNs === times[0]);
    expect(address).toBeDefined();
    // Each data byte ends one byte time after the previous ACK, plus the time the TWI interrupt
    // routine needs to load the next byte (measured: see the gaps below).
    const gaps = [1, 2, 3, 4].map((i) => times[i]! - times[i - 1]! - BYTE_NS);
    for (const gap of gaps) {
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThan(10 * US);
    }
    // The sketch's own micros() around endTransmission(): 5 bytes plus ISR and call overhead,
    // read at the 4 us resolution of micros().
    const micros = Number(r.lines()[3]);
    expect(micros * US).toBeGreaterThanOrEqual(5 * BYTE_NS);
    expect(micros * US).toBeLessThan(5 * BYTE_NS + 60 * US);
    console.info(
      `twi 4-byte write @100 kHz: ISR gaps ${gaps.map((g) => (g / US).toFixed(3)).join('/')} us, ` +
        `micros() = ${micros} us (bus floor ${(5 * BYTE_NS) / US} us)`,
    );
  });

  it('a reset in the middle of a transfer ends it for the device', () => {
    const target = new FakeTarget();
    const r = rig({ 0x27: target });
    // Run until the 4-byte write has begun, then press RESET.
    let begun = 0;
    while (begun < 2) {
      r.host.runUntil(r.host.timeNs + 20 * US);
      begun = target.log.filter((entry) => entry[0] === 'begin').length;
    }
    r.host.reset();
    expect(target.log.at(-1)?.[0]).toBe('end');
    expect(target.log.filter((entry) => entry[0] === 'end')).toHaveLength(2);
  });
});

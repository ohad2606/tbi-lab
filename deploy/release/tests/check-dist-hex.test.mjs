/**
 * Phase 8 S4 (ops PRE-BUILD R3, R7): the release scan (check-dist.mjs) uses the shared firmware-data rules
 * on every script of a signed-in build. Payloads are built at run time (no literal firmware anywhere).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkDist } from '../check-dist.mjs';
import { loadProfile } from '../release-config.mjs';

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
function dist(js) {
  const d = mkdtempSync(join(tmpdir(), 'tbi-checkdist-'));
  dirs.push(d);
  mkdirSync(join(d, 'assets'));
  writeFileSync(join(d, 'index.html'), '<!doctype html>');
  writeFileSync(join(d, 'assets/index-a.js'), js);
  return d;
}
const firmware = (d) =>
  checkDist(loadProfile(new URL('../rc4.release.json', import.meta.url).pathname), d).errors.filter(
    (e) => e.includes('firmware-like data'),
  );
const entry = (n) => Buffer.from([0x0c, 0x94, 0x40 + n, 0x00]).toString('hex');

describe('release scan: firmware-like data in a script', () => {
  it('flags a vector table in hex, a byte array and base64 (rule named, data not printed)', () => {
    const hex = firmware(dist(`var t="${entry(1)}${entry(2)}";`));
    expect(hex).toEqual(['assets/index-a.js: firmware-like data: AVR vector table (hex)']);
    const arr = firmware(
      dist(`var t=[${Array.from({ length: 300 }, (_, i) => (i * 5) % 97).join(',')}];`),
    );
    expect(arr).toEqual(['assets/index-a.js: firmware-like data: byte array']);
    const b64 = Buffer.from(entry(1) + entry(2) + entry(3) + entry(4) + entry(5), 'hex').toString(
      'base64',
    );
    expect(firmware(dist(`var t="${b64}";`))).toEqual([
      'assets/index-a.js: firmware-like data: AVR vector table (base64)',
    ]);
  });
  it('accepts a hash that holds one entry-like group and ordinary code', () => {
    expect(firmware(dist(`var h="d41d${entry(1)}8f00b204e9800998ecf8427e",x=[1,2,3];`))).toEqual(
      [],
    );
  });
});

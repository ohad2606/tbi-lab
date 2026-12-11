/** PLAN-UNO Phase 7 S4: HexSource. Only the fixture kind is live; example and build are typed "not available". */
import { describe, expect, it } from 'vitest';
import { fixtureHexSource } from './devHex.js';
import {
  hexSources,
  hexTextOrReject,
  loadHex,
  unavailableHexSource,
  type HexSource,
} from './hexSource.js';

const fake: HexSource = {
  kind: 'fixture',
  load: async (id) => ({ ok: true, kind: 'fixture', hex: `:${id}` }),
};

describe('HexSource', () => {
  it('serves the live fixture source', async () => {
    const r = await loadHex(hexSources([fake]), { kind: 'fixture', id: 'blink' });
    expect(r).toEqual({ ok: true, kind: 'fixture', hex: ':blink' });
  });

  it('example and build answer a typed not_available, without calling anything', async () => {
    const s = hexSources([fake]);
    for (const kind of ['example', 'build'] as const)
      expect(await loadHex(s, { kind, id: 'x' })).toEqual({
        ok: false,
        kind,
        reason: 'not_available',
      });
    expect(await unavailableHexSource('build').load('x')).toMatchObject({
      reason: 'not_available',
    });
  });

  it('a throwing source is not_available, and hexTextOrReject rejects (= hex_unavailable)', async () => {
    const boom: HexSource = { kind: 'fixture', load: () => Promise.reject(new Error('x')) };
    const s = hexSources([boom]);
    expect(await loadHex(s, { kind: 'fixture', id: 'blink' })).toMatchObject({ ok: false });
    await expect(hexTextOrReject(s, { kind: 'fixture', id: 'blink' })).rejects.toThrow();
    await expect(hexTextOrReject(hexSources([]), { kind: 'example', id: 'a' })).rejects.toThrow();
  });

  it('the repo fixtures are real hex, an unknown id is not_available', async () => {
    for (const id of ['blink', 'hello', 'analog_serial', 'servo_sweep']) {
      const r = await fixtureHexSource.load(id);
      expect(r.ok && r.hex.startsWith(':')).toBe(true);
    }
    expect(await fixtureHexSource.load('nope')).toMatchObject({
      ok: false,
      reason: 'not_available',
    });
  });
});

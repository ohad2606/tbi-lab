/**
 * Phase 8 S4 part 1: account-free links (ops PRE-BUILD R1-R10 test list). Pure module + the store's
 * "open a shared project" step; the page behaviour is in app/e2e/anonymous-links.spec.ts and a11y-links.spec.ts.
 */
import { deflateRawSync } from 'node:zlib';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import {
  createPackage,
  createProject,
  sha256Utf8,
  canonicalJson,
  type ProjectDocument,
} from '@tbi-lab/domain';
import {
  LINK_MAX_DECODED,
  LINK_MAX_FRAGMENT,
  LINK_MAX_URL,
  buildProjectLink,
  decodeBase64Url,
  decodeLinkText,
  encodeBase64Url,
  encodeLinkData,
  inflateBounded,
  parseFragment,
  resolveProjectLink,
  displayName,
  LINK_MAX_COMPONENTS,
  LINK_MAX_WIRES,
  NAME_SHOWN_MAX,
} from '../src/links.js';
import { EXAMPLES_WITH_DOCUMENTS } from '../src/examples/documents.js';
import { isolateUserText } from '../src/i18n/i18n.js';
import { ProjectStore } from '../src/persistence/store.js';
import { AppStore } from '../src/state/app.js';

const META = { appVersion: '0.2.0', exportedAt: '2026-12-11T10:00:00Z' };
const doc = (name = 'Shared lab'): ProjectDocument =>
  createProject({ projectId: 'prj_origin', deviceId: 'd', name, appVersion: '0.2.0' });
const b64 = (bytes: Uint8Array | Buffer) => encodeBase64Url(new Uint8Array(bytes));
const packed = (text: string) => b64(deflateRawSync(Buffer.from(text, 'utf8')));
const pkgText = (d = doc()) => JSON.stringify(createPackage(d, META));
const linkOf = (d = doc()) => packed(pkgText(d));
/** A package whose project was edited AFTER hashing (hash mismatch) or re-hashed (valid hash). */
function repackaged(edit: (p: Record<string, unknown>) => void, rehash = false): string {
  const p = JSON.parse(pkgText()) as Record<string, unknown> & {
    integrity: { project: string };
    project: unknown;
  };
  edit(p);
  if (rehash) p.integrity.project = sha256Utf8(canonicalJson(p.project));
  return packed(JSON.stringify(p));
}

describe('links: fragment grammar (R1)', () => {
  it('accepts exactly the two grammars and ignores everything else', () => {
    expect(parseFragment('#example=led-current')).toEqual({ kind: 'example', id: 'led-current' });
    expect(parseFragment('#p=abc_-9')).toEqual({ kind: 'project', data: 'abc_-9' });
    for (const other of ['', '#', '#admin', '#diag3d', '#lesson=x', ' #p=abc']) {
      expect(parseFragment(other), other).toBeNull();
    }
  });
  it('a #p= / #example= prefix that fails the grammar is `damaged`, never ignored', () => {
    for (const bad of [
      '#example=',
      '#example=Led',
      '#example=a/b',
      '#example=a&p=b',
      `#example=${'a'.repeat(65)}`,
      '#p=',
      '#p=ab+c',
      '#p=ab=',
      '#p=ab%20',
      '#p=abc\n',
      `#p=${'A'.repeat(LINK_MAX_FRAGMENT + 1)}`,
    ]) {
      expect(parseFragment(bad), bad).toEqual({ kind: 'damaged' });
    }
  });
  it('refuses 16 KiB + 1 before any decoding', async () => {
    expect(parseFragment(`#p=${'A'.repeat(LINK_MAX_FRAGMENT)}`)).not.toBeNull();
    expect(parseFragment(`#p=${'A'.repeat(LINK_MAX_FRAGMENT + 1)}`)).toEqual({ kind: 'damaged' });
    expect(await decodeLinkText('A'.repeat(LINK_MAX_FRAGMENT + 1))).toEqual({
      ok: false,
      code: 'damaged',
    });
  });
});

describe('links: base64url is strict (R3)', () => {
  it('refuses other characters, padding and an impossible length (4n+1)', () => {
    expect(decodeBase64Url('ab+c')).toBeNull();
    expect(decodeBase64Url('ab/c')).toBeNull();
    expect(decodeBase64Url('abc=')).toBeNull();
    expect(decodeBase64Url('abc d')).toBeNull();
    expect(decodeBase64Url('abcde')).toBeNull(); // 4n+1
    expect(decodeBase64Url('a')).toBeNull();
    expect(decodeBase64Url('')).toEqual(new Uint8Array());
    expect(decodeBase64Url('_-8')).toEqual(new Uint8Array([0xff, 0xef]));
  });
  it('round-trips random bytes', () => {
    const bytes = new Uint8Array(300).map((_, i) => (i * 37 + 11) % 256);
    expect(decodeBase64Url(encodeBase64Url(bytes))).toEqual(bytes);
  });
  it('an empty #p= value never reaches the decoder', async () => {
    expect(parseFragment('#p=')).toEqual({ kind: 'damaged' });
    expect(await resolveProjectLink('')).toEqual({ ok: false, error: 'damaged' });
  });
});

describe('links: bounded decode (R3, R4)', () => {
  it('cancels a decompression bomb: bytes read <= cap + one chunk, a refusal, no hang', async () => {
    const bomb = deflateRawSync(Buffer.alloc(10 * 1024 * 1024));
    let read = 0;
    const cap = 64 * 1024;
    await expect(
      inflateBounded(new Uint8Array(bomb), cap, (n) => (read = n)),
    ).rejects.toMatchObject({
      code: 'too_large',
    });
    expect(read).toBeGreaterThan(cap);
    expect(read).toBeLessThanOrEqual(cap + 1024 * 1024); // one chunk, never the 10 MB
    expect(await resolveProjectLink(b64(bomb))).toEqual({
      ok: false,
      error: { code: 'too_large' },
    });
  });
  it('refuses truncated data and trailing garbage', async () => {
    const good = deflateRawSync(Buffer.from(pkgText()));
    expect((await decodeLinkText(b64(good.subarray(0, good.length - 6)))).ok).toBe(false);
    expect((await decodeLinkText(b64(Buffer.concat([good, Buffer.from('junk-junk')])))).ok).toBe(
      false,
    );
    expect((await decodeLinkText(b64(Buffer.from('not deflate at all')))).ok).toBe(false);
  });
  it('refuses invalid UTF-8 and non-JSON', async () => {
    expect(
      await decodeLinkText(b64(deflateRawSync(Buffer.from([0x7b, 0xff, 0xfe, 0x7d])))),
    ).toEqual({
      ok: false,
      code: 'damaged',
    });
    expect(await resolveProjectLink(packed('this is not json'))).toMatchObject({
      ok: false,
      error: { code: 'not_json' },
    });
  });
  it('a 10k-deep nesting is a refusal, not a RangeError', async () => {
    const deep = '['.repeat(10_000) + ']'.repeat(10_000);
    const r = await resolveProjectLink(packed(deep));
    expect(r.ok).toBe(false);
    const inProject = packed(pkgText().replace('"name":"Shared lab"', `"name":${deep}`));
    expect((await resolveProjectLink(inProject)).ok).toBe(false);
  });
  it('the decoded size cap is 256 KiB', async () => {
    const big = packed(`{"x":"${'a'.repeat(LINK_MAX_DECODED)}"}`);
    expect(await resolveProjectLink(big)).toEqual({ ok: false, error: { code: 'too_large' } });
  });
});

describe('links: the one validator (R2)', () => {
  it('opens a valid package', async () => {
    const r = await resolveProjectLink(linkOf());
    expect(r.ok && r.doc.name).toBe('Shared lab');
  });
  it('refuses __proto__/constructor/prototype at top level and nested; Object.prototype unchanged', async () => {
    const before = Object.keys(Object.prototype).join();
    for (const key of ['__proto__', 'constructor', 'prototype']) {
      const top = packed(pkgText().replace('{', `{"${key}":{"polluted":true},`));
      expect((await resolveProjectLink(top)).ok, `top ${key}`).toBe(false);
      const nested = packed(
        pkgText().replace('"components":[', `"components":[{"${key}":{"polluted":true}},`),
      );
      expect((await resolveProjectLink(nested)).ok, `nested ${key}`).toBe(false);
    }
    expect(Object.keys(Object.prototype).join()).toBe(before);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it('refuses a bad hash, a wrong formatVersion, a newer schema and an unknown field', async () => {
    expect(
      await resolveProjectLink(
        repackaged((p) => ((p.project as { name: string }).name = 'Changed')),
      ),
    ).toMatchObject({ ok: false, error: { code: 'hash_mismatch' } });
    expect(await resolveProjectLink(repackaged((p) => (p.formatVersion = 0)))).toMatchObject({
      ok: false,
      error: { code: 'bad_package' },
    });
    expect(await resolveProjectLink(repackaged((p) => (p.formatVersion = 99)))).toMatchObject({
      ok: false,
      error: { code: 'newer_package' },
    });
    expect(
      await resolveProjectLink(
        repackaged((p) => ((p.project as { schemaVersion: number }).schemaVersion = 999), true),
      ),
    ).toMatchObject({ ok: false, error: { code: 'newer_schema' } });
    expect(
      await resolveProjectLink(
        repackaged((p) => ((p.project as Record<string, unknown>).extra = 1), true),
      ),
    ).toMatchObject({ ok: false, error: { code: 'invalid_project' } });
    expect(await resolveProjectLink(repackaged((p) => (p.surprise = 1)))).toMatchObject({
      ok: false,
      error: { code: 'bad_package' },
    });
  });
  it('an older schema is migrated by the same validator (never a second parser)', async () => {
    const r = await resolveProjectLink(
      repackaged((p) => ((p.project as { schemaVersion: number }).schemaVersion = 1), true),
    );
    expect(r).toMatchObject({ ok: false, error: { code: 'unsupported_schema' } });
  });
  it('script, img and bidi strings stay literal text', async () => {
    const nasty = '<script>alert(1)</script><img src=x onerror=alert(2)>‮evil';
    const r = await resolveProjectLink(linkOf(doc(nasty)));
    expect(r.ok && r.doc.name).toBe(nasty);
  });
});

describe('links: generation (R4, R7)', () => {
  const where = { origin: 'https://lab.example', pathname: '/app/' };
  it('builds origin + pathname + #p= and it round-trips equal except identity', async () => {
    const d = doc();
    const built = await buildProjectLink(d, where, META);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.url.startsWith('https://lab.example/app/#p=')).toBe(true);
    expect(built.url.length).toBeLessThanOrEqual(LINK_MAX_URL);
    const link = parseFragment(built.url.slice(built.url.indexOf('#')));
    expect(link?.kind).toBe('project');
    const back = await resolveProjectLink(link!.kind === 'project' ? link!.data : '');
    expect(back.ok && back.doc).toEqual(d);
  });
  it('refuses above 8 KiB: too_long, so the download is the way', async () => {
    const big = doc();
    // Incompressible text: a long random-looking name.
    let s = 12345;
    big.name = Array.from(
      { length: 12000 },
      () => ((s = (s * 1103515245 + 12345) & 0x7fffffff), 33 + (s % 90)),
    )
      .map((c) => String.fromCharCode(c))
      .join('');
    expect(await buildProjectLink(big, where, META)).toEqual({ ok: false, reason: 'too_long' });
  });
  it('encodeLinkData output decodes with the same module', async () => {
    const data = await encodeLinkData('{"hello":"עולם"}');
    expect(await decodeLinkText(data)).toEqual({ ok: true, text: '{"hello":"עולם"}' });
  });
});

describe('links: opening a shared project (R5)', () => {
  async function setup() {
    let n = 0;
    const storage = await ProjectStore.open(new IDBFactory());
    const data: Record<string, string> = {};
    const app = new AppStore({
      storage,
      prefs: { get: (k) => data[k] ?? null, set: (k, v) => void (data[k] = v) },
      languages: ['en-US'],
      newId: () => `id${++n}`,
      autosaveDebounceMs: 1,
    });
    await app.init();
    return { app, storage };
  }
  it('same projectId -> a new id; the original is unchanged; the name is made free', async () => {
    const { app, storage } = await setup();
    await app.newProject('Shared lab');
    const original = app.state.doc!;
    await app.goHome();
    const shared = { ...doc('Shared lab'), projectId: original.projectId };
    expect(await app.openSharedProject(shared)).toBe(true);
    const opened = app.state.doc!;
    expect(opened.projectId).not.toBe(original.projectId);
    expect(opened.name).not.toBe('Shared lab');
    expect(await storage.load(original.projectId)).toEqual(original);
    expect(app.state.screen).toBe('editor');
    expect(app.state.sim.status).toBe('stopped'); // never auto-run
  });
  it('the stored copy and the opened notice use the capped, sanitised name (F1)', async () => {
    const { app } = await setup();
    expect(await app.openSharedProject(doc('A\u2069B' + 'x'.repeat(250 * 1024)))).toBe(true);
    expect(Array.from(app.state.doc!.name).length).toBeLessThanOrEqual(NAME_SHOWN_MAX + 1);
    expect(app.state.doc!.name).not.toContain('\u2069');
    const notice = app.state.notice as { params?: { name: string } };
    expect(Array.from(notice.params!.name).length).toBeLessThanOrEqual(NAME_SHOWN_MAX + 3);
  });
  it('storing happens only in openSharedProject: resolving a link writes nothing', async () => {
    const { storage } = await setup();
    await resolveProjectLink(linkOf());
    expect((await storage.list()).length).toBe(0);
  });
});

describe('links: display name (security F1)', () => {
  it('a 250 KiB name shows at most 61 characters', () => {
    const shown = displayName('x'.repeat(250 * 1024));
    expect(Array.from(shown).length).toBeLessThanOrEqual(NAME_SHOWN_MAX + 1);
    expect(shown.endsWith('…')).toBe(true);
  });
  it('controls, newlines and bidi controls cannot escape the isolate', () => {
    const shown = displayName('a\u2069b\u202ec\u2066d\u200fe\u061cf\u0000g\nh\u0085i');
    expect(shown).not.toMatch(
      // eslint-disable-next-line no-control-regex
      /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/,
    );
    const isolated = isolateUserText(shown);
    expect(isolated.match(/\u2069/g)?.length).toBe(1); // only our closing PDI
    expect(isolated.match(/\u2068/g)?.length).toBe(1);
  });
  it('is idempotent: capping twice never adds a second ellipsis', () => {
    const samples = [
      'x'.repeat(61),
      'x'.repeat(60) + '…',
      'x'.repeat(59) + ' ' + 'y'.repeat(30),
      'a'.repeat(58) + '\u{1F600}\u{1F600}\u{1F600}',
      '…',
      '   ',
      '\u202e\u2069',
      'x'.repeat(5000),
      'a\u2069b ' + 'z'.repeat(80),
    ];
    for (const s of samples) {
      const once = displayName(s);
      expect(displayName(once)).toBe(once);
      expect(once.endsWith('……')).toBe(false);
    }
  });
  it('an empty or all-control name still shows something', () => {
    expect(displayName('\u202e\u2069')).toBe('…');
  });
});

describe('links: size caps (security F2)', () => {
  it('the hard-coded caps are 3 x the largest built-in example', () => {
    let c = 0;
    let w = 0;
    for (const e of EXAMPLES_WITH_DOCUMENTS) {
      c = Math.max(c, e.document.components.length);
      w = Math.max(w, e.document.layout.wires.length);
    }
    expect(LINK_MAX_COMPONENTS).toBe(3 * c);
    expect(LINK_MAX_WIRES).toBe(3 * w);
  });
  it('refuses a document over the wire cap before any dialog', async () => {
    const big = [...EXAMPLES_WITH_DOCUMENTS].sort(
      (x, y) => y.document.layout.wires.length - x.document.layout.wires.length,
    )[0]!.document;
    const wires = big.layout.wires;
    const manyWires = {
      ...big,
      layout: {
        ...big.layout,
        wires: Array.from({ length: LINK_MAX_WIRES + 1 }, (_, i) => ({
          ...wires[i % wires.length]!,
          id: `w_extra_${i}`,
        })),
      },
    } as ProjectDocument;
    expect(await resolveProjectLink(linkOf(manyWires))).toMatchObject({
      ok: false,
      error: { code: 'too_large' },
    });
  });
});

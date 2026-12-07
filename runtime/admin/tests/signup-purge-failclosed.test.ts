/**
 * G1 sign-up store minors (a)+(b): purge fails closed and counts what it could not do.
 * (a) an address marker (`<sha256>.mark`) that exists but cannot be read (mode 000, foreign
 *     owner, oversize) is KEPT and counted, never deleted as "holding nothing"; unreadable
 *     `<id>.json` records are counted (list() and purge) and kept.
 * (b) side-file unlinks of the purge count every failure but ENOENT; deletion order, the removed
 *     ids and the audit stay as they were.
 * Logs carry fixed class codes and counts only. Real fs; private 0700 TMPDIR, umask 022.
 */
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  lutimesSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PendingStore, STORE_FILE_MAX_BYTES, StoreError } from '../signup/store.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const person = (i: number) => ({
  name: `Tester ${i}`,
  email: `tester${i}@example.com`,
  role: 'Student',
  lang: 'en' as const,
  consent: true as const,
});
/** A well-formed id that has no record. */
const UNKNOWN = '7ZZZZZZZZZZZZZZZZZZZZZZZZZ';
const markName = (email: string) => `${createHash('sha256').update(email).digest('hex')}.mark`;
const asRoot = process.getuid?.() === 0;

const roots: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of roots.splice(0)) {
    // Restore modes changed by a test so the cleanup can descend.
    try {
      for (const f of readdirSync(join(d, 'p'))) chmodSync(join(d, 'p', f), 0o700);
    } catch {
      /* nothing to restore */
    }
    rmSync(d, { recursive: true, force: true });
  }
});

async function rig(o: { now?: () => number } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'tbi-g1-purge-fc-')));
  roots.push(root);
  const dir = join(root, 'p');
  const logs: string[] = [];
  const store = new PendingStore(dir, { log: (l) => logs.push(l), ...o });
  await store.init();
  return { root, dir, store, logs };
}
const age = (p: string, ms = 2 * HOUR) => {
  const t = (Date.now() - ms) / 1000;
  lutimesSync(p, t, t);
};
/** An old address marker naming an id that has no record (purge would delete it if readable). */
function orphanMark(dir: string, text = UNKNOWN): string {
  const p = join(dir, `${'a'.repeat(64)}.mark`);
  writeFileSync(p, text, { mode: 0o600 });
  age(p);
  return p;
}
/** No log line may carry an id, an address hash, an address or a path. */
function expectNoIdentifiers(logs: string[], ...ids: string[]) {
  for (const l of logs) {
    for (const id of ids) expect(l).not.toContain(id);
    expect(l).not.toMatch(/[0-9a-f]{64}/);
    expect(l).not.toMatch(/@|\/|[0-9A-HJKMNP-TV-Z]{26}/);
  }
}

describe('purge: unreadable address markers are kept and counted (a)', () => {
  it('a readable old orphan marker is still removed and nothing is counted (ENOENT record)', async () => {
    const s = await rig();
    const p = orphanMark(s.dir);
    await s.store.purge();
    expect(existsSync(p)).toBe(false);
    expect(s.store.purgeMarksKept).toBe(0);
    expect(s.store.purgeUnreadable).toBe(0);
    expect(s.store.purgeUnlinkFailed).toBe(0);
    expect(s.logs).toEqual([]);
  });

  it.skipIf(asRoot)('a mode-000 marker older than 1 h survives purge and is counted', async () => {
    const s = await rig();
    const p = orphanMark(s.dir);
    chmodSync(p, 0o000);
    age(p);
    await s.store.purge();
    expect(existsSync(p)).toBe(true);
    expect(s.store.purgeMarksKept).toBe(1);
    expect(s.logs).toEqual(['signup: purge kept unreadable records=0 marks=1']);
    expectNoIdentifiers(s.logs, UNKNOWN);
  });

  it('an oversize marker older than 1 h survives purge and is counted', async () => {
    const s = await rig();
    const p = orphanMark(s.dir, UNKNOWN + '\n'.repeat(STORE_FILE_MAX_BYTES));
    await s.store.purge();
    expect(existsSync(p)).toBe(true);
    expect(s.store.purgeMarksKept).toBe(1);
    expect(s.logs).toEqual(['signup: purge kept unreadable records=0 marks=1']);
  });

  it('a foreign-owned marker older than 1 h survives purge and is counted', async () => {
    const s = await rig();
    const p = orphanMark(s.dir);
    const uid = process.getuid?.();
    if (uid === undefined) return; // no uid concept on this platform: the owner check is off
    // The opened file's owner differs from the process uid: refused as foreign_owner.
    vi.spyOn(process as { getuid: () => number }, 'getuid').mockReturnValue(uid + 1);
    await s.store.purge();
    vi.restoreAllMocks();
    expect(existsSync(p)).toBe(true);
    expect(s.store.purgeMarksKept).toBe(1);
    expect(s.logs).toEqual(['signup: purge kept unreadable records=0 marks=1']);
  });

  it('counters reset on each run', async () => {
    const s = await rig();
    const p = orphanMark(s.dir, UNKNOWN + '\n'.repeat(STORE_FILE_MAX_BYTES));
    await s.store.purge();
    expect(s.store.purgeMarksKept).toBe(1);
    rmSync(p);
    await s.store.purge();
    expect(s.store.purgeMarksKept).toBe(0);
    expect(s.logs).toHaveLength(1);
  });
});

describe('unreadable records are counted and kept (a)', () => {
  it.skipIf(asRoot)('list() counts a mode-000 record and skips it as before', async () => {
    const s = await rig();
    const { record: a } = await s.store.createIfNew(person(1));
    const { record: b } = await s.store.createIfNew(person(2));
    writeFileSync(join(s.dir, '6'.repeat(26) + '.json'), '{'); // corrupt: not "unreadable"
    chmodSync(join(s.dir, `${b.id}.json`), 0o000);
    const list = await s.store.list();
    expect(list.map((r) => r.id)).toEqual([a.id]);
    expect(s.store.listUnreadable).toBe(1);
    chmodSync(join(s.dir, `${b.id}.json`), 0o600);
    await s.store.list();
    expect(s.store.listUnreadable).toBe(0);
  });

  it.skipIf(asRoot)(
    'purge keeps an expired mode-000 record and its markers, and counts it once',
    async () => {
      let now = Date.now();
      const s = await rig({ now: () => now });
      const { record } = await s.store.createIfNew(person(3));
      const mark = join(s.dir, markName(record.email));
      for (const k of ['notified', 'web']) writeFileSync(join(s.dir, `${record.id}.${k}`), '');
      for (const f of readdirSync(s.dir)) age(join(s.dir, f), 400 * DAY);
      now += 400 * DAY;
      chmodSync(join(s.dir, `${record.id}.json`), 0o000);
      const removed = await s.store.purge();
      expect(removed).toEqual([]);
      for (const f of [`${record.id}.json`, `${record.id}.notified`, `${record.id}.web`])
        expect(existsSync(join(s.dir, f))).toBe(true);
      expect(existsSync(mark)).toBe(true);
      expect(s.store.purgeUnreadable).toBe(1);
      expect(s.store.purgeMarksKept).toBe(0);
      expect(s.logs).toEqual(['signup: purge kept unreadable records=1 marks=0']);
      expectNoIdentifiers(s.logs, record.id);
    },
  );

  it('purge counts a record that turns unreadable at the locked re-read, and keeps it', async () => {
    let now = Date.now();
    const s = await rig({ now: () => now });
    const { record } = await s.store.createIfNew(person(4));
    now += 400 * DAY;
    const real = s.store.get.bind(s.store);
    let calls = 0;
    vi.spyOn(s.store, 'get').mockImplementation(async (id: string) => {
      calls++;
      if (id === record.id && calls === 2) throw new StoreError('unreadable');
      return real(id);
    });
    const removed = await s.store.purge();
    expect(removed).toEqual([]);
    expect(existsSync(join(s.dir, `${record.id}.json`))).toBe(true);
    expect(s.store.purgeUnreadable).toBe(1);
    expect(s.logs).toEqual(['signup: purge kept unreadable records=1 marks=0']);
  });
});

describe('purge side-file unlink failures are counted (b)', () => {
  it('a side file that cannot be unlinked is counted; the record removal still counts', async () => {
    let now = Date.now();
    const s = await rig({ now: () => now });
    const { record } = await s.store.createIfNew(person(5));
    // A non-empty directory under the `.notified` name: unlink fails (EISDIR), never recursive.
    mkdirSync(join(s.dir, `${record.id}.notified`));
    writeFileSync(join(s.dir, `${record.id}.notified`, 'x'), '');
    writeFileSync(join(s.dir, `${record.id}.notifyq`), '');
    now += 400 * DAY;
    const removed = await s.store.purge();
    expect(removed).toEqual([record.id]);
    expect(existsSync(join(s.dir, `${record.id}.json`))).toBe(false);
    expect(existsSync(join(s.dir, `${record.id}.notifyq`))).toBe(false);
    expect(existsSync(join(s.dir, `${record.id}.notified`, 'x'))).toBe(true);
    expect(s.store.purgeUnlinkFailed).toBe(1);
    expect(s.store.purgeIncomplete).toBe(0);
    expect(s.logs).toEqual(['signup: purge unlink failed 1 (EISDIR)']);
    expectNoIdentifiers(s.logs, record.id);
  });

  it('absent side files (ENOENT) are not counted', async () => {
    let now = Date.now();
    const s = await rig({ now: () => now });
    const { record } = await s.store.createIfNew(person(6));
    now += 400 * DAY;
    expect(await s.store.purge()).toEqual([record.id]);
    expect(s.store.purgeUnlinkFailed).toBe(0);
    expect(s.logs).toEqual([]);
  });

  it('orphan confirm, resend, web and temp entries that cannot be unlinked are counted', async () => {
    const s = await rig();
    const names = [
      `${UNKNOWN}.vq-0123456789abcdef`,
      `${UNKNOWN}.rq`,
      `${UNKNOWN}.web`,
      `${UNKNOWN}.0a0b0c0d0e0f.tmp`,
    ];
    for (const n of names) {
      mkdirSync(join(s.dir, n));
      age(join(s.dir, n));
    }
    await s.store.purge();
    for (const n of names) expect(existsSync(join(s.dir, n))).toBe(true);
    expect(s.store.purgeUnlinkFailed).toBe(4);
    expect(s.logs).toEqual(['signup: purge unlink failed 4 (EISDIR)']);
  });

  it('a readable old orphan marker that cannot be unlinked is counted', async () => {
    const s = await rig();
    const p = orphanMark(s.dir);
    chmodSync(s.dir, 0o500);
    try {
      await s.store.purge();
    } finally {
      chmodSync(s.dir, 0o700);
    }
    if (asRoot) return; // root ignores the directory mode
    expect(existsSync(p)).toBe(true);
    expect(s.store.purgeUnlinkFailed).toBe(1);
    expect(s.logs).toEqual(['signup: purge unlink failed 1 (EACCES)']);
  });
});

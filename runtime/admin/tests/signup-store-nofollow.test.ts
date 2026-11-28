/**
 * BETA-G1 precondition 5 (shared user): the intake runs as the admin's user and can write any file
 * in the sign-up store. Every read of a store file (records, address markers, the audit log) and
 * every intake marker write must never follow a symlink, never block on a FIFO, and refuse a
 * non-regular, foreign-owned or oversize file. A refused record is "exists but unreadable"
 * (`unreadable`, never `not_found`); a refused or over-long audit log never answers "no history"
 * or `already_deleted` (fail closed: `incomplete`). Temporary directories only; FIFO cases need
 * `mkfifo` and are skipped visibly without it.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AUDIT_SCAN_MAX_BYTES,
  DEFAULT_RETENTION,
  PendingStore,
  STORE_FILE_MAX_BYTES,
} from '../signup/store.js';

const roots: string[] = [];
afterEach(() => roots.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
const input = {
  name: 'Dana',
  email: 'dana@example.com',
  role: 'T',
  lang: 'en' as const,
  consent: true as const,
};
const UNKNOWN = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const OTHER = '01ARZ3NDEKTSV4RRFFQ69G5FAW';
const TS = '2026-11-28T12:00:00.000Z';
const HAS_MKFIFO = spawnSync('sh', ['-c', 'command -v mkfifo']).status === 0;

async function mkStore(opts: { auditScanMaxBytes?: number } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'tbi-signup-nf-'));
  roots.push(root);
  const dir = join(root, 'p');
  const logs: string[] = [];
  const store = new PendingStore(dir, { ...opts, log: (l) => logs.push(l) });
  await store.init();
  return { root, dir, store, logs, log: join(dir, 'audit.log') };
}
const mkfifo = (p: string) => {
  const r = spawnSync('mkfifo', ['-m', '600', p]);
  if (r.status !== 0) throw new Error('mkfifo failed');
};
const markName = (email: string) => `${createHash('sha256').update(email).digest('hex')}.mark`;
/** A created then hand-removed record: only the audit history can answer for it. */
async function goneRecord(s: Awaited<ReturnType<typeof mkStore>>): Promise<string> {
  const { record } = await s.store.createIfNew(input);
  rmSync(join(s.dir, `${record.id}.json`));
  rmSync(join(s.dir, markName(input.email)));
  return record.id;
}
/** One audit-shaped filler line of exactly `n` bytes (newline included), for another id. */
function filler(n: number): string {
  const head = `${TS} ${OTHER} note `;
  if (n < head.length + 2) throw new Error('filler too short');
  return `${head}${'x'.repeat(n - head.length - 1)}\n`;
}

describe('sign-up store reads never follow symlinks or block on FIFOs', () => {
  it('a normal record still reads', async () => {
    const { store } = await mkStore();
    const { record } = await store.createIfNew(input);
    expect((await store.get(record.id)).id).toBe(record.id);
    expect(await store.list()).toHaveLength(1);
  });

  it('a record that is a symlink is unreadable (never not_found), skipped by list, target untouched', async () => {
    const { root, dir, store } = await mkStore();
    const { record } = await store.createIfNew(input);
    const outside = join(root, 'outside.json');
    writeFileSync(outside, readFileSync(join(dir, `${record.id}.json`)), { mode: 0o600 });
    rmSync(join(dir, `${record.id}.json`));
    symlinkSync(outside, join(dir, `${record.id}.json`));
    await expect(store.get(record.id)).rejects.toMatchObject({ code: 'unreadable' });
    expect(await store.list()).toEqual([]);
    await store.purge(DEFAULT_RETENTION, 10 * 365 * 86_400_000);
    expect(readFileSync(outside, 'utf8')).toContain(record.id);
    // Neither the link nor its address marker is removed by the purge.
    expect(lstatSync(join(dir, `${record.id}.json`)).isSymbolicLink()).toBe(true);
    expect(existsSync(join(dir, markName(input.email)))).toBe(true);
  });

  it('deleteNow on a record symlink: the link is not followed, the target is not unlinked', async () => {
    const { root, dir, store } = await mkStore();
    const { record } = await store.createIfNew(input);
    const outside = join(root, 'outside.json');
    writeFileSync(outside, readFileSync(join(dir, `${record.id}.json`)), { mode: 0o600 });
    rmSync(join(dir, `${record.id}.json`));
    symlinkSync(outside, join(dir, `${record.id}.json`));
    // Present (lstat) but unreadable: removed as a present record is, never answered from history.
    expect(await store.deleteNow(record.id)).toBe('deleted');
    expect(readFileSync(outside, 'utf8')).toContain(record.id);
    expect(existsSync(join(dir, `${record.id}.json`))).toBe(false);
  });

  it.skipIf(!HAS_MKFIFO)(
    'a record that is a FIFO does not hang and is unreadable',
    async () => {
      const { dir, store } = await mkStore();
      const { record } = await store.createIfNew(input);
      rmSync(join(dir, `${record.id}.json`));
      mkfifo(join(dir, `${record.id}.json`));
      await expect(store.get(record.id)).rejects.toMatchObject({ code: 'unreadable' });
      expect(await store.list()).toEqual([]);
    },
    2000,
  );

  it('an oversize record is unreadable, not deleted by the purge', async () => {
    const { dir, store } = await mkStore();
    const { record } = await store.createIfNew(input);
    const p = join(dir, `${record.id}.json`);
    const rec = JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>;
    rec.pad = 'x'.repeat(STORE_FILE_MAX_BYTES);
    writeFileSync(p, JSON.stringify(rec), { mode: 0o600 });
    await expect(store.get(record.id)).rejects.toMatchObject({ code: 'unreadable' });
    await store.purge(DEFAULT_RETENTION, 10 * 365 * 86_400_000);
    expect(lstatSync(p).size).toBeGreaterThan(STORE_FILE_MAX_BYTES);
  });

  it('the caps: records well above any legitimate one, the audit scan well under 64 MiB', () => {
    expect(STORE_FILE_MAX_BYTES).toBeGreaterThanOrEqual(64 * 1024);
    expect(AUDIT_SCAN_MAX_BYTES).toBeLessThanOrEqual(32 * 1024 * 1024);
  });

  it('an address marker that is a symlink is not followed; create replaces the link only', async () => {
    const { root, dir, store } = await mkStore();
    const outside = join(root, 'victim');
    writeFileSync(outside, 'keep\n', { mode: 0o600 });
    symlinkSync(outside, join(dir, markName(input.email)));
    expect(await store.writeResendMarkerFor(input.email)).toBe('skip');
    const r = await store.createIfNew(input);
    expect(r.created).toBe(true);
    expect(readFileSync(outside, 'utf8')).toBe('keep\n');
    expect(lstatSync(join(dir, markName(input.email))).isSymbolicLink()).toBe(false);
  });

  it.skipIf(!HAS_MKFIFO)(
    'an address marker that is a FIFO does not hang',
    async () => {
      const { dir, store } = await mkStore();
      mkfifo(join(dir, markName(input.email)));
      expect(await store.writeResendMarkerFor(input.email)).toBe('skip');
      expect((await store.createIfNew(input)).created).toBe(true);
    },
    2000,
  );
});

describe('intake markers (.notified, .notifyq) never write through a link or block on a FIFO', () => {
  for (const [suffix, mark] of [
    ['notified', (s: PendingStore, id: string) => s.markNotified(id)],
    ['notifyq', (s: PendingStore, id: string) => s.markNotifyPending(id)],
  ] as const) {
    it(`.${suffix} as a symlink: throws, target untouched`, async () => {
      const { root, dir, store } = await mkStore();
      const { record } = await store.createIfNew(input);
      const outside = join(root, 'victim');
      writeFileSync(outside, 'keep\n', { mode: 0o600 });
      symlinkSync(outside, join(dir, `${record.id}.${suffix}`));
      await expect(mark(store, record.id)).rejects.toThrow();
      expect(readFileSync(outside, 'utf8')).toBe('keep\n');
      expect(lstatSync(join(dir, `${record.id}.${suffix}`)).isSymbolicLink()).toBe(true);
    });

    it(`.${suffix} as a dangling symlink: throws, nothing created at the target`, async () => {
      const { root, dir, store } = await mkStore();
      const { record } = await store.createIfNew(input);
      const outside = join(root, 'never');
      symlinkSync(outside, join(dir, `${record.id}.${suffix}`));
      await expect(mark(store, record.id)).rejects.toThrow();
      expect(existsSync(outside)).toBe(false);
    });

    it.skipIf(!HAS_MKFIFO)(
      `.${suffix} as a FIFO: throws without blocking`,
      async () => {
        const { dir, store } = await mkStore();
        const { record } = await store.createIfNew(input);
        mkfifo(join(dir, `${record.id}.${suffix}`));
        await expect(mark(store, record.id)).rejects.toThrow();
      },
      2000,
    );

    it(`.${suffix} normal: created 0600, an existing one is kept (no truncation needed)`, async () => {
      const { dir, store } = await mkStore();
      const { record } = await store.createIfNew(input);
      await mark(store, record.id);
      await mark(store, record.id);
      expect(lstatSync(join(dir, `${record.id}.${suffix}`)).mode & 0o777).toBe(0o600);
    });
  }
});

describe('audit log: no-follow, bounded backwards scan, fail closed', () => {
  it('audit.log as a symlink: nothing is written through it', async () => {
    const { root, log, store } = await mkStore();
    const { record } = await store.createIfNew(input);
    const outside = join(root, 'victim.log');
    writeFileSync(outside, '', { mode: 0o600 });
    rmSync(log, { force: true });
    symlinkSync(outside, log);
    await expect(store.audit(record.id, 'approve', 'ok')).rejects.toThrow();
    expect(readFileSync(outside, 'utf8')).toBe('');
  });

  it('audit.log symlinked to a "delete ok" log is never already_deleted', async () => {
    const s = await mkStore();
    const id = await goneRecord(s);
    const outside = join(s.root, 'ok.log');
    writeFileSync(outside, `${TS} ${id} delete ok\n`, { mode: 0o600 });
    symlinkSync(outside, s.log);
    expect(await s.store.deleteNow(id)).toBe('incomplete');
    expect(s.logs).toEqual(['signup: delete incomplete stage=history (ELOOP)']);
    expect(readFileSync(outside, 'utf8')).toBe(`${TS} ${id} delete ok\n`);
  });

  it.skipIf(!HAS_MKFIFO)(
    'audit.log as a FIFO: append throws, deleteNow answers incomplete without hanging',
    async () => {
      const s = await mkStore();
      const { record } = await s.store.createIfNew(input);
      mkfifo(s.log);
      await expect(s.store.audit(record.id, 'approve', 'ok')).rejects.toThrow();
      expect(await s.store.deleteNow(UNKNOWN)).toBe('incomplete');
      expect(readdirSync(s.dir)).toContain('audit.log');
      expect(lstatSync(s.log).isFIFO()).toBe(true);
    },
    2000,
  );

  it('a delete ok within the scan cap is already_deleted (control)', async () => {
    const s = await mkStore({ auditScanMaxBytes: 4096 });
    const id = await goneRecord(s);
    writeFileSync(s.log, `${TS} ${id} delete ok\n${filler(3000)}`, { mode: 0o600 });
    expect(await s.store.deleteNow(id)).toBe('already_deleted');
  });

  it('a delete ok beyond the scan cap: incomplete, never not_found or already_deleted', async () => {
    const s = await mkStore({ auditScanMaxBytes: 4096 });
    const id = await goneRecord(s);
    writeFileSync(s.log, `${TS} ${id} delete ok\n${filler(5000)}`, { mode: 0o600 });
    expect(await s.store.deleteNow(id)).toBe('incomplete');
    expect(s.logs).toEqual(['signup: delete incomplete stage=history (audit_scan_cap)']);
    // An unknown id behind a log over the cap: not_found cannot be proven either.
    expect(await s.store.deleteNow(UNKNOWN)).toBe('incomplete');
  });

  for (const [older, newer, want] of [
    ['incomplete', 'ok', 'already_deleted'],
    ['ok', 'incomplete', 'deleted'],
    ['ok', 'started', 'deleted'],
  ] as const) {
    it(`newest line wins across a 64 KiB chunk boundary: ${older} then ${newer} => ${want}`, async () => {
      const s = await mkStore();
      const id = await goneRecord(s);
      const line = `${TS} ${id} delete ${newer}\n`;
      // The boundary 64 KiB before the end falls inside the newest line.
      const tail = filler(64 * 1024 - 10);
      writeFileSync(s.log, `${TS} ${id} delete ${older}\n${filler(70_000)}${line}${tail}`, {
        mode: 0o600,
      });
      expect(line.length).toBeGreaterThan(10);
      expect(await s.store.deleteNow(id)).toBe(want);
    });
  }

  it('an older line split by the chunk boundary is still read whole', async () => {
    const s = await mkStore();
    const id = await goneRecord(s);
    writeFileSync(s.log, `${filler(500)}${TS} ${id} delete ok\n${filler(64 * 1024 - 5)}`, {
      mode: 0o600,
    });
    expect(await s.store.deleteNow(id)).toBe('already_deleted');
  });

  it('a torn last line (no newline) is ignored', async () => {
    const s = await mkStore();
    const id = await goneRecord(s);
    writeFileSync(s.log, `${TS} ${id} delete incomplete\n${TS} ${id} delete ok`, { mode: 0o600 });
    // The unterminated `ok` was never confirmed: the open delete is finished again.
    expect(await s.store.deleteNow(id)).toBe('deleted');
    const lines = readFileSync(s.log, 'utf8').split('\n');
    expect(lines.at(-2)).toMatch(new RegExp(` ${id} delete ok$`));
  });

  it('a log that is only a torn line is no history', async () => {
    const s = await mkStore();
    const id = await goneRecord(s);
    writeFileSync(s.log, `${TS} ${id} delete ok`, { mode: 0o600 });
    expect(await s.store.deleteNow(id)).toBe('not_found');
  });

  it('other words for the id keep the scan going', async () => {
    const s = await mkStore();
    const id = await goneRecord(s);
    writeFileSync(
      s.log,
      `${TS} ${id} delete ok\n${TS} ${id} delete bogus\n${TS} ${id} approve ok\n`,
      { mode: 0o600 },
    );
    expect(await s.store.deleteNow(id)).toBe('already_deleted');
  });
});

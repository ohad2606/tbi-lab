/**
 * BETA-G1 flip preconditions: the delete-history read holds at most one chunk plus one line cap
 * and accepts only the writer's line shapes; the append checks the descriptor it writes to.
 * Temporary directories only.
 */
import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUDIT_LINE_MAX, PendingStore } from '../signup/store.js';

const roots: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of roots.splice(0)) rmSync(d, { recursive: true, force: true });
});

const INPUT = {
  name: 'Dana',
  email: 'dana@example.com',
  role: 'Teacher',
  lang: 'he' as const,
  consent: true as const,
};
const ID = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const AT = '2026-11-28T11:00:00.000Z';
const line = (tail: string) => `${AT} ${ID} delete ${tail}\n`;
const MIB = 1024 * 1024;
const CHUNK = 64 * 1024;

async function setup(opts: { auditScanMaxBytes?: number } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'tbi-signup-audit-hard-'));
  roots.push(root);
  const dir = join(root, 'p');
  const store = new PendingStore(dir, { now: () => Date.UTC(2026, 10, 28, 12), ...opts });
  await store.init();
  return { root, dir, store, log: join(dir, 'audit.log') };
}

describe('audit read: over-long lines', () => {
  it.each([
    ['after the valid line', (huge: string) => line('ok') + huge],
    ['before the valid line', (huge: string) => huge + line('ok')],
    ['around the valid line', (huge: string) => huge + line('ok') + huge],
  ])('a 1 MiB line %s is skipped and never held whole', async (_n, make) => {
    const s = await setup();
    writeFileSync(s.log, make(`${'x'.repeat(MIB)}\n`), { mode: 0o600 });
    const concat = vi.spyOn(Buffer, 'concat');
    expect(await s.store.deleteNow(ID)).toBe('already_deleted');
    for (const r of concat.mock.results)
      expect((r.value as Buffer).length).toBeLessThanOrEqual(CHUNK + AUDIT_LINE_MAX);
  });

  it('an over-long line that looks like a delete line never decides', async () => {
    const s = await setup();
    const long = `${AT} ${ID} delete ok actor=${'a'.repeat(AUDIT_LINE_MAX)}\n`;
    writeFileSync(s.log, line('started') + long + `${'y'.repeat(3 * CHUNK)}`, { mode: 0o600 });
    // The open delete decides: nothing is left, so the retry finishes it.
    expect(await s.store.deleteNow(ID)).toBe('deleted');
  });

  it('an over-long first line of the file is skipped', async () => {
    const s = await setup();
    writeFileSync(s.log, `${AT} ${ID} delete ok ${'z'.repeat(2 * CHUNK)}\n`, { mode: 0o600 });
    expect(await s.store.deleteNow(ID)).toBe('not_found');
  });

  it('the scan cap still fails closed inside an over-long line', async () => {
    const s = await setup({ auditScanMaxBytes: 2 * CHUNK });
    writeFileSync(s.log, line('ok') + `${'x'.repeat(3 * CHUNK)}\n`, { mode: 0o600 });
    expect(await s.store.deleteNow(ID)).toBe('incomplete');
  });
});

describe('audit read: exact line shapes', () => {
  it.each([
    `${AT} ${ID} delete ok<garbage>`,
    `${AT} ${ID} delete ok garbage`,
    `${AT} ${ID} delete ok actor=owner`,
    `${AT} ${ID} delete ok actor=autox`,
    `${AT} ${ID} delete ok actor=auto more`,
    `${AT} ${ID} delete ok `,
    `${AT} ${ID} delete ok\r`,
    `junk ${ID} delete ok`,
    `x${AT} ${ID} delete ok`,
  ])('%j is not ok', async (bad) => {
    const s = await setup();
    writeFileSync(s.log, `${line('started')}${bad}\n`, { mode: 0o600 });
    // The earlier `started` decides (open delete), so the answer is never already_deleted.
    expect(await s.store.deleteNow(ID)).toBe('deleted');
  });

  it.each(['ok', 'ok actor=auto'])('`%s` is accepted', async (tail) => {
    const s = await setup();
    writeFileSync(s.log, line(tail), { mode: 0o600 });
    expect(await s.store.deleteNow(ID)).toBe('already_deleted');
  });

  it('what the writer writes is what the reader accepts', async () => {
    const s = await setup();
    await s.store.audit(ID, 'delete', 'ok', 'auto');
    expect(await s.store.deleteNow(ID)).toBe('already_deleted');
  });
});

describe('audit append and delete: refused log files', () => {
  async function refused(s: Awaited<ReturnType<typeof setup>>, code: object) {
    const { record } = await s.store.createIfNew(INPUT);
    await expect(s.store.audit(record.id, 'approve', 'ok')).rejects.toMatchObject(code);
    // Present record: nothing removed. Gone record: unreadable history.
    expect(await s.store.deleteNow(record.id)).toBe('incomplete');
    expect(existsSync(join(s.dir, `${record.id}.json`))).toBe(true);
    expect(await s.store.deleteNow(ID)).toBe('incomplete');
  }

  it('a symlink', async () => {
    const s = await setup();
    const target = join(s.root, 'elsewhere');
    writeFileSync(target, 'keep\n', { mode: 0o600 });
    symlinkSync(target, s.log);
    await refused(s, { code: 'ELOOP' });
    expect(readFileSync(target, 'utf8')).toBe('keep\n');
  });

  it('a FIFO (never blocks)', async () => {
    const s = await setup();
    execFileSync('mkfifo', ['-m', '600', s.log]);
    await refused(s, { code: 'not_regular' });
  });

  it('a foreign owner: refused before anything is written', async () => {
    const s = await setup();
    const { record } = await s.store.createIfNew(INPUT);
    writeFileSync(s.log, line('ok'), { mode: 0o600 });
    const uid = process.getuid!();
    vi.spyOn(process as { getuid: () => number }, 'getuid').mockReturnValue(uid + 1);
    await expect(s.store.audit(record.id, 'approve', 'ok')).rejects.toMatchObject({
      code: 'foreign_owner',
    });
    expect(await s.store.deleteNow(ID)).toBe('incomplete');
    expect(readFileSync(s.log, 'utf8')).toBe(line('ok'));
  });

  it('the torn-tail check still starts a new line', async () => {
    const s = await setup();
    writeFileSync(s.log, line('ok'), { mode: 0o600 });
    appendFileSync(s.log, 'torn');
    await s.store.audit(ID, 'delete', 'started');
    expect(readFileSync(s.log, 'utf8')).toContain('torn\n2026-11-28T12:00:00.000Z');
  });
});

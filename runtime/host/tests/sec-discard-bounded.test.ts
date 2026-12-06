/**
 * Directory removal of the Build Service with bounded memory (an external `rm`, never a listing
 * held in this process), and a runtime unit signal that cannot be sent. Temporary directories and
 * fake scripts only.
 */
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { systemdLauncher } from '../../harness/launcher.js';
import { discardDirAsync, LEFTOVER_PREFIX } from '../../harness/sandboxFile.js';

/** Every in-process way to remove or list a tree, counted. */
const inProcess = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  const counted = <F extends (...a: never[]) => unknown>(name: string, f: F) =>
    ((...a: Parameters<F>) => {
      inProcess.calls.push(name);
      return f(...a);
    }) as F;
  return {
    ...real,
    rm: counted('rm', real.rm),
    readdir: counted('readdir', real.readdir),
    opendir: counted('opendir', real.opendir),
  };
});

const isRoot = process.getuid?.() === 0;
const temps: string[] = [];
const locked: string[] = [];
afterEach(() => {
  for (const p of locked.splice(0)) if (existsSync(p)) chmodSync(p, 0o700);
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true });
  inProcess.calls.length = 0;
  vi.restoreAllMocks();
});

function temp(): string {
  const d = mkdtempSync(join(tmpdir(), 'discard-bounded-'));
  temps.push(d);
  return d;
}

function script(body: string): string {
  const p = join(temp(), 'fake');
  writeFileSync(p, `#!/bin/sh\n${body}\n`, { mode: 0o700 });
  return p;
}

describe('discardDirAsync: bounded memory', () => {
  it('runs rm with an argument array: -rf --one-file-system -- <path>', async () => {
    const record = join(temp(), 'argv');
    const rm = script(`printf '%s\\n' "$@" > '${record}'`);
    const d = join(temp(), '-a b;c');
    mkdirSync(d);
    expect(await discardDirAsync(d, { rm })).toBe(true);
    expect(readFileSync(record, 'utf8')).toBe(`-rf\n--one-file-system\n--\n${d}\n`);
    expect(inProcess.calls).toEqual([]);
  });

  it('removes 20000 files without listing or walking them in this process', async () => {
    const d = join(temp(), 'job-many');
    mkdirSync(join(d, 'sub'), { recursive: true });
    for (let i = 0; i < 20_000; i++) writeFileSync(join(d, 'sub', `f${i}`), '');
    expect(await discardDirAsync(d)).toBe(true);
    expect(existsSync(d)).toBe(false);
    expect(inProcess.calls).toEqual([]);
  }, 60_000);

  it('follows no link: the targets outside survive', async () => {
    const outside = temp();
    writeFileSync(join(outside, 'canary'), 'x');
    const d = join(temp(), 'job-links');
    mkdirSync(d);
    symlinkSync(outside, join(d, 'to-dir'));
    symlinkSync(join(outside, 'canary'), join(d, 'to-file'));
    expect(await discardDirAsync(d)).toBe(true);
    expect(existsSync(d)).toBe(false);
    // the directory itself replaced by a link
    symlinkSync(outside, d);
    expect(await discardDirAsync(d)).toBe(true);
    expect(readdirSync(join(d, '..'))).toEqual([]);
    expect(readFileSync(join(outside, 'canary'), 'utf8')).toBe('x');
  });

  it('a missing path is removed already', async () => {
    expect(await discardDirAsync(join(temp(), 'none'))).toBe(true);
  });

  it.skipIf(isRoot)('an unremovable child: false, set aside as a leftover', async () => {
    const parent = temp();
    const d = join(parent, 'job-1');
    mkdirSync(join(d, 'ro'), { recursive: true });
    writeFileSync(join(d, 'ro', 'f'), 'x');
    chmodSync(join(d, 'ro'), 0o500);
    expect(await discardDirAsync(d)).toBe(false);
    const names = readdirSync(parent);
    expect(names).toHaveLength(1);
    expect(names[0]!.startsWith(LEFTOVER_PREFIX)).toBe(true);
    locked.push(join(parent, names[0]!, 'ro'));
  });

  it.each([
    ['a timeout', () => script('exec sleep 30')],
    ['an rm that cannot be started', () => join(temp(), 'absent')],
    ['an argument spawn refuses', () => 'bad\0path'],
  ])(
    '%s: false, no throw, set aside as a leftover',
    async (_name, make) => {
      const parent = temp();
      const d = join(parent, 'job-1');
      mkdirSync(d);
      expect(await discardDirAsync(d, { rm: make(), timeoutMs: 200 })).toBe(false);
      const names = readdirSync(parent);
      expect(names).toHaveLength(1);
      expect(names[0]!.startsWith(LEFTOVER_PREFIX)).toBe(true);
    },
    10_000,
  );
});

describe('runtime unit signal that cannot be sent', () => {
  it('a failed spawn is one fixed log line, never an unhandled error', async () => {
    const lines: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
      lines.push(String(s));
      return true;
    });
    const root = temp();
    const dir = join(root, `s-${'a'.repeat(32)}`);
    mkdirSync(dir);
    writeFileSync(join(dir, 'bridge.sock'), '');
    const proc = systemdLauncher({
      unit: 'x-qemu',
      envDir: temp(),
      systemctl: join(root, 'absent'),
    })({
      qemu: 'unused',
      args: [],
      dir,
      flash: join(dir, 'flash.bin'),
      bridgePath: join(dir, 'bridge.sock'),
      tickUs: 1000,
      stressMainLoop: false,
    });
    const closed = new Promise<void>((resolve) => proc.on('close', () => resolve()));
    proc.on('error', () => undefined);
    proc.kill('SIGKILL');
    await closed;
    await vi.waitFor(() =>
      expect(lines).toContain('{"event":"sandbox_stop_failed","site":"host.signal"}\n'),
    );
  });
});

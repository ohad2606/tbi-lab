/**
 * Runtime unit hardening: stopping a template's instances under one deadline, the Session Host's
 * runtime environment directory and installed-unit check, and directory removal that never throws
 * (host boot sweep, shutdown, session end and failure). Fake systemctl scripts and temporary
 * directories only: no real unit is listed, started or stopped.
 */
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { principalFor } from '../../identity/test-gate.js';
import { stopTemplateInstances, templateInstance } from '../../builder/runner.js';
import { liveRuntimeDirs } from '../../harness/launcher.js';
import { discardDir, discardDirAsync, LEFTOVER_PREFIX } from '../../harness/sandboxFile.js';
import {
  checkRuntimeUnitLayout,
  clearRuntimeEnvDir,
  prepareRuntimeEnvDir,
  RuntimeBootRefusal,
  unstoppedRuntimes,
} from '../runtimeBoot.js';
import type { SessionHost } from '../host.js';
import { createRequest, fakeHost, waitState } from './support.js';

const isRoot = process.getuid?.() === 0;
const temps: string[] = [];
const locked: string[] = [];
const hosts: SessionHost[] = [];
afterEach(async () => {
  await Promise.all(hosts.splice(0).map((h) => h.shutdown()));
  for (const p of locked.splice(0)) if (existsSync(p)) chmodSync(p, 0o700);
  for (const d of temps.splice(0)) {
    // leftovers hold the locked entries too
    for (const p of walk(d)) chmodSync(p, 0o700);
    rmSync(d, { recursive: true, force: true });
  }
  liveRuntimeDirs.clear();
  vi.restoreAllMocks();
});

function walk(d: string): string[] {
  const out: string[] = [];
  try {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (lstatSync(p).isDirectory()) {
        chmodSync(p, 0o700);
        out.push(p, ...walk(p));
      }
    }
  } catch {
    // gone
  }
  return out;
}

function temp(prefix: string): string {
  const d = mkdtempSync(join(tmpdir(), prefix));
  temps.push(d);
  return d;
}

/** A non-empty directory this process cannot remove (an entry inside is mode 000). */
function undeletable(dir: string): string {
  mkdirSync(dir, { recursive: true });
  const inner = join(dir, 'locked');
  mkdirSync(inner);
  writeFileSync(join(inner, 'f'), 'x');
  chmodSync(inner, 0o000);
  locked.push(inner);
  return dir;
}

function captureStdout(): string[] {
  const lines: string[] = [];
  vi.spyOn(process.stdout, 'write').mockImplementation((c) => {
    lines.push(String(c));
    return true;
  });
  return lines;
}

/** A fake systemctl: records each call's arguments; `body` is the shell `case` for "$1". */
function fakeSystemctl(body: string): { script: string; calls: () => string[] } {
  const root = temp('fake-systemctl-');
  const script = join(root, 'systemctl');
  writeFileSync(
    script,
    `#!/bin/sh\necho "$*" >> "${root}/calls"\ncase "$1" in\n${body}\n  *) exit 0 ;;\nesac\n`,
  );
  chmodSync(script, 0o755);
  return {
    script,
    calls: () =>
      existsSync(join(root, 'calls'))
        ? readFileSync(join(root, 'calls'), 'utf8').trim().split('\n')
        : [],
  };
}

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const LIST = `printf 'u@${A}.service loaded active running x\\nu@${B}.service loaded deactivating stop-sigterm x\\n'`;

describe('stopTemplateInstances: one deadline, a result', () => {
  it('stops every listed unit with ONE systemctl stop; nothing failed', () => {
    const f = fakeSystemctl(`  list-units) ${LIST} ;;`);
    expect(stopTemplateInstances(f.script, 'u')).toEqual({ listed: true, failed: [] });
    expect(f.calls()).toEqual([
      'list-units --no-legend --plain u@*.service',
      `stop u@${A}.service u@${B}.service`,
      'reset-failed u@*.service',
    ]);
  });

  it('a failing list: listed false, nothing stopped', () => {
    const f = fakeSystemctl('  list-units) exit 1 ;;');
    expect(stopTemplateInstances(f.script, 'u')).toEqual({ listed: false, failed: [] });
    expect(f.calls()).toEqual(['list-units --no-legend --plain u@*.service']);
    expect(stopTemplateInstances(join(temp('none-'), 'systemctl'), 'u').listed).toBe(false);
  });

  it('a failing stop: the units still running are reported', () => {
    const f = fakeSystemctl(
      `  list-units) ${LIST} ;;\n  stop) exit 1 ;;\n  is-active) printf 'inactive\\nactive\\n'; exit 0 ;;`,
    );
    expect(stopTemplateInstances(f.script, 'u')).toEqual({
      listed: true,
      failed: [`u@${B}.service`],
    });
  });

  it('a stop that hangs is cut at the overall deadline; every unit counts as not stopped', () => {
    const f = fakeSystemctl(
      `  list-units) ${LIST} ;;\n  stop) sleep 30 ;;\n  is-active) sleep 30 ;;`,
    );
    const t0 = performance.now();
    const r = stopTemplateInstances(f.script, 'u', 3_000);
    expect(performance.now() - t0).toBeLessThan(6_000);
    expect(r).toEqual({ listed: true, failed: [`u@${A}.service`, `u@${B}.service`] });
  }, 20_000);

  it('templateInstance', () => {
    expect(templateInstance('u', `u@${A}.service`)).toBe(A);
    expect(templateInstance('u', 'v@x.service')).toBeNull();
    expect(templateInstance('u', 'u@.service')).toBeNull();
  });
});

describe('runtime environment directory', () => {
  it('no state directory: refused', () => {
    expect(() => prepareRuntimeEnvDir(undefined)).toThrow(RuntimeBootRefusal);
    expect(() => prepareRuntimeEnvDir('')).toThrow(RuntimeBootRefusal);
  });

  it('created 0700; an existing one is set to 0700', () => {
    const state = temp('state-');
    const dir = prepareRuntimeEnvDir(state);
    expect(dir).toBe(join(state, 'runtime-env'));
    expect(statSync(dir).mode & 0o777).toBe(0o700);
    chmodSync(dir, 0o755);
    prepareRuntimeEnvDir(state);
    expect(statSync(dir).mode & 0o777).toBe(0o700);
  });

  it('a link or a file in its place: refused with a fixed text (no path)', () => {
    const state = temp('state-');
    const elsewhere = temp('elsewhere-');
    symlinkSync(elsewhere, join(state, 'runtime-env'));
    const e = (() => {
      try {
        prepareRuntimeEnvDir(state);
      } catch (err) {
        return err as RuntimeBootRefusal;
      }
      throw new Error('not refused');
    })();
    expect(e.code).toBe('env_dir_unsafe');
    expect(e.message).not.toContain(state);
    expect(statSync(elsewhere).mode & 0o777).toBe(0o700); // not chmod-ed through the link
    rmSync(join(state, 'runtime-env'));
    writeFileSync(join(state, 'runtime-env'), '');
    expect(() => prepareRuntimeEnvDir(state)).toThrow(RuntimeBootRefusal);
  });

  it('emptied after the stop, except the files of units that did not stop', () => {
    const dir = prepareRuntimeEnvDir(temp('state-'));
    for (const n of [`${A}.env`, `${B}.env`, 'stray']) writeFileSync(join(dir, n), 'x');
    clearRuntimeEnvDir(dir, [B]);
    expect(readdirSync(dir)).toEqual([`${B}.env`]);
    expect(() => clearRuntimeEnvDir(join(dir, 'missing'), [])).not.toThrow();
  });

  it('unstopped units map to their session directories', () => {
    expect(unstoppedRuntimes('u', [`u@${A}.service`, 'u@check.service'], '/r')).toEqual({
      instances: [A, 'check'],
      sessionDirs: [join('/r', `s-${A}`)],
    });
    expect(unstoppedRuntimes('u', [`u@${A}.service`], undefined).sessionDirs).toEqual([]);
  });
});

describe('installed runtime unit check (systemctl show of the @check instance)', () => {
  const envDir = '/var/lib/x-runtime/state/runtime-env';
  const show = (out: string, code = 0) =>
    fakeSystemctl(`  show) printf '${out}'; exit ${code} ;;`).script;
  const good = `EnvironmentFiles=${envDir}/check.env (ignore_errors=no)\\nStandardError=null\\n`;

  it('the matching unit passes; the call is read-only', () => {
    const f = fakeSystemctl(`  show) printf '${good}' ;;`);
    expect(() => checkRuntimeUnitLayout(f.script, 'x-qemu', envDir)).not.toThrow();
    expect(f.calls()).toEqual(['show -p EnvironmentFiles -p StandardError x-qemu@check.service']);
  });

  it.each([
    [
      'the previous layout',
      `EnvironmentFiles=/var/lib/x-runtime/sessions/s-check/runtime.env (ignore_errors=no)\\nStandardError=file:/s\\n`,
    ],
    [
      'another directory',
      `EnvironmentFiles=/elsewhere/check.env (ignore_errors=no)\\nStandardError=null\\n`,
    ],
    [
      'an optional file',
      `EnvironmentFiles=${envDir}/check.env (ignore_errors=yes)\\nStandardError=null\\n`,
    ],
    [
      'stderr to a file',
      `EnvironmentFiles=${envDir}/check.env (ignore_errors=no)\\nStandardError=file:/x\\n`,
    ],
    ['no unit', 'EnvironmentFiles=\\nStandardError=inherit\\n'],
    ['two files', `${good}EnvironmentFiles=/e/check.env (ignore_errors=no)\\n`],
  ])('%s: refused with the fixed text', (_name, out) => {
    expect(() => checkRuntimeUnitLayout(show(out), 'x-qemu', envDir)).toThrow(
      /^the installed runtime unit does not match this Session Host/,
    );
  });

  it.each([
    ['a non-zero status', () => show(good, 1), undefined],
    ['a spawn error', () => join(temp('none-'), 'systemctl'), undefined],
    ['a timeout', () => fakeSystemctl(`  show) exec sleep 5 ;;`).script, 200],
  ])('%s: the unit is unread (exit 1), not a layout mismatch', (_name, script, timeoutMs) => {
    const path = script();
    let refused: unknown;
    try {
      checkRuntimeUnitLayout(path, 'x-qemu', envDir, timeoutMs);
    } catch (e) {
      refused = e;
    }
    expect(refused).toBeInstanceOf(RuntimeBootRefusal);
    const r = refused as RuntimeBootRefusal;
    expect(r.code).toBe('unit_unread');
    expect(r.message).toBe('cannot read the installed runtime unit');
    expect(r.exitCode).toBe(1);
  });

  it('a layout mismatch exits 78', () => {
    expect(new RuntimeBootRefusal('unit_layout').exitCode).toBe(78);
  });
});

describe.skipIf(isRoot)('discardDir: an entry that cannot be removed', () => {
  it('false, no throw; the rest is set aside in the same parent and the name is free', async () => {
    for (const discard of [discardDir, discardDirAsync]) {
      const parent = temp('discard-');
      const d = undeletable(join(parent, 's-1'));
      expect(await discard(d)).toBe(false);
      expect(existsSync(d)).toBe(false);
      const names = readdirSync(parent);
      expect(names).toHaveLength(1);
      expect(names[0]!.startsWith(LEFTOVER_PREFIX)).toBe(true);
      // a leftover that still cannot be removed stays where it is
      const left = join(parent, names[0]!);
      expect(await discard(left)).toBe(false);
      expect(readdirSync(parent)).toEqual(names);
    }
  });

  it('true when removable', () => {
    const d = join(temp('discard-'), 'x');
    mkdirSync(join(d, 'y'), { recursive: true });
    expect(discardDir(d)).toBe(true);
    expect(existsSync(d)).toBe(false);
  });
});

describe.skipIf(isRoot)('Session Host: removal failures never stop the host', () => {
  it('boot sweep: removes what it can (leftovers too), keeps unstopped units, one count line', () => {
    const root = temp('sessions-');
    undeletable(join(root, `s-${A}`));
    mkdirSync(join(root, `${LEFTOVER_PREFIX}0123`));
    mkdirSync(join(root, `s-${B}`));
    writeFileSync(join(root, `s-${B}`, 'flash.bin'), 'x');
    mkdirSync(join(root, 's-gone'));
    const lines = captureStdout();
    const { host } = fakeHost('normal', {
      sessionRoot: root,
      liveSessionDirs: [join(root, `s-${B}`)],
    });
    hosts.push(host);
    expect(lines).toEqual(['{"event":"sandbox_discard_failed","site":"host.boot","count":1}\n']);
    const names = readdirSync(root).sort();
    expect(names).toHaveLength(2);
    expect(names).toContain(`s-${B}`);
    expect(names.find((n) => n.startsWith(LEFTOVER_PREFIX))).toBeDefined();
    expect(names).not.toContain(`${LEFTOVER_PREFIX}0123`);
  });

  it('shutdown survives an entry it cannot remove', async () => {
    const root = temp('sessions-');
    const { host } = fakeHost('normal', { sessionRoot: root });
    undeletable(join(root, `s-${A}`));
    const lines = captureStdout();
    await expect(host.shutdown()).resolves.toBeUndefined();
    expect(lines).toEqual([
      '{"event":"sandbox_discard_failed","site":"host.shutdown","count":1}\n',
    ]);
  });

  it('session end and failure survive an entry they cannot remove', async () => {
    const { host, art } = fakeHost('crash', { sessionRoot: temp('sessions-') });
    hosts.push(host);
    const lines = captureStdout();
    const make = () => {
      const r = host.create(createRequest(art.sha256), principalFor());
      if (!r.ok) throw new Error(r.error);
      return r.value.session;
    };
    const ended = make();
    undeletable(ended.privateDir);
    await ended.terminate('terminated');
    expect(ended.status()).toMatchObject({ state: 'ended', reason: 'terminated' });
    const failed = make();
    undeletable(failed.privateDir);
    failed.run();
    await waitState(failed, 'failed');
    await failed.done();
    expect(failed.status()).toMatchObject({ state: 'failed', reason: 'runtime_crashed' });
    expect(lines.filter((l) => l.includes('sandbox_discard_failed'))).toEqual([
      '{"event":"sandbox_discard_failed","site":"host.session","count":1}\n',
      '{"event":"sandbox_discard_failed","site":"host.session","count":1}\n',
    ]);
  }, 30_000);

  it('a session whose runtime unit did not stop keeps its directory', async () => {
    const { host, art } = fakeHost();
    hosts.push(host);
    const r = host.create(createRequest(art.sha256), principalFor());
    if (!r.ok) throw new Error(r.error);
    const s = r.value.session;
    liveRuntimeDirs.add(s.privateDir);
    await s.terminate('terminated');
    expect(existsSync(s.privateDir)).toBe(true);
  });
});

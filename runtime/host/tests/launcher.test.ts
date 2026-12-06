/**
 * The sandboxed runtime launcher (deploy: one `tbi-qemu@<session>` unit per session), against a
 * fake systemctl. Sprint 13 overnight audit (#2): when a session ended, the launcher waited for
 * its unit to become inactive with synchronous child processes (`systemctl is-active` + `sleep`,
 * up to 100 rounds): the Session Host's one event loop - every other user's ticks, commands and
 * event streams - stood still meanwhile. The wait is asynchronous now.
 */
import {
  chmodSync,
  existsSync,
  lstatSync,
  readdirSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { liveRuntimeDirs, systemdLauncher } from '../../harness/launcher.js';
import { principalFor } from '../../identity/test-gate.js';
import { createRequest, fakeHost, waitState } from './support.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** A fake systemctl: `start --wait` returns at once; `is-active` is slow and reports the unit
 * deactivating `slowRounds` times before inactive; it records how the unit ended. */
function fakeSystemctl(slowRounds: number, show = 'ExecMainCode=0\nExecMainStatus=0') {
  const root = mkdtempSync(join(tmpdir(), 'fake-systemctl-'));
  dirs.push(root);
  const script = join(root, 'systemctl');
  writeFileSync(
    script,
    `#!/bin/sh
n=$(cat "${root}/count" 2>/dev/null || echo 0)
case "$1" in
  start) cat "${ENV_DIR}/${'a'.repeat(32)}.env" > "${root}/env-at-start" 2>/dev/null; exit 0 ;;
  is-active)
    sleep 0.2
    echo $((n + 1)) > "${root}/count"
    if [ "$n" -lt ${slowRounds} ]; then echo deactivating; exit 0; fi
    echo inactive; exit 3 ;;
  show) printf '${show}\n' ;;
  *) exit 0 ;;
esac
`,
  );
  chmodSync(script, 0o755);
  return script;
}

/** The host-only environment directory every launcher in this file uses. */
const ENV_DIR = mkdtempSync(join(tmpdir(), 'launcher-env-'));
afterAll(() => rmSync(ENV_DIR, { recursive: true, force: true }));
afterEach(() => {
  for (const f of readdirSync(ENV_DIR)) rmSync(join(ENV_DIR, f), { force: true });
  liveRuntimeDirs.clear();
});

function sessionDir(exitRecord: string | null = 'exited 0\n') {
  const root = mkdtempSync(join(tmpdir(), 'launcher-'));
  dirs.push(root);
  const dir = join(root, `s-${'a'.repeat(32)}`);
  mkdirSync(dir);
  writeFileSync(join(dir, 'bridge.sock'), '');
  if (exitRecord !== null) writeFileSync(join(dir, 'runtime.exit'), exitRecord);
  return dir;
}

describe('systemd launcher', () => {
  it('waits for the unit to end WITHOUT blocking the event loop, then reports how QEMU ended', async () => {
    const launch = systemdLauncher({
      unit: 'tbi-test-qemu',
      envDir: ENV_DIR,
      systemctl: fakeSystemctl(3),
      cgroupDir: () => '/nonexistent',
    });
    const dir = sessionDir();
    const proc = launch({
      qemu: '/unused',
      args: [],
      dir,
      flash: join(dir, 'flash.bin'),
      bridgePath: join(dir, 'bridge.sock'),
      tickUs: 1000,
      stressMainLoop: false,
    });
    // Another user's work on the same event loop: a 10 ms heartbeat; record its largest gap.
    let last = performance.now();
    let worstGap = 0;
    const beat = setInterval(() => {
      const now = performance.now();
      worstGap = Math.max(worstGap, now - last);
      last = now;
    }, 10);
    const ended = await new Promise<[number | null, NodeJS.Signals | null]>((resolve) =>
      proc.on('close', (code, signal) => resolve([code, signal])),
    );
    // The stretch from the last heartbeat to the close counts too (a synchronous wait ends with
    // the close itself, before the heartbeat could run again).
    worstGap = Math.max(worstGap, performance.now() - last);
    clearInterval(beat);
    // 4 is-active rounds x 200 ms: blocked synchronously, the heartbeat stalled >= ~800 ms.
    expect(worstGap).toBeLessThan(150);
    expect(ended).toEqual([0, null]);
  });

  // Sprint 16D (DEV acceptance): a control-group-wide kill also ends ExecStopPost, so no
  // runtime.exit is written. The end then comes from systemd's record of the main process; before,
  // it read as a clean guest exit and the user was told the firmware requested a chip reset.
  const endWithoutRecord = async (show: string) => {
    const launch = systemdLauncher({
      unit: 'tbi-test-qemu',
      envDir: ENV_DIR,
      systemctl: fakeSystemctl(0, show),
      cgroupDir: () => '/nonexistent',
    });
    const dir = sessionDir(null);
    const proc = launch({
      qemu: '/unused',
      args: [],
      dir,
      flash: join(dir, 'flash.bin'),
      bridgePath: join(dir, 'bridge.sock'),
      tickUs: 1000,
      stressMainLoop: false,
    });
    return new Promise<[number | null, NodeJS.Signals | null]>((resolve) =>
      proc.on('close', (code, signal) => resolve([code, signal])),
    );
  };

  it('no exit record: a killed QEMU is reported as killed, from systemd (review: no fake reset)', async () => {
    expect(await endWithoutRecord('ExecMainCode=2\nExecMainStatus=9')).toEqual([null, 'SIGKILL']);
    expect(await endWithoutRecord('ExecMainCode=3\nExecMainStatus=6')).toEqual([null, 'SIGABRT']);
  });

  it('no exit record: an exit status from systemd, or nothing when QEMU never ran', async () => {
    expect(await endWithoutRecord('ExecMainCode=1\nExecMainStatus=4')).toEqual([4, null]);
    expect(await endWithoutRecord('ExecMainCode=0\nExecMainStatus=0')).toEqual([null, null]);
  });

  // SEC (directive 2026-11-28-2306 item 1): the session directory is the runtime unit's too.
  const launchIn = (
    dir: string,
    show = 'ExecMainCode=2\nExecMainStatus=9',
    systemctl = fakeSystemctl(0, show),
  ) => {
    const launch = systemdLauncher({
      unit: 'tbi-test-qemu',
      envDir: ENV_DIR,
      systemctl,
      cgroupDir: () => '/nonexistent',
    });
    const proc = launch({
      qemu: '/unused',
      args: [],
      dir,
      flash: join(dir, 'flash.bin'),
      bridgePath: join(dir, 'bridge.sock'),
      tickUs: 1000,
      stressMainLoop: false,
    });
    const chunks: Buffer[] = [];
    proc.stderr!.on('data', (c: Buffer) => chunks.push(c));
    return new Promise<{ end: [number | null, NodeJS.Signals | null]; stderr: Buffer }>((resolve) =>
      proc.on('close', (code, signal) =>
        setImmediate(() => resolve({ end: [code, signal], stderr: Buffer.concat(chunks) })),
      ),
    );
  };
  const secretFile = () => {
    const root = mkdtempSync(join(tmpdir(), 'launcher-secret-'));
    dirs.push(root);
    const p = join(root, 'secret');
    writeFileSync(p, 'exited 0\nTOP-SECRET');
    return p;
  };

  it('runtime.exit as a symlink reads as no record (the systemd fallback)', async () => {
    const dir = sessionDir(null);
    symlinkSync(secretFile(), join(dir, 'runtime.exit'));
    expect((await launchIn(dir)).end).toEqual([null, 'SIGKILL']);
  });

  it('runtime.exit over 64 bytes reads as no record', async () => {
    const dir = sessionDir(`exited 0${' '.repeat(64)}\n`);
    expect((await launchIn(dir)).end).toEqual([null, 'SIGKILL']);
  });

  it('runtime.stderr: the first 64 KiB of a large file; a symlink reads as empty', async () => {
    const big = sessionDir();
    writeFileSync(join(big, 'runtime.stderr'), Buffer.alloc(200 * 1024, 0x41));
    expect((await launchIn(big)).stderr.length).toBe(64 * 1024);
    const linked = sessionDir();
    symlinkSync(secretFile(), join(linked, 'runtime.stderr'));
    const r = await launchIn(linked);
    expect(r.stderr.length).toBe(0);
    expect(r.end).toEqual([0, null]);
  });

  it('the environment file is in the host-only directory while the unit runs, gone after', async () => {
    const dir = sessionDir();
    const secret = secretFile();
    // a name planted in the session directory is neither read, written nor removed
    symlinkSync(secret, join(dir, 'runtime.env'));
    const systemctl = fakeSystemctl(0);
    await launchIn(dir, undefined, systemctl);
    // what the fake systemd saw at `start`
    expect(readFileSync(join(dirname(systemctl), 'env-at-start'), 'utf8')).toBe(
      'TBI_TICK_US=1000\n',
    );
    expect(readdirSync(ENV_DIR)).toEqual([]);
    expect(readFileSync(secret, 'utf8')).toBe('exited 0\nTOP-SECRET');
    expect(lstatSync(join(dir, 'runtime.env')).isSymbolicLink()).toBe(true);
  });

  it('the environment file is created exclusively with mode 0600', async () => {
    const dir = sessionDir();
    const launch = systemdLauncher({
      unit: 'tbi-test-qemu',
      envDir: ENV_DIR,
      systemctl: fakeSystemctl(0),
      cgroupDir: () => '/nonexistent',
    });
    const spec = {
      qemu: '/unused',
      args: [],
      dir,
      flash: join(dir, 'flash.bin'),
      bridgePath: join(dir, 'bridge.sock'),
      tickUs: 1000,
      stressMainLoop: false,
    };
    const env = join(ENV_DIR, `${'a'.repeat(32)}.env`);
    // an existing name (here a link) refuses the start instead of being followed or replaced
    const target = secretFile();
    symlinkSync(target, env);
    expect(() => launch(spec)).toThrow();
    expect(readFileSync(target, 'utf8')).toBe('exited 0\nTOP-SECRET');
    rmSync(env);
    const proc = launch(spec);
    expect(readFileSync(env, 'utf8')).toBe('TBI_TICK_US=1000\n');
    expect(lstatSync(env).mode & 0o777).toBe(0o600);
    await new Promise((r) => proc.on('close', r));
    expect(existsSync(env)).toBe(false);
  });

  it('a unit that does not stop: nothing in its directory is read, its files stay, one fixed line', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fake-systemctl-'));
    dirs.push(root);
    const script = join(root, 'systemctl');
    // `start --wait` returns, but the unit stays active; every other call is recorded
    writeFileSync(
      script,
      `#!/bin/sh\necho "$1" >> "${root}/calls"\ncase "$1" in\n  is-active) echo active ;;\nesac\nexit 0\n`,
    );
    chmodSync(script, 0o755);
    const dir = sessionDir('exited 0\n');
    writeFileSync(join(dir, 'runtime.stderr'), 'from the sandbox');
    const lines: string[] = [];
    const out = vi.spyOn(process.stdout, 'write').mockImplementation((c) => {
      lines.push(String(c));
      return true;
    });
    try {
      const launch = systemdLauncher({
        unit: 'tbi-test-qemu',
        envDir: ENV_DIR,
        systemctl: script,
        stopRounds: 3,
        cgroupDir: () => '/nonexistent',
      });
      const proc = launch({
        qemu: '/unused',
        args: [],
        dir,
        flash: join(dir, 'flash.bin'),
        bridgePath: join(dir, 'bridge.sock'),
        tickUs: 1000,
        stressMainLoop: false,
      });
      const chunks: Buffer[] = [];
      proc.stderr.on('data', (c: Buffer) => chunks.push(c));
      const end = await new Promise<unknown[]>((r) => proc.on('close', (...a) => r(a)));
      expect(end).toEqual([null, null]);
      expect(Buffer.concat(chunks).length).toBe(0);
    } finally {
      out.mockRestore();
    }
    expect(lines).toEqual(['{"event":"sandbox_stop_failed","site":"host.session"}\n']);
    expect(liveRuntimeDirs.has(dir)).toBe(true);
    // the environment file stays (ExecStopPost still loads it); no reset-failed, no show
    expect(readdirSync(ENV_DIR)).toEqual([`${'a'.repeat(32)}.env`]);
    expect(readFileSync(join(root, 'calls'), 'utf8').trim().split('\n')).toEqual([
      'start',
      'is-active',
      'is-active',
      'is-active',
    ]);
  });

  it('the waiter cannot be spawned: an ended start, no stop check, nothing marked live', async () => {
    const dir = sessionDir(null);
    // default stopRounds: the stop-confirm loop would be visible in the timing
    const launch = systemdLauncher({
      unit: 'tbi-test-qemu',
      envDir: ENV_DIR,
      systemctl: join(ENV_DIR, 'no-such-systemctl'),
      cgroupDir: () => '/nonexistent',
    });
    const lines: string[] = [];
    const out = vi.spyOn(process.stdout, 'write').mockImplementation((c) => {
      lines.push(String(c));
      return true;
    });
    const events: unknown[] = [];
    try {
      const proc = launch({
        qemu: '/unused',
        args: [],
        dir,
        flash: join(dir, 'flash.bin'),
        bridgePath: join(dir, 'bridge.sock'),
        tickUs: 1000,
        stressMainLoop: false,
      });
      proc.stderr.resume();
      proc.on('error', () => events.push('error'));
      const t0 = performance.now();
      await new Promise<void>((r) =>
        proc.on('close', (...a) => {
          events.push(a);
          r();
        }),
      );
      // 100 is-active rounds take >= 5 s
      expect(performance.now() - t0).toBeLessThan(2_000);
    } finally {
      out.mockRestore();
    }
    expect(events).toEqual(['error', [null, null]]);
    expect(lines).toEqual([]);
    expect(liveRuntimeDirs.has(dir)).toBe(false);
    expect(readdirSync(ENV_DIR)).toEqual([]);
  }, 20_000);

  it('the waiter cannot be spawned: the session reads start_failed and its directory goes', async () => {
    const { host, art } = fakeHost('normal', {
      launch: systemdLauncher({
        unit: 'tbi-test-qemu',
        envDir: ENV_DIR,
        systemctl: join(ENV_DIR, 'no-such-systemctl'),
        cgroupDir: () => '/nonexistent',
      }),
    });
    const lines: string[] = [];
    const out = vi.spyOn(process.stdout, 'write').mockImplementation((c) => {
      lines.push(String(c));
      return true;
    });
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const r = host.create(createRequest(art.sha256), principalFor());
      if (!r.ok) throw new Error(r.error);
      const s = r.value.session;
      s.run();
      await waitState(s, 'failed');
      await s.done();
      expect(s.status()).toMatchObject({ state: 'failed', reason: 'start_failed' });
      expect(liveRuntimeDirs.has(s.privateDir)).toBe(false);
      await host.shutdown();
      expect(existsSync(s.privateDir)).toBe(false);
    } finally {
      await host.shutdown();
      out.mockRestore();
      err.mockRestore();
    }
    expect(lines.filter((l) => l.includes('sandbox_'))).toEqual([]);
    expect(readdirSync(ENV_DIR)).toEqual([]);
  }, 20_000);

  it('a bad tick is refused before any file is written (the unit expands it in a shell)', () => {
    const dir = sessionDir();
    const launch = systemdLauncher({
      unit: 'tbi-test-qemu',
      envDir: ENV_DIR,
      systemctl: fakeSystemctl(0),
      cgroupDir: () => '/nonexistent',
    });
    for (const tickUs of [1.5, 0, -1, 1_000_001, Number.NaN])
      expect(() =>
        launch({
          qemu: '/unused',
          args: [],
          dir,
          flash: join(dir, 'flash.bin'),
          bridgePath: join(dir, 'bridge.sock'),
          tickUs,
          stressMainLoop: false,
        }),
      ).toThrow('bad tick');
    expect(readdirSync(ENV_DIR)).toEqual([]);
  });
});

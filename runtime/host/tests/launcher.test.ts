/**
 * The sandboxed runtime launcher (deploy: one `tbi-qemu@<session>` unit per session), against a
 * fake systemctl. Sprint 13 overnight audit (#2): when a session ended, the launcher waited for
 * its unit to become inactive with synchronous child processes (`systemctl is-active` + `sleep`,
 * up to 100 rounds): the Session Host's one event loop - every other user's ticks, commands and
 * event streams - stood still meanwhile. The wait is asynchronous now.
 */
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { systemdLauncher } from '../../harness/launcher.js';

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
  start) exit 0 ;;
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
  const launchIn = (dir: string, show = 'ExecMainCode=2\nExecMainStatus=9') => {
    const launch = systemdLauncher({
      unit: 'tbi-test-qemu',
      systemctl: fakeSystemctl(0, show),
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

  it('runtime.env planted as a symlink is replaced, never written through', async () => {
    const dir = sessionDir();
    const secret = secretFile();
    symlinkSync(secret, join(dir, 'runtime.env'));
    await launchIn(dir);
    expect(readFileSync(secret, 'utf8')).toBe('exited 0\nTOP-SECRET');
    expect(readFileSync(join(dir, 'runtime.env'), 'utf8')).toBe('TBI_TICK_US=1000\n');
    expect(lstatSync(join(dir, 'runtime.env')).isFile()).toBe(true);
  });
});

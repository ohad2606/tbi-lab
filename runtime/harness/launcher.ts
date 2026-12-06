/**
 * How a runtime (QEMU) process is started (Sprint 8, D-S8-7).
 *
 * - `directLauncher`: a child process of the caller, as in R1/R2 (tests, development).
 * - `systemdLauncher`: one instance of a FIXED, reviewed template unit per session
 *   (`tbi-qemu@<session>.service`, deploy/dev-lab). The caller may only start, signal and stop
 *   instances of that template (polkit); the unit decides the sandbox: its own user, no network,
 *   a mount view of the read-only runtime and ITS session directory only, per-session memory,
 *   CPU and task limits, and a control-group kill. `systemctl start --wait` ends when the unit
 *   ends; QEMU's exit status then comes from the unit.
 *
 * The session loop (session.ts) sees the same small process interface either way.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { constants } from 'node:os';
import { chmodSync, readFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { PassThrough, type Readable } from 'node:stream';
import { createFileExclusiveSync, logStopFailed, readSandboxFileSync } from './sandboxFile.js';

export interface LaunchSpec {
  qemu: string;
  args: string[];
  env?: NodeJS.ProcessEnv;
  /** The session's private directory (flash.bin and bridge.sock live here). */
  dir: string;
  flash: string;
  bridgePath: string;
  tickUs: number;
  /** Diagnostic-only QEMU monitor (never in deployment). */
  stressMainLoop: boolean;
}

export interface RuntimeProcess {
  readonly pid: number | undefined;
  readonly stderr: Readable;
  kill(signal: NodeJS.Signals): void;
  on(event: 'close', l: (code: number | null, signal: NodeJS.Signals | null) => void): this;
  on(event: 'error', l: (e: Error) => void): this;
}

export type RuntimeLauncher = (spec: LaunchSpec) => RuntimeProcess;

export const directLauncher: RuntimeLauncher = (spec) =>
  spawn(spec.qemu, spec.args, {
    stdio: ['ignore', 'ignore', 'pipe'],
    ...(spec.env ? { env: spec.env } : {}),
  }) as ChildProcess & RuntimeProcess;

export interface SystemdLauncherOptions {
  /** Template unit prefix, e.g. `tbi-qemu` → `tbi-qemu@<session>.service`. */
  unit: string;
  /**
   * The host-only directory of the units' environment files (`<instance>.env`, the unit's
   * EnvironmentFile=). Never inside a session directory: the unit's sandbox cannot see it.
   */
  envDir: string;
  systemctl?: string;
  /** is-active rounds before a unit counts as not stopped (default STOP_ROUNDS; tests). */
  stopRounds?: number;
  /** The unit's control-group directory, for the process id (cgroup v2). */
  cgroupDir?: (unit: string) => string;
}

/** Session directories are `s-<session id>`; the unit instance is the id. */
const SESSION = /^s-([0-9a-f]{32})$/;

/** A signal number as its name (SIGKILL for an unknown one: the runtime was killed either way). */
function signalName(n: number): NodeJS.Signals {
  const name = Object.entries(constants.signals).find(([, v]) => v === n)?.[0];
  return (name ?? 'SIGKILL') as NodeJS.Signals;
}

/** `exited <n>` / `killed <SIG>`: a few bytes. */
export const RUNTIME_EXIT_MAX = 64;
/** How much of the runtime's stderr the Session Host reads. */
export const RUNTIME_STDERR_MAX = 64 * 1024;

/**
 * Session directories whose runtime unit could not be confirmed stopped. The sandbox may still
 * run there, so nothing in them is read or removed by this process; the next host start stops
 * the unit and sweeps them (runtime/host/runtimeBoot.ts).
 */
export const liveRuntimeDirs = new Set<string>();

/** Unit states in which nothing of the unit runs any more. */
const STOPPED_STATES = new Set(['inactive', 'failed']);
/** is-active rounds (50 ms apart, plus the call itself) before the unit counts as not stopped. */
const STOP_ROUNDS = 100;

export function systemdLauncher(opts: SystemdLauncherOptions): RuntimeLauncher {
  const systemctl = opts.systemctl ?? '/usr/bin/systemctl';
  const cgroupDir =
    opts.cgroupDir ??
    ((unit: string) =>
      `/sys/fs/cgroup/system.slice/system-${opts.unit.replace(/-/g, '\\x2d')}.slice/${unit}`);
  return (spec) => {
    const session = SESSION.exec(basename(spec.dir))?.[1];
    // The unit's view is fixed (/session/flash.bin, /session/bridge.sock): refuse anything else.
    if (!session) throw new Error(`bad session directory: ${spec.dir}`);
    if (
      spec.flash !== join(spec.dir, 'flash.bin') ||
      spec.bridgePath !== join(spec.dir, 'bridge.sock')
    )
      throw new Error('session files are not in the layout the runtime unit expects');
    if (spec.stressMainLoop) throw new Error('the monitor is not available in the runtime unit');
    if (!Number.isInteger(spec.tickUs) || spec.tickUs <= 0 || spec.tickUs > 1_000_000)
      throw new Error('bad tick');
    // QEMU runs as the runtime unit's user, a member of the session group: it may connect.
    chmodSync(spec.bridgePath, 0o660);
    // The only per-session parameter the unit reads (EnvironmentFile, one numeric value), in the
    // host-only directory: systemd reads it for ExecStart and again for ExecStopPost.
    const envName = `${session}.env`;
    createFileExclusiveSync(opts.envDir, envName, `TBI_TICK_US=${spec.tickUs}\n`, 0o600);
    const dropEnv = () => {
      try {
        rmSync(join(opts.envDir, envName), { force: true });
      } catch {
        // the next host start empties the directory
      }
    };
    const unit = `${opts.unit}@${session}.service`;
    const stderr = new PassThrough();
    const ev = new EventEmitter();
    let waiter: ChildProcess;
    try {
      waiter = spawn(systemctl, ['start', '--wait', unit], { stdio: 'ignore' });
    } catch (e) {
      dropEnv();
      throw e;
    }
    let pidCache: number | undefined;
    const proc = Object.assign(ev, {
      get pid(): number | undefined {
        if (pidCache) return pidCache;
        try {
          const first = readFileSync(join(cgroupDir(unit), 'cgroup.procs'), 'utf8').split('\n')[0];
          pidCache = first ? Number(first) : undefined;
        } catch {
          pidCache = undefined;
        }
        return pidCache;
      },
      stderr,
      kill(signal: NodeJS.Signals) {
        spawn(systemctl, ['kill', '--kill-whom=all', `--signal=${signal}`, unit], {
          stdio: 'ignore',
        }).on('error', () => logStopFailed('host.signal'));
      },
    }) as unknown as RuntimeProcess;
    waiter.on('error', (e) => {
      // The waiter never ran (systemctl could not be started): the unit was not started by it.
      dropEnv();
      ev.emit('error', e);
    });
    // Sprint 13 (overnight audit #2): asynchronous throughout - this runs on the Session Host's one
    // event loop, shared by every user's ticks, commands and event streams. The previous
    // synchronous wait (spawnSync is-active + sleep, up to 100 rounds) stalled all of them.
    const run = (args: string[]) =>
      new Promise<string>((resolve) =>
        execFile(systemctl, args, { encoding: 'utf8' }, (_err, stdout) => resolve(stdout ?? '')),
      );
    waiter.on('close', () => {
      // Never spawned (no process id): nothing can be running, so there is no stop to confirm and
      // nothing of the unit to read.
      if (waiter.pid === undefined) {
        stderr.end();
        ev.emit('close', null, null);
        return;
      }
      void (async () => {
        // The waiter can end before the unit (e.g. it was signalled): report the end only once the
        // unit is really inactive, so its exit record exists and its directory is no longer bound.
        let stopped = false;
        for (let i = 0; i < (opts.stopRounds ?? STOP_ROUNDS) && !stopped; i++) {
          stopped = STOPPED_STATES.has((await run(['is-active', unit])).trim());
          if (!stopped) await new Promise((r) => setTimeout(r, 50));
        }
        if (!stopped) {
          // SEC: the sandbox may still run in the directory: read nothing there, keep the
          // environment file (ExecStopPost still loads it) and the directory for the next start.
          liveRuntimeDirs.add(spec.dir);
          logStopFailed('host.session');
          stderr.end();
          ev.emit('close', null, null);
          return;
        }
        // How QEMU itself ended, as the unit's ExecStopPost recorded it: `exited <n>` or
        // `killed|dumped <SIGNAME>`. Missing: the unit never ran QEMU (a start failure).
        let code: number | null = null;
        let signal: NodeJS.Signals | null = null;
        try {
          // SEC: written in the unit's (sandbox-writable) directory: a rejected record reads as
          // no record (the systemd fallback below).
          const [how, status] = readSandboxFileSync(spec.dir, 'runtime.exit', {
            maxBytes: RUNTIME_EXIT_MAX,
          })
            .toString('utf8')
            .trim()
            .split(' ');
          if (how === 'exited') code = Number(status);
          else if (how === 'killed' || how === 'dumped')
            signal = /^[A-Z0-9]{2,8}$/.test(status ?? '')
              ? (`SIG${status}` as NodeJS.Signals)
              : 'SIGKILL';
        } catch {
          // No record: ExecStopPost did not run to completion (a control-group-wide kill ends it
          // too). systemd still holds how the main process ended (CLD_EXITED 1, CLD_KILLED 2,
          // CLD_DUMPED 3); 0 means QEMU never ran. Without this an externally killed runtime
          // read as a clean guest exit, reported to the user as a firmware reset (Sprint 16D).
          const show = await run(['show', '-p', 'ExecMainCode', '-p', 'ExecMainStatus', unit]);
          const how = Number(/^ExecMainCode=(\d+)$/m.exec(show)?.[1] ?? 0);
          const status = Number(/^ExecMainStatus=(\d+)$/m.exec(show)?.[1] ?? 0);
          if (how === 1) code = status;
          else if (how === 2 || how === 3) signal = signalName(status);
        }
        await run(['reset-failed', unit]);
        dropEnv();
        try {
          // SEC: the first RUNTIME_STDERR_MAX bytes of a regular file; anything else is empty.
          stderr.end(
            readSandboxFileSync(spec.dir, 'runtime.stderr', {
              maxBytes: RUNTIME_STDERR_MAX,
              truncate: true,
            }),
          );
        } catch {
          stderr.end();
        }
        ev.emit('close', code, signal);
      })();
    });
    return proc;
  };
}

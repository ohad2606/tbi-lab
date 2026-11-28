/**
 * Where the pinned build tools run (Sprint 8, D-S8-6).
 *
 * - `LocalToolRunner`: a child process of the service (development and tests), as in Sprint 7.
 * - `SandboxToolRunner`: each tool step runs as an instance of a FIXED, reviewed systemd template
 *   unit (`tbi-build-job@<job>.service`, deploy/dev-lab). The unit's sandbox is not chosen here:
 *   the service may only start or stop instances of that template (polkit), never define a unit.
 *   Inside, a small driver (build-job.ts) launches exactly one allow-listed pinned tool. The job
 *   sees the toolchain read-only at `/opt/tbi-arduino` and its own job directory at `/job` —
 *   nothing else of the host (no store, no home, no other job, no network) — under its own user,
 *   with per-job memory, CPU, task and time limits and a control-group kill.
 *
 * The provider builds tool arguments in the runner's VIEW (`home`, `jobPath`) and reads results
 * from the real job directory. Both views give bit-identical images (prefix maps, Phase 0).
 */
import { spawn, spawnSync } from 'node:child_process';
import { chmod, unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  logSandboxRejection,
  readSandboxFile,
  SandboxFileError,
  writeSandboxFile,
} from '../harness/sandboxFile.js';
import { runTool, type RunResult } from './run.js';

export interface ToolRunOptions {
  cwd: string;
  env: Record<string, string>;
  signal: AbortSignal;
  maxOutputBytes: number;
}

export interface ToolRunner {
  /** The toolchain home as the tools see it. */
  readonly home: string;
  /** The job directory as the tools see it. */
  jobPath(realJobDir: string): string;
  /** Make the (new, empty) job directory usable by the tools. */
  prepare(realJobDir: string): Promise<void>;
  /** Run one tool (paths in the tools' view). */
  run(realJobDir: string, file: string, args: string[], opts: ToolRunOptions): Promise<RunResult>;
}

export class LocalToolRunner implements ToolRunner {
  constructor(readonly home: string) {}
  jobPath(realJobDir: string): string {
    return realJobDir;
  }
  async prepare(): Promise<void> {}
  run(_job: string, file: string, args: string[], opts: ToolRunOptions): Promise<RunResult> {
    return runTool(file, args, opts);
  }
}

/** The step a job unit executes (written by the service, read by build-job.ts). */
export interface StepSpec {
  file: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
  maxOutputBytes: number;
}

/** What build-job.ts reports back. */
export interface StepReport {
  code: number | null;
  signal: string | null;
  truncated: boolean;
}

export const STEP_SPEC = '.step.json';
export const STEP_REPORT = '.step-report.json';
export const STEP_STDOUT = '.step-stdout';
export const STEP_STDERR = '.step-stderr';

/** The fixed stderr of a step whose files the sandbox replaced or overgrew (SEC). */
export const SANDBOX_OUTPUT_REJECTED = 'sandbox output rejected';
/** build-job writes `{code, signal, truncated}`: far below this. */
export const STEP_REPORT_MAX = 4 * 1024;
/** build-job's own clamp of a step's output (build-job.ts MAX_OUTPUT). */
export const STEP_OUTPUT_CLAMP = 16 * 1024 * 1024;

/**
 * The most bytes build-job can legitimately write to `.step-stdout` / `.step-stderr` for a step
 * of `maxOutputBytes`. runTool caps the raw bytes, but build-job writes them decoded as UTF-8:
 * every invalid byte becomes U+FFFD (3 bytes), so a file can be up to 3x the raw cap. Plus room
 * for build-job's own refusal line.
 */
export function stepOutputCap(maxOutputBytes: number): number {
  const raw = Math.min(Math.max(0, Number(maxOutputBytes) || 0), STEP_OUTPUT_CLAMP);
  return 3 * raw + 4096;
}

/** Job directory names the template accepts (polkit rule and service agree on it). */
export const JOB_NAME = /^job-[A-Za-z0-9]{6}$/;

export interface SandboxOptions {
  /** Template unit prefix, e.g. `tbi-build-job` → `tbi-build-job@<job>.service`. */
  unit: string;
  /** How `systemctl` is invoked (tests may substitute). */
  systemctl?: string;
  /** Longest wait for the blocking stop that follows every step (default STOP_TIMEOUT_MS). */
  stopTimeoutMs?: number;
}

/** Above the template's TimeoutStopSec (5 s) for both the kill and ExecStopPost. */
export const STOP_TIMEOUT_MS = 30_000;

/**
 * SEC: job directories whose step unit could not be confirmed stopped. The sandbox may still be
 * running there, so nothing in them is read or removed; the sweep of the next start (after its
 * `stopAll`) removes them.
 */
export const liveSandboxDirs = new Set<string>();

/** Blocking `systemctl stop` (a no-op on an inactive unit): true only when it succeeded. */
function stopAndWait(systemctl: string, unit: string, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const c = spawn(systemctl, ['stop', unit], {
      stdio: 'ignore',
      timeout: timeoutMs,
      killSignal: 'SIGKILL',
    });
    c.on('error', () => resolve(false));
    c.on('close', (code) => resolve(code === 0));
  });
}

/**
 * Remove one step file: a plain unlink, never recursive. False when the name cannot be unlinked
 * (a planted directory); the error, which carries a path, goes nowhere.
 */
async function unlinkStepFile(dir: string, name: string): Promise<boolean> {
  try {
    await unlink(join(dir, name));
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT';
  }
}

function rejectedResult(): RunResult {
  return {
    code: null,
    signal: null,
    stdout: '',
    stderr: SANDBOX_OUTPUT_REJECTED,
    truncated: false,
    aborted: true,
  };
}

/** Stop all running instances of a template unit (`<prefix>@*.service`). */
export function stopTemplateInstances(systemctl: string, prefix: string): void {
  const list = spawnSync(
    systemctl,
    ['list-units', '--no-legend', '--plain', `${prefix}@*.service`],
    {
      encoding: 'utf8',
    },
  );
  for (const line of (list.stdout ?? '').split('\n')) {
    const unit = line.trim().split(/\s+/)[0];
    if (unit && unit.startsWith(`${prefix}@`))
      spawnSync(systemctl, ['stop', unit], { stdio: 'ignore' });
  }
  // …and clear failed-unit records the previous process left (nothing runs in them).
  spawnSync(systemctl, ['reset-failed', `${prefix}@*.service`], { stdio: 'ignore' });
}

export class SandboxToolRunner implements ToolRunner {
  readonly home = '/opt/tbi-arduino';
  private readonly systemctl: string;
  constructor(private readonly opts: SandboxOptions) {
    this.systemctl = opts.systemctl ?? '/usr/bin/systemctl';
  }

  jobPath(): string {
    return '/job';
  }

  /**
   * Stop every running instance of the step template (service start: a previous process's jobs
   * must not outlive it or write into directories that are about to be swept).
   */
  stopAll(): void {
    stopTemplateInstances(this.systemctl, this.opts.unit);
  }

  /** The job unit shares the service's primary group (no setgid: RestrictSUIDSGID forbids it). */
  async prepare(realJobDir: string): Promise<void> {
    await chmod(realJobDir, 0o770);
  }

  async run(
    realJobDir: string,
    file: string,
    args: string[],
    opts: ToolRunOptions,
  ): Promise<RunResult> {
    const job = basename(realJobDir);
    if (!JOB_NAME.test(job)) throw new Error(`bad job directory name: ${job}`);
    const unit = `${this.opts.unit}@${job}.service`;
    for (const f of [STEP_SPEC, STEP_REPORT, STEP_STDOUT, STEP_STDERR])
      if (!(await unlinkStepFile(realJobDir, f))) {
        logSandboxRejection('builder.step', 'not_regular');
        return rejectedResult();
      }
    const spec: StepSpec = {
      file,
      args,
      cwd: opts.cwd,
      env: opts.env,
      maxOutputBytes: opts.maxOutputBytes,
    };
    // SEC: the job directory is the sandbox's: never write through a name it planted.
    await writeSandboxFile(realJobDir, STEP_SPEC, JSON.stringify(spec), 0o640);
    let aborted = false;
    const stop = () => {
      aborted = true;
      spawn(this.systemctl, ['stop', unit], { stdio: 'ignore' });
    };
    if (opts.signal.aborted) stop();
    else opts.signal.addEventListener('abort', stop, { once: true });
    // `start` of a oneshot unit returns when the step has finished (or was stopped/killed).
    const started = await new Promise<number | null>((resolve) => {
      const c = spawn(this.systemctl, ['start', unit], { stdio: 'ignore' });
      c.on('error', () => resolve(null));
      c.on('close', (code) => resolve(code));
    });
    opts.signal.removeEventListener('abort', stop);
    // SEC: `start` can return while the unit is still stopping (the abort's stop is not awaited):
    // wait for a stop of our own before anything in the job directory is read or removed.
    const timeoutMs = this.opts.stopTimeoutMs ?? STOP_TIMEOUT_MS;
    if (!(await stopAndWait(this.systemctl, unit, timeoutMs))) {
      liveSandboxDirs.add(realJobDir);
      process.stdout.write(
        `${JSON.stringify({ event: 'sandbox_stop_failed', site: 'builder.step' })}\n`,
      );
      return rejectedResult();
    }
    // SEC: the step's files come out of the sandbox. Missing reads as '' (as before); anything
    // else that is not a regular file within its limit aborts the step with a fixed text.
    let rejected = false;
    const read = async (name: string, maxBytes: number) => {
      try {
        return (await readSandboxFile(realJobDir, name, { maxBytes })).toString('utf8');
      } catch (e) {
        const code = e instanceof SandboxFileError ? e.code : 'not_regular';
        if (code !== 'missing') {
          if (!rejected) logSandboxRejection('builder.step', code);
          rejected = true;
        }
        return '';
      }
    };
    const outputCap = stepOutputCap(opts.maxOutputBytes);
    let report: StepReport | null;
    try {
      report = JSON.parse(await read(STEP_REPORT, STEP_REPORT_MAX)) as StepReport;
    } catch {
      report = null;
    }
    const stdout = await read(STEP_STDOUT, outputCap);
    const stderr = await read(STEP_STDERR, outputCap);
    for (const f of [STEP_SPEC, STEP_REPORT, STEP_STDOUT, STEP_STDERR])
      if (!(await unlinkStepFile(realJobDir, f))) {
        if (!rejected) logSandboxRejection('builder.step', 'not_regular');
        rejected = true;
      }
    return rejected
      ? rejectedResult()
      : {
          code: report?.code ?? null,
          signal: (report?.signal as NodeJS.Signals | null) ?? null,
          stdout,
          // A unit that failed as a unit (memory or task limit, time limit, stopped) has no report.
          stderr: stderr + (report ? '' : `sandbox unit ended (${started})`),
          truncated: report?.truncated ?? false,
          aborted: aborted || (report === null && started !== 0),
        };
  }
}

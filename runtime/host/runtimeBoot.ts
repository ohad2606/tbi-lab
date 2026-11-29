/**
 * Session Host boot with the sandboxed runtime unit (TBI_HOST_RUNTIME_UNIT): the host-only
 * directory of the units' environment files, the check that the installed unit uses it, and what
 * the boot keeps after stopping the previous process's runtime units.
 *
 * Every refusal is a RuntimeBootRefusal with a fixed text (no path, no value, no error text);
 * main.ts prints it and exits with its `exitCode`: 78 (excluded from the unit's restart policy: a
 * configuration that a restart cannot fix), or 1 when the installed unit could not be read (the
 * restart policy retries).
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, lstatSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { templateInstance } from '../builder/runner.js';
import { HOST_SIM_REFUSED_EXIT } from '../plans/hostflags.js';

export const RUNTIME_ENV_DIR = 'runtime-env';

export type RuntimeBootRefusalCode =
  'no_state_dir' | 'env_dir_unsafe' | 'unit_unread' | 'unit_layout';

const TEXT: Record<RuntimeBootRefusalCode, string> = {
  no_state_dir: 'TBI_HOST_RUNTIME_UNIT needs TBI_HOST_STATE',
  env_dir_unsafe: 'the runtime environment directory is not a private directory of this service',
  unit_unread: 'cannot read the installed runtime unit',
  unit_layout:
    'the installed runtime unit does not match this Session Host (environment file or stderr); reinstall the units with install.sh',
};

export class RuntimeBootRefusal extends Error {
  constructor(readonly code: RuntimeBootRefusalCode) {
    super(TEXT[code]);
    this.name = 'RuntimeBootRefusal';
  }

  get exitCode(): number {
    return this.code === 'unit_unread' ? 1 : HOST_SIM_REFUSED_EXIT;
  }
}

/** The one stderr line of a refusal. */
export function runtimeBootRefusalLine(e: RuntimeBootRefusal): string {
  return `tbi-session-host: ${e.message}; refusing to start`;
}

/** The fixed line when the runtime units cannot be listed (exit 1: the restart policy retries). */
export const RUNTIME_UNITS_UNLISTED =
  'tbi-session-host: cannot list the runtime units; refusing to start';

/**
 * `<stateDir>/runtime-env`: created 0700 if missing; an existing entry must be a real directory
 * (not a link) owned by this process's user; its mode is set to 0700 either way.
 */
export function prepareRuntimeEnvDir(stateDir: string | undefined): string {
  if (!stateDir) throw new RuntimeBootRefusal('no_state_dir');
  const dir = join(stateDir, RUNTIME_ENV_DIR);
  try {
    let st;
    try {
      st = lstatSync(dir);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      mkdirSync(dir, { mode: 0o700 });
      st = lstatSync(dir);
    }
    const uid = process.getuid?.();
    if (!st.isDirectory() || st.isSymbolicLink() || (uid !== undefined && st.uid !== uid))
      throw new RuntimeBootRefusal('env_dir_unsafe');
    chmodSync(dir, 0o700);
  } catch (e) {
    if (e instanceof RuntimeBootRefusal) throw e;
    throw new RuntimeBootRefusal('env_dir_unsafe');
  }
  return dir;
}

/**
 * The installed template must read its environment file from `envDir` (no "-" prefix: a missing
 * file refuses the start) and discard stderr (the unit's command redirects it inside the
 * sandbox). Read through the `@check` instance, as switch-runtime.sh does; nothing is started.
 */
export function checkRuntimeUnitLayout(
  systemctl: string,
  unit: string,
  envDir: string,
  timeoutMs = 10_000,
): void {
  const r = spawnSync(
    systemctl,
    ['show', '-p', 'EnvironmentFiles', '-p', 'StandardError', `${unit}@check.service`],
    { encoding: 'utf8', timeout: timeoutMs, killSignal: 'SIGKILL' },
  );
  if (r.error || r.status !== 0) throw new RuntimeBootRefusal('unit_unread');
  const lines = (r.stdout ?? '').split('\n').filter((l) => l.length > 0);
  const envFiles = lines.filter((l) => l.startsWith('EnvironmentFiles='));
  const stderr = lines.filter((l) => l.startsWith('StandardError='));
  const want = `EnvironmentFiles=${join(envDir, 'check.env')} (ignore_errors=no)`;
  if (envFiles.length !== 1 || envFiles[0] !== want) throw new RuntimeBootRefusal('unit_layout');
  if (stderr.length !== 1 || stderr[0] !== 'StandardError=null')
    throw new RuntimeBootRefusal('unit_layout');
}

/**
 * After the previous process's units were stopped: remove every environment file except those of
 * units that could not be stopped (their ExecStopPost still loads it). Never throws.
 */
export function clearRuntimeEnvDir(envDir: string, keepInstances: readonly string[]): void {
  const keep = new Set(keepInstances.map((i) => `${i}.env`));
  let names: string[];
  try {
    names = readdirSync(envDir);
  } catch {
    return;
  }
  for (const name of names)
    if (!keep.has(name))
      try {
        rmSync(join(envDir, name), { force: true, recursive: true });
      } catch {
        // inert: the unit of a removed session never starts again
      }
}

const SESSION_ID = /^[0-9a-f]{32}$/;

/** The instances and session directories of the units that could not be stopped. */
export function unstoppedRuntimes(
  unit: string,
  failedUnits: readonly string[],
  sessionRoot: string | undefined,
): { instances: string[]; sessionDirs: string[] } {
  const instances = failedUnits
    .map((u) => templateInstance(unit, u))
    .filter((i): i is string => i !== null);
  const sessionDirs = sessionRoot
    ? instances.filter((i) => SESSION_ID.test(i)).map((i) => join(sessionRoot, `s-${i}`))
    : [];
  return { instances, sessionDirs };
}

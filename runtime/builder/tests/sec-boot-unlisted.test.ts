/**
 * `builder/main.ts` fails closed when the job units cannot be listed: non-zero exit, a fixed line,
 * nothing swept. The real main.ts is imported; the unit stop is replaced by its "not listed"
 * answer and the toolchain check by a no-op, so no systemctl runs and nothing is compiled.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tempDir } from './support.js';

const calls = vi.hoisted(() => ({ stopAll: 0, listen: 0 }));
vi.mock('../runner.js', async (original) => {
  const real = await original<typeof import('../runner.js')>();
  class Unlisted extends real.SandboxToolRunner {
    override stopAll() {
      calls.stopAll++;
      return { listed: false, failed: [] };
    }
  }
  return { ...real, SandboxToolRunner: Unlisted };
});
vi.mock('../arduino.js', async (original) => {
  const real = await original<typeof import('../arduino.js')>();
  class NoToolchain extends real.ArduinoEsp32Provider {
    override async verifyToolchain(): Promise<void> {}
    // Reads the provisioned Arduino home, which a test host does not need.
    override coreSeedKeyFor(): string {
      return 'test-key';
    }
  }
  return { ...real, ArduinoEsp32Provider: NoToolchain };
});
vi.mock('../../identity/listen.js', async (original) => ({
  ...(await original<typeof import('../../identity/listen.js')>()),
  listen: async () => void calls.listen++,
}));

const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('build service main: the job units cannot be listed', () => {
  it('exits 1 with a fixed line; no job directory is swept and nothing listens', async () => {
    const root = tempDir('tbi-sec-main-');
    dirs.push(root);
    const key = join(root, 'key');
    writeFileSync(key, randomBytes(32), { mode: 0o600 });
    for (const d of ['state', 'store', 'work']) mkdirSync(join(root, d));
    const job = join(root, 'work', 'job-abc123');
    mkdirSync(job);
    // Nothing of the host's own deployment settings may reach the import.
    for (const name of Object.keys(process.env))
      if (name.startsWith('TBI_')) vi.stubEnv(name, undefined);
    for (const [name, value] of Object.entries({
      TBI_RUNTIME_HOME: root,
      TBI_BUILD_STATE: join(root, 'state'),
      TBI_ARTIFACT_STORE: join(root, 'store'),
      TBI_BUILD_WORK: join(root, 'work'),
      TBI_IDENTITY_KEY_FILE: key,
      TBI_TICKET_KEY_FILE: key,
      TBI_BUILD_JOB_UNIT: 'tbi-test-never-a-unit',
    }))
      vi.stubEnv(name, value);
    let stderr = '';
    vi.spyOn(process.stderr, 'write').mockImplementation((c) => {
      stderr += String(c);
      return true;
    });
    const exit = vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exit ${String(code)}`);
    });
    vi.resetModules();
    const { BuildService } = await import('../service.js');
    const sweep = vi.spyOn(BuildService.prototype, 'sweep');
    await expect(import('../main.js')).rejects.toThrow('exit 1');
    expect(exit.mock.calls).toEqual([[1]]);
    expect(stderr).toBe('tbi-build: cannot list the job units; refusing to start\n');
    expect(calls).toEqual({ stopAll: 1, listen: 0 });
    expect(sweep).not.toHaveBeenCalled();
    expect(existsSync(job)).toBe(true);
  }, 60_000);
});

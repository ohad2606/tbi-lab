/**
 * SEC (directive 2026-11-28-2306 item 1): the Build Service's reads from the sandbox-writable
 * job directory. A fake systemctl stands in for the step unit and plants what a hostile job could.
 */
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { safeList, LIBRARY_LIST_MAX } from '../arduino.js';
import { harvestCoreSeed, SEED_MAX_ENTRIES, seedSourceRejection } from '../coreSeed.js';
import {
  liveSandboxDirs,
  SANDBOX_OUTPUT_REJECTED,
  SandboxToolRunner,
  STEP_REPORT,
  STEP_SPEC,
  STEP_STDOUT,
  stepOutputCap,
} from '../runner.js';
import { skipWhileRunning, TREE_MAX_DEPTH, treeBytes } from '../service.js';

const SECRET = 'TOP-SECRET-0123456789';
const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
function tmp() {
  const d = mkdtempSync(join(tmpdir(), 'sec-'));
  dirs.push(d);
  return d;
}
const hasMkfifo = (() => {
  try {
    execFileSync('sh', ['-c', 'command -v mkfifo'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

/** A job directory and a fake systemctl whose `start` runs `step` (shell) inside it. */
function jobWith(step: string, stopStep = ':', stopTimeoutMs?: number) {
  const root = tmp();
  const job = join(root, 'job-abc123');
  mkdirSync(job);
  const secret = join(root, 'secret');
  writeFileSync(secret, SECRET);
  const script = join(root, 'systemctl');
  writeFileSync(
    script,
    `#!/bin/sh
cd "${job}" || exit 1
case "$1" in
  start) ${step}
    exit 0 ;;
  stop) ${stopStep}
    ;;
  *) exit 0 ;;
esac
`,
  );
  chmodSync(script, 0o755);
  const runner = new SandboxToolRunner({
    unit: 'tbi-test-job',
    systemctl: script,
    ...(stopTimeoutMs ? { stopTimeoutMs } : {}),
  });
  const run = (maxOutputBytes = 1024) =>
    runner.run(job, '/opt/tbi-arduino/arduino-cli', [], {
      cwd: '/job',
      env: {},
      signal: new AbortController().signal,
      maxOutputBytes,
    });
  return { job, secret, run };
}
const REPORT = `echo '{"code":0,"signal":null,"truncated":false}' > ${STEP_REPORT}`;

function captureLog() {
  const lines: string[] = [];
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
    lines.push(String(chunk));
    return true;
  });
  return lines;
}

describe('SandboxToolRunner reads the step files safely', () => {
  it('a regular report and output read as before', async () => {
    const { run } = jobWith(`${REPORT}; printf out > .step-stdout; printf err > .step-stderr`);
    const r = await run();
    expect(r).toMatchObject({ code: 0, stdout: 'out', stderr: 'err', aborted: false });
  });

  it('missing files read as empty (the unit-ended path, unchanged)', async () => {
    const { run } = jobWith(':');
    const r = await run();
    expect(r.stdout).toBe('');
    expect(r.stderr).toBe('sandbox unit ended (0)');
    expect(r.code).toBeNull();
  });

  it('stdout symlinked to a secret: step aborted with the fixed text, secret nowhere', async () => {
    const lines = captureLog();
    const { run } = jobWith(`${REPORT}; ln -s ../secret .step-stdout`);
    const r = await run();
    expect(r).toMatchObject({ aborted: true, stdout: '', stderr: SANDBOX_OUTPUT_REJECTED });
    expect(JSON.stringify(r) + lines.join('')).not.toContain(SECRET);
    expect(lines.map((l) => JSON.parse(l) as unknown)).toEqual([
      { event: 'sandbox_file_rejected', site: 'builder.step', code: 'not_regular' },
    ]);
  });

  it('a report over 4 KiB is rejected', async () => {
    captureLog();
    const { run } = jobWith(`head -c 4097 /dev/zero > ${STEP_REPORT}`);
    expect((await run()).stderr).toBe(SANDBOX_OUTPUT_REJECTED);
  });

  it('stderr one byte over the step cap is rejected; at the cap it is accepted', async () => {
    captureLog();
    const cap = stepOutputCap(10);
    expect(cap).toBe(3 * 10 + 4096);
    const over = jobWith(`${REPORT}; head -c ${cap + 1} /dev/zero > .step-stderr`);
    expect((await over.run(10)).stderr).toBe(SANDBOX_OUTPUT_REJECTED);
    const at = jobWith(`${REPORT}; head -c ${cap} /dev/zero > .step-stderr`);
    expect((await at.run(10)).stderr.length).toBe(cap);
  });

  it('the output cap follows build-job: clamped to 16 MiB, x3 for UTF-8 replacement', () => {
    expect(stepOutputCap(64 * 1024 * 1024)).toBe(3 * 16 * 1024 * 1024 + 4096);
    expect(stepOutputCap(-1)).toBe(4096);
  });

  it.skipIf(!hasMkfifo)('a FIFO as the report is rejected at once', async () => {
    captureLog();
    const { run } = jobWith(`mkfifo ${STEP_REPORT}`);
    const t0 = Date.now();
    expect((await run()).stderr).toBe(SANDBOX_OUTPUT_REJECTED);
    expect(Date.now() - t0).toBeLessThan(2000);
  });

  it('a directory as stdout is rejected', async () => {
    captureLog();
    const { run } = jobWith(`${REPORT}; mkdir ${STEP_STDOUT}`);
    expect((await run()).stderr).toBe(SANDBOX_OUTPUT_REJECTED);
  });

  it('.step.json planted as a symlink is replaced, its target untouched', async () => {
    const { job, secret, run } = jobWith(`${REPORT}; cp ${STEP_SPEC} spec-seen`);
    symlinkSync(secret, join(job, STEP_SPEC));
    await run();
    expect(readFileSync(secret, 'utf8')).toBe(SECRET);
  });
});

describe('SandboxToolRunner stops the unit before touching the step files', () => {
  it('awaits a slow stop before any read or removal', async () => {
    // While stopping, the "sandbox" still writes: only a read after the stop sees `late`.
    const { job, run } = jobWith(
      `${REPORT}; printf early > .step-stdout; echo start >> ../order`,
      `echo stop-begin >> ../order; sleep 0.3
       [ -f ${STEP_SPEC} ] && [ -f .step-stdout ] && echo files-present >> ../order
       printf late > .step-stdout; echo stop-end >> ../order`,
    );
    const r = await run();
    expect(r).toMatchObject({ code: 0, stdout: 'late', aborted: false });
    expect(
      readFileSync(join(job, '..', 'order'), 'utf8')
        .split('\n')
        .filter(Boolean),
    ).toEqual(['start', 'stop-begin', 'files-present', 'stop-end']);
    expect(existsSync(join(job, '.step-stdout'))).toBe(false);
    expect(liveSandboxDirs.has(job)).toBe(false);
  });

  it.each([
    ['fails', 'exit 1', undefined],
    ['times out', 'exec sleep 5', 200],
  ])('a stop that %s: step rejected, files untouched', async (_name, stopStep, timeout) => {
    const lines = captureLog();
    const { job, run } = jobWith(`${REPORT}; printf out > .step-stdout`, stopStep, timeout);
    const r = await run();
    expect(r).toMatchObject({
      code: null,
      aborted: true,
      stdout: '',
      stderr: SANDBOX_OUTPUT_REJECTED,
    });
    for (const f of [STEP_SPEC, STEP_REPORT, STEP_STDOUT])
      expect(existsSync(join(job, f))).toBe(true);
    expect(lines).toEqual(['{"event":"sandbox_stop_failed","site":"builder.step"}\n']);
    expect(liveSandboxDirs.has(job)).toBe(true);
    liveSandboxDirs.delete(job);
  });

  it.each([STEP_SPEC, STEP_REPORT, STEP_STDOUT])(
    'a directory planted as %s is rejected, not removed, no path anywhere',
    async (name) => {
      const lines = captureLog();
      const { job, run } = jobWith(
        `${REPORT}; rm -f ${name}; mkdir ${name}; echo x > ${name}/keep`,
      );
      const r = await run();
      expect(r).toMatchObject({ aborted: true, stderr: SANDBOX_OUTPUT_REJECTED });
      expect(existsSync(join(job, name, 'keep'))).toBe(true);
      expect(JSON.stringify(r) + lines.join('')).not.toContain(job);
      // Still there at the next step: rejected before it starts, without a thrown fs error.
      expect(await run()).toEqual(r);
      expect(JSON.stringify(lines)).not.toContain(job);
    },
  );
});

describe('the storage watchdog', () => {
  it('skips a tick while the previous walk is in flight', async () => {
    let calls = 0;
    let finish = () => {};
    const tick = skipWhileRunning(() => {
      calls++;
      return new Promise<void>((resolve) => (finish = resolve));
    });
    tick();
    tick();
    tick();
    expect(calls).toBe(1);
    finish();
    await new Promise((r) => setImmediate(r));
    tick();
    expect(calls).toBe(2);
    finish();
  });
});

describe('treeBytes', () => {
  it('sums regular files without following symlinks', async () => {
    const d = tmp();
    mkdirSync(join(d, 'a', 'b'), { recursive: true });
    writeFileSync(join(d, 'a', 'b', 'f'), Buffer.alloc(100));
    const big = join(tmp(), 'big');
    writeFileSync(big, Buffer.alloc(10_000));
    symlinkSync(big, join(d, 'link'));
    symlinkSync(join(big, '..'), join(d, 'dirlink'));
    const total = await treeBytes(d);
    expect(total).toBeGreaterThanOrEqual(100);
    expect(total).toBeLessThan(10_000);
  });

  it('a tree deeper than the cap counts as over every storage limit', async () => {
    const d = tmp();
    let p = d;
    for (let i = 0; i <= TREE_MAX_DEPTH + 1; i++) p = join(p, 'd');
    mkdirSync(p, { recursive: true });
    expect(await treeBytes(d)).toBe(Infinity);
  });

  it('a missing directory is 0', async () => {
    expect(await treeBytes(join(tmp(), 'nope'))).toBe(0);
  });
});

describe('safeList(build/libraries)', () => {
  it('lists real library directories, names with spaces included', () => {
    const d = tmp();
    for (const n of ['Wire', 'LiquidCrystal_PCF8574', 'Adafruit GFX Library'])
      mkdirSync(join(d, 'build', 'libraries', n), { recursive: true });
    expect(safeList(d, ['build', 'libraries'])?.sort()).toEqual(
      ['Adafruit GFX Library', 'LiquidCrystal_PCF8574', 'Wire'].sort(),
    );
  });

  it('missing reads as no libraries (as before)', () => {
    expect(safeList(tmp(), ['build', 'libraries'])).toEqual([]);
  });

  it('a symlinked libraries directory or a symlinked build directory is rejected', () => {
    const elsewhere = tmp();
    mkdirSync(join(elsewhere, 'libraries', 'Wire'), { recursive: true });
    const a = tmp();
    mkdirSync(join(a, 'build'));
    symlinkSync(join(elsewhere, 'libraries'), join(a, 'build', 'libraries'));
    expect(safeList(a, ['build', 'libraries'])).toBeNull();
    const b = tmp();
    symlinkSync(elsewhere, join(b, 'build'));
    expect(safeList(b, ['build', 'libraries'])).toBeNull();
  });

  it('a bad name or too many entries is rejected', () => {
    const a = tmp();
    mkdirSync(join(a, 'build', 'libraries', '.hidden'), { recursive: true });
    expect(safeList(a, ['build', 'libraries'])).toBeNull();
    const b = tmp();
    for (let i = 0; i <= LIBRARY_LIST_MAX; i++)
      mkdirSync(join(b, 'build', 'libraries', `L${i}`), { recursive: true });
    expect(safeList(b, ['build', 'libraries'])).toBeNull();
  });
});

describe('harvestCoreSeed only from a plain bounded tree', () => {
  function build() {
    const d = join(tmp(), 'build');
    mkdirSync(join(d, 'core', 'sub'), { recursive: true });
    writeFileSync(join(d, 'build.options.json'), '{}');
    writeFileSync(join(d, 'core', 'core.a'), Buffer.alloc(1000));
    writeFileSync(join(d, 'core', 'sub', 'x.o'), Buffer.alloc(10));
    return d;
  }

  it('a plain tree is harvested', async () => {
    const seeds = tmp();
    const d = build();
    expect(await seedSourceRejection(d)).toBeNull();
    expect(await harvestCoreSeed(seeds, 'k', d)).toBe(true);
    expect(existsSync(join(seeds, 'k', 'core', 'core.a'))).toBe(true);
  });

  it.each([
    [
      'a symlink inside core',
      (d: string, secret: string) => symlinkSync(secret, join(d, 'core', 'leak.o')),
    ],
    [
      'a symlinked core directory',
      (d: string) => {
        rmSync(join(d, 'core'), { recursive: true });
        const other = tmp();
        symlinkSync(other, join(d, 'core'));
      },
    ],
    [
      'build.options.json as a symlink',
      (d: string, secret: string) => {
        rmSync(join(d, 'build.options.json'));
        symlinkSync(secret, join(d, 'build.options.json'));
      },
    ],
    [
      'a hard link to another file',
      (d: string) => {
        execFileSync('ln', [join(d, 'core', 'core.a'), join(d, 'core', 'again.a')]);
      },
    ],
    [
      'build.options.json over 64 KiB',
      (d: string) => writeFileSync(join(d, 'build.options.json'), Buffer.alloc(64 * 1024 + 1)),
    ],
    [
      'too many entries',
      (d: string) => {
        for (let i = 0; i < SEED_MAX_ENTRIES; i++) writeFileSync(join(d, 'core', `f${i}`), '');
      },
    ],
  ])('%s: no seed, no throw', async (_name, plant) => {
    captureLog();
    const seeds = tmp();
    const d = build();
    const secret = join(tmp(), 'secret');
    writeFileSync(secret, SECRET);
    plant(d, secret);
    expect(await seedSourceRejection(d)).not.toBeNull();
    expect(await harvestCoreSeed(seeds, 'k', d)).toBe(false);
    expect(existsSync(join(seeds, 'k'))).toBe(false);
  });

  it.skipIf(!hasMkfifo)('a FIFO inside core: no seed', async () => {
    captureLog();
    const d = build();
    execFileSync('mkfifo', [join(d, 'core', 'pipe')]);
    expect(await seedSourceRejection(d)).toBe('not_regular');
  });
});

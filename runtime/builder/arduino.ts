/**
 * Build provider: Classic ESP32 + Arduino/C++ with the pinned R1 toolchain (Sprint 7).
 *
 * One job: write `sketch/sketch.ino` into the private job directory, compile with arduino-cli
 * (fixed argv, JSON output, an empty user directory so no sketchbook libraries exist, a per-job
 * build cache, the pinned read-only core), merge bootloader + partitions + boot_app0 + app into
 * the 4 MiB flash image R2 runs (same layout as runtime/provision/provision.sh), then analyse
 * features. Measured on the dev host: ~26-29 s cold per build, ~76 MB of temporary files, and
 * three clean builds of the same source are byte-identical (the prefix maps remove the job path).
 * Sprint 18F: with `coreSeeds`, the compiled Arduino core of an earlier curated build is copied
 * into the job first (coreSeed.ts): about 7 s instead of about 29 s, the same bytes.
 */
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { arch } from 'node:os';
import { join } from 'node:path';
import {
  canonicalJson,
  PROGRAM_LIMITS,
  programPathIssue,
  type BuildProfile,
} from '@tbi-lab/domain';
import { logSandboxRejection } from '../harness/sandboxFile.js';
import { libraryFiles } from '../libraries/tree.js';
import {
  applyCoreSeed,
  coreSeedKey,
  coreSeedPresent,
  harvestCoreSeed,
  pruneCoreSeeds,
  removeCoreSeed,
} from './coreSeed.js';
import { analyzeFeatures } from './features.js';
import type { Diagnostic, Severity } from './protocol.js';
import type { BuildProvider, JobContext, ProviderOutput } from './provider.js';
import { LocalToolRunner, type ToolRunner } from './runner.js';

export interface ArduinoProfileRecord {
  id: string;
  fqbn: string;
  sourceDateEpoch: number;
  toolchain: { arduinoEsp32: string; esptool: string; gcc: string };
  image: { chip: string; flashMode: string; flashFreq: string; flashSize: string; bytes: number };
  files: Record<string, Record<string, string>>;
}

export interface ArduinoProviderOptions {
  profile: BuildProfile;
  record: ArduinoProfileRecord;
  /** Provisioned Arduino home: `bin/arduino-cli` and `data/` (read-only for the service). */
  home: string;
  /** Raw output kept for the details view (bytes). */
  retainedOutputBytes: number;
  /** Where the tools run (Sprint 8): the per-job sandbox in deployment; local by default. */
  runner?: ToolRunner;
  /** Sprint 12: bridge capabilities of the runtime tickets are issued for (runtime.json). */
  runtimeCapabilities?: readonly string[];
  /**
   * Sprint 18F: a service-owned directory for the Arduino core seed (coreSeed.ts). Useful only
   * where every job sees the same path (the sandbox's `/job`); absent: every build is cold.
   */
  coreSeeds?: string;
}

/** Output the tools may produce before we stop reading (JSON wraps the compiler output). */
const TOOL_OUTPUT_CAP = 4 * 1024 * 1024;

const sha256File = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

export class ArduinoEsp32Provider implements BuildProvider {
  readonly profile: BuildProfile;
  readonly profileHash: string;
  readonly analysisCapabilities: readonly string[];
  private readonly data: string;
  /** Sprint 26: `data` with every link resolved (what the tools print). */
  private readonly dataReal: string;
  private readonly toolsBin: string;
  private readonly runner: ToolRunner;

  constructor(private readonly opts: ArduinoProviderOptions) {
    this.runner = opts.runner ?? new LocalToolRunner(opts.home);
    this.profile = opts.profile;
    this.profileHash = createHash('sha256').update(canonicalJson(opts.record)).digest('hex');
    this.analysisCapabilities = [...(opts.runtimeCapabilities ?? [])].sort();
    this.data = join(opts.home, 'data');
    this.dataReal = existsSync(this.data) ? realpathSync(this.data) : this.data;
    const pkgs = join(this.data, 'packages', 'esp32');
    this.toolsBin = join(pkgs, 'tools');
  }

  /** Toolchain paths as the tools see them (the runner's view of the pinned home). */
  private view() {
    const data = join(this.runner.home, 'data');
    const tools = join(data, 'packages', 'esp32', 'tools');
    const version = readdirSync(join(this.toolsBin, 'esp-x32')).sort().at(-1)!;
    return {
      data,
      cli: join(this.runner.home, 'bin', 'arduino-cli'),
      core: join(
        data,
        'packages',
        'esp32',
        'hardware',
        'esp32',
        this.opts.record.toolchain.arduinoEsp32,
      ),
      esptool: join(tools, 'esptool_py', this.opts.record.toolchain.esptool, 'esptool'),
      nm: join(tools, 'esp-x32', version, 'bin', 'xtensa-esp32-elf-nm'),
    };
  }

  /**
   * The compile step in the tools' view of job `J`: arduino-cli's configuration, environment and
   * argv (fixed; only the job path varies, and not at all in the sandbox).
   */
  private compileSetup(J: string, t: ReturnType<ArduinoEsp32Provider['view']>) {
    const v = (sub: string) => join(J, sub);
    const config = [
      'directories:',
      `  data: ${t.data}`,
      `  downloads: ${v('downloads')}`,
      `  user: ${v('user')}`,
      'build_cache:',
      `  path: ${v('cache')}`,
      'network:',
      '  connection_timeout: 1s',
      '',
    ].join('\n');
    const maps = [
      `-ffile-prefix-map=${t.data}=/arduino-data`,
      `-ffile-prefix-map=${v('sketch')}=/sketch`,
      `-ffile-prefix-map=${J}=/build`,
    ].join(' ');
    const env = {
      PATH: '/usr/bin:/bin',
      HOME: J,
      TMPDIR: J,
      LANG: 'C.UTF-8',
      SOURCE_DATE_EPOCH: String(this.opts.record.sourceDateEpoch),
    };
    const argv = [
      '--config-file',
      v('cli.yaml'),
      'compile',
      '--format',
      'json',
      '--fqbn',
      this.opts.record.fqbn,
      '--build-path',
      v('build'),
      '--output-dir',
      v('out'),
      '--build-property',
      `compiler.c.extra_flags=${maps}`,
      '--build-property',
      `compiler.cpp.extra_flags=${maps}`,
      v('sketch'),
    ];
    return { config, env, argv };
  }

  /**
   * Sprint 18F: whether a job in `jobDir` would start from a core seed. False without a seed
   * directory, and always where the tools' job path differs per job (the local runner).
   */
  async hasCoreSeed(jobDir: string): Promise<boolean> {
    const seeds = this.opts.coreSeeds;
    if (!seeds) return false;
    return coreSeedPresent(seeds, this.coreSeedKeyFor(jobDir));
  }

  /** Sprint 28: the seed key a job in `jobDir` would use (the current configuration's seed). */
  coreSeedKeyFor(jobDir: string): string {
    const { config, env, argv } = this.compileSetup(this.runner.jobPath(jobDir), this.view());
    return coreSeedKey({ profileHash: this.profileHash, argv, config, env });
  }

  async verifyToolchain(): Promise<void> {
    const key = arch() === 'arm64' ? 'arm64' : arch() === 'x64' ? 'x64' : arch();
    const pins = this.opts.record.files[key];
    if (!pins) throw new Error(`no toolchain pins for host architecture ${key}`);
    for (const [rel, want] of Object.entries(pins)) {
      const got = sha256File(join(this.opts.home, rel));
      if (got !== want) throw new Error(`toolchain file ${rel} does not match its pin`);
    }
  }

  async build(job: JobContext): Promise<ProviderOutput> {
    const p = this.profile;
    const fail = (message: string): ProviderOutput => ({
      ok: false,
      failure: 'unsupported_input',
      diagnostics: [{ severity: 'error', message }],
      log: { text: '', truncated: false },
    });
    // Sprint 26: the entry file first, then further project files (the service checked the set;
    // checked again here before anything is written: names, paths, sizes).
    if (job.files[0]?.name !== p.fileName)
      return fail(`The first file of a build is ${p.fileName}.`);
    const taken: string[] = [];
    let total = 0;
    for (const [i, f] of job.files.entries()) {
      if (i > 0 && programPathIssue(p.language, f.name, taken, p.fileName))
        return fail(`${f.name}: not a file name this environment builds.`);
      if (i > 0) taken.push(f.name);
      const n = Buffer.byteLength(f.text, 'utf8');
      if (n > p.maxSourceBytes)
        return fail(`${f.name} is larger than ${p.maxSourceBytes / 1024} KiB.`);
      total += n;
    }
    if (job.files.length > PROGRAM_LIMITS.maxFiles || total > PROGRAM_LIMITS.maxTotalBytes)
      return fail('The project is larger than one build takes.');
    // What the analysis reads: every project file (the program's own code, not the libraries').
    const source = job.files.map((f) => f.text).join('\n');
    const managed = job.libraries ?? [];

    // Real paths (the service writes and reads the job) and the tools' view of the same job.
    const d = (sub: string) => join(job.dir, sub);
    const J = this.runner.jobPath(job.dir);
    const v = (sub: string) => join(J, sub);
    const t = this.view();
    const run = (file: string, args: string[], cwd: string, maxOutputBytes: number) =>
      this.runner.run(job.dir, file, args, { cwd, env, signal: job.signal, maxOutputBytes });
    await this.runner.prepare(job.dir);
    // Group-writable whatever the umask: in the sandbox the tools run as the job user, which
    // shares only the group of this job directory.
    for (const sub of ['sketch', 'user', 'cache', 'out', 'build', 'downloads']) {
      await mkdir(d(sub));
      await chmod(d(sub), 0o770);
    }
    // Every file under sketch/ at its relative path: folders created here (no symlink exists in a
    // fresh private job directory), files created exclusively (`wx`: never through an existing
    // entry), and each resolved path checked to stay inside sketch/.
    for (const f of job.files) {
      const target = join(d('sketch'), ...f.name.split('/'));
      if (!target.startsWith(d('sketch') + '/')) return fail(`${f.name}: outside the sketch.`);
      for (let k = 1; k < f.name.split('/').length; k++) {
        const dir = join(d('sketch'), ...f.name.split('/').slice(0, k));
        await mkdir(dir, { recursive: true });
        await chmod(dir, 0o770);
      }
      await writeFile(target, f.text, { flag: 'wx' });
      await chmod(target, 0o660);
    }
    // Sprint 26: the pinned managed libraries, verified against the registry's tree checksum, in
    // the job's own sketchbook (user/libraries/<name>): the only libraries besides the core's, and
    // read-only to the tools (the argv and configuration, so the core seed, do not change).
    if (managed.length) {
      await mkdir(join(d('user'), 'libraries'));
      await chmod(join(d('user'), 'libraries'), 0o750);
      for (const lib of managed) {
        const root = join(d('user'), 'libraries', lib.name);
        for (const f of libraryFiles(lib)) {
          const target = join(root, ...f.path.split('/'));
          if (!target.startsWith(root + '/')) return this.internal('library path', f.path);
          const parts = f.path.split('/');
          for (let k = 0; k < parts.length; k++) {
            const dir = join(root, ...parts.slice(0, k));
            await mkdir(dir, { recursive: true });
            await chmod(dir, 0o750);
          }
          await writeFile(target, f.bytes, { flag: 'wx' });
          await chmod(target, 0o640);
        }
      }
    }
    const { config, env, argv } = this.compileSetup(J, t);
    // Pinned read-only core; an empty user directory (no sketchbook libraries); per-job cache.
    await writeFile(d('cli.yaml'), config);
    await chmod(d('cli.yaml'), 0o660);
    // The core seed for exactly this configuration, when one exists (else a cold build).
    const seeds = this.opts.coreSeeds;
    const seedKey = coreSeedKey({ profileHash: this.profileHash, argv, config, env });
    let coreSeed: 'seeded' | 'cold' = 'cold';
    if (seeds)
      try {
        if (await applyCoreSeed(seeds, seedKey, d('build'))) coreSeed = 'seeded';
      } catch {
        await removeCoreSeed(d('build'));
      }
    const compile = await run(t.cli, argv, v('sketch'), TOOL_OUTPUT_CAP);
    if (compile.aborted) return this.internal('aborted', compile.stderr);

    let result: {
      success?: boolean;
      compiler_out?: string;
      compiler_err?: string;
      builder_result?: {
        diagnostics?: {
          severity?: string;
          message?: string;
          file?: string;
          line?: number;
          column?: number;
        }[];
        used_libraries?: { name?: string }[];
      };
    };
    try {
      result = JSON.parse(compile.stdout) as typeof result;
    } catch {
      return this.internal('unreadable toolchain output', compile.stdout + compile.stderr);
    }
    const scrub = (text: string) =>
      text
        .split(v('sketch') + '/')
        .join('')
        .split(join(v('user'), 'libraries') + '/')
        .join('libraries/')
        .split(J)
        .join('/build')
        .split(t.data)
        .join('/arduino-data')
        .split(this.data)
        .join('/arduino-data')
        // Sprint 26: the toolchain as the tools resolved it (a linked home prints its real path).
        .split(this.dataReal)
        .join('/arduino-data');
    const log = this.bounded(scrub((result.compiler_out ?? '') + (result.compiler_err ?? '')));
    // Sprint 26: a diagnostic in a project file names that file (its path as in the request) and
    // line; one in a managed library names the library file in its message, never a server path.
    const names = new Map(job.files.map((f) => [join(v('sketch'), ...f.name.split('/')), f.name]));
    const diagnostics: Diagnostic[] = (result.builder_result?.diagnostics ?? []).map((x) => {
      const file = x.file ? names.get(x.file) : undefined;
      const severity = (x.severity ?? 'ERROR').toLowerCase();
      const where =
        !file && x.file
          ? `${scrub(x.file)}${typeof x.line === 'number' ? `:${x.line}` : ''}: `
          : '';
      return {
        severity: (['error', 'warning', 'note'].includes(severity)
          ? severity
          : 'error') as Severity,
        ...(file ? { file } : {}),
        ...(file && typeof x.line === 'number' ? { line: x.line } : {}),
        ...(file && typeof x.column === 'number' ? { column: x.column } : {}),
        message: where + scrub(firstLine(x.message ?? '')),
      };
    });
    // A curated source's successful compile leaves the seed for later jobs (best effort: a
    // failed harvest never fails the build).
    if (seeds && job.curated && result.success)
      try {
        if (await harvestCoreSeed(seeds, seedKey, d('build')))
          await pruneCoreSeeds(seeds, new Set([seedKey]));
      } catch {
        // the next curated build tries again
      }
    if (!result.success) {
      // Sprint 26: the linker's own errors (a symbol defined twice, a declared function never
      // defined), located in a project file, become diagnostics for that file and line; they
      // replace arduino-cli's location-less "ld: in function ..." entries.
      const linked: Diagnostic[] = [];
      for (const line of scrub(result.compiler_err ?? '').split('\n')) {
        const what = /: ((?:multiple definition of|undefined reference to) .*)$/.exec(line)?.[1];
        if (!what) continue;
        const message = what.split(';')[0]!.trim();
        // With debug line information: `sketch/<file>:<line>: ...`.
        const at = /(?:^|[\s/])sketch\/([^:\s]+):(\d+): /.exec(line);
        if (at && job.files.some((f) => f.name === at[1])) {
          linked.push({ severity: 'error', file: at[1]!, line: Number(at[2]), message });
          continue;
        }
        // Without it (a literal-pool relocation): the object file names the project file only;
        // no line is claimed. `sketch.ino.cpp.o` is sketch.ino, `src/a.cpp.o` is src/a.cpp.
        const obj = /\/build\/sketch\/([^:\s]+?)(?:\.cpp)?\.o:/.exec(line)?.[1];
        const file = obj && job.files.find((f) => f.name === obj)?.name;
        if (file) linked.push({ severity: 'error', file, message });
      }
      if (linked.length && !diagnostics.some((d) => d.severity === 'error' && d.file))
        diagnostics.splice(
          0,
          diagnostics.length,
          ...diagnostics.filter((d) => d.severity !== 'error'),
          ...linked,
        );
      if (diagnostics.length === 0)
        diagnostics.push({
          severity: 'error',
          message: firstLine(scrub(result.compiler_err ?? 'Build failed.')),
        });
      return { ok: false, failure: 'compile_error', diagnostics, log };
    }

    // Merge into the 4 MiB flash image (the R2 artifact form).
    const out = (suffix: string) => join(v('out'), `${p.fileName}${suffix}`);
    const merge = await run(
      t.esptool,
      [
        '--chip',
        this.opts.record.image.chip,
        'merge-bin',
        '--output',
        v('image.bin'),
        '--fill-flash-size',
        this.opts.record.image.flashSize,
        '--flash-mode',
        this.opts.record.image.flashMode,
        '--flash-freq',
        this.opts.record.image.flashFreq,
        '--flash-size',
        this.opts.record.image.flashSize,
        '0x1000',
        out('.bootloader.bin'),
        '0x8000',
        out('.partitions.bin'),
        '0xe000',
        join(t.core, 'tools', 'partitions', 'boot_app0.bin'),
        '0x10000',
        out('.bin'),
      ],
      J,
      64 * 1024,
    );
    if (merge.aborted) return this.internal('aborted', merge.stderr);
    if (merge.code !== 0) return this.internal('image merge failed', merge.stdout + merge.stderr);

    const nm = await run(
      t.nm,
      ['--defined-only', '--format=posix', out('.elf')],
      J,
      16 * 1024 * 1024,
    );
    if (nm.code !== 0) return this.internal('symbol listing failed', nm.stderr);
    const symbols = nm.stdout.split('\n').map((l) => l.split(' ')[0] ?? '');
    const libraries =
      result.builder_result?.used_libraries?.map((l) => l.name ?? '').filter(Boolean) ??
      safeList(job.dir, ['build', 'libraries']);
    // SEC: a listing the sandbox tampered with fails the build: the list decides which used
    // libraries are reported unsupported, so dropping names silently would fail open.
    if (!libraries) {
      logSandboxRejection('arduino.libraries', 'not_regular');
      return this.internal('sandbox output rejected', '');
    }

    return {
      ok: true,
      imagePath: d('image.bin'),
      features: analyzeFeatures({
        source,
        sources: job.files.map((f) => f.text),
        symbols,
        libraries,
        managed,
        ...(this.opts.runtimeCapabilities ? { capabilities: this.opts.runtimeCapabilities } : {}),
      }),
      ...sizesOf(result.compiler_out ?? ''),
      diagnostics,
      coreSeed,
      log,
    };
  }

  private bounded(text: string): { text: string; truncated: boolean } {
    const buf = Buffer.from(text, 'utf8');
    if (buf.length <= this.opts.retainedOutputBytes) return { text, truncated: false };
    return {
      text: buf.subarray(0, this.opts.retainedOutputBytes).toString('utf8'),
      truncated: true,
    };
  }

  private internal(what: string, output: string): ProviderOutput {
    return {
      ok: false,
      failure: 'internal',
      diagnostics: [{ severity: 'error', message: `Build service: ${what}.` }],
      log: this.bounded(output),
    };
  }
}

function firstLine(text: string): string {
  return text.split('\n')[0]!.trim();
}

/** Library directory names arduino-cli copies into build/libraries (spaces occur in names). */
const LIBRARY_DIR = /^[A-Za-z0-9][A-Za-z0-9._ +-]{0,127}$/;
export const LIBRARY_LIST_MAX = 256;

/**
 * The library directories of a build (`build/libraries`, written by the sandboxed compile).
 * Missing: none (as before). null: rejected - not a real directory (a symlink included), swapped
 * while listed, more than LIBRARY_LIST_MAX entries, or a name that is not a library name.
 */
export function safeList(base: string, parts: string[]): string[] | null {
  // Every component below the job directory must be a real directory (no symlinked `build`).
  let dir = base;
  let before;
  for (const part of parts) {
    dir = join(dir, part);
    try {
      before = lstatSync(dir);
    } catch {
      return [];
    }
    if (!before.isDirectory()) return null;
  }
  if (!before) return null;
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return null;
  }
  let after;
  try {
    after = lstatSync(dir);
  } catch {
    return null;
  }
  if (!after.isDirectory() || after.dev !== before.dev || after.ino !== before.ino) return null;
  if (names.length > LIBRARY_LIST_MAX || !names.every((n) => LIBRARY_DIR.test(n))) return null;
  return names;
}

export function sizesOf(out: string): Pick<ProviderOutput, 'sizes'> {
  const prog = /Sketch uses (\d+) bytes .*?Maximum is (\d+) bytes/.exec(out);
  const data = /Global variables use (\d+) bytes .*?Maximum is (\d+) bytes/.exec(out);
  if (!prog || !data) return {};
  return {
    sizes: {
      program: Number(prog[1]),
      programMax: Number(prog[2]),
      data: Number(data[1]),
      dataMax: Number(data[2]),
    },
  };
}

export async function loadProfileRecord(path: string): Promise<ArduinoProfileRecord> {
  return JSON.parse(await readFile(path, 'utf8')) as ArduinoProfileRecord;
}

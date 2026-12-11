/**
 * PLAN-UNO Phase 3 (slice 1): build provider for the Arduino Uno (ATmega328P) + Arduino/C++ with
 * the pinned ArduinoCore-avr 1.8.8 and the same arduino-cli 1.5.1 as the ESP32 profile.
 *
 * A sibling of ArduinoEsp32Provider, not a refactor of it: the ESP32 path stays byte for byte. Its
 * own toolchain home (provision.sh arduino-avr), never the ESP32 one, so the ESP32 home, core
 * seed and golden builds cannot change by construction (DEC-54 B1). One job: write the project's
 * files under `sketch/`, compile with a fixed argv (JSON output, empty user directory, per-job
 * cache, prefix maps, fixed SOURCE_DATE_EPOCH), then list the ELF symbols for the feature
 * analysis. The artifact is the Intel HEX `out/sketch.ino.hex` (no bootloader).
 *
 * A program that does not fit the Uno is refused as `size_limit`, decided only from the numbers
 * arduino-cli prints ("Sketch uses N bytes ... Maximum is M", "Global variables use ..."), never
 * from its stderr text. A failure without those numbers and without a diagnostic is `internal`.
 * Output shown to users never carries a server path or arduino-cli's external help link.
 */
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { arch } from 'node:os';
import { join, relative } from 'node:path';
import {
  canonicalJson,
  managedLibrary,
  PROGRAM_LIMITS,
  programPathIssue,
  type BuildProfile,
  type ManagedLibrary,
  UNO_RUNTIME_CAPABILITIES,
} from '@tbi-lab/domain';
import { libraryFiles, type LibraryFile } from '../libraries/tree.js';
import { safeList, sizesOf } from './arduino.js';
import { HEX_MAX_FILE_BYTES, hexIssue, HOST_PATH_PREFIXES } from './ihex.js';
import { analyzeAvrFeatures, AVR_FEATURES_ANALYZER, includedFacilities } from './avrFeatures.js';
import type { Diagnostic, Severity } from './protocol.js';
import type { ArtifactRule, BuildProvider, JobContext, ProviderOutput } from './provider.js';
import { LocalToolRunner, type ToolRunner } from './runner.js';

export interface ArduinoAvrProfileRecord {
  id: string;
  fqbn: string;
  sourceDateEpoch: number;
  toolchain: { arduinoCli: string; arduinoAvr: string; gcc: string };
  limits: { flashBytes: number; ramBytes: number };
  artifact: { format: 'ihex'; file: string };
  /** Installed-file sha256 per host architecture (paths relative to the home). */
  files: Record<string, Record<string, string>>;
  /** Directory tree hashes per host architecture (treeHash). */
  trees: Record<string, Record<string, string>>;
}

export interface ArduinoAvrProviderOptions {
  profile: BuildProfile;
  record: ArduinoAvrProfileRecord;
  /** Provisioned AVR home: `bin/arduino-cli` and `data/` (read-only for the service). */
  home: string;
  /** Raw output kept for the details view (bytes). */
  retainedOutputBytes: number;
  /** Where the tools run; local child processes by default. */
  runner?: ToolRunner;
  /**
   * The home as the tools see it (slice 2: `/opt/tbi-arduino-avr` in the build sandbox, whose
   * runner's own home is the ESP32 one). Default: the runner's home.
   */
  viewHome?: string;
}

/** Where the build sandbox shows the Uno toolchain (bin/ and data/ only, read-only). */
export const AVR_SANDBOX_HOME = '/opt/tbi-arduino-avr';

/** Diagnostics kept from one failed compile (ops N3); the full text stays in the log. */
export const MAX_DIAGNOSTICS = 100;

const TOOL_OUTPUT_CAP = 4 * 1024 * 1024;
const sha256File = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

/**
 * sha256 over the sorted lines `<sha256>  <relative path>\n` of every regular file under `root`
 * (the `sha256sum` line form; provision.sh computes the same). Anything but a directory or a
 * regular file (a symlink included) fails.
 */
export function treeHash(root: string): string {
  const lines: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      const st = lstatSync(p);
      if (st.isDirectory()) walk(p);
      else if (st.isFile()) lines.push(`${sha256File(p)}  ${relative(root, p)}\n`);
      else throw new Error(`toolchain tree entry ${relative(root, p)} is not a regular file`);
    }
  };
  walk(root);
  return createHash('sha256').update(lines.sort().join('')).digest('hex');
}

/**
 * The libraries ArduinoCore-avr 1.8.8 itself ships (hardware/avr/1.8.8/libraries). Only these may
 * be linked from the platform; each still names its facility in the feature report.
 */
const CORE_LIBRARIES: ReadonlySet<string> = new Set([
  'EEPROM',
  'HID',
  'SPI',
  'SoftwareSerial',
  'Wire',
]);

/** arduino-cli's help links (an external site) never reach a user or the retained log. */
const EXTERNAL_LINK = /\s*;?\s*see https?:\/\/\S+(?: for tips[^.\n]*\.?)?/g;

export class ArduinoAvrProvider implements BuildProvider {
  readonly profile: BuildProfile;
  readonly profileHash: string;
  /** ops L2: recorded in each build record; a download needs the current one. */
  readonly avrAnalyzer = AVR_FEATURES_ANALYZER;
  private readonly data: string;
  private readonly dataReal: string;
  private readonly runner: ToolRunner;
  private readonly viewHome: string;
  /**
   * ops R1/R2: the HEX is published only if it is a well-formed program HEX that fits the
   * board, holds exactly the reported program bytes and carries no host path (a `__FILE__`
   * built outside the sandbox names the work root, so such a build is refused, never served).
   */
  readonly artifactRule: ArtifactRule;

  constructor(private readonly opts: ArduinoAvrProviderOptions) {
    this.runner = opts.runner ?? new LocalToolRunner(opts.home);
    this.viewHome = opts.viewHome ?? this.runner.home;
    this.profile = opts.profile;
    // The analysis rules and the in-browser runtime's capabilities are part of the cache key: a
    // change of either rebuilds (and re-analyses).
    this.profileHash = createHash('sha256')
      .update(
        canonicalJson({
          record: opts.record,
          analyzer: AVR_FEATURES_ANALYZER,
          runtime: UNO_RUNTIME_CAPABILITIES,
        }),
      )
      .digest('hex');
    this.data = join(opts.home, 'data');
    this.dataReal = existsSync(this.data) ? realpathSync(this.data) : this.data;
    const flashBytes = opts.record.limits.flashBytes;
    const homes = [opts.home, this.dataReal];
    this.artifactRule = {
      maxBytes: HEX_MAX_FILE_BYTES,
      accept: (bytes, out, hostPrefixes) => {
        const issue = hexIssue(bytes, {
          flashBytes,
          ...(out.sizes ? { programBytes: out.sizes.program } : {}),
          forbidden: [...HOST_PATH_PREFIXES, ...homes, ...hostPrefixes],
        });
        // Operator log: the reason only (never a path or the file).
        if (issue) process.stderr.write(`Uno HEX rejected: ${issue}\n`);
        return issue === null;
      },
      // s5 (ops C17): the same rule at every download (the caller logs; nothing here does).
      recheck: (bytes, hostPrefixes, programBytes) =>
        hexIssue(bytes, {
          flashBytes,
          ...(programBytes !== undefined ? { programBytes } : {}),
          forbidden: [...HOST_PATH_PREFIXES, ...homes, ...hostPrefixes],
        }) === null,
    };
  }

  private view() {
    const data = join(this.viewHome, 'data');
    const gcc = this.opts.record.toolchain.gcc;
    return {
      data,
      cli: join(this.viewHome, 'bin', 'arduino-cli'),
      nm: join(data, 'packages', 'arduino', 'tools', 'avr-gcc', gcc, 'bin', 'avr-nm'),
    };
  }

  /** arduino-cli's configuration, environment and argv in the tools' view of job `J`. */
  compileSetup(J: string) {
    const t = this.view();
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
    // avr-gcc 7.3.0 has only -fdebug-prefix-map (-ffile-prefix-map and -fmacro-prefix-map are
    // GCC 8+ and make every compile fail). The HEX carries no debug info, so these only keep the
    // ELF path-free; __FILE__ in a sketch still expands to the job path (fixed /job in the sandbox).
    const maps = [
      `-fdebug-prefix-map=${t.data}=/arduino-data`,
      `-fdebug-prefix-map=${v('sketch')}=/sketch`,
      `-fdebug-prefix-map=${J}=/build`,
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
      '--jobs',
      '2',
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

  async verifyToolchain(): Promise<void> {
    const key = arch() === 'arm64' ? 'arm64' : arch() === 'x64' ? 'x64' : arch();
    const files = this.opts.record.files[key];
    const trees = this.opts.record.trees[key] ?? {};
    if (!files) throw new Error(`no AVR toolchain pins for host architecture ${key}`);
    // A missing or unreadable entry is a mismatch too (and its error, which names the full
    // path, is not passed on).
    const got = (f: () => string) => {
      try {
        return f();
      } catch {
        return 'unreadable';
      }
    };
    for (const [rel, want] of Object.entries(files))
      if (got(() => sha256File(join(this.opts.home, rel))) !== want)
        throw new Error(`AVR toolchain file ${rel} does not match its pin`);
    for (const [rel, want] of Object.entries(trees))
      if (got(() => treeHash(join(this.opts.home, rel))) !== want)
        throw new Error(`AVR toolchain tree ${rel} does not match its pin`);
  }

  async build(job: JobContext): Promise<ProviderOutput> {
    const p = this.profile;
    const fail = (message: string): ProviderOutput => ({
      ok: false,
      failure: 'unsupported_input',
      diagnostics: [{ severity: 'error', message }],
      log: { text: '', truncated: false },
    });
    if (job.files[0]?.name !== p.fileName)
      return fail(`The first file of a build is ${p.fileName}.`);
    // S5b (ops C-S5b-2): a managed library only as its registry entry for this profile and
    // language; anything else is refused before a tool runs or a file is written.
    const managed = job.libraries ?? [];
    for (const lib of managed) {
      const entry = managedLibrary(lib.id, lib.version);
      if (
        !entry ||
        entry.tree !== lib.tree ||
        entry.name !== lib.name ||
        entry.language !== p.language ||
        !entry.profiles.includes(p.id)
      )
        return fail(`${lib.id}: not a library this board builds with.`);
    }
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

    // ops C-S5b-8: every library's vendored files, checked against the registry tree checksum,
    // before the job is prepared: a changed source fails the job with no tool run.
    const sources: { lib: ManagedLibrary; files: LibraryFile[] }[] = [];
    try {
      for (const lib of managed) sources.push({ lib, files: libraryFiles(lib) });
    } catch {
      return this.internal('library source check failed', '');
    }
    const d = (sub: string) => join(job.dir, sub);
    const J = this.runner.jobPath(job.dir);
    const v = (sub: string) => join(J, sub);
    const t = this.view();
    await this.runner.prepare(job.dir);
    for (const sub of ['sketch', 'user', 'cache', 'out', 'build', 'downloads']) {
      await mkdir(d(sub));
      await chmod(d(sub), 0o770);
    }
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
    // S5b (ops C-S5b-3): the pinned libraries in the job's own sketchbook (user/libraries/<name>),
    // read-only to the tools, as the ESP32 provider does; no new bind, argv or configuration.
    if (sources.length) {
      await mkdir(join(d('user'), 'libraries'));
      await chmod(join(d('user'), 'libraries'), 0o750);
      for (const { lib, files } of sources) {
        const root = join(d('user'), 'libraries', lib.name);
        for (const f of files) {
          const target = join(root, ...f.path.split('/'));
          if (!target.startsWith(root + '/')) return this.internal('library path', '');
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
    const { config, env, argv } = this.compileSetup(J);
    await writeFile(d('cli.yaml'), config);
    await chmod(d('cli.yaml'), 0o660);
    const run = (file: string, args: string[], maxOutputBytes: number) =>
      this.runner.run(job.dir, file, args, { cwd: J, env, signal: job.signal, maxOutputBytes });

    const compile = await run(t.cli, argv, TOOL_OUTPUT_CAP);
    if (compile.aborted) return this.internal('aborted', '');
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
        used_libraries?: { name?: string; location?: string; install_dir?: string }[];
      };
    };
    const scrub = (text: string) =>
      text
        .replace(EXTERNAL_LINK, '.')
        .split(v('sketch') + '/')
        .join('')
        // ops C-S5b-9: a managed library's file reads `libraries/<name>/...`, never the job path.
        .split(join(v('user'), 'libraries') + '/')
        .join('libraries/')
        .split(J)
        .join('/build')
        .split(t.data)
        .join('/arduino-data')
        .split(this.data)
        .join('/arduino-data')
        .split(this.dataReal)
        .join('/arduino-data')
        .split(this.viewHome)
        .join('/arduino')
        .split(this.opts.home)
        .join('/arduino');
    try {
      result = JSON.parse(compile.stdout) as typeof result;
    } catch {
      return this.internal('unreadable toolchain output', scrub(compile.stdout + compile.stderr));
    }
    const out = result.compiler_out ?? '';
    const log = this.bounded(scrub(out + (result.compiler_err ?? '')));
    const sizes = sizesOf(out).sizes;

    if (!result.success) {
      // Size refusal: only from the parsed numbers, checked against the record's board limits.
      if (sizes && (sizes.program > sizes.programMax || sizes.data > sizes.dataMax)) {
        const { flashBytes, ramBytes } = this.opts.record.limits;
        if (sizes.programMax !== flashBytes || sizes.dataMax !== ramBytes)
          return this.internal('unexpected board limits', log.text);
        const diagnostics: Diagnostic[] = [];
        if (sizes.program > sizes.programMax)
          diagnostics.push({
            severity: 'error',
            code: 'flash_too_large',
            used: sizes.program,
            max: sizes.programMax,
            message: `The program needs ${sizes.program} bytes of flash; the board has ${sizes.programMax}.`,
          });
        if (sizes.data > sizes.dataMax)
          diagnostics.push({
            severity: 'error',
            code: 'ram_too_large',
            used: sizes.data,
            max: sizes.dataMax,
            message: `The program's variables need ${sizes.data} bytes of RAM; the board has ${sizes.dataMax}.`,
          });
        return { ok: false, failure: 'size_limit', diagnostics, sizes, log };
      }
      const names = new Map(
        job.files.map((f) => [join(v('sketch'), ...f.name.split('/')), f.name]),
      );
      const diagnostics: Diagnostic[] = (result.builder_result?.diagnostics ?? [])
        .slice(0, MAX_DIAGNOSTICS)
        .map((x) => {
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
      if (diagnostics.length) {
        // Slice 3: a library the Uno profile does not have (Servo, LiquidCrystal, ...) fails to
        // compile; the refusal names it first, so the student sees why, not only the compiler.
        const refused = includedFacilities(
          job.files.map((f) => f.text),
          job.files.map((f) => f.name),
          managed,
        );
        const named: Diagnostic[] = refused.map((feature) => ({
          severity: 'error',
          code: 'feature_unsupported',
          feature,
          message: `Not supported on the Arduino Uno in the simulator yet: ${feature}.`,
        }));
        return {
          ok: false,
          failure: 'compile_error',
          diagnostics: [...named, ...diagnostics].slice(0, MAX_DIAGNOSTICS),
          log,
        };
      }
      // The linker's own errors name a symbol; anything else unexplained is ours, never guessed.
      const linked = scrub(result.compiler_err ?? '')
        .split('\n')
        .map((l) => /: ((?:multiple definition of|undefined reference to) .*)$/.exec(l)?.[1])
        .find(Boolean);
      if (linked)
        return {
          ok: false,
          failure: 'compile_error',
          diagnostics: [{ severity: 'error', message: linked.split(';')[0]!.trim() }],
          log,
        };
      return this.internal('the toolchain failed without a diagnostic', log.text);
    }
    if (!sizes) return this.internal('no program sizes reported', log.text);

    const nm = await run(
      t.nm,
      ['--defined-only', '--format=posix', join(v('out'), `${p.fileName}.elf`)],
      16 * 1024 * 1024,
    );
    if (nm.code !== 0) return this.internal('symbol listing failed', '');
    const used = result.builder_result?.used_libraries;
    // ops C-S5b-5: every library arduino-cli linked is one of the core's own, from the pinned
    // core's libraries/ folder, or a requested managed library from this job's sketchbook.
    // Anything else (a planted or misplaced library) is ours to explain, never analysed.
    if (used) {
      const coreLibs = [t.data, this.data, this.dataReal].map((root) =>
        join(
          root,
          'packages',
          'arduino',
          'hardware',
          'avr',
          this.opts.record.toolchain.arduinoAvr,
          'libraries',
        ),
      );
      for (const l of used) {
        const name = l.name ?? '';
        const ok =
          (l.location === 'platform' &&
            CORE_LIBRARIES.has(name) &&
            coreLibs.some((root) => l.install_dir === join(root, name))) ||
          (l.location === 'user' &&
            managed.some((m) => m.name === name) &&
            l.install_dir === join(v('user'), 'libraries', name));
        if (!ok) return this.internal('unexpected library in the build', '');
      }
    }
    const libraries =
      used?.map((l) => l.name ?? '').filter(Boolean) ?? safeList(job.dir, ['build', 'libraries']);
    if (!libraries) return this.internal('sandbox output rejected', '');
    // Without the JSON list (an older output shape) a managed library cannot be told from a
    // planted one by its name alone (ops C-S5b hardening): fail closed. A build without managed
    // libraries keeps the name check.
    if (!used && managed.length > 0) return this.internal('sandbox output rejected', '');
    if (
      !used &&
      !libraries.every((n) => CORE_LIBRARIES.has(n) || managed.some((m) => m.name === n))
    )
      return this.internal('unexpected library in the build', '');
    return {
      ok: true,
      imagePath: join(d('out'), this.opts.record.artifact.file),
      features: analyzeAvrFeatures({
        sources: job.files.map((f) => f.text),
        // Weak definitions (nm W/V) are the toolchain's defaults, e.g. every unused __vector_N
        // aliased to __bad_interrupt; only strong definitions are the program's own.
        symbols: nm.stdout
          .split('\n')
          .map((l) => l.split(' '))
          .filter(([, type]) => type !== undefined && !/^[WwVv]$/.test(type))
          .map(([name]) => name ?? ''),
        libraries,
        files: job.files.map((f) => f.name),
        capabilities: UNO_RUNTIME_CAPABILITIES.capabilities,
        managed,
      }),
      sizes,
      diagnostics: [],
      coreSeed: 'cold',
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

/**
 * ops R5 kill switch: the Uno build profile is OFF on every host unless this variable is exactly
 * `1`. It stays off on user-facing hosts until the LGPL question (DEC-53, class A) is answered.
 */
export const UNO_BUILD_FLAG = 'TBI_BUILD_UNO';

/** Whether the environment turns the Uno build profile on (exactly `1`; anything else: off). */
export function unoBuildEnabled(env: NodeJS.ProcessEnv): boolean {
  return env[UNO_BUILD_FLAG] === '1';
}

/**
 * The Uno profile at service start: offered only where its home is provisioned and every pin
 * matches. Absent otherwise, with one log line and no path; never an error that stops the
 * service, so the ESP32 profiles are untouched by anything here. Slice 2: with the per-job
 * sandbox, the tools run there and see the home's bin/ and data/ read-only (/opt/tbi-arduino-avr).
 */
export async function offerArduinoAvr(opts: {
  profile: BuildProfile;
  record: ArduinoAvrProfileRecord;
  home: string;
  /**
   * ops R5 kill switch: whether this host may offer the Uno profile at all (`unoBuildEnabled`).
   * Off: not offered even where the home is provisioned (one log line).
   */
  enabled: boolean;
  /** The build sandbox's runner (slice 2: the tools run in it, seeing the home read-only). */
  sandbox?: ToolRunner;
  log?: (line: string) => void;
}): Promise<ArduinoAvrProvider | null> {
  const log = opts.log ?? ((l: string) => void process.stderr.write(`${l}\n`));
  if (!existsSync(join(opts.home, 'bin', 'arduino-cli'))) return null;
  if (!opts.enabled) {
    log(`Arduino Uno profile not offered: off (${UNO_BUILD_FLAG} is not 1)`);
    return null;
  }
  try {
    // ops N1: a constructor failure (e.g. an unreadable home) is a profile not offered too.
    const provider = new ArduinoAvrProvider({
      profile: opts.profile,
      record: opts.record,
      home: opts.home,
      retainedOutputBytes: 256 * 1024,
      ...(opts.sandbox ? { runner: opts.sandbox, viewHome: AVR_SANDBOX_HOME } : {}),
    });
    await provider.verifyToolchain();
    return provider;
  } catch (e) {
    // The message names a relative path inside the home only (never the home itself).
    log(`Arduino Uno profile not offered: ${(e as Error).message}`);
    return null;
  }
}

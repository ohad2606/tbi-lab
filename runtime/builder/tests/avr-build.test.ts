/**
 * PLAN-UNO Phase 3 (slice 1): the Uno build profile without a toolchain. arduino-cli's JSON is the
 * output recorded from the real pinned toolchain (arduino-cli 1.5.1, arduino:avr 1.8.8; fixtures/avr,
 * job and toolchain paths replaced by @JOB@ / @DATA@): ok, flash over, RAM over, compile error.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { arch } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { UNO_AVR_PROFILE, managedLibrary, profileById } from '@tbi-lab/domain';
import {
  ArduinoAvrProvider,
  MAX_DIAGNOSTICS,
  offerArduinoAvr,
  treeHash,
  UNO_BUILD_FLAG,
  unoBuildEnabled,
  type ArduinoAvrProfileRecord,
} from '../arduinoAvr.js';
import type { RunResult } from '../run.js';
import type { ToolRunner, ToolRunOptions } from '../runner.js';
import record from '../profiles/uno-avr-1.8.8.json' with { type: 'json' };
import { tempDir } from './support.js';

const REC = record as ArduinoAvrProfileRecord;
const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/avr/${name}.json`, import.meta.url), 'utf8');
const PROVISION = new URL('../../provision/', import.meta.url).pathname;

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tmp = () => {
  const d = tempDir('tbi-avr-');
  dirs.push(d);
  return d;
};

/** Plays the recorded arduino-cli output; `avr-nm` lists `symbols`. */
class FakeRunner implements ToolRunner {
  calls: { file: string; args: string[]; opts: ToolRunOptions }[] = [];
  constructor(
    readonly home: string,
    private readonly cli: (job: string) => string,
    private readonly symbols: string[] = ['main T 0 0', 'setup T 0 0'],
  ) {}
  jobPath(dir: string) {
    return dir;
  }
  async prepare() {}
  async run(job: string, file: string, args: string[], opts: ToolRunOptions): Promise<RunResult> {
    this.calls.push({ file, args, opts });
    const stdout = file.endsWith('arduino-cli') ? this.cli(job) : this.symbols.join('\n');
    return { code: 0, signal: null, stdout, stderr: '', truncated: false, aborted: false };
  }
}

function setup(json: string | ((raw: string) => string), symbols?: string[]) {
  const home = tmp();
  const runner = new FakeRunner(
    home,
    (job) =>
      (typeof json === 'function' ? json : (r: string) => r)(fixture('ok'))
        .split('@JOB@')
        .join(job)
        .split('@DATA@')
        .join(join(home, 'data')),
    symbols,
  );
  if (typeof json === 'string')
    runner['cli' as 'jobPath'] = ((job: string) =>
      fixture(json).split('@JOB@').join(job).split('@DATA@').join(join(home, 'data'))) as never;
  const provider = new ArduinoAvrProvider({
    profile: UNO_AVR_PROFILE,
    record: REC,
    home,
    retainedOutputBytes: 64 * 1024,
    runner,
  });
  return { provider, runner, home };
}

async function build(provider: ArduinoAvrProvider, text = 'void setup() {}\nvoid loop() {}\n') {
  const dir = tmp();
  const job = join(dir, 'job');
  mkdirSync(job);
  const out = await provider.build({
    dir: job,
    files: [{ name: 'sketch.ino', text }],
    signal: new AbortController().signal,
  });
  return { out, job };
}

describe('Uno profile', () => {
  it('is a domain build profile for the Uno board, ESP32 profiles unchanged', () => {
    expect(profileById('uno-avr-1.8.8')).toBe(UNO_AVR_PROFILE);
    expect(UNO_AVR_PROFILE).toMatchObject({
      board: 'board.arduino_uno_r3',
      language: 'arduino-cpp',
      fileName: 'sketch.ino',
    });
    expect(REC.id).toBe(UNO_AVR_PROFILE.id);
    expect(REC.limits).toEqual({ flashBytes: 32256, ramBytes: 2048 });
    expect(profileById('esp32-arduino-3.3.12')?.board).toBe('board.esp32_devkitc_wroom32');
  });
});

describe('ArduinoAvrProvider with recorded arduino-cli output', () => {
  it('ok: the HEX artifact, sizes and a clean feature report; fixed argv, offline config', async () => {
    const { provider, runner } = setup('ok');
    const { out, job } = await build(provider);
    expect(out.ok).toBe(true);
    expect(out.imagePath).toBe(join(job, 'out', 'sketch.ino.hex'));
    expect(out.sizes).toEqual({ program: 924, programMax: 32256, data: 9, dataMax: 2048 });
    expect(out.features?.unsupported).toEqual([]);
    const [compile, nm] = runner.calls;
    expect(compile!.args).toContain('arduino:avr:uno');
    expect(compile!.args.join(' ')).toContain('--jobs 2');
    expect(compile!.opts.env).toEqual({
      PATH: '/usr/bin:/bin',
      HOME: job,
      TMPDIR: job,
      LANG: 'C.UTF-8',
      SOURCE_DATE_EPOCH: '1767225600',
    });
    expect(nm!.file.endsWith('/avr-gcc/7.3.0-atmel3.6.1-arduino7/bin/avr-nm')).toBe(true);
  });

  it('prefix maps use only options the pinned avr-gcc 7.3.0 accepts (regression: every real build was internal)', () => {
    // avr-gcc 7.3.0 rejects -ffile-prefix-map and -fmacro-prefix-map (both GCC 8+): every compile
    // then failed with "unrecognized command line option" and no diagnostic.
    const { provider, home } = setup('ok');
    const { argv } = provider.compileSetup('/job');
    expect(argv.join(' ')).not.toMatch(/-ffile-prefix-map|-fmacro-prefix-map/);
    for (const kind of ['c', 'cpp'])
      expect(argv).toContain(
        `compiler.${kind}.extra_flags=-fdebug-prefix-map=${join(home, 'data')}=/arduino-data -fdebug-prefix-map=/job/sketch=/sketch -fdebug-prefix-map=/job=/build`,
      );
  });

  it('weak default vectors are not interrupts; a strong user vector is (regression: blink was refused)', async () => {
    // avr-libc defines every unused __vector_N as a weak alias of __bad_interrupt (nm type W);
    // the core's own Timer0 overflow handler (__vector_16) is strong and not a user facility.
    const weak = Array.from({ length: 25 }, (_, i) => `__vector_${i + 1} W 000000dc`).filter(
      (l) => !l.startsWith('__vector_16 '),
    );
    const blink = ['main T 0 0', '__vector_16 T 00000226 00000094', ...weak];
    expect((await build(setup('ok', blink).provider)).out.features?.unsupported).toEqual([]);
    const isr = ['main T 0 0', '__vector_11 T 00000300 00000020', ...weak.slice(1)];
    // v4 (slice 4): Timer1 compare A is judged by its vector: a timer, still refused.
    expect((await build(setup('ok', isr).provider)).out.features?.unsupported).toEqual(['timer']);
  });

  it('unreadable toolchain output is internal, bounded and scrubbed of server paths', async () => {
    const { provider, home } = setup('ok');
    provider['opts'].retainedOutputBytes = 512;
    const runner = provider['runner'] as FakeRunner;
    runner.run = async () => ({
      code: 1,
      signal: null,
      stdout: `Error: ${join(home, 'data')}/x and ${runner.home}/y\n`,
      stderr: 'Z'.repeat(4096),
      truncated: false,
      aborted: false,
    });
    const { out, job } = await build(provider);
    expect(out.failure).toBe('internal');
    expect(out.log.truncated).toBe(true);
    expect(Buffer.byteLength(out.log.text)).toBeLessThanOrEqual(512);
    expect(out.log.text).toContain('/arduino-data/x');
    expect(JSON.stringify(out)).not.toContain(home);
    expect(JSON.stringify(out)).not.toContain(job);
  });

  it('the job configuration has no board manager URL and no network beyond a 1 s timeout', () => {
    const { provider } = setup('ok');
    const { config } = provider.compileSetup('/job');
    expect(config).not.toMatch(/additional_urls|board_manager|https?:/);
    expect(config).toContain('connection_timeout: 1s');
  });

  it('flash over: size_limit with the parsed numbers; no URL, no server path', async () => {
    const { provider, home } = setup('flash-over');
    const { out, job } = await build(provider);
    expect(out.ok).toBe(false);
    expect(out.failure).toBe('size_limit');
    expect(out.diagnostics).toEqual([
      expect.objectContaining({ code: 'flash_too_large', used: 34764, max: 32256 }),
    ]);
    const all = JSON.stringify(out);
    expect(all).not.toMatch(/arduino\.cc|https?:\/\//);
    expect(all).not.toContain(job);
    expect(all).not.toContain(home);
  });

  it('RAM over: size_limit ram_too_large 2109 of 2048', async () => {
    const { provider } = setup('ram-over');
    const { out } = await build(provider);
    expect(out.failure).toBe('size_limit');
    expect(out.diagnostics).toEqual([
      expect.objectContaining({ code: 'ram_too_large', used: 2109, max: 2048 }),
    ]);
    expect(JSON.stringify(out)).not.toMatch(/arduino\.cc|https?:\/\//);
  });

  it('a size failure without the size lines is internal (never guessed from stderr)', async () => {
    const { provider } = setup((raw) => {
      const r = JSON.parse(fixture('flash-over')) as Record<string, unknown>;
      void raw;
      delete r.compiler_out;
      return JSON.stringify(r);
    });
    const { out } = await build(provider);
    expect(out.failure).toBe('internal');
    expect(JSON.stringify(out)).not.toMatch(/arduino\.cc/);
  });

  it('limits other than the record pins are internal, not a refusal with wrong numbers', async () => {
    const { provider } = setup((raw) => {
      void raw;
      return fixture('flash-over').replace('Maximum is 32256', 'Maximum is 30720');
    });
    expect((await build(provider)).out.failure).toBe('internal');
  });

  it('compile error: line-mapped diagnostic in sketch.ino, scrubbed', async () => {
    const { provider } = setup('compile-error');
    const { out, job } = await build(provider);
    expect(out.failure).toBe('compile_error');
    expect(out.diagnostics[0]).toMatchObject({ severity: 'error', file: 'sketch.ino', line: 3 });
    expect(out.diagnostics[0]!.message).toContain("expected ';'");
    expect(JSON.stringify(out)).not.toContain(job);
  });

  it('slice 3: a compile failing on an unsupported library names it first (Servo)', async () => {
    const missing = JSON.stringify({
      success: false,
      compiler_out: '',
      compiler_err: 'Servo.h: No such file or directory',
      builder_result: {
        diagnostics: [{ severity: 'ERROR', message: 'Servo.h: No such file or directory' }],
      },
    });
    const { provider } = setup(() => missing);
    const { out } = await build(provider, '#include <Servo.h>\nvoid setup() {}\nvoid loop() {}\n');
    expect(out.failure).toBe('compile_error');
    expect(out.diagnostics[0]).toMatchObject({
      severity: 'error',
      code: 'feature_unsupported',
      feature: 'library:Servo',
    });
    expect(out.diagnostics[1]!.message).toContain('Servo.h');
  });

  it('slice 3: a plain compile error gets no feature diagnostic; the cache key covers the runtime list', async () => {
    const { provider } = setup('compile-error');
    const { out } = await build(provider);
    expect(out.diagnostics.some((d) => d.code === 'feature_unsupported')).toBe(false);
    const { createHash: h } = await import('node:crypto');
    const { canonicalJson, UNO_RUNTIME_CAPABILITIES } = await import('@tbi-lab/domain');
    const { AVR_FEATURES_ANALYZER } = await import('../avrFeatures.js');
    expect(provider.profileHash).toBe(
      h('sha256')
        .update(
          canonicalJson({
            record: REC,
            analyzer: AVR_FEATURES_ANALYZER,
            runtime: UNO_RUNTIME_CAPABILITIES,
          }),
        )
        .digest('hex'),
    );
  });

  it('ops N3: at most MAX_DIAGNOSTICS diagnostics from one failed compile', async () => {
    const many = JSON.stringify({
      success: false,
      compiler_out: '',
      compiler_err: 'errors',
      builder_result: {
        diagnostics: Array.from({ length: 500 }, (_, i) => ({
          severity: 'ERROR',
          message: `error ${i}`,
        })),
      },
    });
    const { provider } = setup(() => many);
    const { out } = await build(provider);
    expect(out.failure).toBe('compile_error');
    expect(out.diagnostics).toHaveLength(MAX_DIAGNOSTICS);
    expect(MAX_DIAGNOSTICS).toBe(100);
  });

  it('refuses a library that is not a Uno registry entry and a wrong entry file before running anything', async () => {
    const { provider, runner } = setup('ok');
    const out = await provider.build({
      dir: tmp(),
      files: [{ name: 'main.py', text: '' }],
      signal: new AbortController().signal,
    });
    expect(out.failure).toBe('unsupported_input');
    // S5b (ops C-S5b-2): the blanket refusal became a registry/profile/language check.
    const py = managedLibrary('micropython.python-lcd')!;
    const lib = await provider.build({
      dir: tmp(),
      files: [{ name: 'sketch.ino', text: '' }],
      libraries: [py],
      signal: new AbortController().signal,
    });
    expect(lib.failure).toBe('unsupported_input');
    expect(runner.calls).toEqual([]);
  });
});

describe('AVR toolchain pins', () => {
  const key = arch() === 'arm64' ? 'arm64' : 'x64';

  function fakeHome(): { home: string; rec: ArduinoAvrProfileRecord } {
    const home = tmp();
    const files: Record<string, string> = {};
    for (const rel of Object.keys(REC.files[key]!)) {
      mkdirSync(dirname(join(home, rel)), { recursive: true });
      writeFileSync(join(home, rel), `pinned ${rel}`);
      files[rel] = createHash('sha256').update(`pinned ${rel}`).digest('hex');
    }
    const trees: Record<string, string> = {};
    for (const rel of Object.keys(REC.trees[key]!)) {
      mkdirSync(join(home, rel, 'sub'), { recursive: true });
      writeFileSync(join(home, rel, 'sub', 'a.h'), 'x');
      trees[rel] = treeHash(join(home, rel));
    }
    return { home, rec: { ...REC, files: { [key]: files }, trees: { [key]: trees } } };
  }

  it('the record pins the same files for x64 and arm64, and arduino-cli 1.5.1 (the ESP32 pin)', () => {
    expect(Object.keys(REC.files.x64!).sort()).toEqual(Object.keys(REC.files.arm64!).sort());
    expect(Object.keys(REC.trees.x64!).sort()).toEqual(Object.keys(REC.trees.arm64!).sort());
    const env = readFileSync(join(PROVISION, 'versions.env'), 'utf8');
    expect(env).toMatch(new RegExp(`^ARDUINO_CLI_VERSION=${REC.toolchain.arduinoCli}$`, 'm'));
  });

  it('every provisioned archive is pinned with a sha256 on both hosts', () => {
    const env = readFileSync(join(PROVISION, 'versions.env'), 'utf8');
    const list = (name: string) =>
      /"([^"]*)"/
        .exec(env.split(`${name}=`)[1] ?? '')![1]!
        .trim()
        .split(/\s+/);
    for (const host of ['64bit', 'ARM64']) {
      const pins = [...list('ARDUINO_AVR_ARCHIVES_ANY'), ...list(`ARDUINO_AVR_ARCHIVES_${host}`)];
      expect(pins).toHaveLength(9);
      for (const p of pins) expect(p).toMatch(/^[A-Za-z0-9._-]+\.tar\.(gz|bz2)=[0-9a-f]{64}$/);
      for (const tool of ['avr-1.8.8', 'avr-gcc-7.3.0', 'avrdude_8.0', 'arduinoOTA-1.3.0', 'ctags'])
        expect(
          pins.some((p) => p.startsWith(tool)),
          `${host} ${tool}`,
        ).toBe(true);
    }
  });

  it('provisioning: an unpinned, missing or altered archive fails; the exact set passes', () => {
    const script = readFileSync(join(PROVISION, 'provision.sh'), 'utf8');
    const fn = (name: string) => {
      const start = script.indexOf(`${name}() {`);
      return script.slice(start, script.indexOf('\n}\n', start) + 3);
    };
    expect(fn('cmd_arduino_avr')).not.toMatch(/additional_urls/);
    const dir = tmp();
    const sha = (t: string) => createHash('sha256').update(t).digest('hex');
    const check = (pins: string) =>
      spawnSync(
        'bash',
        [
          '-c',
          `die() { echo "$*" >&2; exit 1; }; sha256() { sha256sum "$1" | cut -d' ' -f1; }\n${fn('avr_check_archives')}\navr_check_archives "$1" "$2"`,
          'x',
          pins,
          dir,
        ],
        { encoding: 'utf8' },
      );
    writeFileSync(join(dir, 'a.tar.gz'), 'A');
    writeFileSync(join(dir, 'b.tar.bz2'), 'B');
    const good = `a.tar.gz=${sha('A')}\nb.tar.bz2=${sha('B')}`;
    expect(check(good).status).toBe(0);
    const unpinned = check(`a.tar.gz=${sha('A')}`);
    expect(unpinned.status).toBe(1);
    expect(unpinned.stderr).toContain('b.tar.bz2 has no sha256 pin');
    expect(check(`a.tar.gz=${sha('A')}\nb.tar.bz2=${sha('X')}`).stderr).toContain(
      'b.tar.bz2 does not match its pin',
    );
    expect(check(`${good}\nc.tar.gz=${sha('C')}`).stderr).toContain('c.tar.gz was not downloaded');
  });

  it('verifyToolchain passes on matching files and trees, fails on any change', async () => {
    const { home, rec } = fakeHome();
    const p = () =>
      new ArduinoAvrProvider({
        profile: UNO_AVR_PROFILE,
        record: rec,
        home,
        retainedOutputBytes: 1,
      });
    await expect(p().verifyToolchain()).resolves.toBeUndefined();
    const tree = Object.keys(rec.trees[key]!)[0]!;
    writeFileSync(join(home, tree, 'sub', 'b.h'), 'planted');
    await expect(p().verifyToolchain()).rejects.toThrow(/tree .* does not match/);
    rmSync(join(home, tree, 'sub', 'b.h'));
    const file = Object.keys(rec.files[key]!)[0]!;
    writeFileSync(join(home, file), 'other');
    await expect(p().verifyToolchain()).rejects.toThrow(`AVR toolchain file ${file} does not`);
  });

  it('start: a mismatching home is not offered (one line, no path); no home: silently absent', async () => {
    const { home, rec } = fakeHome();
    const lines: string[] = [];
    const offer = (h: string, sandbox?: ToolRunner, r = rec) =>
      offerArduinoAvr({
        profile: UNO_AVR_PROFILE,
        record: r,
        home: h,
        enabled: true,
        ...(sandbox ? { sandbox } : {}),
        log: (l) => lines.push(l),
      });
    expect(await offer(home)).toBeInstanceOf(ArduinoAvrProvider);
    // Slice 2: offered with the sandbox too; the tools are named in the sandbox's view.
    const sandbox = new FakeRunner('/opt/tbi-arduino', () => '');
    const inBox = await offer(home, sandbox);
    expect(inBox).toBeInstanceOf(ArduinoAvrProvider);
    const { argv, config } = inBox!.compileSetup('/job');
    expect(config).toContain('  data: /opt/tbi-arduino-avr/data\n');
    expect(argv).not.toContain(home);
    // ops N1: a constructor that throws is a profile not offered, never a stopped service.
    const broken = {
      ...rec,
      get limits(): never {
        throw new Error('broken record');
      },
    };
    expect(await offer(home, undefined, broken)).toBeNull();
    expect(lines.pop()).toBe('Arduino Uno profile not offered: broken record');
    writeFileSync(join(home, 'bin', 'arduino-cli'), 'tampered');
    expect(await offer(home)).toBeNull();
    expect(await offer(join(home, 'missing'))).toBeNull();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toBe(
      'Arduino Uno profile not offered: AVR toolchain file bin/arduino-cli does not match its pin',
    );
    for (const l of lines) expect(l).not.toContain(home);
    // An unreadable pinned file is a mismatch too, reported without its full path.
    rmSync(join(home, Object.keys(rec.files[key]!)[1]!));
    writeFileSync(join(home, 'bin', 'arduino-cli'), 'pinned bin/arduino-cli');
    expect(await offer(home)).toBeNull();
    expect(lines.at(-1)).not.toContain(home);
  });

  it('ops R5: the kill switch keeps a valid home unoffered unless TBI_BUILD_UNO is exactly 1', async () => {
    const { home, rec } = fakeHome();
    expect(UNO_BUILD_FLAG).toBe('TBI_BUILD_UNO');
    expect(unoBuildEnabled({})).toBe(false);
    for (const v of ['', '0', 'true', 'yes', ' 1', '1 '])
      expect(unoBuildEnabled({ TBI_BUILD_UNO: v }), JSON.stringify(v)).toBe(false);
    expect(unoBuildEnabled({ TBI_BUILD_UNO: '1' })).toBe(true);
    const lines: string[] = [];
    const off = await offerArduinoAvr({
      profile: UNO_AVR_PROFILE,
      record: rec,
      home,
      enabled: false,
      log: (l) => lines.push(l),
    });
    expect(off).toBeNull();
    expect(lines).toEqual(['Arduino Uno profile not offered: off (TBI_BUILD_UNO is not 1)']);
    // The deployed units never turn it on (an operator does, per host, after DEC-53).
    for (const unit of ['tbi-build.service.in', 'tbi-build-job@.service.in'])
      expect(
        readFileSync(new URL(`../../../deploy/dev-lab/s8/${unit}`, import.meta.url), 'utf8'),
      ).not.toContain('TBI_BUILD_UNO');
  });

  it('the shell tree hash in provision.sh equals treeHash', () => {
    const root = tmp();
    mkdirSync(join(root, 'a', 'b'), { recursive: true });
    writeFileSync(join(root, 'a', 'x.h'), 'x');
    writeFileSync(join(root, 'a', 'b', 'y.c'), 'y');
    const script = readFileSync(join(PROVISION, 'provision.sh'), 'utf8');
    const py = /<<'PY'[^\n]*\n([\s\S]*?)\nPY\n/.exec(
      script.slice(script.indexOf('avr_check_files()')),
    )![1]!;
    const tree = /def tree\(root\):[\s\S]*?hexdigest\(\)\n/.exec(py)![0];
    const out = execFileSync(
      'python3',
      [
        '-I',
        '-c',
        `import hashlib, os, stat, sys\ndef sha(p):\n    return hashlib.sha256(open(p, 'rb').read()).hexdigest()\nhome = sys.argv[1]\n${tree}print(tree(sys.argv[1]))`,
        root,
      ],
      { encoding: 'utf8' },
    ).trim();
    expect(out).toBe(treeHash(root));
  });
});

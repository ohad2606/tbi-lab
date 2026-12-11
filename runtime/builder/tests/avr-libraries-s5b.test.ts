/**
 * PLAN-UNO Phase 6 S5b (EX-10): managed libraries on the Uno build profile, without a toolchain
 * (ops PRE-BUILD C-S5b-1..15; the real toolchain + avr8js run is
 * runtime/tests/s5b-uno-lcd.runtime.test.ts). arduino-cli's `used_libraries` entries below have
 * the shape the pinned arduino-cli 1.5.1 printed for the EX-10 sketch (fields trimmed).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canonicalJson,
  ESP32_ARDUINO_PROFILE,
  managedLibrary,
  UNO_AVR_PROFILE,
  UNO_RUNTIME_CAPABILITIES,
  type ManagedLibrary,
} from '@tbi-lab/domain';
import sources from '../../libraries/sources.json' with { type: 'json' };
import * as tree from '../../libraries/tree.js';
import { ArduinoAvrProvider, type ArduinoAvrProfileRecord } from '../arduinoAvr.js';
import { analyzeAvrFeatures, AVR_FEATURES_ANALYZER, includedFacilities } from '../avrFeatures.js';
import { requestKey } from '../libraries.js';
import { RequestError, validateBuildRequest } from '../protocol.js';
import type { RunResult } from '../run.js';
import type { ToolRunner, ToolRunOptions } from '../runner.js';
import { BuildService, DEFAULT_LIMITS } from '../service.js';
import { ArtifactStore } from '../store.js';
import { TOOLCHAINS } from '../toolAllow.js';
import { openAccessPolicy } from '../../policy/testing.js';
import { principalFor, TEST_TICKET_KEY } from '../../identity/test-gate.js';
import { Grants } from '../grants.js';
import record from '../profiles/uno-avr-1.8.8.json' with { type: 'json' };
import { FakeProvider, tempDir } from './support.js';

vi.mock('../../libraries/tree.js', async (orig) => {
  const real = await orig<typeof import('../../libraries/tree.js')>();
  return { ...real, libraryFiles: vi.fn(real.libraryFiles) };
});

const REC = record as ArduinoAvrProfileRecord;
const LCD = managedLibrary('arduino.liquidcrystal-pcf8574', '2.2.0')!;
const PY = managedLibrary('micropython.python-lcd')!;
const EX10 =
  '#include <Wire.h>\n#include <LiquidCrystal_PCF8574.h>\nLiquidCrystal_PCF8574 lcd(0x27);\n' +
  'void setup() { lcd.begin(16, 2); lcd.print("Hi"); }\nvoid loop() {}\n';
const WIRE_DIR = (data: string) => join(data, 'packages/arduino/hardware/avr/1.8.8/libraries/Wire');

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  vi.mocked(tree.libraryFiles).mockClear();
});
const tmp = () => {
  const d = tempDir('tbi-avr-s5b-');
  dirs.push(d);
  return d;
};

type Used = { name: string; location: string; install_dir: string };

/** arduino-cli as recorded: success with the sizes; `used` gives used_libraries for job `J`. */
class FakeRunner implements ToolRunner {
  calls: { file: string; args: string[]; opts: ToolRunOptions }[] = [];
  constructor(
    readonly home: string,
    public answer: (J: string) => object,
  ) {}
  jobPath(dir: string) {
    return dir;
  }
  async prepare() {}
  async run(job: string, file: string, args: string[], opts: ToolRunOptions): Promise<RunResult> {
    this.calls.push({ file, args, opts });
    const stdout = file.endsWith('arduino-cli')
      ? JSON.stringify(this.answer(job))
      : 'main T 0 0\nsetup T 0 0\ntwi_writeTo T 0 0';
    return { code: 0, signal: null, stdout, stderr: '', truncated: false, aborted: false };
  }
}

const OK_OUT =
  'Sketch uses 3332 bytes (10%) of program storage space. Maximum is 32256 bytes.\n' +
  'Global variables use 275 bytes (13%) of dynamic memory, leaving 1773 bytes for local variables. Maximum is 2048 bytes.\n';

function setup(used: (J: string, data: string) => Used[] | undefined, extra: object = {}) {
  const home = tmp();
  const data = join(home, 'data');
  const runner = new FakeRunner(home, (J) => {
    const u = used(J, data);
    return {
      success: true,
      compiler_out: OK_OUT,
      compiler_err: '',
      builder_result: u ? { used_libraries: u } : {},
      ...extra,
    };
  });
  const provider = new ArduinoAvrProvider({
    profile: UNO_AVR_PROFILE,
    record: REC,
    home,
    retainedOutputBytes: 64 * 1024,
    runner,
  });
  return { provider, runner, home, data };
}

const expected = (J: string, data: string): Used[] => [
  { name: 'Wire', location: 'platform', install_dir: WIRE_DIR(data) },
  {
    name: 'LiquidCrystal_PCF8574',
    location: 'user',
    install_dir: join(J, 'user', 'libraries', 'LiquidCrystal_PCF8574'),
  },
];

async function build(
  provider: ArduinoAvrProvider,
  libraries: readonly ManagedLibrary[] = [LCD],
  text = EX10,
) {
  const job = join(tmp(), 'job');
  mkdirSync(job);
  const out = await provider.build({
    dir: job,
    files: [{ name: 'sketch.ino', text }],
    libraries,
    signal: new AbortController().signal,
  });
  return { out, job };
}

describe('S5b: the Uno provider builds with a registry library (C-S5b-2/3)', () => {
  it('copies the verified files into user/libraries/<name> (0750/0640); argv and cli.yaml unchanged', async () => {
    const { provider, runner } = setup(expected);
    const { out, job } = await build(provider);
    expect(out.ok, JSON.stringify(out.diagnostics)).toBe(true);
    const root = join(job, 'user', 'libraries', 'LiquidCrystal_PCF8574');
    const packed = (sources as { id: string; files: { path: string; base64: string }[] }[]).find(
      (s) => s.id === LCD.id,
    )!;
    const listed: string[] = [];
    const walk = (d: string, rel: string) => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        const st = statSync(p);
        if (st.isDirectory()) {
          expect(st.mode & 0o777, p).toBe(0o750);
          walk(p, `${rel}${n}/`);
        } else {
          expect(st.mode & 0o777, p).toBe(0o640);
          listed.push(`${rel}${n}`);
        }
      }
    };
    walk(root, '');
    expect(statSync(root).mode & 0o777).toBe(0o750);
    expect(listed.sort()).toEqual(packed.files.map((f) => f.path).sort());
    for (const f of packed.files)
      expect(readFileSync(join(root, f.path)).equals(Buffer.from(f.base64, 'base64'))).toBe(true);
    // The same argv, environment and configuration as a build without libraries.
    const plain = setup(() => [
      { name: 'Wire', location: 'platform', install_dir: WIRE_DIR(plain.data) },
    ]);
    const other = await build(
      plain.provider,
      [],
      '#include <Wire.h>\nvoid setup(){}\nvoid loop(){}\n',
    );
    expect(other.out.ok).toBe(true);
    const norm = (c: { args: string[]; opts: ToolRunOptions }, j: string, h: string) =>
      JSON.stringify([c.args, c.opts.env]).split(j).join('J').split(h).join('H');
    expect(norm(runner.calls[0]!, job, runner.home)).toBe(
      norm(plain.runner.calls[0]!, other.job, plain.runner.home),
    );
    expect(
      readFileSync(join(job, 'cli.yaml'), 'utf8').split(job).join('J').split(runner.home).join('H'),
    ).toBe(
      readFileSync(join(other.job, 'cli.yaml'), 'utf8')
        .split(other.job)
        .join('J')
        .split(plain.runner.home)
        .join('H'),
    );
  });

  it.each([
    ['a library of another language', PY],
    ['a registry entry with another tree', { ...LCD, tree: '0'.repeat(64) }],
    ['a registry entry with another name', { ...LCD, name: 'Evil' }],
    [
      'a library not for the Uno profile',
      { ...LCD, profiles: ['esp32-arduino-3.3.12'], id: 'arduino.x' },
    ],
    ['an unknown version', { ...LCD, version: '9.9.9' }],
  ] as [string, ManagedLibrary][])(
    '%s: unsupported_input, no tool run, nothing read',
    async (_n, lib) => {
      const { provider, runner } = setup(expected);
      const { out } = await build(provider, [lib]);
      expect(out.failure).toBe('unsupported_input');
      expect(runner.calls).toEqual([]);
      expect(tree.libraryFiles).not.toHaveBeenCalled();
    },
  );

  it('C-S5b-8: a changed vendored byte fails the job without any tool run (and service start)', async () => {
    const packed = (sources as { id: string; files: { base64: string }[] }[]).find(
      (s) => s.id === LCD.id,
    )!;
    const before = packed.files[0]!.base64;
    const bytes = Buffer.from(before, 'base64');
    bytes[0] = bytes[0]! ^ 1;
    packed.files[0]!.base64 = bytes.toString('base64');
    try {
      expect(() => tree.verifyRegistry()).toThrow(/not the registry/);
      const { provider, runner } = setup(expected);
      const { out } = await build(provider);
      expect(out.failure).toBe('internal');
      expect(out.diagnostics[0]!.message).toBe('Build service: library source check failed.');
      expect(runner.calls).toEqual([]);
    } finally {
      packed.files[0]!.base64 = before;
    }
  });
});

describe('S5b: what arduino-cli linked (C-S5b-5)', () => {
  it('Wire from the pinned core + the requested library from the job: ok', async () => {
    expect((await build(setup(expected).provider)).out.ok).toBe(true);
  });

  it.each([
    [
      'a planted extra user library',
      (J: string, d: string) => [
        ...expected(J, d),
        { name: 'Evil', location: 'user', install_dir: join(J, 'user', 'libraries', 'Evil') },
      ],
    ],
    [
      'the managed library from elsewhere',
      (J: string, d: string) => [
        expected(J, d)[0]!,
        {
          name: 'LiquidCrystal_PCF8574',
          location: 'user',
          install_dir: '/tmp/LiquidCrystal_PCF8574',
        },
      ],
    ],
    [
      'the managed library as a platform library',
      (J: string, d: string) => [
        expected(J, d)[0]!,
        { ...expected(J, d)[1]!, location: 'platform' },
      ],
    ],
    [
      'Wire from outside the pinned core',
      (J: string, d: string) => [
        { name: 'Wire', location: 'platform', install_dir: join(d, 'other', 'Wire') },
        expected(J, d)[1]!,
      ],
    ],
    [
      'Wire from the sketchbook',
      (J: string, d: string) => [
        { name: 'Wire', location: 'user', install_dir: join(J, 'user', 'libraries', 'Wire') },
        expected(J, d)[1]!,
      ],
    ],
    [
      'an unknown platform library',
      (J: string, d: string) => [
        ...expected(J, d),
        {
          name: 'Servo',
          location: 'platform',
          install_dir: join(d, 'packages/arduino/hardware/avr/1.8.8/libraries/Servo'),
        },
      ],
    ],
  ] as [string, (J: string, d: string) => Used[]][])(
    '%s: internal, never analysed',
    async (_n, used) => {
      const { out, job } = await build(setup(used).provider);
      expect(out.failure).toBe('internal');
      expect(out.diagnostics[0]!.message).toBe('Build service: unexpected library in the build.');
      expect(JSON.stringify(out)).not.toContain(job);
    },
  );

  it('no used_libraries list and a managed library requested: internal (fail closed)', async () => {
    const { out } = await build(setup(() => undefined).provider);
    expect(out.failure).toBe('internal');
    expect(out.diagnostics[0]!.message).toBe('Build service: sandbox output rejected.');
  });

  it('no used_libraries list, no managed library: the name check is unchanged', async () => {
    const mk = (names: string[]) => {
      const s = setup(() => undefined);
      const answer = s.runner.answer;
      s.runner.answer = (J) => {
        mkdirSync(join(J, 'build', 'libraries'), { recursive: true });
        for (const n of names) mkdirSync(join(J, 'build', 'libraries', n));
        return answer(J);
      };
      return s.provider;
    };
    const sketch = '#include <Wire.h>\nvoid setup(){}\nvoid loop(){}\n';
    const ok = await build(mk(['Wire']), [], sketch);
    expect(ok.out.ok, JSON.stringify(ok.out.diagnostics)).toBe(true);
    const bad = await build(mk(['Wire', 'Servo']), [], sketch);
    expect(bad.out.failure).toBe('internal');
    expect(bad.out.diagnostics[0]!.message).toBe('Build service: unexpected library in the build.');
  });

  it('a managed library linked although the request did not pin it: internal', async () => {
    const { out } = await build(setup(expected).provider, []);
    expect(out.failure).toBe('internal');
  });
});

describe('S5b: analyser v10 (C-S5b-6)', () => {
  it('the requested library names no facility of its own; Wire is the i2c capability (v3)', async () => {
    const { out } = await build(setup(expected).provider);
    expect(out.features?.unsupported).toEqual([]);
    expect(out.features?.requires).toEqual(['i2c']);
    expect(AVR_FEATURES_ANALYZER).toBe(10);
    expect(UNO_RUNTIME_CAPABILITIES.capabilities).toContain('i2c');
  });

  it('not requested: its header and its linked name are an unknown library, as before', () => {
    const base = { sources: [EX10], symbols: [], files: ['sketch.ino'] };
    const without = analyzeAvrFeatures({ ...base, libraries: ['Wire', 'LiquidCrystal_PCF8574'] });
    expect(without.unsupported).toEqual(['i2c', 'library:LiquidCrystal_PCF8574']);
    const withLib = analyzeAvrFeatures({
      ...base,
      libraries: ['Wire', 'LiquidCrystal_PCF8574'],
      managed: [LCD],
    });
    expect(withLib.unsupported).toEqual(['i2c']);
    // Only its own header is excused: another unknown header is still named.
    expect(includedFacilities([`${EX10}#include <Servo.h>\n`], [], [LCD])).toEqual([
      'i2c',
      'library:Servo',
    ]);
    // A program that includes only the LCD header still uses Wire through it (linked list).
    expect(
      analyzeAvrFeatures({
        ...base,
        sources: ['#include <LiquidCrystal_PCF8574.h>\n'],
        libraries: ['Wire', 'LiquidCrystal_PCF8574'],
        managed: [LCD],
      }).unsupported,
    ).toEqual(['i2c']);
  });

  it('failure path: a compile error does not name the requested library as unsupported', async () => {
    const { provider } = setup(() => undefined, {
      success: false,
      compiler_out: '',
      builder_result: {
        diagnostics: [{ severity: 'ERROR', message: "expected ';'", file: 'X', line: 1 }],
      },
    });
    const { out } = await build(provider, [LCD], `${EX10}int x\n`);
    expect(out.failure).toBe('compile_error');
    expect(
      out.diagnostics.filter((d) => d.code === 'feature_unsupported').map((d) => d.feature),
    ).toEqual(['i2c']);
  });
});

describe('S5b: a diagnostic inside a managed library (C-S5b-9)', () => {
  it('names libraries/<name>/<file>, never the job path', async () => {
    let jobRoot = '';
    const { provider } = setup(() => undefined, {});
    (provider['runner'] as FakeRunner).answer = (J: string) => {
      jobRoot = J;
      const file = join(
        J,
        'user',
        'libraries',
        'LiquidCrystal_PCF8574',
        'src',
        'LiquidCrystal_PCF8574.cpp',
      );
      return {
        success: false,
        compiler_out: '',
        compiler_err: `${file}:12:3: error: boom\n`,
        builder_result: { diagnostics: [{ severity: 'ERROR', message: 'boom', file, line: 12 }] },
      };
    };
    const { out } = await build(provider);
    expect(out.failure).toBe('compile_error');
    const d = out.diagnostics.find((x) => x.code !== 'feature_unsupported')!;
    expect(d.message).toBe(
      'libraries/LiquidCrystal_PCF8574/src/LiquidCrystal_PCF8574.cpp:12: boom',
    );
    expect(out.log.text).toContain(
      'libraries/LiquidCrystal_PCF8574/src/LiquidCrystal_PCF8574.cpp:12:3',
    );
    expect(JSON.stringify(out)).not.toContain(jobRoot);
  });
});

describe('S5b: profile, cache keys and the service (C-S5b-4/8/10/11/13)', () => {
  it('C-S5b-4: the Wire tree is pinned for both hosts (same archive, ARDUINO_AVR_ARCHIVES_ANY)', () => {
    const rel = 'data/packages/arduino/hardware/avr/1.8.8/libraries/Wire';
    expect(REC.trees.x64![rel]).toBe(
      '9e3c788101f5d5fc12ed43c3bc53a43c47907c7ebff3eb7b4aa22ab3a04f5c53',
    );
    expect(REC.trees.arm64![rel]).toBe(REC.trees.x64![rel]);
  });

  it('C-S5b-8: the profile hash of a pre-S5b build (no Wire pin, analyser 9) is not the current one', () => {
    const now = new ArduinoAvrProvider({
      profile: UNO_AVR_PROFILE,
      record: REC,
      home: '/nonexistent/avr-home',
      retainedOutputBytes: 1,
    }).profileHash;
    const old = structuredClone(REC);
    for (const k of ['x64', 'arm64'])
      delete old.trees[k]!['data/packages/arduino/hardware/avr/1.8.8/libraries/Wire'];
    const hash = (rec: unknown, analyzer: number) =>
      createHash('sha256')
        .update(canonicalJson({ record: rec, analyzer, runtime: UNO_RUNTIME_CAPABILITIES }))
        .digest('hex');
    expect(now).toBe(hash(REC, 10));
    expect(now).not.toBe(hash(old, 9));
    expect(now).not.toBe(hash(old, 10));
    expect(now).not.toBe(hash(REC, 9));
  });

  it('C-S5b-8: the Uno key differs with the library; ESP32 keys are unchanged', () => {
    const files = [{ name: 'sketch.ino', text: EX10 }];
    const uno = { protocol: 'tbi-lab.build/1' as const, profile: UNO_AVR_PROFILE.id, files };
    const lib = [{ id: LCD.id, version: LCD.version }];
    expect(requestKey({ ...uno, libraries: lib })).not.toBe(requestKey(uno));
    const esp = { ...uno, profile: ESP32_ARDUINO_PROFILE.id };
    // Values of co/main d74c27d (before S5b).
    expect(requestKey(esp)).toBe(ESP32_KEYS.plain);
    expect(requestKey({ ...esp, libraries: lib })).toBe(ESP32_KEYS.withLcd);
  });

  it('C-S5b-10: limits unchanged (at most 8 libraries, per-file and project limits)', () => {
    const body = (n: number) => ({
      protocol: 'tbi-lab.build/1',
      profile: UNO_AVR_PROFILE.id,
      files: [{ name: 'sketch.ino', text: '' }],
      libraries: Array.from({ length: n }, (_, i) => ({ id: `a.l${i}`, version: '1' })),
    });
    expect(() => validateBuildRequest(body(9))).toThrow(RequestError);
    expect(() => validateBuildRequest(body(8))).not.toThrow();
    expect(UNO_AVR_PROFILE.maxSourceBytes).toBe(64 * 1024);
    expect(REC.limits).toEqual({ flashBytes: 32256, ramBytes: 2048 });
  });

  it('C-S5b-11: the sandbox may still run only arduino-cli and avr-nm from the Uno home', () => {
    expect([...TOOLCHAINS.get('/opt/tbi-arduino-avr/')!].sort()).toEqual(['arduino-cli', 'avr-nm']);
  });

  it('C-S5b-13: Uno off (no provider) is unknown_profile before any library file is read', () => {
    const store = new ArtifactStore({ dir: tmp(), capBytes: 1 << 20, graceMs: 0 });
    const access = {
      grants: new Grants(join(tmp(), 'g.db')),
      ticketKey: TEST_TICKET_KEY,
      systemKeys: new Set<string>(),
      ...openAccessPolicy(),
    };
    const service = new BuildService([new FakeProvider()], store, tmp(), DEFAULT_LIMITS, access);
    let err: unknown;
    try {
      service.submit(
        {
          protocol: 'tbi-lab.build/1',
          profile: UNO_AVR_PROFILE.id,
          files: [{ name: 'sketch.ino', text: EX10 }],
          libraries: [{ id: LCD.id, version: LCD.version }],
        },
        principalFor('user-a'),
      );
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(RequestError);
    expect((err as RequestError).message).toBe('unknown_profile');
    expect(tree.libraryFiles).not.toHaveBeenCalled();
  });
});

describe('S5b: no HEX in the repository (C-S5b-12, DEC-64)', () => {
  const repo = new URL('../../../', import.meta.url).pathname;
  const tracked = execFileSync('git', ['-C', repo, 'ls-files', '-z'], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean);

  it('no tracked .hex/.ihex outside the stream A runtime fixtures (packages/mcu/tests/fixtures)', () => {
    const hex = tracked.filter((f) => /\.(hex|ihex|eep)$/i.test(f));
    expect(hex.filter((f) => !f.startsWith('packages/mcu/tests/fixtures/'))).toEqual([]);
  });

  it('no Intel HEX record blob in runtime/ or packages/domain/', () => {
    const record = /^:[0-9A-Fa-f]{10,}$/m;
    const hits = tracked
      .filter((f) => /^(runtime|packages\/domain)\//.test(f))
      .filter((f) => {
        try {
          return record.test(readFileSync(join(repo, f), 'latin1'));
        } catch {
          return false;
        }
      });
    expect(hits).toEqual([]);
  });
});

const ESP32_KEYS = {
  plain: 'aca3232b3bd16a7ef9b076b11479a278a2f937c3670434dbe7dca3ecb23022bf',
  withLcd: '8d82d2261d26674b58572cd88911ce4ede164bf789b495ba66f680ba26a92365',
};

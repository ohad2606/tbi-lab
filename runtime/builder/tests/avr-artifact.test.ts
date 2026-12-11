/**
 * PLAN-UNO Phase 3 slice 2 (ops C7/R1–R4): the Uno HEX validator, the sandbox tool allow-list,
 * the profile-specific artifact rule at publish, and that a Uno artifact never reaches QEMU.
 */
import { createHash } from 'node:crypto';
import { readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  canonicalJson,
  ESP32_ARDUINO_PROFILE,
  ESP32_MICROPYTHON_PROFILE,
  UNO_AVR_PROFILE,
  UNO_RUNTIME_CAPABILITIES,
  type BuildProfile,
} from '@tbi-lab/domain';
import { openAccessPolicy } from '../../policy/testing.js';
import { principalFor, TEST_TICKET_KEY } from '../../identity/test-gate.js';
import { ArduinoAvrProvider, type ArduinoAvrProfileRecord } from '../arduinoAvr.js';
import { AVR_FEATURES_ANALYZER } from '../avrFeatures.js';
import { Grants } from '../grants.js';
import { HEX_MAX_FILE_BYTES, hexIssue } from '../ihex.js';
import type { ArtifactRule, BuildProvider, JobContext, ProviderOutput } from '../provider.js';
import { artifactUse, BuildService, DEFAULT_LIMITS, isMergedImage } from '../service.js';
import { ArtifactStore } from '../store.js';
import { isPinnedTool, TOOLCHAINS } from '../toolAllow.js';
import record from '../profiles/uno-avr-1.8.8.json' with { type: 'json' };
import { FakeProvider, fakeImage, sketch, tempDir } from './support.js';

const cleanup: string[] = [];
afterEach(() => {
  for (const d of cleanup.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tmp = (p: string) => {
  const d = tempDir(p);
  cleanup.push(d);
  return d;
};

/** Intel HEX of `data` at `base`, 16-byte records, with the EOF record. */
function hexOf(data: Buffer, base = 0): string {
  const lines: string[] = [];
  for (let off = 0; off < data.length; off += 16) {
    const chunk = data.subarray(off, off + 16);
    const a = base + off;
    const rec = Buffer.concat([Buffer.from([chunk.length, a >> 8, a & 0xff, 0]), chunk]);
    let sum = 0;
    for (const x of rec) sum = (sum + x) & 0xff;
    lines.push(
      `:${Buffer.concat([rec, Buffer.from([(0x100 - sum) & 0xff])])
        .toString('hex')
        .toUpperCase()}`,
    );
  }
  return `${lines.join('\n')}\n:00000001FF\n`;
}
const RULE = { flashBytes: 32256, forbidden: ['/home/', '/srv/', '/work-root'] };
const prog = (n: number, fill = 0x0c) => Buffer.alloc(n, fill);

describe('Intel HEX validator (ops R1)', () => {
  it('a well-formed program HEX that fits is accepted, with its exact program size', () => {
    const h = Buffer.from(hexOf(prog(924)));
    expect(hexIssue(h, { ...RULE, programBytes: 924 })).toBeNull();
    expect(hexIssue(Buffer.from(hexOf(prog(924)).replace(/\n/g, '\r\n')), RULE)).toBeNull();
  });

  it.each([
    ['empty', ''],
    ['bad checksum', hexOf(prog(16)).replace(/..\n:00000001FF/, '00\n:00000001FF')],
    ['extended address record (type 04)', `:020000040001F9\n${hexOf(prog(16))}`],
    [
      'start address record (type 03)',
      `${hexOf(prog(16)).slice(0, -12)}:0400000300000000F9\n:00000001FF\n`,
    ],
    ['data at the bootloader (0x7E00)', hexOf(prog(16), 0x7e00)],
    ['data crossing the flash end', hexOf(prog(32), 0x7df0)],
    ['no end of file', hexOf(prog(16)).replace(':00000001FF\n', '')],
    ['a record after end of file', `${hexOf(prog(16))}${hexOf(prog(16)).split('\n')[0]}\n`],
    ['not a record', `garbage\n${hexOf(prog(16))}`],
    ['wrong length byte', hexOf(prog(16)).replace(/^:10/, ':11')],
    ['overlapping data', `${hexOf(prog(16)).replace(':00000001FF\n', '')}${hexOf(prog(16))}`],
  ])('%s is rejected', (_why, text) => {
    expect(hexIssue(Buffer.from(text), RULE)).not.toBeNull();
  });

  it('non-ASCII bytes, more than 128 KiB, or a size other than the reported one are rejected', () => {
    expect(hexIssue(Buffer.from(`é${hexOf(prog(16))}`), RULE)).toBe('not ascii');
    expect(hexIssue(Buffer.alloc(HEX_MAX_FILE_BYTES + 1, 0x30), RULE)).toBe('size');
    expect(hexIssue(Buffer.from(hexOf(prog(924))), { ...RULE, programBytes: 925 })).toBe(
      'size mismatch',
    );
  });

  it('a host path in the program (planted like __FILE__) is rejected, also across records', () => {
    for (const path of ['/home/someone/x/sketch.ino', '/srv/x', '/work-root/job-1/sketch.ino']) {
      // Offset 10: the string spans two 16-byte records.
      const data = Buffer.concat([prog(10), Buffer.from(`${path}\0`), prog(40)]);
      expect(hexIssue(Buffer.from(hexOf(data)), RULE)).toBe('host path');
    }
    // The sandbox's own view of the job is what a sandboxed __FILE__ names: accepted.
    const ok = Buffer.concat([prog(10), Buffer.from('/job/sketch/sketch.ino\0'), prog(40)]);
    expect(hexIssue(Buffer.from(hexOf(ok)), RULE)).toBeNull();
  });
});

describe('sandbox tool allow-list (ops C7/R4)', () => {
  it('the Uno home runs arduino-cli and avr-nm only; avrdude and arduinoOTA are refused', () => {
    const avr = '/opt/tbi-arduino-avr/data/packages/arduino/tools';
    expect(isPinnedTool('/opt/tbi-arduino-avr/bin/arduino-cli')).toBe(true);
    expect(isPinnedTool(`${avr}/avr-gcc/7.3.0-atmel3.6.1-arduino7/bin/avr-nm`)).toBe(true);
    for (const refused of [
      `${avr}/avrdude/8.0.0-arduino1/bin/avrdude`,
      `${avr}/arduinoOTA/1.3.0/bin/arduinoOTA`,
      `${avr}/avr-gcc/7.3.0-atmel3.6.1-arduino7/bin/avr-gcc`,
      '/opt/tbi-arduino-avr/bin/../../tbi-arduino/bin/esptool',
      '/opt/tbi-arduino-avr//bin/arduino-cli',
      '/opt/tbi-arduino-avr-x/bin/arduino-cli',
      '/job/arduino-cli',
      '/opt/tbi-arduino/data/avr-nm',
    ])
      expect(isPinnedTool(refused), refused).toBe(false);
  });

  it('the ESP32 and MicroPython entries are unchanged', () => {
    expect([...TOOLCHAINS].map(([h, t]) => [h, [...t]])).toEqual([
      ['/opt/tbi-arduino/', ['arduino-cli', 'esptool', 'xtensa-esp32-elf-nm']],
      ['/opt/tbi-micropython/', ['tbi-mklfs', 'mpy-cross']],
      ['/opt/tbi-arduino-avr/', ['arduino-cli', 'avr-nm']],
    ]);
  });

  it('the job template binds only bin/ and data/ of the Uno home, read-only and optional', () => {
    const unit = readFileSync(
      new URL('../../../deploy/dev-lab/s8/tbi-build-job@.service.in', import.meta.url),
      'utf8',
    );
    const avr = unit.split('\n').filter((l) => l.includes('ARDUINO_AVR'));
    expect(avr).toEqual([
      'BindReadOnlyPaths=-@ARDUINO_AVR@/bin:/opt/tbi-arduino-avr/bin -@ARDUINO_AVR@/data:/opt/tbi-arduino-avr/data',
    ]);
  });
});

/** Writes `hex` (or a planted link) as its artifact; reports `program` bytes. */
class FakeUno implements BuildProvider {
  readonly profile: BuildProfile = UNO_AVR_PROFILE;
  readonly profileHash = 'a'.repeat(64);
  readonly artifactRule: ArtifactRule;
  next: { hex?: string; link?: string; program: number } = { program: 0 };
  builds = 0;
  constructor() {
    this.artifactRule = new ArduinoAvrProvider({
      profile: UNO_AVR_PROFILE,
      record: record as ArduinoAvrProfileRecord,
      home: '/nonexistent/avr-home',
      retainedOutputBytes: 1024,
    }).artifactRule;
  }
  async verifyToolchain() {}
  async build(job: JobContext): Promise<ProviderOutput> {
    this.builds++;
    const image = join(job.dir, 'sketch.ino.hex');
    if (this.next.link) symlinkSync(this.next.link, image);
    else writeFileSync(image, this.next.hex ?? '');
    return {
      ok: true,
      imagePath: image,
      features: { internalPull: [], gpioInterrupt: [], restart: false, unsupported: [] },
      sizes: { program: this.next.program, programMax: 32256, data: 9, dataMax: 2048 },
      diagnostics: [],
      log: { text: '', truncated: false },
    };
  }
}

const A = principalFor('user-a');
function setup() {
  const storeDir = tmp('tbi-store-');
  const work = tmp('tbi-work-');
  const state = tmp('tbi-state-');
  const esp = new FakeProvider();
  const uno = new FakeUno();
  const grants = new Grants(join(state, 'grants.db'));
  const store = new ArtifactStore({ dir: storeDir, capBytes: 256 * 1024 * 1024, graceMs: 0 });
  const service = new BuildService([esp, uno], store, work, DEFAULT_LIMITS, {
    grants,
    ticketKey: TEST_TICKET_KEY,
    systemKeys: new Set(),
    ...openAccessPolicy(),
  });
  const build = async (profile: string, text: string) => {
    const out = service.submit({ ...sketch(text), profile }, A);
    if ('cached' in out) return out.cached;
    await service.whenIdle();
    return service.status(out.buildId, out.token, A)!.result!;
  };
  return { service, store, uno, work, storeDir, build };
}

describe('profile-specific artifact at publish (ops R2) and no QEMU run of a HEX (R3)', () => {
  it('a valid Uno HEX is published with its profile, counted, and never leased for QEMU', async () => {
    const { service, store, uno, build } = setup();
    const hex = hexOf(prog(924));
    uno.next = { hex, program: 924 };
    const r = await build(UNO_AVR_PROFILE.id, 'void setup(){}\nvoid loop(){}\n');
    expect(r.ok).toBe(true);
    const sha = createHash('sha256').update(hex).digest('hex');
    expect(r.artifact).toEqual({ sha256: sha, bytes: hex.length, origin: 'build' });
    expect(store.profileOf(sha)).toBe(UNO_AVR_PROFILE.id);
    expect(store.managedBytes()).toBe(hex.length);
    expect(service.lease(A, sha, 60_000)).toBeNull();
    expect(store.isLeased(sha)).toBe(false);
  });

  it('the ESP32 image still publishes and leases exactly as before', async () => {
    const { service, store, build } = setup();
    const r = await build(ESP32_ARDUINO_PROFILE.id, 'void setup(){}\nvoid loop(){}\n');
    expect(r.ok).toBe(true);
    expect(r.artifact?.bytes).toBe(4 * 1024 * 1024);
    expect(store.profileOf(r.artifact!.sha256)).toBe(ESP32_ARDUINO_PROFILE.id);
    expect(service.lease(A, r.artifact!.sha256, 60_000)).not.toBeNull();
  });

  it('slice 4: a Uno build stored under runtime v1 / analyser v3 is built again, not reused', async () => {
    const { uno, build } = setup();
    uno.next = { hex: hexOf(prog(924)), program: 924 };
    const rec = record as ArduinoAvrProfileRecord;
    const v1 = createHash('sha256')
      .update(
        canonicalJson({
          record: rec,
          analyzer: 3,
          runtime: { version: 1, capabilities: ['input-pullup', 'adc', 'pwm'] },
        }),
      )
      .digest('hex');
    const v2 = new ArduinoAvrProvider({
      profile: UNO_AVR_PROFILE,
      record: rec,
      home: '/nonexistent/avr-home',
      retainedOutputBytes: 1024,
    }).profileHash;
    expect(UNO_RUNTIME_CAPABILITIES.version).toBe(3);
    expect(AVR_FEATURES_ANALYZER).toBe(10);
    const text = 'void setup(){ tone(8, 440); }\nvoid loop(){}\n';
    Object.assign(uno, { profileHash: v1 });
    expect((await build(UNO_AVR_PROFILE.id, text)).profileHash).toBe(v1);
    await build(UNO_AVR_PROFILE.id, text);
    expect(uno.builds).toBe(1);
    Object.assign(uno, { profileHash: v2 });
    expect((await build(UNO_AVR_PROFILE.id, text)).profileHash).toBe(v2);
    expect(uno.builds).toBe(2);
  });

  it('the ESP32 rule is the merged-image check, unchanged', () => {
    expect(isMergedImage(fakeImage('x'))).toBe(true);
    const short = fakeImage('x').subarray(0, 4 * 1024 * 1024 - 1);
    expect(isMergedImage(short)).toBe(false);
    const noHeader = Buffer.from(fakeImage('x'));
    noHeader[0x10000] = 0;
    expect(isMergedImage(noHeader)).toBe(false);
    // A valid Uno HEX is no ESP32 image (and the ESP32 path reads exactly 4 MiB only).
    expect(isMergedImage(Buffer.from(hexOf(prog(924))))).toBe(false);
  });

  it.each([
    ['a host path (__FILE__ outside the sandbox)', 'host'],
    ['the work root', 'work'],
    ['a size other than reported', 'size'],
    ['a symlink to a valid HEX', 'link'],
    ['a malformed HEX', 'bad'],
  ])('%s is never published (internal)', async (_why, kind) => {
    const { store, uno, work, build } = setup();
    const outside = tmp('tbi-outside-');
    const good = hexOf(prog(924));
    const planted = (s: string) => {
      const data = Buffer.concat([prog(100), Buffer.from(`${s}\0`), prog(800)]);
      return { hex: hexOf(data), program: data.length };
    };
    if (kind === 'host') uno.next = planted('/home/u/w/job-1/sketch/sketch.ino');
    if (kind === 'work') uno.next = planted(`${work}/job-1/sketch/sketch.ino`);
    if (kind === 'size') uno.next = { hex: good, program: 925 };
    if (kind === 'link') {
      writeFileSync(join(outside, 'x.hex'), good);
      uno.next = { link: join(outside, 'x.hex'), program: 924 };
    }
    if (kind === 'bad')
      uno.next = { hex: good.replace(':00000001FF', ':00000001FE'), program: 924 };
    const logged: string[] = [];
    const write = process.stderr.write.bind(process.stderr);
    process.stderr.write = ((l: string) => (logged.push(String(l)), true)) as typeof write;
    const r = await build(
      UNO_AVR_PROFILE.id,
      `// ${kind}\nvoid setup(){}\nvoid loop(){}\n`,
    ).finally(() => (process.stderr.write = write));
    // Each case fails for its own reason (the link is refused by the no-follow read).
    const reason = { host: 'host path', work: 'host path', size: 'size mismatch', bad: 'checksum' }[
      kind as 'host'
    ];
    if (reason) expect(logged).toContain(`Uno HEX rejected: ${reason}\n`);
    else expect(logged.join('')).not.toContain('Uno HEX rejected');
    expect(r.ok).toBe(false);
    expect(r.failure).toBe('internal');
    expect(r.artifact).toBeUndefined();
    expect(store.managedBytes()).toBe(0);
  });
});

describe('artifact use by recorded profile (ops C0/R3)', () => {
  it('no manifest profile: ESP32 Run only, as today; Uno: browser only; unknown: nothing', () => {
    expect(artifactUse(undefined)).toBe('qemu');
    expect(artifactUse(ESP32_ARDUINO_PROFILE.id)).toBe('qemu');
    expect(artifactUse(ESP32_MICROPYTHON_PROFILE.id)).toBe('qemu');
    expect(artifactUse(UNO_AVR_PROFILE.id)).toBe('browser');
    expect(artifactUse('other-profile')).toBe('none');
  });
});

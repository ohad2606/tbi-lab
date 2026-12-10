/**
 * PLAN-UNO Phase 7 S1, ops PRE-BUILD R3 (dist scan patterns), R4 (release config and build:public refuse
 * VITE_UNO_DEV) and R7 (boundary rules), each proven on planted files.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assertPublicEnv } from '../build-public.mjs';
import { findViolations } from '../check-boundaries.mjs';
import { HEX_PATTERNS, scanPublicDist } from '../check-public-dist.mjs';
import { UNO_TRACE_PATTERNS, scanUnoTraces } from '../lib/hex-patterns.mjs';
import { loadProfile, validate } from '../../deploy/release/release-config.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const dirs = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
function tree(files) {
  const d = mkdtempSync(join(tmpdir(), 'tbi-uno-'));
  dirs.push(d);
  for (const [p, body] of Object.entries(files)) {
    mkdirSync(join(d, p, '..'), { recursive: true });
    writeFileSync(join(d, p), body);
  }
  return d;
}

const RECORD = ':100000000C945C00' + '0C946E000C946E000C946E00' + '0C';
const PLANTS = [
  ['the blink fixture first record', 'a.js', 'x(":100000000C945C00")'],
  ['blink.hex', 'a.js', 'import("./blink.hex?raw")'],
  ['tests/fixtures', 'a.js', 'p="packages/mcu/tests/fixtures/blink"'],
  ['VITE_UNO_DEV', 'a.js', 'if(VITE_UNO_DEV)run()'],
  ['tbi-lab-uno', 'a.js', 'new Worker(u,{name:"tbi-lab-uno"})'],
  ['avr8js', 'a.js', 'import "avr8js"'],
  ['avr8js peripherals', 'a.js', 'new AVRTimer(cpu,cfg)'],
];

describe('R3 shared Intel HEX scan (#258 HEX_PATTERNS) catches a program image', () => {
  it('flags a hex record in the public scan and names a shared pattern', () => {
    expect(HEX_PATTERNS.map((p) => p[0])).toContain('Intel HEX record');
    const dir = tree({ 'a.js': `var h=":${RECORD.slice(1)}\\n";`, 'index.html': '<html></html>' });
    expect(scanPublicDist(dir).some((f) => f.problem.includes('Intel HEX record'))).toBe(true);
  });
});

describe('R3 dist scan: one planted file per pattern', () => {
  it('has a plant for every pattern', () => {
    expect(PLANTS.map((p) => p[0]).sort()).toEqual(UNO_TRACE_PATTERNS.map((p) => p[0]).sort());
  });
  it.each(PLANTS)('flags %s (public build scan and release scan)', (name, file, body) => {
    const dir = tree({ [file]: body, 'index.html': '<html></html>' });
    expect(scanUnoTraces(dir).map((f) => f.problem)).toContain(`contains ${name}`);
    expect(scanPublicDist(dir).some((f) => f.problem.includes(name))).toBe(true);
  });
  it('flags a .hex file and a source map listing Uno sources', () => {
    const dir = tree({
      'assets/x.hex': ':00',
      'assets/a.js.map': JSON.stringify({ sources: ['../../src/uno/unoSimulation.ts'] }),
    });
    const found = scanUnoTraces(dir).map((f) => f.problem);
    expect(found).toContain('a .hex file');
    expect(found.some((p) => p.startsWith('source map lists'))).toBe(true);
    const mcu = tree({ 'a.js.map': JSON.stringify({ sources: ['../../packages/mcu/src/x.ts'] }) });
    expect(scanUnoTraces(mcu)).toHaveLength(1);
  });
  it('the two inert stubs in a source map are allowed, the rest of src/uno is not', () => {
    const ok = tree({
      'a.js.map': JSON.stringify({
        sources: ['../../src/uno/flag.ts', '../../src/uno/launcher.tsx'],
      }),
    });
    expect(scanUnoTraces(ok)).toEqual([]);
    for (const m of ['devBench.tsx', 'unoSimulation.ts', 'unoWorkerClient.ts', 'devHex.ts'])
      expect(
        scanUnoTraces(tree({ 'a.js.map': JSON.stringify({ sources: [`../../src/uno/${m}`] }) })),
      ).toHaveLength(1);
  });
  it('a clean bundle (ordinary numbers, colons, words) passes', () => {
    const dir = tree({
      'a.js': 'var o={a:1000000000000,b:":hover"};var t="blinking";var c=0x0C945C00;',
      'index.html': '<p>fixtures</p>',
    });
    expect(scanUnoTraces(dir)).toEqual([]);
  });
});

describe('R4 release config and build:public', () => {
  const profiles = readdirSync(join(ROOT, 'deploy/release')).filter((f) =>
    f.endsWith('.release.json'),
  );
  it('every release profile pins VITE_UNO_DEV to null', () => {
    expect(profiles.length).toBeGreaterThan(5);
    for (const p of profiles)
      expect(loadProfile(join(ROOT, 'deploy/release', p)).vite.VITE_UNO_DEV, p).toBeNull();
  });
  it('rejects any other pinned value', () => {
    for (const v of ['1', '0', 'true']) {
      const profile = loadProfile(join(ROOT, 'deploy/release/rc4.release.json'));
      profile.vite.VITE_UNO_DEV = v;
      const errors = validate(profile, ROOT, {
        node: profile.node,
        npm: profile.npm,
        trackedFiles: () => [],
      });
      expect(errors.join('\n')).toMatch(/VITE_UNO_DEV must be null/);
    }
  });
  it('build:public refuses VITE_UNO_DEV in the environment and in an env file', () => {
    expect(() => assertPublicEnv({ VITE_UNO_DEV: '1' })).toThrow(/VITE_UNO_DEV/);
    expect(() => assertPublicEnv({ VITE_ACCESS_MODE: 'anonymous', VITE_UNO_DEV: '1' })).toThrow();
    expect(() => assertPublicEnv({}, ['VITE_UNO_DEV=1'])).toThrow(/VITE_UNO_DEV/);
  });
});

describe('R7 boundary rules', () => {
  const plant = (path, body) =>
    findViolations(tree({ [path]: body }), ['app', 'packages', 'runtime', 'admin-app']);
  it('allows the intended edges', () => {
    expect(
      plant(
        'app/src/uno/a.ts',
        "import type { X } from '@tbi-lab/mcu';\nimport '@tbi-lab/mcu/uno-worker';",
      ),
    ).toEqual([]);
    expect(plant('packages/mcu/src/a.ts', "import { y } from './b.js';")).toEqual([]);
  });
  it.each([
    ['@tbi-lab/mcu outside app/src/uno', 'app/src/ui/a.ts', "import { X } from '@tbi-lab/mcu';"],
    [
      'the Worker subpath outside app/src/uno',
      'app/src/sim/a.ts',
      "import('@tbi-lab/mcu/uno-worker');",
    ],
    ['@tbi-lab/mcu from admin-app', 'admin-app/src/a.ts', "import { X } from '@tbi-lab/mcu';"],
    [
      'uno -> runtime client',
      'app/src/uno/a.ts',
      "import { RuntimeClient } from '../runtime/client.js';",
    ],
    ['uno -> gate', 'app/src/uno/a.ts', "import { gateFetch } from '../gate.js';"],
    ['uno -> access mode', 'app/src/uno/a.ts', "import { ACCESS_MODE } from '../accessMode.js';"],
    [
      'uno -> build client',
      'app/src/uno/a.ts',
      "import { BuildClient } from '../programs/client.js';",
    ],
    ['uno -> assist', 'app/src/uno/a.ts', "import { A } from '../assist/mount.js';"],
    ['uno -> assist package', 'app/src/uno/a.ts', "import { A } from '@tbi-lab/assist';"],
    ['uno -> admin', 'app/src/uno/a.ts', "import { A } from '../ui/admin.js';"],
    ['mcu -> app', 'packages/mcu/src/a.ts', "import { A } from '../../../app/src/x.js';"],
    ['mcu -> runtime', 'packages/mcu/src/a.ts', "import { A } from '../../../runtime/host/x.js';"],
    ['mcu fetch', 'packages/mcu/src/a.ts', 'export const f = () => fetch("/x");'],
    ['mcu WebSocket', 'packages/mcu/src/a.ts', 'new WebSocket("ws://x");'],
    ['experiments', 'app/src/a.ts', "import { A } from '../../experiments/x.js';"],
  ])('flags %s', (_n, path, body) => {
    expect(plant(path, body).length).toBeGreaterThan(0);
  });
  it('the real repository is clean', () => {
    expect(findViolations(ROOT)).toEqual([]);
  });
  it('the shipped release files were read', () => {
    expect(readFileSync(join(ROOT, 'scripts/lib/hex-patterns.mjs'), 'utf8')).toContain(
      'HEX_PATTERNS',
    );
  });
});

describe('R1/R13 a production build carries no Uno run, even with the flag set', () => {
  it.each([
    ['flag unset', {}],
    ['VITE_UNO_DEV=1', { VITE_UNO_DEV: '1' }],
  ])(
    'vite build (%s) has no Uno chunk, program image or avr8js code',
    (_n, extra) => {
      const out = mkdtempSync(join(tmpdir(), 'tbi-uno-build-'));
      dirs.push(out);
      // vitest sets NODE_ENV=test, which makes Vite treat a build as a development one.
      const env = { ...process.env, ...extra, NODE_ENV: 'production' };
      delete env.VITEST;
      delete env.MODE;
      const r = spawnSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir'], {
        cwd: join(ROOT, 'app'),
        env,
        encoding: 'utf8',
        timeout: 170000,
      });
      expect(r.status, r.stderr).toBe(0);
      const files = readdirSync(join(out, 'assets'));
      expect(files.filter((f) => /uno|devHex|blink/i.test(f))).toEqual([]);
      expect(scanUnoTraces(out)).toEqual([]);
    },
    180000,
  );
});

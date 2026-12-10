/**
 * Phase 8 S1 (ops PRE-BUILD D1, D2, D3): the public build's environment allow-list and the dist scan,
 * proven on planted fixtures (a clean one and one with each forbidden thing).
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assertPublicEnv } from '../build-public.mjs';
import { scanPublicDist } from '../check-public-dist.mjs';

describe('build:public environment allow-list (D1)', () => {
  it('accepts no VITE_* value, or only VITE_ACCESS_MODE=anonymous', () => {
    expect(() => assertPublicEnv({ PATH: '/bin', TBI_BUILD_ENV: 'x' })).not.toThrow();
    expect(() => assertPublicEnv({ VITE_ACCESS_MODE: 'anonymous' })).not.toThrow();
  });

  it.each([
    ['another VITE_ variable', { VITE_TBI_ENV: 'dev' }],
    ['a feedback form', { VITE_FEEDBACK_URL: 'https://forms.example.com/x' }],
    ['a sign-out URL', { VITE_SIGN_OUT_URL: '/oauth2/sign_out' }],
    ['another access mode', { VITE_ACCESS_MODE: 'signed-in' }],
    ['an allowed one next to a bad one', { VITE_ACCESS_MODE: 'anonymous', VITE_ADMIN_UI: 'full' }],
  ])('refuses %s', (_name, env) => {
    expect(() => assertPublicEnv(env)).toThrow(/build:public refuses to run/);
  });

  it('refuses a VITE_ line in an .env file', () => {
    expect(() => assertPublicEnv({}, ['# c\nVITE_BUILD_BASE=/b\n'])).toThrow(/VITE_BUILD_BASE/);
    expect(() => assertPublicEnv({}, ['export VITE_PREVIEW_NAME=x'])).toThrow(/VITE_PREVIEW_NAME/);
    expect(() => assertPublicEnv({}, ['TBI_X=1\n# VITE_NOTHING=1'])).not.toThrow();
  });
});

const INDEX =
  '<!doctype html><meta name="tbi-access-mode" content="anonymous">' +
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'">' +
  '<script type="module" src="/assets/a.js"></script>';

describe('public dist scan (D2, D3)', () => {
  const dirs = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });
  const dist = (files) => {
    const dir = mkdtempSync(join(tmpdir(), 'tbi-public-dist-'));
    dirs.push(dir);
    mkdirSync(join(dir, 'assets'));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    return dir;
  };

  it('passes a clean bundle, including a doc path and a dotted-hex table', () => {
    const dir = dist({
      'index.html': INDEX,
      'assets/a.js': 'const n="docs/runtime/R1-REPORT.md";const t=".0e.0f.10.11.12.13";',
    });
    expect(scanPublicDist(dir)).toEqual([]);
  });

  it.each([
    ['/build/v1', "fetch('/build/v1/build')"],
    ['/runtime/', 'const u=`/runtime/health`'],
    ['/oauth2', '"/oauth2/sign_out"'],
    ['/admin-api', 'x("/admin-api/me")'],
    ['/assist', '"/assist/v1/chat"'],
    ['sourceMappingURL', '//# sourceMappingURL=a.js.map'],
    ['__TBI_BUILD__', 'typeof __TBI_BUILD__'],
    ['private IPv4', 'host="http://192.168.1.20:7400"'],
    ['mail address', 'const m="someone@' + 'gmail.com"'],
    ['home path', 'p="/home/someone/x"'],
    ['quoted route base', 'a.get("/admin-api")'],
    ['EventSource', 'new EventSource(u)'],
    ['"/v1 URL fragment', 'const u=`${base}/v1/programs`'],
    ['"/v1 URL fragment', 'x.post("/v1/chat")'],
    ['token', 'k="github_pat_' + 'A'.repeat(30) + '"'],
    ['token', 'k="gho_' + 'a'.repeat(30) + '"'],
    ['token', 'k="sk-' + 'ant-' + 'a'.repeat(30) + '"'],
    ['token', 'k="AK' + 'IA' + 'A'.repeat(16) + '"'],
    ['token', 'k="xo' + 'xb-' + '1'.repeat(20) + '"'],
    ['token', 'k="AI' + 'za' + 'a'.repeat(35) + '"'],
    ['secret literal', 'o={client_' + 'secret:1}'],
    ['secret literal', 'o={"cookie_' + 'secret":1}'],
    ['secret literal', 'u="x?pass' + 'word=hunter2"'],
  ])('flags %s', (what, code) => {
    const found = scanPublicDist(dist({ 'assets/a.js': code }));
    expect(found.length).toBeGreaterThan(0);
    expect(found.some((f) => f.problem.includes(what))).toBe(true);
  });

  it('catches a planted minified client (routes built from a base, no leading path)', () => {
    const code =
      'var a=e=>fetch(`${e.base}/v1/programs`,{method:"POST"}),b=new EventSource(e+"/x");';
    const found = scanPublicDist(dist({ 'assets/index-abc.js': code }));
    expect(found.length).toBeGreaterThanOrEqual(2);
  });

  it('reads extra patterns from TBI_PUBLIC_SCAN_EXTRA (a file outside the repo)', () => {
    const extra = join(mkdtempSync(join(tmpdir(), 'scan-extra-')), 'extra.txt');
    writeFileSync(extra, '# private names\nzebra-' + 'corp\n');
    process.env.TBI_PUBLIC_SCAN_EXTRA = extra;
    try {
      const found = scanPublicDist(dist({ 'assets/a.js': 'x="Zebra-' + 'Corp"' }));
      expect(found.some((f) => f.problem.includes('extra pattern'))).toBe(true);
    } finally {
      delete process.env.TBI_PUBLIC_SCAN_EXTRA;
    }
  });

  it('refuses an oversized or too-long extra-pattern file with a clear error', () => {
    const base = mkdtempSync(join(tmpdir(), 'scan-extra-'));
    const big = join(base, 'big.txt');
    writeFileSync(big, 'a'.repeat(65 * 1024));
    const long = join(base, 'long.txt');
    writeFileSync(long, 'ab\n'.repeat(201));
    const ok = join(base, 'ok.txt');
    writeFileSync(ok, 'ab\n'.repeat(200));
    try {
      process.env.TBI_PUBLIC_SCAN_EXTRA = big;
      expect(() => scanPublicDist(dist({ 'assets/a.js': 'x' }))).toThrow(/limit is 65536/);
      process.env.TBI_PUBLIC_SCAN_EXTRA = long;
      expect(() => scanPublicDist(dist({ 'assets/a.js': 'x' }))).toThrow(/limit is 200/);
      process.env.TBI_PUBLIC_SCAN_EXTRA = ok;
      expect(() => scanPublicDist(dist({ 'assets/a.js': 'x' }))).not.toThrow();
    } finally {
      delete process.env.TBI_PUBLIC_SCAN_EXTRA;
    }
  });

  it('refuses an extra-pattern path that is not a regular file (directory, symlink to /dev/zero)', () => {
    const base = mkdtempSync(join(tmpdir(), 'scan-extra-'));
    const link = join(base, 'zero');
    symlinkSync('/dev/zero', link);
    try {
      for (const bad of [base, link, '/dev/zero']) {
        process.env.TBI_PUBLIC_SCAN_EXTRA = bad;
        expect(() => scanPublicDist(dist({ 'assets/a.js': 'x' }))).toThrow(/not a regular file/);
      }
    } finally {
      delete process.env.TBI_PUBLIC_SCAN_EXTRA;
    }
  });

  it('the CLI exits 2 (fast) for a non-regular extra-pattern file', () => {
    const r = spawnSync(
      process.execPath,
      [join(__dirname, '..', 'check-public-dist.mjs'), dist({ 'assets/a.js': 'x' })],
      {
        env: { ...process.env, TBI_PUBLIC_SCAN_EXTRA: '/dev/zero' },
        encoding: 'utf8',
        timeout: 20000,
      },
    );
    expect(r.status).toBe(2);
  });

  it('flags a source map file and a version.json', () => {
    const found = scanPublicDist(dist({ 'assets/a.js.map': '{}', 'version.json': '{}' }));
    expect(found.map((f) => f.file).sort()).toEqual([
      'assets/a.js.map',
      'index.html', // the fixture has none
      'version.json',
    ]);
  });
});

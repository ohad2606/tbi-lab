/**
 * Phase 8 S3 (ops PRE-BUILD D11-D14, D16): the static packaging of the no-sign-in build.
 * D11/D12 planted .env and dist fixtures in both directions, D13 base validation and a real build
 * under a sub-path, D14 the sample host files, D16 no firmware in the bundle.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { parseArgs, validateBase } from '../build-public.mjs';
import { HEX_PATTERNS, scanPublicDist } from '../check-public-dist.mjs';
import { distProblems, envFileProblems } from '../../deploy/release/signed-in-guard.mjs';
import { PUBLIC_CSP, PUBLIC_CSP_HEADER } from '../../app/publicHtml.config.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'tbi-static-'));
  dirs.push(d);
  return d;
};

const MARK = '<meta name="tbi-access-mode" content="anonymous">';
const CSPM = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'">';

describe('D11 signed-in builds do not inherit the anonymous switch', () => {
  const scripts = [
    'deploy/dev-lab/publish.sh',
    'deploy/dev-lab/publish-frontend.sh',
    'deploy/dev-lab/s9-preview/publish.sh',
    'deploy/dev-lab/s10-preview/publish.sh',
  ];
  it.each(scripts)('%s builds with VITE_ACCESS_MODE unset and runs both guards', (f) => {
    const t = read(f);
    expect(t).toMatch(/env -u VITE_ACCESS_MODE[^\n]*/);
    expect(t).toContain('signed-in-guard.mjs env app');
    expect(t).toMatch(/signed-in-guard\.mjs"? dist/);
    // the guard comes before the copy into /srv
    expect(t.indexOf('signed-in-guard.mjs" dist')).toBeLessThan(t.indexOf('sudo cp -a'));
  });
  it('build-package.sh passes no VITE_ACCESS_MODE and guards before packaging', () => {
    const t = read('deploy/release/build-package.sh');
    expect(t).not.toMatch(/VITE_ACCESS_MODE\s*=/);
    expect(t).toContain('signed-in-guard.mjs env app');
    expect(t).toContain('signed-in-guard.mjs dist');
  });
  it('refuses an app/.env* that sets VITE_ACCESS_MODE (planted), accepts a clean one', () => {
    const app = tmp();
    writeFileSync(join(app, '.env.production'), 'VITE_SIGN_OUT_URL=/x\n');
    expect(envFileProblems(app)).toEqual([]);
    writeFileSync(join(app, '.env.local'), '# c\nexport VITE_ACCESS_MODE=anonymous\n');
    expect(envFileProblems(app)).toEqual(['.env.local sets VITE_ACCESS_MODE']);
    const r = spawnSync(process.execPath, [
      join(root, 'deploy/release/signed-in-guard.mjs'),
      'env',
      app,
    ]);
    expect(r.status).toBe(1);
  });
});

describe('D12 the access-mode marker, both directions', () => {
  const dist = (html) => {
    const d = tmp();
    writeFileSync(join(d, 'index.html'), html);
    return d;
  };
  it('the public scan fails an index.html without the anonymous marker or without a CSP', () => {
    expect(scanPublicDist(dist(`<!doctype html>${CSPM}`)).map((f) => f.problem)).toEqual([
      'access-mode marker is not anonymous',
    ]);
    expect(scanPublicDist(dist(`<!doctype html>${MARK}`)).map((f) => f.problem)).toEqual([
      'no Content-Security-Policy meta',
    ]);
    expect(scanPublicDist(dist(`<!doctype html>${MARK}${CSPM}`))).toEqual([]);
  });
  it('the signed-in guard refuses a dist with the marker and accepts one without', () => {
    expect(distProblems(dist(`<!doctype html>${MARK}${CSPM}`))).toHaveLength(1);
    expect(distProblems(dist('<!doctype html><title>TBI Lab</title>'))).toEqual([]);
    expect(distProblems(tmp())).toHaveLength(1); // no index.html at all
  });
});

describe('D13 base only from a validated argument', () => {
  it.each(['./', '/', '/lab/', '/a-b/c1/'])('accepts %s', (b) => {
    expect(validateBase(b)).toBe(b);
  });
  it.each([
    '',
    '.',
    '/lab',
    'lab/',
    '/Lab/',
    '/a//b/',
    'https://x.example/',
    '//x/',
    '/a b/',
    '/../',
    '/lab/\n',
  ])('rejects %j', (b) => {
    expect(() => validateBase(b)).toThrow(/invalid --base/);
  });
  it('parses the out dir and --base; ignores no environment variable', () => {
    expect(parseArgs([])).toEqual({ out: undefined, base: './' });
    expect(parseArgs(['o', '--base=/x/'])).toEqual({ out: 'o', base: '/x/' });
    expect(() => parseArgs(['--root=/'])).toThrow(/unknown option/);
    expect(() => parseArgs(['a', 'b'])).toThrow(/only one/);
    process.env.BASE_URL = 'https://evil.example/';
    process.env.VITE_BASE = '/evil/';
    try {
      expect(parseArgs([]).base).toBe('./');
    } finally {
      delete process.env.BASE_URL;
      delete process.env.VITE_BASE;
    }
  });
  it('a real build under /lab/ resolves every asset and Worker URL under the base, no absolute origin', () => {
    const out = join(tmp(), 'out');
    execFileSync(process.execPath, [join(root, 'scripts/build-public.mjs'), out, '--base=/lab/'], {
      cwd: root,
      stdio: 'pipe',
      timeout: 280_000,
    });
    const html = readFileSync(join(out, 'index.html'), 'utf8');
    const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
    expect(refs.length).toBeGreaterThan(3);
    for (const r of refs) expect(r.startsWith('/lab/'), r).toBe(true);
    const files = [];
    const walk = (d) =>
      readdirSync(d).forEach((n) =>
        statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : files.push(join(d, n)),
      );
    walk(out);
    const js = files.filter((f) => /\.(js|css)$/.test(f));
    expect(js.some((f) => /worker-/.test(f))).toBe(true);
    for (const f of js) {
      const t = readFileSync(f, 'utf8');
      // no absolute path to a bundle file outside the base (assets are "/lab/assets/..." or relative)
      expect(t.match(/["'`(]\/assets\//g), f).toBeNull();
    }
    // No absolute origin loads anything: none in the page or the styles, and none as the target of a
    // fetch / import / Worker / URL in the scripts (credit links in comments and notes are text).
    for (const f of files.filter((x) => /\.(html|css|json)$/.test(x))) {
      const found = (readFileSync(f, 'utf8').match(/https?:\/\/[^\s"'`)\\<>]+/g) ?? []).filter(
        (u) => !/^https?:\/\/www\.w3\.org\//.test(u),
      );
      expect(found, f).toEqual([]);
    }
    for (const f of js.filter((x) => x.endsWith('.js'))) {
      const t = readFileSync(f, 'utf8');
      expect(
        t.match(/(?:fetch|import|Worker|URL|open|src=|href=)\(?\s*["'`]https?:\/\//g),
        f,
      ).toBeNull();
    }
    // the CSP meta in the built page is the shared constant, and the sample header file is the same string
    expect(html.replaceAll('&#39;', "'")).toContain(`content="${PUBLIC_CSP}"`);
    expect(html).not.toContain('frame-ancestors'); // header-only directive: not in the meta (R1)
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<script'));
    expect(html.indexOf('<meta charset')).toBeLessThan(1024);
  }, 300_000);
});

describe('D14 samples only, nothing uploads', () => {
  const dir = join(root, 'deploy/static-public');
  const names = readdirSync(dir).sort();
  it('has exactly the two sample files, no scripts, no exec bit', () => {
    expect(names).toEqual(['Caddyfile.sample', 'headers']);
    for (const n of names) {
      expect(statSync(join(dir, n)).mode & 0o111, n).toBe(0);
      expect(readFileSync(join(dir, n), 'utf8').startsWith('#!'), n).toBe(false);
    }
  });
  it('uses the placeholder host only: no real host, IP, or ops path', () => {
    const all = names.map((n) => readFileSync(join(dir, n), 'utf8')).join('\n');
    expect(all).toContain('example.invalid');
    expect(all).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
    expect(all).not.toMatch(
      /tbi-tech|\/srv\/|\/home\/|alpha|dev-lab|ssh |scp |rsync|aws |wrangler|netlify deploy/i,
    );
    const hosts = [...all.matchAll(/^([a-z0-9.-]+\.[a-z]+) \{/gm)].map((m) => m[1]);
    expect(hosts).toEqual(['example.invalid']);
  });
  it('the sample CSP equals the CSP of the built page (shared constant) in both files', () => {
    const headers = read('deploy/static-public/headers');
    const caddy = read('deploy/static-public/Caddyfile.sample');
    // Phase 8 S4 R1: the HEADER adds frame-ancestors (header-only: a meta CSP ignores it); the meta does not.
    expect(headers).toContain(`Content-Security-Policy: ${PUBLIC_CSP_HEADER}\n`);
    expect(caddy).toContain(`Content-Security-Policy "${PUBLIC_CSP_HEADER}"`);
    expect(PUBLIC_CSP_HEADER).toBe(`${PUBLIC_CSP}; frame-ancestors 'none'`);
    expect(PUBLIC_CSP).not.toContain('frame-ancestors');
    expect(PUBLIC_CSP).not.toMatch(/unsafe-eval|\*/);
    expect(PUBLIC_CSP_HEADER).not.toMatch(/unsafe-eval|\*/);
    // the legacy header stays next to it, in both samples
    expect(headers).toContain('X-Frame-Options: DENY');
    expect(caddy).toContain('X-Frame-Options DENY');
  });
  it('no workflow or script uploads or syncs dist-public', () => {
    const files = execFileSync(
      'git',
      ['ls-files', 'deploy', 'scripts', '.github', 'package.json'],
      {
        cwd: root,
        encoding: 'utf8',
      },
    )
      .split('\n')
      .filter((f) => f && existsSync(join(root, f)) && !f.includes('/tests/'));
    for (const f of files) {
      const t = readFileSync(join(root, f), 'utf8');
      if (!/dist-public/.test(t)) continue;
      expect(t, f).not.toMatch(/upload-artifact|upload-pages|rsync|scp |sudo cp|aws s3|wrangler/);
    }
  });
});

describe('D16 no Intel HEX in the public bundle (DEC-53)', () => {
  const dist = (files) => {
    const d = tmp();
    mkdirSync(join(d, 'assets'));
    writeFileSync(join(d, 'index.html'), `<!doctype html>${MARK}${CSPM}`);
    for (const [n, t] of Object.entries(files)) writeFileSync(join(d, n), t);
    return d;
  };
  const record = ':100000000C9434000C9446000C9446000C94460095\n';
  it.each([
    ['a .hex file', { 'assets/blink.hex': 'x' }],
    ['an .ihex file', { 'assets/x.ihex': 'x' }],
    ['an .elf file', { 'assets/x.elf': 'x' }],
    ['records in a text file', { 'assets/notes.txt': record + record }],
    [
      'records in a string joined by \\n',
      { 'assets/a.js': `const h=":100000000C9434000C94460095\\n:00000001FF";` },
    ],
    ['a record at the start of a template', { 'assets/a.js': 'const h=`' + record + '`;' }],
    ['a long hex blob in JS', { 'assets/a.js': `const b="${'0c94'.repeat(150)}";` }],
    ['a long base64 blob in JS', { 'assets/a.js': `const b="${'QUJD'.repeat(800)}";` }],
  ])('rejects %s', (_n, files) => {
    expect(scanPublicDist(dist(files)).length).toBeGreaterThan(0);
  });
  it('accepts ordinary bundle data (short hashes, colours, a dotted vendor table)', () => {
    expect(
      scanPublicDist(
        dist({
          'assets/a.js': 'const c="#ff00ff",h="d41d8cd98f00b204e9800998ecf8427e",t=":10 text";',
        }),
      ),
    ).toEqual([]);
  });

  // Phase 8 S4 (ops PRE-BUILD R3-R6): payloads are built at run time, never written as a literal.
  const hex = (...b) => Buffer.from(b).toString('hex');
  const entry = (lo, hi) => hex(0x0c, 0x94, lo, hi); // one `jmp` vector-table entry
  const table = (n = 3) => Array.from({ length: n }, (_, i) => entry(0x5c + i, 0)).join('');
  const bytes = (n, f = (i) => (i * 7 + 3) % 256) => Array.from({ length: n }, (_, i) => f(i));
  const noVector = (i) => [0x61, 0x62, 0x63, 0x20][i % 4]; // text-like bytes, no 0C 94
  const b64 = (buf) => Buffer.from(buf).toString('base64');
  const MIXED = 'GhI1'.repeat(160); // 640 chars: upper, lower, digit
  const png = () =>
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from(bytes(900, noVector)),
    ]);
  const problems = (files) => scanPublicDist(dist(files)).map((f) => f.problem);

  it.each([
    ['AVR vector table (hex)', `const t="${table(3)}";`],
    ['AVR vector table (hex)', `const t="${table(2).toUpperCase()}";`],
    ['AVR vector table (byte array)', `const t=[1,2,12,148,92,0,12,148,94,0];`],
    ['AVR vector table (byte array)', `const t=[0x0c,0x94,0x5c,0x00,0x0c,0x94,0x5e,0x00];`],
    ['AVR vector table (base64)', `const t="${b64(Buffer.from(table(6), 'hex'))}";`],
    [
      'AVR vector table (base64)', // not at a quad boundary: three bytes of other data first
      `const t="${b64(Buffer.concat([Buffer.from('abcd'), Buffer.from(table(6), 'hex')]))}";`,
    ],
    ['byte array', `const t=[${bytes(256, noVector).join(',')}];`],
    ['byte array', `const t=[${bytes(300, noVector).join(', ')}];`],
    ['base64 run', `const t="${MIXED}";`],
    ['base64 run', `const t="data:text/plain;base64,${MIXED}";`], // not a real image: no exemption
    [
      'base64 run',
      `const t="data:image/png;base64,${b64(Buffer.concat([png(), Buffer.from(table(2), 'hex')]))}";`,
    ],
    [
      'AVR vector table (base64)',
      `const t="data:image/png;base64,${b64(Buffer.concat([png(), Buffer.from(table(2), 'hex')]))}";`,
    ],
  ])('R3 flags %s', (rule, js) => {
    expect(problems({ 'assets/a.js': js })).toContain(`firmware-like data: ${rule}`);
  });
  it('R3 also scans json and svg text, not only scripts', () => {
    expect(problems({ 'assets/d.json': `{"x":"${table(2)}"}` })).toContain(
      'firmware-like data: AVR vector table (hex)',
    );
  });

  it.each([
    ['one 0c94 inside a hash', `const h="d41d0c948f00b204e9800998ecf8427e";`],
    ['two 0c94 not adjacent entries', `const h="${entry(1, 2)}ab${entry(3, 4)}";`],
    ['a 255-element byte array', `const t=[${bytes(255, noVector).join(',')}];`],
    [
      'a long array with one element above 255',
      `const t=[${bytes(300, (i) => (i === 100 ? 300 : noVector(i))).join(',')}];`,
    ],
    ['a long array of decimals', `const t=[${bytes(400, (i) => 1000 + i).join(',')}];`],
    ['12,148 not twice', `const t=[12,148,1,2,13,148,1,2];`],
    ['a short mixed base64 run', `const t="${'GhI1'.repeat(100)}";`],
    ['a 600-char lowercase+digit run', `const t="${'gh12'.repeat(150)}";`],
    ['a short base64 value', `const t="${b64(Buffer.from('hello world, this is fine'))}";`],
    ['a data: PNG image', `const t="data:image/png;base64,${b64(png())}";`],
    [
      'a data: SVG image',
      `const t="data:image/svg+xml;base64,${b64(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">' + 'a1B'.repeat(300) + '</svg>'))}";`,
    ],
    [
      'a data: WOFF2 font',
      `const t="data:font/woff2;base64,${b64(Buffer.concat([Buffer.from('wOF2'), Buffer.from(bytes(900, noVector))]))}";`,
    ],
  ])('R3/R4 accepts %s', (_n, js) => {
    expect(problems({ 'assets/a.js': js })).toEqual([]);
  });

  it('R4 a data: PNG without the magic bytes is not exempt', () => {
    const fake = Buffer.from(bytes(900));
    expect(problems({ 'assets/a.js': `const t="data:image/png;base64,${b64(fake)}";` })).toContain(
      'firmware-like data: base64 run',
    );
  });

  // Follow-ups (QA harden): escaped / spaced vector tables, bounded byte-array scan, data: URI exemption.
  const esc = (lo, hi, c = (x) => `\\x${hex(x)}`) => `${c(0x0c)}${c(0x94)}${c(lo)}${c(hi)}`;
  const uesc = (x) => `\\u00${hex(x)}`;
  it.each([
    ['AVR vector table (escaped)', `const t="${esc(0x5c, 0) + esc(0x5e, 0)}";`],
    [
      'AVR vector table (escaped)',
      `const t="${(esc(0x5c, 0) + esc(0x5e, 0)).toUpperCase().replace(/\\X/g, '\\x')}";`,
    ],
    ['AVR vector table (escaped)', `const t="${esc(0x5c, 0, uesc) + esc(0x5e, 0, uesc)}";`],
    ['AVR vector table (escaped)', `const t="\\x0c\\x94\\x5c\\0\\x0c\\x94\\x5e\\0";`],
    ['AVR vector table (escaped)', `const t="\\f\\x94\\x5c\\0\\f\\x94\\x5e\\0";`],
    ['AVR vector table (spaced hex)', `// ${'0C 94 5C 00 0C 94 5E 00'}`],
    ['AVR vector table (spaced hex)', `const t="0c:94:5c:00:0c:94:5e:00";`],
    ['AVR vector table (spaced hex)', `const t="0c,94,5c,00, 0c,94,5e,00";`],
    ['byte array', `const t=[${'1,'.repeat(3_000_000)}];`],
    ['byte array', `const t=[${'1, '.repeat(3_000_000)}];`],
  ])('F2 flags %s', (rule, js) => {
    const t0 = performance.now();
    expect(problems({ 'assets/a.js': js })).toContain(`firmware-like data: ${rule}`);
    expect(performance.now() - t0).toBeLessThan(5000);
  });
  it('F1 the byte-array rule itself does not throw and is fast on millions of elements', () => {
    const rule = HEX_PATTERNS.find((p) => p[0] === 'byte array')[1];
    for (const sep of [',', ', ']) {
      const t = '1' + sep;
      const text = `[${t.repeat(3_000_000)}]`;
      const t0 = performance.now();
      expect(rule.test(text)).toBe(true);
      expect(performance.now() - t0).toBeLessThan(1000);
    }
    const short = `[${'1,'.repeat(200)}x;${'1,'.repeat(200)}]`; // two runs below the limit
    expect(rule.test(short)).toBe(false);
  });
  it.each([
    ['one \\x0c\\x94 pair alone', `const t="\\x0c\\x94\\x5c\\x00 and \\x0d\\x94\\x5c\\x00";`],
    [
      'normal minified code with \\x escapes',
      `var s="\\x1b[0m\\x20\\x7f\\u00e9\\u0094\\x0c",t="\\x0c\\x0a\\x94";`,
    ],
    ['CSS hex colours', `a{color:#0c9455;background:#0C94 5c;border:1px solid #5c000c}`],
    ['spaced hex with one pair', `const t="0C 94 5C 00 and 0D 94 5E 00";`],
    ['a 0c 94 inside a spaced hash', `const t="a0 0c 94 5c 00 1d 0c 95";`],
  ])('F2 accepts %s', (_n, js) => {
    expect(problems({ 'assets/a.js': js })).toEqual([]);
  });

  const bigPng = () =>
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from(bytes(4000, noVector)),
    ]);
  it('F3 a genuine data: WOFF2/PNG over 3000 base64 chars is accepted', () => {
    const woff = Buffer.concat([Buffer.from('wOF2'), Buffer.from(bytes(4000, noVector))]);
    expect(
      problems({ 'assets/a.js': `const t="data:image/png;base64,${b64(bigPng())}";` }),
    ).toEqual([]);
    expect(problems({ 'assets/a.js': `const t="data:font/woff2;base64,${b64(woff)}";` })).toEqual(
      [],
    );
  });
  it('F3 a non-data base64 blob of 3000+ still fires, as does a data: one without magic or with a table', () => {
    const rule = 'firmware-like data: long base64 blob';
    expect(problems({ 'assets/a.js': `const t="${b64(bigPng())}";` })).toContain(rule);
    expect(
      problems({
        'assets/a.js': `const t="data:text/plain;base64,${b64(Buffer.from(bytes(4000, noVector)))}";`,
      }),
    ).toContain(rule);
    expect(
      problems({
        'assets/a.js': `const t="data:image/png;base64,${b64(Buffer.concat([bigPng(), Buffer.from(table(2), 'hex')]))}";`,
      }),
    ).toContain('firmware-like data: AVR vector table (base64)');
  });

  it('R5 a finding names the file and the rule, never the matched data', () => {
    const d = dist({ 'assets/a.js': `const t="${table(3)}";` });
    const out = spawnSync(process.execPath, [join(root, 'scripts/check-public-dist.mjs'), d], {
      encoding: 'utf8',
    });
    expect(out.status).toBe(1);
    expect(out.stderr).toContain('assets/a.js: firmware-like data: AVR vector table (hex)');
    expect(out.stderr).not.toContain(table(1));
    expect(out.stderr).not.toMatch(/[0-9a-f]{16}/i);
  });

  it('R5 a 5 MB bundle scans in under a second, also with adversarial shapes', () => {
    const MB5 = 5 * 1024 * 1024;
    const filler = 'function f(a,b){return a+b*2}var x=[1,2,3];'; // minified-like
    const shapes = {
      minified: filler.repeat(Math.ceil(MB5 / filler.length)),
      'one run of the same letter': 'a'.repeat(MB5),
      'hex digits': '0c94'.repeat(MB5 / 4),
      'bytes without end': '12,'.repeat(MB5 / 3),
      'runs of 254 bytes': ('7,'.repeat(254) + 'x;').repeat(Math.ceil(MB5 / 511)),
      'near-miss vector entries': (entry(1, 2) + 'zz').repeat(MB5 / 10),
      'base64 of 23 chars': ('A1b2'.repeat(5) + 'Q;').repeat(Math.ceil(MB5 / 22)),
      'long base64 text': b64(Buffer.from(bytes(Math.floor((MB5 * 3) / 4), noVector))),
    };
    for (const [name, text] of Object.entries(shapes)) {
      const t0 = performance.now();
      for (const [, re] of HEX_PATTERNS) re.test(text);
      expect(performance.now() - t0, name).toBeLessThan(1000);
    }
  }, 60_000);

  it('R12 the public scan and the release scan use the very same list', () => {
    expect(read('deploy/release/check-dist.mjs')).toContain(
      "import { HEX_PATTERNS } from '../../scripts/check-public-dist.mjs'",
    );
    expect(HEX_PATTERNS.map((p) => p[0])).toEqual(
      expect.arrayContaining([
        'Intel HEX record',
        'long hex blob',
        'long base64 blob',
        'base64 run',
        'byte array',
        'AVR vector table (hex)',
        'AVR vector table (byte array)',
        'AVR vector table (base64)',
        'AVR vector table (escaped)',
        'AVR vector table (spaced hex)',
      ]),
    );
  });
});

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
import { scanPublicDist } from '../check-public-dist.mjs';
import { distProblems, envFileProblems } from '../../deploy/release/signed-in-guard.mjs';
import { PUBLIC_CSP } from '../../app/publicHtml.config.ts';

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
    expect(headers).toContain(`Content-Security-Policy: ${PUBLIC_CSP}\n`);
    expect(caddy).toContain(`Content-Security-Policy "${PUBLIC_CSP}"`);
    expect(PUBLIC_CSP).not.toMatch(/unsafe-eval|\*/);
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
});

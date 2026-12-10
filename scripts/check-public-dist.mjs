/**
 * Phase 8 (ops PRE-BUILD D2/D3): the public (anonymous) build must contain no way to reach our
 * servers, no source map and no private data. `scanPublicDist(dir)` returns one finding per problem
 * (empty = clean); the CLI (`node scripts/check-public-dist.mjs <dir>`) prints them and exits 1.
 * The build script runs it after every `npm run build:public`; its tests plant offending files.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { scanUnoTraces } from './lib/hex-patterns.mjs';

/**
 * Server routes the anonymous bundle must never contain (D3: client code is tree-shaken out). A route
 * starts a path: `docs/runtime/R1-REPORT.md` (a plain documentation reference in a board note) is not
 * a request, `'/runtime/health'` is.
 */
const ROUTE_START = String.raw`(?<![A-Za-z0-9_.~-])`;
export const FORBIDDEN_STRINGS = [
  ['/build/v1', new RegExp(ROUTE_START + '/build/v1')],
  ['/runtime/', new RegExp(ROUTE_START + '/runtime/')],
  ['/oauth2', new RegExp(ROUTE_START + '/oauth2')],
  ['/admin-api', new RegExp(ROUTE_START + '/admin-api')],
  ['/assist', new RegExp(ROUTE_START + '/assist')],
  // Route markers that survive minification: a quoted base ("/runtime", `/build/`), a streaming
  // client and the "/v1" tail clients append to a base URL (`${base}/v1/...`).
  ['quoted route base', /["'`]\/(?:build|runtime|assist|admin-api|oauth2)["'`/]/],
  ['EventSource', /\bEventSource\b/],
  ['"/v1 URL fragment', /\}\/v1\b|["'`]\/v1\b/],
  ['sourceMappingURL', /sourceMappingURL/],
  ['__TBI_BUILD__', /__TBI_BUILD__/],
  ['VITE_FEEDBACK_URL', /VITE_FEEDBACK_URL/],
];

/** Files that must not be in the output at all. */
export const FORBIDDEN_FILES = [
  /\.map$/i,
  /^version\.json$/,
  /^\.env/,
  // D16 (DEC-53): no firmware image of any kind in the public bundle.
  /\.(?:hex|ihex|ihx|elf|eep)$/i,
];

/**
 * D16: Intel HEX text (a record line, or records joined with an escaped newline inside a string) and
 * a long unbroken hex or base64 blob inlined in a script (a firmware image smuggled as a literal).
 * Typical bundle data (colour tables, short hashes, the dotted vendor lists) stays far below the limits.
 */
export const HEX_PATTERNS = [
  ['Intel HEX record', /(?:^|\\n|["'`])\s*:[0-9A-Fa-f]{10,}/m],
  ['long hex blob', /[0-9A-Fa-f]{400,}/],
  ['long base64 blob', /[A-Za-z0-9+/]{3000,}={0,2}/],
];

/** D12: the access-mode marker and the CSP the public build must carry in index.html. */
export const MARKER_RE = /<meta\s+name="tbi-access-mode"\s+content="anonymous"\s*\/?>/i;
export const CSP_RE = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i;

/** Private-data shapes (the same families the safe-push scan looks for). */
export const PRIVATE_PATTERNS = [
  [
    'mail address',
    /[A-Za-z0-9._%+-]+@(?:gmail|googlemail|hotmail|outlook|yahoo|icloud)\.[a-z]{2,}/i,
  ],
  // Only where an address is written as one (after a quote, `//` or `@`): vendor tables of dotted hex are not.
  [
    'private IPv4',
    /(?:\/\/|@|["'`])(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}(?![\d.])/,
  ],
  ['home path', /\/home\/[a-z][a-z0-9_-]*\//i],
  ['secret key', /-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-[A-Za-z0-9]{20,}|\bghp_[A-Za-z0-9]{20,}/],
  [
    'token (github, anthropic, aws, slack, google)',
    new RegExp(
      [
        String.raw`\bgithub_pat_[A-Za-z0-9_]{20,}`,
        String.raw`\bgho_[A-Za-z0-9]{20,}`,
        String.raw`\bsk-ant-[A-Za-z0-9_-]{10,}`,
        String.raw`\bAKIA[0-9A-Z]{16}\b`,
        String.raw`\bxox[abpr]-[A-Za-z0-9-]{10,}`,
        String.raw`\bAIza[0-9A-Za-z_-]{35}`,
      ].join('|'),
    ),
  ],
  [
    'secret literal',
    // Built from fragments so this source line does not itself trip the safe-push scan.
    new RegExp(
      [
        'client_' + 'secret',
        'cookie[_-]' + 'secret',
        'pass' + String.raw`word\s*=\s*["'\x60]?[^\s"'\x60&;,)]{3,}`,
      ].join('|'),
      'i',
    ),
  ],
];

/**
 * Optional extra patterns kept OUTSIDE the repo (private names must never be committed): if
 * TBI_PUBLIC_SCAN_EXTRA points to a file, each non-empty line not starting with # is a regex.
 */
const EXTRA_MAX_BYTES = 64 * 1024;
const EXTRA_MAX_LINES = 200;

function extraPatterns() {
  const file = process.env.TBI_PUBLIC_SCAN_EXTRA;
  if (!file) return [];
  // A wrong file (a binary, a log) must fail clearly, not be read whole or run as thousands of regexes.
  const st = statSync(file); // follows symlinks: a link to a FIFO or /dev/zero is not a regular file either
  if (!st.isFile()) throw new Error(`TBI_PUBLIC_SCAN_EXTRA: ${file} is not a regular file`);
  const size = st.size;
  if (size > EXTRA_MAX_BYTES)
    throw new Error(
      `TBI_PUBLIC_SCAN_EXTRA: file is ${size} bytes, the limit is ${EXTRA_MAX_BYTES}`,
    );
  const lines = readFileSync(file, 'utf8').replace(/\n$/, '').split('\n');
  if (lines.length > EXTRA_MAX_LINES)
    throw new Error(
      `TBI_PUBLIC_SCAN_EXTRA: file has ${lines.length} lines, the limit is ${EXTRA_MAX_LINES}`,
    );
  return lines
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => ['extra pattern', new RegExp(l, 'i')]);
}

const TEXT = /\.(?:js|mjs|css|html|json|svg|txt|webmanifest|map)$/i;

function* walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

/** @returns {{file: string, problem: string}[]} */
export function scanPublicDist(dir) {
  const findings = [];
  const privatePatterns = [...PRIVATE_PATTERNS, ...extraPatterns()];
  if (!existsSync(join(dir, 'index.html')))
    findings.push({ file: 'index.html', problem: 'missing' });
  for (const path of walk(dir)) {
    const file = relative(dir, path);
    const base = file.split('/').pop();
    if (FORBIDDEN_FILES.some((re) => re.test(base)))
      findings.push({ file, problem: 'forbidden file' });
    if (!TEXT.test(base)) continue;
    const text = readFileSync(path, 'utf8');
    if (file === 'index.html') {
      if (!MARKER_RE.test(text))
        findings.push({ file, problem: 'access-mode marker is not anonymous' });
      if (!CSP_RE.test(text)) findings.push({ file, problem: 'no Content-Security-Policy meta' });
    }
    if (!/\.css$/i.test(base)) {
      for (const [name, re] of HEX_PATTERNS)
        if (re.test(text)) findings.push({ file, problem: `firmware-like data: ${name}` });
    }
    for (const [name, re] of FORBIDDEN_STRINGS) {
      if (re.test(text)) findings.push({ file, problem: `contains "${name}"` });
    }
    for (const [name, re] of privatePatterns) {
      if (re.test(text)) findings.push({ file, problem: `private data: ${name}` });
    }
  }
  findings.push(...scanUnoTraces(dir)); // PLAN-UNO P7 S1 R3: no program image, flag or avr8js code
  return findings;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('usage: node scripts/check-public-dist.mjs <dist dir>');
    process.exit(2);
  }
  let findings;
  try {
    findings = scanPublicDist(dir);
  } catch (e) {
    console.error(`public dist: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(2);
  }
  for (const f of findings) console.error(`public dist: ${f.file}: ${f.problem}`);
  if (findings.length > 0) process.exit(1);
  console.log(`public dist clean: ${dir}`);
}

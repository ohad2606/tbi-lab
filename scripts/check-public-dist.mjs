/**
 * Phase 8 (ops PRE-BUILD D2/D3): the public (anonymous) build must contain no way to reach our
 * servers, no source map and no private data. `scanPublicDist(dir)` returns one finding per problem
 * (empty = clean); the CLI (`node scripts/check-public-dist.mjs <dir>`) prints them and exits 1.
 * The build script runs it after every `npm run build:public`; its tests plant offending files.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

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
  ['sourceMappingURL', /sourceMappingURL/],
  ['__TBI_BUILD__', /__TBI_BUILD__/],
  ['VITE_FEEDBACK_URL', /VITE_FEEDBACK_URL/],
];

/** Files that must not be in the output at all. */
export const FORBIDDEN_FILES = [/\.map$/i, /^version\.json$/, /^\.env/];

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
];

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
  for (const path of walk(dir)) {
    const file = relative(dir, path);
    const base = file.split('/').pop();
    if (FORBIDDEN_FILES.some((re) => re.test(base)))
      findings.push({ file, problem: 'forbidden file' });
    if (!TEXT.test(base)) continue;
    const text = readFileSync(path, 'utf8');
    for (const [name, re] of FORBIDDEN_STRINGS) {
      if (re.test(text)) findings.push({ file, problem: `contains "${name}"` });
    }
    for (const [name, re] of PRIVATE_PATTERNS) {
      if (re.test(text)) findings.push({ file, problem: `private data: ${name}` });
    }
  }
  return findings;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('usage: node scripts/check-public-dist.mjs <dist dir>');
    process.exit(2);
  }
  const findings = scanPublicDist(dir);
  for (const f of findings) console.error(`public dist: ${f.file}: ${f.problem}`);
  if (findings.length > 0) process.exit(1);
  console.log(`public dist clean: ${dir}`);
}

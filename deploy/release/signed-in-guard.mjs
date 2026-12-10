/**
 * Phase 8 S3 (ops PRE-BUILD D11, D12): the signed-in deploy scripts must never ship the anonymous
 * (no sign-in) build, nor build with its switch inherited from the shell or an app/.env* file.
 *   node deploy/release/signed-in-guard.mjs env  <app dir>   exit 1 if VITE_ACCESS_MODE is set in an .env* file
 *   node deploy/release/signed-in-guard.mjs dist <dist dir>  exit 1 if index.html carries the anonymous marker
 * (The scripts also run the build with `env -u VITE_ACCESS_MODE`, so the process environment is cleared.)
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MARKER = /<meta\s[^>]*name=["']tbi-access-mode["']/i;

export function envFileProblems(appDir) {
  return readdirSync(appDir)
    .filter((n) => n.startsWith('.env'))
    .filter((n) =>
      /^\s*(?:export\s+)?VITE_ACCESS_MODE\s*=/m.test(readFileSync(join(appDir, n), 'utf8')),
    )
    .map((n) => `${n} sets VITE_ACCESS_MODE`);
}

export function distProblems(distDir) {
  const index = join(distDir, 'index.html');
  if (!existsSync(index)) return [`${index} is missing`];
  return MARKER.test(readFileSync(index, 'utf8'))
    ? ['index.html is the anonymous (no sign-in) build']
    : [];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [mode, dir] = process.argv.slice(2);
  const problems =
    mode === 'env' && dir
      ? envFileProblems(dir)
      : mode === 'dist' && dir
        ? distProblems(dir)
        : null;
  if (problems === null) {
    console.error('usage: signed-in-guard.mjs env <app dir> | dist <dist dir>');
    process.exit(2);
  }
  for (const p of problems) console.error(`signed-in build refused: ${p}`);
  process.exit(problems.length > 0 ? 1 : 0);
}

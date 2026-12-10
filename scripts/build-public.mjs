/**
 * `npm run build:public` (Phase 8 S1, ops PRE-BUILD D1): builds the anonymous (no sign-in) bundle.
 * The environment is an explicit allow-list: VITE_ACCESS_MODE=anonymous is the only VITE_* value
 * the build may see, in the process environment or in an app/.env* file. Anything else (a DEV host,
 * a feedback form, a sign-out URL...) fails the build instead of leaking into a public artefact.
 * The output (app/dist-public, or the directory given as the first argument, relative to app/) is then scanned
 * (scripts/check-public-dist.mjs); a finding fails the command. Nothing is published.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { scanPublicDist } from './check-public-dist.mjs';

export const ALLOWED_VITE_ENV = { VITE_ACCESS_MODE: 'anonymous' };

/** Throws when a VITE_* variable other than the allow-list is set (env object or .env file lines). */
export function assertPublicEnv(env, envFileTexts = []) {
  const bad = [];
  for (const [k, v] of Object.entries(env)) {
    if (!k.startsWith('VITE_')) continue;
    if (k in ALLOWED_VITE_ENV && v === ALLOWED_VITE_ENV[k]) continue;
    bad.push(k);
  }
  for (const text of envFileTexts) {
    for (const m of text.matchAll(/^\s*(?:export\s+)?(VITE_[A-Za-z0-9_]*)\s*=/gm))
      bad.push(`${m[1]} (env file)`);
  }
  if (bad.length > 0) {
    throw new Error(
      `build:public refuses to run: unexpected ${[...new Set(bad)].join(', ')}. ` +
        `Only VITE_ACCESS_MODE=anonymous is allowed; unset the others.`,
    );
  }
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const app = join(root, 'app');
  const outDir = resolve(app, process.argv[2] ?? 'dist-public');
  const envFiles = readdirSync(app)
    .filter((n) => n.startsWith('.env'))
    .map((n) => readFileSync(join(app, n), 'utf8'));
  const env = { ...process.env };
  assertPublicEnv(env, envFiles);
  env.VITE_ACCESS_MODE = 'anonymous';
  const run = spawnSync('npx', ['vite', 'build', '--outDir', outDir, '--emptyOutDir'], {
    cwd: app,
    env,
    stdio: 'inherit',
  });
  if (run.status !== 0) process.exit(run.status ?? 1);
  if (!existsSync(outDir)) throw new Error(`no output at ${outDir}`);
  const findings = scanPublicDist(outDir);
  for (const f of findings) console.error(`public dist: ${f.file}: ${f.problem}`);
  if (findings.length > 0) process.exit(1);
  console.log(`build:public ok: ${outDir} (scan clean)`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  }
}

/**
 * `npm run build:public` (Phase 8 S1, ops PRE-BUILD D1): builds the anonymous (no sign-in) bundle.
 * The environment is an explicit allow-list: VITE_ACCESS_MODE=anonymous is the only VITE_* value
 * the build may see, in the process environment or in an app/.env* file. Anything else (a DEV host,
 * a feedback form, a sign-out URL...) fails the build instead of leaking into a public artefact.
 * The output (app/dist-public, or the directory given as the first argument, relative to app/) is then scanned
 * (scripts/check-public-dist.mjs); a finding fails the command. `--base=<./ or /path/>` (validated, D13). Nothing is published.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { scanPublicDist } from './check-public-dist.mjs';

/**
 * D13: the public path prefix comes only from the `--base=` argument (never from the environment)
 * and is one of `./` (relative: any host or sub-path) or an absolute path of lowercase segments.
 */
export const DEFAULT_BASE = './';
export function validateBase(base) {
  if (base === './' || /^\/([a-z0-9-]+\/)*$/.test(base)) return base;
  throw new Error(
    `build:public: invalid --base ${JSON.stringify(base).slice(0, 60)}: use ./ or a path like /lab/`,
  );
}

/** Splits argv into the optional out dir and the validated base. */
export function parseArgs(argv) {
  let out;
  let base = DEFAULT_BASE;
  for (const a of argv) {
    if (a.startsWith('--base=')) base = validateBase(a.slice(7));
    else if (a.startsWith('-')) throw new Error(`build:public: unknown option ${a.slice(0, 40)}`);
    else if (out === undefined) out = a;
    else throw new Error('build:public: only one output directory');
  }
  return { out, base };
}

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
  const args = parseArgs(process.argv.slice(2));
  const outDir = resolve(app, args.out ?? 'dist-public');
  const envFiles = readdirSync(app)
    .filter((n) => n.startsWith('.env'))
    .map((n) => readFileSync(join(app, n), 'utf8'));
  const env = { ...process.env };
  assertPublicEnv(env, envFiles);
  env.VITE_ACCESS_MODE = 'anonymous';
  env.NODE_ENV = 'production'; // never a test/development bundle, whatever the caller's shell says
  const run = spawnSync(
    'npx',
    ['vite', 'build', '--outDir', outDir, '--emptyOutDir', `--base=${args.base}`],
    {
      cwd: app,
      env,
      stdio: 'inherit',
    },
  );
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

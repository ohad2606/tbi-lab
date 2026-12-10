#!/usr/bin/env node
/**
 * Production boundary guard (Sprint 2, A12): production code must never import from
 * experiments/. Feasibility code enters production only by deliberate promotion (a copy with
 * its tests), never by reference. Runs in CI as part of `npm run lint`.
 *
 * PLAN-UNO Phase 7 S1 (ops PRE-BUILD R7), the Uno run's edges:
 *   - only app/src/uno/** imports @tbi-lab/mcu;
 *   - app/src/uno/** imports nothing from runtime/client, gate, accessMode, programs (build) or
 *     assist/admin (it has no way to reach our servers);
 *   - packages/mcu imports nothing from app or runtime, and has no network API (fetch, XHR,
 *     WebSocket, EventSource).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOTS = ['app', 'admin-app', 'packages', 'runtime'];
const SKIP = new Set(['node_modules', 'dist']);
const IMPORT =
  /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"]/g;
const NETWORK_API = /\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b/;
/** What the Uno code must not reach: anything that talks to our servers or gates access. */
const UNO_FORBIDDEN =
  /(^|\/)(runtime\/|gate(\.js)?$|accessMode(\.js)?$|programs\/|assist\/|admin\/|admin\.js$)|^@tbi-lab\/(assist|admin-client)(\/|$)/;

const posix = (p) => p.split('\\').join('/');

/** @returns {string[]} one line per violation, for the tree under `base` (default: cwd). */
export function findViolations(base = '.', roots = ROOTS) {
  const violations = [];
  function walk(dir) {
    for (const name of readdirSync(dir)) {
      if (SKIP.has(name)) continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx|js|mjs)$/.test(name)) check(path, readFileSync(path, 'utf8'));
    }
  }
  function check(path, source) {
    const rel = posix(relative(base, path));
    const inUno = rel.startsWith('app/src/uno/');
    const inMcu = rel.startsWith('packages/mcu/');
    for (const m of source.matchAll(IMPORT)) {
      const spec = m[1] ?? m[2] ?? m[3] ?? m[4];
      if (!spec) continue;
      if (/(^|\/)experiments(\/|$)/.test(spec)) violations.push(`${rel}: ${spec} (experiments/)`);
      if (/^@tbi-lab\/mcu(\/|$)/.test(spec) && !inUno && !inMcu)
        violations.push(`${rel}: ${spec} (only app/src/uno/** may import @tbi-lab/mcu)`);
      if (inUno && UNO_FORBIDDEN.test(spec))
        violations.push(`${rel}: ${spec} (app/src/uno/** must not reach a server or the gate)`);
      if (inMcu && /(^|\/)(app|runtime|admin-app)\/|^@tbi-lab\/app/.test(spec))
        violations.push(`${rel}: ${spec} (packages/mcu must not import app or runtime)`);
    }
    if (inMcu && /\/src\//.test(rel) && NETWORK_API.test(source))
      violations.push(`${rel}: network API (packages/mcu has no network access)`);
  }
  for (const root of roots) {
    try {
      walk(join(base, root));
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
  return violations;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const violations = findViolations();
  if (violations.length) {
    console.error('Boundary violations:\n  ' + violations.join('\n  '));
    process.exit(1);
  }
  console.log(
    `boundary check: ${ROOTS.join(', ')} import nothing from experiments/; Uno edges respected`,
  );
}

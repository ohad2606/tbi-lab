/**
 * PLAN-UNO Phase 3 s5, ops C14 (owner DEC-53): the Uno HEX download switch is OFF by
 * construction. Its name appears in exactly one tracked file, the module that reads it
 * (runtime/builder/http.ts, once, as the constant), so no deploy script, systemd unit, env
 * sample, s8/install.sh, CI workflow or runtime test can set it; the in-process unit tests set it
 * only through the exported constant. Turning it on anywhere is an owner decision.
 *
 * C15: no client code calls the route: the app and the packages name `/artifacts/` only for the
 * lease (`/artifacts/<sha>/lease`) and the prebuilt upload (`/artifacts`).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { UNO_HEX_DOWNLOAD_FLAG } from '../http.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);

/** Text of a tracked file (null: binary, large, or deleted in the work tree). */
function text(file: string): string | null {
  try {
    if (statSync(join(ROOT, file)).size > 4 * 1024 * 1024) return null;
    const b = readFileSync(join(ROOT, file));
    return b.includes(0) ? null : b.toString('utf8');
  } catch {
    return null;
  }
}

describe('C14: the HEX download switch is off by construction', () => {
  it('the repository is visible to this test', () => {
    expect(tracked).toContain('runtime/builder/http.ts');
    expect(tracked.some((f) => f.startsWith('deploy/'))).toBe(true);
    expect(tracked.some((f) => f.startsWith('.github/workflows/'))).toBe(true);
  });

  it('its name is in one tracked file only, the reader, exactly once', () => {
    const holders = tracked.filter((f) => text(f)?.includes(UNO_HEX_DOWNLOAD_FLAG));
    expect(holders).toEqual(['runtime/builder/http.ts']);
    const src = text('runtime/builder/http.ts')!;
    expect(src.split(UNO_HEX_DOWNLOAD_FLAG).length - 1).toBe(1);
    expect(src).toContain(`export const UNO_HEX_DOWNLOAD_FLAG = '${UNO_HEX_DOWNLOAD_FLAG}';`);
  });

  it('nothing spells it split or lower-case to set it (deploy, units, env samples, CI, tests)', () => {
    const loose = /uno[_-]?hex[_-]?download\s*[=:]/i;
    const hits = tracked.filter(
      (f) => f !== 'runtime/builder/http.ts' && loose.test(text(f) ?? ''),
    );
    expect(hits).toEqual([]);
  });
});

describe('C15: no client code calls the download route', () => {
  it('app and packages name /artifacts/ only for the lease', () => {
    const client = tracked.filter(
      (f) => /^(app\/src|packages\/[^/]+\/src)\//.test(f) && /\.(ts|tsx|js|mjs|vue)$/.test(f),
    );
    expect(client.length).toBeGreaterThan(0);
    const calls: string[] = [];
    for (const f of client) {
      const t = text(f) ?? '';
      for (const m of t.matchAll(/artifacts\/[^\s'"`]*/g))
        if (!/^artifacts\/\$\{[A-Za-z0-9_.]+\}\/lease$/.test(m[0])) calls.push(`${f}: ${m[0]}`);
    }
    expect(calls).toEqual([]);
  });
});

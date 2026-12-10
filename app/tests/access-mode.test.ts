/**
 * Phase 8 S1: the anonymous (public) build makes no request to our servers. These tests pin the
 * pieces: the flag parser, the fail-closed gateFetch, the server-backed features that switch off,
 * and a source scan that stops a new fetch caller from bypassing the rule. The built bundle itself
 * is checked by scripts/tests/public-build.test.mjs and app/e2e/anonymous-zero-requests.spec.ts.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACCESS_MODE, parseAccessMode } from '../src/accessMode.js';
import { AnonymousBlockedError, gateFetch, isSignedOut, resetGateForTests } from '../src/gate.js';
import { expectLibraryFetchPinned } from './helpers/libraryFetchPin.js';
import { ProgramBuilds } from '../src/programs/state.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  resetGateForTests();
});

describe('parseAccessMode', () => {
  it.each([
    [undefined, 'signed-in'],
    ['', 'signed-in'],
    ['anonymous', 'anonymous'],
    ['Anonymous', 'signed-in'],
    [' anonymous', 'signed-in'],
    ['public', 'signed-in'],
    [1, 'signed-in'],
  ] as const)('%j -> %s', (value, mode) => {
    expect(parseAccessMode(value)).toBe(mode);
  });

  it('is signed-in when the flag is not set (today’s behaviour)', () => {
    expect(ACCESS_MODE).toBe('signed-in');
  });
});

describe('gateFetch in the anonymous build', () => {
  it('rejects before it calls fetch, whatever the URL', async () => {
    vi.stubEnv('VITE_ACCESS_MODE', 'anonymous');
    const fetchFn = vi.fn(async () => new Response('{}'));
    for (const url of ['/runtime/health', '/build/v1/x', '/version.json', 'https://example.com/']) {
      await expect(gateFetch(url, undefined, undefined, fetchFn)).rejects.toBeInstanceOf(
        AnonymousBlockedError,
      );
    }
    expect(fetchFn).not.toHaveBeenCalled();
    expect(isSignedOut()).toBe(false); // a refusal is not a 401: no "signed out" banner
  });

  it('is unchanged in the signed-in build (flag unset or other)', async () => {
    for (const v of [undefined, 'something-else']) {
      vi.stubEnv('VITE_ACCESS_MODE', v as string);
      const fetchFn = vi.fn(async () => new Response('{}'));
      await gateFetch('/x', undefined, undefined, fetchFn);
      expect(fetchFn).toHaveBeenCalledTimes(1);
    }
  });
});

describe('server-backed features are off in the anonymous build', () => {
  it('drops sign-out, problem reports and the administration even when asked for', async () => {
    vi.stubEnv('VITE_ACCESS_MODE', 'anonymous');
    vi.stubEnv('VITE_SIGN_OUT_URL', '/oauth2/sign_out');
    vi.stubEnv('VITE_PROBLEM_REPORTS', '1');
    vi.stubEnv('VITE_ADMIN_UI', 'full');
    vi.resetModules();
    const d = await import('../src/deployment.js');
    expect(d.SIGN_OUT_URL).toBeNull();
    expect(d.PROBLEM_REPORTS).toBe(false);
    expect(d.ADMIN_UI).toBe('off');
  });

  it('keeps them in the signed-in build', async () => {
    vi.stubEnv('VITE_SIGN_OUT_URL', '/oauth2/sign_out');
    vi.stubEnv('VITE_PROBLEM_REPORTS', '1');
    vi.stubEnv('VITE_ADMIN_UI', 'full');
    vi.resetModules();
    const d = await import('../src/deployment.js');
    expect(d.SIGN_OUT_URL).toBe('/oauth2/sign_out');
    expect(d.PROBLEM_REPORTS).toBe(true);
    expect(d.ADMIN_UI).toBe('full');
  });

  it('has no build client: Build is not available', () => {
    const builds = new ProgramBuilds({ client: null, sessionActive: () => false });
    expect(builds.available).toBe(false);
  });
});

/** Every file that may send a request, as a reviewed list (ops D5). Add one only with a review. */
const FETCH_ALLOWLIST = [
  'app/src/gate.ts', // gateFetch: the one background fetch; refuses in the anonymous build
  'app/src/views/scene3d/assets/library.ts', // plain same-origin fetch of the BUNDLED glb only (isBundledAsset); other URLs use gateFetch
  'app/src/updateCheck.ts', // calls the injected fetch (UpdateBanner passes gateFetch); not mounted anonymously
];
const REQUEST_APIS =
  /(?<![\w$.])fetch\s*\(|\.fetch\s*\(|\[\s*['"`]fetch['"`]\s*\]|\bnew\s+Image\s*\(|(?<![\w$.])import\s*\(\s*[^'"`\s)]|rel\s*=\s*["']prefetch["']|\bXMLHttpRequest\b|\bEventSource\b|\bWebSocket\b|sendBeacon|importScripts\s*\(|serviceWorker\s*\.\s*register/;

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== 'node_modules' && name !== 'dist' && name !== 'tests') out.push(...sources(p));
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) out.push(p);
  }
  return out;
}

describe('request call sites', () => {
  const root = join(__dirname, '..', '..');
  it('only the reviewed files call fetch or another request API', () => {
    const hits: string[] = [];
    for (const dir of [
      'app/src',
      'packages/domain/src',
      'packages/engine/src',
      'packages/mcu/src',
    ]) {
      // A missing directory fails the test: the scan must never silently cover less.
      const files = sources(join(root, dir));
      for (const file of files) {
        const code = readFileSync(file, 'utf8')
          .split('\n')
          .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
          .join('\n');
        if (REQUEST_APIS.test(code)) hits.push(relative(root, file));
      }
    }
    expect(hits.sort()).toEqual([...FETCH_ALLOWLIST].sort());
  });

  it('library.ts (the exempt file) has exactly one fetch, for bundled ?url assets, and no other request API', () => {
    const root2 = join(__dirname, '..', '..');
    const source = readFileSync(join(root2, 'app/src/views/scene3d/assets/library.ts'), 'utf8');
    expectLibraryFetchPinned(source);
    const rest = source
      .split('\n')
      .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l) && !l.includes('? fetch(url) : gateFetch(url)'))
      .join('\n');
    expect(REQUEST_APIS.test(rest)).toBe(false);
  });

  it('the simulation worker entry has no request API', () => {
    const worker = readFileSync(join(root, 'app/src/sim/worker.ts'), 'utf8');
    expect(REQUEST_APIS.test(worker)).toBe(false);
  });
});

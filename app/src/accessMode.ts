/**
 * Access mode (Phase 8, slice S1), fixed at build time by VITE_ACCESS_MODE.
 *
 * - `anonymous`: the public build (`npm run build:public`). No sign-in, and the page sends no request
 *   to any server of ours: no update check, no runtime, build, assist or admin calls. Everything that
 *   needs a server is absent or refused (gate.ts: gateFetch rejects before it calls fetch).
 * - anything else, or unset: today's signed-in behaviour, unchanged.
 *
 * It is a build flag, not runtime detection: detecting it needs a request. Every use site tests
 * `import.meta.env.VITE_ACCESS_MODE === 'anonymous'` literally (like VITE_TBI_ENV, deployment.ts),
 * so the bundler removes the signed-in-only code from the public build; the dist scan
 * (scripts/check-public-dist.mjs) proves it. This module only parses the value for tests and docs.
 */
export type AccessMode = 'signed-in' | 'anonymous';

/** Only the exact value (no trimming, like the literal tests at the use sites) `anonymous` selects the anonymous build; junk falls back to signed-in. */
export function parseAccessMode(value: unknown): AccessMode {
  return typeof value === 'string' && value === 'anonymous' ? 'anonymous' : 'signed-in';
}

export const ACCESS_MODE: AccessMode = parseAccessMode(import.meta.env.VITE_ACCESS_MODE);

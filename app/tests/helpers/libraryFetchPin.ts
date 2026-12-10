import { expect } from 'vitest';

export const REQUEST_APIS =
  /(?<![\w$.])fetch\s*\(|\.fetch\s*\(|\[\s*['"`]fetch['"`]\s*\]|\bnew\s+Image\s*\(|(?<![\w$.])import\s*\(\s*[^'"`\s)]|rel\s*=\s*["']prefetch["']|\bXMLHttpRequest\b|\bEventSource\b|\bWebSocket\b|sendBeacon|importScripts\s*\(|serviceWorker\s*\.\s*register/;

const PINNED = 'isBundledAsset(url) ? fetch(url) : gateFetch(url)';

/** Shared by os11-gate.test.ts and access-mode.test.ts: the exemption for library.ts is this and nothing wider. */
export function expectLibraryFetchPinned(source: string): void {
  const code = source.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '');
  // Exactly one pinned call. Remove ONLY that exact text, then nothing else in the file may use a
  // request API: a second API on the same line (sendBeacon, XMLHttpRequest, ...) is not exempted.
  expect(code.split(PINNED).length - 1).toBe(1);
  const rest = code.replace(PINNED, '');
  expect(REQUEST_APIS.test(rest)).toBe(false);
  expect(/\bfetch\b/.test(rest)).toBe(false); // also aliases (const f = fetch) and window.fetch
  expect(/\bimport\s*\(/.test(rest)).toBe(false); // any dynamic import, literal URL included
  expect(/\bnew\s+Worker\b/.test(rest)).toBe(false);
  // Every SOURCES value is a Vite ?url import (a fingerprinted file of our own bundle).
  const urlImports = new Set(
    [...code.matchAll(/^import (\w+) from '[^']+\?url';/gm)].map((m) => m[1]),
  );
  const block = /const SOURCES[^=]*=\s*\{([\s\S]*?)\};/.exec(code)?.[1] ?? '';
  expect(block).not.toMatch(/\.\.\./); // no spread of an outside object into SOURCES
  // SOURCES is only declared and read through Object.entries(SOURCES): any other use (a write, an alias, a cast) fails.
  const uses = code.replace(/const SOURCES\b/, '').replace(/Object\.entries\(SOURCES\)/g, '');
  expect(/\bSOURCES\b/.test(uses)).toBe(false);
  const values = [...block.matchAll(/:\s*([^,\s]+)\s*,?/g)].map((m) => m[1]!);
  expect(values.length).toBeGreaterThan(0);
  for (const v of values) expect(urlImports.has(v)).toBe(true);
}

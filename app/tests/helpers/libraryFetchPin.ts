import { expect } from 'vitest';

/** Shared by os11-gate.test.ts and access-mode.test.ts: the exemption for library.ts is this and nothing wider. */
export function expectLibraryFetchPinned(source: string): void {
  const code = source.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '');
  const calls = code.match(/(^|[^.\w])fetch\(/gm) ?? [];
  expect(calls).toHaveLength(1);
  expect(code).toMatch(/isBundledAsset\(url\) \? fetch\(url\) : gateFetch\(url\)/);
  // Every SOURCES value is a Vite ?url import (a fingerprinted file of our own bundle).
  const urlImports = new Set(
    [...code.matchAll(/^import (\w+) from '[^']+\?url';/gm)].map((m) => m[1]),
  );
  const block = /const SOURCES[^=]*=\s*\{([\s\S]*?)\};/.exec(code)?.[1] ?? '';
  const values = [...block.matchAll(/:\s*([^,\s]+)\s*,?/g)].map((m) => m[1]!);
  expect(values.length).toBeGreaterThan(0);
  for (const v of values) expect(urlImports.has(v)).toBe(true);
}

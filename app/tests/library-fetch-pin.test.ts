import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { expectLibraryFetchPinned } from './helpers/libraryFetchPin.js';

const real = readFileSync(join(__dirname, '..', 'src/views/scene3d/assets/library.ts'), 'utf8');
const PIN = 'isBundledAsset(url) ? fetch(url) : gateFetch(url)';

describe('the library.ts fetch pin catches every bypass (ops L1)', () => {
  it('passes on the real file', () => {
    expect(() => expectLibraryFetchPinned(real)).not.toThrow();
  });

  const inline = (extra: string) => real.replace(PIN, `${PIN}); ${extra}; void (0`);
  const bypasses: [string, string][] = [
    ['sendBeacon on the pinned line', inline("navigator.sendBeacon('/x')")],
    ['XMLHttpRequest on the pinned line', inline('new XMLHttpRequest()')],
    ['WebSocket on the pinned line', inline("new WebSocket('wss://x')")],
    ['EventSource on the pinned line', inline("new EventSource('/x')")],
    ['import() on the pinned line', inline("import('https://x/y.js')")],
    ['a second fetch on the pinned line', inline('fetch(url)')],
    ['an aliased fetch', `${real}\nconst f = fetch;\nvoid f;\n`],
    ['window.fetch', `${real}\nvoid window.fetch('/x');\n`],
    ['a dynamic import with a literal URL', `${real}\nvoid import('https://x/y.js');\n`],
    ['a spread into SOURCES', real.replace(/(const SOURCES[^=]*=\s*\{)/, '$1 ...EXTRA,')],
    [
      'a later write to SOURCES',
      `${real}\n(SOURCES as Record<string, string>)['a'] = 'https://x';\n`,
    ],
    [
      'a literal URL value in SOURCES',
      real.replace(/(const SOURCES[^=]*=\s*\{)/, "$1 x: 'https://x',"),
    ],
  ];
  it.each(bypasses)('fails on %s', (_name, source) => {
    expect(() => expectLibraryFetchPinned(source)).toThrow();
  });
});

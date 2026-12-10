/**
 * PLAN-UNO Phase 7 S1 (ops PRE-BUILD R3): what a built bundle must never contain while the Uno run is
 * dev-only (Uno-specific names; Intel HEX records are HEX_PATTERNS of check-public-dist). One shared list, used by the public-build scan (scripts/check-public-dist.mjs) and the
 * release scan (deploy/release/check-dist.mjs). Each entry is [name, RegExp].
 *
 * The flag branch is removed from every production build (app/src/uno/flag.ts); these patterns
 * prove it did not leak: a program image, the fixture path, the flag, the Worker name, avr8js code.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

export const UNO_TRACE_PATTERNS = [
  // Generic Intel HEX / hex-blob scanning is HEX_PATTERNS in scripts/check-public-dist.mjs (Phase 8 S3).
  ['the blink fixture first record', /:100000000C945C00/],
  ['blink.hex', /blink\.hex/],
  ['tests/fixtures', /tests\/fixtures/],
  ['VITE_UNO_DEV', /VITE_UNO_DEV/],
  ['tbi-lab-uno', /tbi-lab-uno/],
  ['avr8js', /avr8js/i],
  ['avr8js peripherals', /\bAVR(?:IOPort|Timer|USART|TWI|ADC|EEPROM|SPI)\b|\bavrInstruction\b/],
];

/** Source paths a bundle's source map must not list when the Uno run is not in the build. */
/**
 * flag.ts and launcher.tsx are the two inert stubs every build carries (the flag test and a component
 * that renders nothing without it); every other module of src/uno/ and all of packages/mcu are absent.
 */
export const UNO_SOURCE_PATH =
  /(^|\/)(app\/)?src\/uno\/(?!(?:flag\.ts|launcher\.tsx)$)|(^|\/)packages\/mcu\//;

const TEXT = /\.(?:js|mjs|css|html|json|svg|txt|webmanifest)$/i;

function* walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

/** @returns {{file: string, problem: string}[]} one finding per pattern and file (empty = clean). */
export function scanUnoTraces(dir) {
  const findings = [];
  if (!existsSync(dir)) return findings;
  for (const path of walk(dir)) {
    const file = relative(dir, path);
    const base = file.split('/').pop();
    if (/\.hex$/i.test(base)) findings.push({ file, problem: 'a .hex file' });
    if (/\.js\.map$/i.test(base)) {
      const { sources = [] } = JSON.parse(readFileSync(path, 'utf8'));
      for (const s of sources)
        if (UNO_SOURCE_PATH.test(s.replace(/\\/g, '/')))
          findings.push({ file, problem: `source map lists ${s}` });
      continue;
    }
    if (!TEXT.test(base)) continue;
    const text = readFileSync(path, 'utf8');
    for (const [name, re] of UNO_TRACE_PATTERNS)
      if (re.test(text)) findings.push({ file, problem: `contains ${name}` });
  }
  return findings;
}

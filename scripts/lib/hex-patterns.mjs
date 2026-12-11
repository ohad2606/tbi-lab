/**
 * PLAN-UNO Phase 7 S1 (ops PRE-BUILD R3): what a built bundle must never contain while the Uno run is
 * dev-only (Uno-specific names). One shared list, used by the public-build scan (scripts/check-public-dist.mjs)
 * and the release scan (deploy/release/check-dist.mjs). Each entry is [name, RegExp].
 *
 * Phase 8 S4 (ops PRE-BUILD R3-R6): HEX_PATTERNS, the one shared list of firmware-like data, lives here too
 * (check-public-dist.mjs re-exports it). Each entry is [name, {test(text)}]: a RegExp or a linear scanner.
 *
 * The flag branch is removed from every production build (app/src/uno/flag.ts); these patterns
 * prove it did not leak: a program image, the fixture path, the flag, the Worker name, avr8js code.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

export const UNO_TRACE_PATTERNS = [
  // Generic Intel HEX / hex-blob scanning is HEX_PATTERNS below (Phase 8 S3/S4).
  ['the blink fixture first record', /:100000000C945C00/],
  ['blink.hex', /blink\.hex/],
  ['tests/fixtures', /tests\/fixtures/],
  ['VITE_UNO_DEV', /VITE_UNO_DEV/],
  ['tbi-lab-uno', /tbi-lab-uno/],
  ['avr8js', /avr8js/i],
  ['avr8js peripherals', /\bAVR(?:IOPort|Timer|USART|TWI|ADC|EEPROM|SPI)\b|\bavrInstruction\b/],
];

/*
 * Firmware-like data (D16, DEC-53): an Intel HEX record, a long unbroken hex or base64 blob, a byte array,
 * and the AVR interrupt vector table (a run of `jmp` entries: opcode word 0x940C, bytes 0C 94, then a 2-byte
 * address) in hex text, in a byte array or inside decoded base64. Typical bundle data (colour tables, short
 * hashes, the dotted vendor lists) stays far below the limits; one `0c94` inside a hash is not a table.
 * Every pattern is linear in the text size (no nested open-ended quantifiers; tested on 5 MB).
 * A finding names only the rule, never the matched text.
 */
const BASE64_MIN = 512; // a base64 run this long with upper + lower + digit is not an identifier or a word
const BASE64_DECODE_MIN = 24; // shorter runs are not decoded for the vector table
const BASE64_BLOB_MIN = 3000; // a base64 run this long is a payload, whatever it looks like
const BYTES_MIN = 256; // elements of a byte array (all 0..255)

const VECTOR_HEX = /(?:0C94[0-9A-F]{4}){2,}/i;
const B = String.raw`(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d|0x[0-9a-f]{1,2})`;
// A maximal run of byte-valued elements, each followed by a comma. Greedy and unnested: the scan resumes
// after each run, so the cost is linear (a `{255,}` quantifier would retry from every element).
// The run is walked element by element (no `(?:...)+` group: V8 overflows its stack on millions of elements).
const BYTE_START = new RegExp(String.raw`(?<![\w.])${B}(?![\w.])\s*,\s*`, 'gi');
const BYTE_NEXT = new RegExp(String.raw`${B}(?![\w.])\s*,\s*`, 'iy');
/*
 * The same entries written as text: JS escapes (\x0c\x94, \u000c\u0094, \f\x94, any case; the two address bytes
 * may be any escape or character) and spaced hex (0C 94 5C 00 0C 94, one or two separators: space, tab, colon, comma, dash).
 * Fixed-length patterns, so linear. Known limit: a table split by string concatenation ("0C94"+"5C00") is not
 * one run of text; no linear rule is free of false positives there, the size rules catch large payloads.
 */
const ESC_ITEM = String.raw`(?:\\x[0-9a-f]{2}|\\u[0-9a-f]{4}|\\[0-7]{1,3}|\\[^xu0-7]|[^\\])`;
const ESC_JMP = String.raw`(?:\\x0c|\\u000c|\\f)(?:\\x94|\\u0094)`;
const VECTOR_ESCAPED = new RegExp(`${ESC_JMP}${ESC_ITEM}${ESC_ITEM}${ESC_JMP}`, 'i');
const SEP = String.raw`[\s:,-]{0,2}`;
const VECTOR_SPACED = new RegExp(
  String.raw`(?<![0-9a-f])0c${SEP}94${SEP}[0-9a-f]{2}${SEP}[0-9a-f]{2}${SEP}0c${SEP}94(?![0-9a-f])`,
  'i',
);
const VECTOR_BYTES =
  /(?<![\w.])(?:12|0x0c)\s*,\s*(?:148|0x94)\s*,\s*\w{1,4}\s*,\s*\w{1,4}\s*,\s*(?:12|0x0c)\s*,\s*(?:148|0x94)(?![\w.])/i;
const BASE64_RUN = /(?<![A-Za-z0-9+/])[A-Za-z0-9+/]{24,}/g; // anchored at the run start: each run is read once
const DATA_URI_END = /data:[\w.+/-]{1,60};base64,$/;

/** Two consecutive vector-table entries (0C 94 a b 0C 94 c d) anywhere in the bytes. */
function hasVectorTable(buf) {
  for (let i = buf.indexOf(0x0c); i >= 0 && i + 5 < buf.length; i = buf.indexOf(0x0c, i + 1))
    if (buf[i + 1] === 0x94 && buf[i + 4] === 0x0c && buf[i + 5] === 0x94) return true;
  return false;
}

/** The bytes a base64 run decodes to at each of the four possible quad alignments. */
function* decodings(run) {
  for (let k = 0; k < 4 && run.length - k >= 8; k++) yield Buffer.from(run.slice(k), 'base64');
}

/** A real image or font container (PNG, JPEG, GIF, WOFF2) or an SVG document. */
function hasMediaMagic(buf) {
  const head = buf.subarray(0, 8);
  if (head[0] === 0x89 && head.toString('latin1', 1, 4) === 'PNG') return true;
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return true;
  if (head.toString('latin1', 0, 4) === 'GIF8' || head.toString('latin1', 0, 4) === 'wOF2')
    return true;
  return /^\s*(?:<svg[\s>]|<\?xml[\s?])/.test(buf.toString('latin1', 0, 64));
}

/** A real image/font container with no vector table in it (the 'base64 run' exemption, R4). */
function isMediaNoTable(run) {
  const buf = Buffer.from(run, 'base64');
  return hasMediaMagic(buf) && !hasVectorTable(buf);
}

/** Calls fn(run, hasDataUriPrefix) for each base64 run of 24+ characters; the prefix is looked up only for long runs. */
function someBase64(text, fn, prefixFrom = Infinity) {
  for (const m of text.matchAll(BASE64_RUN)) {
    const dataUri =
      m[0].length >= prefixFrom &&
      DATA_URI_END.test(text.slice(Math.max(0, m.index - 80), m.index));
    if (fn(m[0], dataUri)) return true;
  }
  return false;
}

export const HEX_PATTERNS = [
  ['Intel HEX record', /(?:^|\\n|["'`])\s*:[0-9A-Fa-f]{10,}/m],
  ['long hex blob', /(?<![0-9A-Fa-f])[0-9A-Fa-f]{400,}/],
  [
    'long base64 blob',
    {
      // Same exemption as 'base64 run' (R4), for a data: URI only; any other 3000+ run fires.
      test: (text) =>
        someBase64(
          text,
          (run, dataUri) => run.length >= BASE64_BLOB_MIN && !(dataUri && isMediaNoTable(run)),
          BASE64_BLOB_MIN,
        ),
    },
  ],
  ['AVR vector table (hex)', VECTOR_HEX],
  ['AVR vector table (byte array)', VECTOR_BYTES],
  ['AVR vector table (escaped)', VECTOR_ESCAPED],
  ['AVR vector table (spaced hex)', VECTOR_SPACED],
  [
    'AVR vector table (base64)',
    {
      test: (text) =>
        someBase64(text, (run) => {
          if (run.length < BASE64_DECODE_MIN) return false;
          for (const buf of decodings(run)) if (hasVectorTable(buf)) return true;
          return false;
        }),
    },
  ],
  [
    'byte array',
    {
      test(text) {
        BYTE_START.lastIndex = 0;
        for (let m; (m = BYTE_START.exec(text));) {
          let count = 1;
          let end = m.index + m[0].length;
          for (; count < BYTES_MIN - 1; count++) {
            BYTE_NEXT.lastIndex = end;
            const n = BYTE_NEXT.exec(text);
            if (!n) break;
            end += n[0].length;
          }
          if (count >= BYTES_MIN - 1) return true;
          BYTE_START.lastIndex = end; // resume after the run: each element is read once
        }
        return false;
      },
    },
  ],
  [
    'base64 run',
    {
      // A data: URI of a real image/font (and no vector table, which the rule above catches anyway) is exempt.
      test: (text) =>
        someBase64(
          text,
          (run, dataUri) => {
            if (run.length < BASE64_MIN) return false;
            if (!/[A-Z]/.test(run) || !/[a-z]/.test(run) || !/\d/.test(run)) return false;
            if (!dataUri) return true;
            return !isMediaNoTable(run);
          },
          BASE64_MIN,
        ),
    },
  ],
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

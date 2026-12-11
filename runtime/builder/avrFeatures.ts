/**
 * PLAN-UNO Phase 3: feature analysis for Arduino/C++ on the Arduino Uno (ATmega328P).
 * Conservative on purpose: only what the in-browser Uno runtime models may run. Digital I/O, the
 * serial port (USART0) and timing (millis/delay/micros on Timer0) always pass; INPUT_PULLUP,
 * analogRead, analogWrite, tone, pulseIn, EEPROM and the external / pin-change interrupts pass
 * when `UNO_RUNTIME_CAPABILITIES` (domain: the one list stream A updates) names their capability,
 * and are then `requires`d. EVERY other facility the program uses is reported `unsupported`, by
 * name, and the product refuses the Run with that reason instead of running unmodelled behaviour
 * (slice 3: the full table, design note §2).
 *
 * v4 (slice 4): an interrupt handler is judged by its vector, not by the `ISR(` token. Only
 * INT0/INT1 (`__vector_1`, `__vector_2`) and PCINT0-2 (`__vector_3`-`5`) are `interrupt`; every
 * other vector names its peripheral's still-refused facility (`VECTOR_FACILITY`).
 *
 * Evidence: tokens in the program's own files (comments and literals stripped: the core's own
 * `init()` configures Timer0 and the ADC prescaler, so the core cannot be judged by its source),
 * its `#include` lines (a header that is neither the core's, a plain avr-libc one nor a project
 * file is an unknown library and refused), symbols of the final ELF (`avr-nm`; with -flto a small
 * function may be inlined away, so symbols alone are no proof of absence) and the libraries
 * arduino-cli linked. Static analysis cannot see through every macro; the runtime's fault on an
 * unmodelled peripheral access stays the backstop.
 */
import { UNO_FIRMWARE_FACILITIES, type ManagedLibrary } from '@tbi-lab/domain';
import { codeOnly } from './features.js';
import type { FeatureReport } from './protocol.js';

const MAX_DIAGNOSTICS = 100;

/** Version of these rules; part of the Uno profile hash, so a rule change rebuilds. */
export const AVR_FEATURES_ANALYZER = 10;

/** v10 (S5b): what of a managed library the analysis needs (its headers and its folder name). */
type Managed = Pick<ManagedLibrary, 'name' | 'provides'>;

/** Facilities named by API calls, macros or registers in the program's own code. */
const TOKENS: [RegExp, string][] = [
  [/\banalogWrite\s*\(/, 'pwm'],
  [/\banalogRead\s*\(/, 'adc'],
  // v3: the runtime converts at the default 5 V reference with the core's own ADC settings; the
  // ADC or analog-comparator registers written directly are not modelled.
  [/\b(ADCSRA|ADCSRB|ADMUX|ADCL|ADCH|ADC|DIDR0|DIDR1|ACSR)\b/, 'adc_advanced'],
  [/\bINPUT_PULLUP\b/, 'internal_pull'],
  [/\b(tone|noTone)\s*\(/, 'tone'],
  [/\b(pulseIn|pulseInLong)\s*\(/, 'pulse_in'],
  [/\b(TWCR|TWBR|TWSR|TWDR|TWAR)\b/, 'i2c'],
  [/\b(SPCR|SPSR|SPDR)\b/, 'spi'],
  // v4: only the external and pin-change interrupt API and registers; a handler is judged by its
  // vector (`sourceVectors`, `elfVector`), not by the ISR()/SIGNAL() token.
  [
    /\b(attachInterrupt|detachInterrupt)\s*\(|\b(PCICR|PCIFR|PCMSK[0-2]|EICRA|EIMSK|EIFR)\b/,
    'interrupt',
  ],
  // Timer0 drives millis(); a program that reprograms any timer changes timing the runtime models.
  [
    /\b(TCCR[0-2][ABC]?|TCNT[0-2]|OCR[0-2][AB]|OCR1[AB][HL]?|TIMSK[0-2]|TIFR[0-2]|ICR1[HL]?)\b/,
    'timer',
  ],
  [/\b(EECR|EEAR|EEARL|EEARH|EEDR)\b|\beeprom_(read|write|update)_\w+\s*\(/, 'eeprom'],
  [/\bwdt_(enable|reset|disable)\s*\(|\bWDTCSR\b/, 'watchdog'],
  [/\bsleep_(enable|cpu|mode|disable)\s*\(|\bset_sleep_mode\s*\(|\bSMCR\b/, 'sleep'],
  // Clock prescaler changes alter every timing the runtime derives from 16 MHz.
  [/\b(CLKPR|clock_prescale_set)\b/, 'cpu_frequency'],
  [/\bSoftwareSerial\b/, 'software_serial'],
];

/**
 * v4: the facility of each ATmega328P interrupt vector (avr-libc `iom328p.h`) when the program
 * defines its handler. Only INT0/INT1 and PCINT0-2 are modelled interrupts; every other one names
 * its peripheral's refused facility, or `interrupt_peripheral` (USART, EE_READY, SPM_READY).
 */
const VECTOR_FACILITY: Readonly<Record<number, string>> = {
  1: 'interrupt', // INT0
  2: 'interrupt', // INT1
  3: 'interrupt', // PCINT0
  4: 'interrupt', // PCINT1
  5: 'interrupt', // PCINT2
  6: 'watchdog', // WDT
  7: 'timer', // TIMER2_COMPA (the core's tone() handler: see elfVector)
  8: 'timer',
  9: 'timer',
  10: 'timer', // TIMER1_CAPT
  11: 'timer',
  12: 'timer',
  13: 'timer',
  14: 'timer',
  15: 'timer',
  16: 'timer', // TIMER0_OVF: the core's millis() (see elfVector)
  17: 'spi', // SPI_STC
  18: 'interrupt_peripheral', // USART_RX (the core's Serial: see elfVector)
  19: 'interrupt_peripheral', // USART_UDRE (idem)
  20: 'interrupt_peripheral', // USART_TX
  21: 'adc_advanced', // ADC
  22: 'interrupt_peripheral', // EE_READY
  23: 'adc_advanced', // ANALOG_COMP
  24: 'i2c', // TWI
  25: 'interrupt_peripheral', // SPM_READY
};
/** The vector names of `iom328p.h` (`<NAME>_vect`, `<NAME>_vect_num`), by number. */
const VECTOR_NUMBER: Readonly<Record<string, number>> = {
  INT0: 1,
  INT1: 2,
  PCINT0: 3,
  PCINT1: 4,
  PCINT2: 5,
  WDT: 6,
  TIMER2_COMPA: 7,
  TIMER2_COMPB: 8,
  TIMER2_OVF: 9,
  TIMER1_CAPT: 10,
  TIMER1_COMPA: 11,
  TIMER1_COMPB: 12,
  TIMER1_OVF: 13,
  TIMER0_COMPA: 14,
  TIMER0_COMPB: 15,
  TIMER0_OVF: 16,
  SPI_STC: 17,
  USART_RX: 18,
  USART_UDRE: 19,
  USART_TX: 20,
  ADC: 21,
  EE_READY: 22,
  ANALOG_COMP: 23,
  TWI: 24,
  SPM_READY: 25,
};
/** A vector outside the table (BADISR, `__vector_default`, a number the chip does not have). */
const vectorFacility = (n: number | undefined): string =>
  (n !== undefined && VECTOR_FACILITY[n]) || 'interrupt_peripheral';

/**
 * v4: vectors the program's own code names: `<NAME>_vect`, `<NAME>_vect_num`, `__vector_<n>`,
 * `_VECTOR(<n>)`. The core's handlers are not in these sources, so each one here is the
 * program's (a duplicate of the core's fails to link).
 */
function sourceVectors(code: string): string[] {
  const found = new Set<string>();
  for (const m of code.matchAll(/\b([A-Z][A-Z0-9_]{0,31}?)_vect(?:_num)?\b/g))
    found.add(vectorFacility(VECTOR_NUMBER[m[1]!]));
  for (const m of code.matchAll(/\b__vector_(\d{1,3})\b|\b_VECTOR\s*\(\s*(\d{1,3})\s*\)/g))
    found.add(vectorFacility(Number(m[1] ?? m[2])));
  if (/\b__vector_default\b/.test(code)) found.add('interrupt_peripheral');
  // v5 (ops C20): a vector name built by token pasting or from a macro argument (its number is
  // not in the text), and the core Serial's vtable named by the program itself (it would fake
  // the core-handler exemption in elfVector): a handler of unknown vector, refused.
  if (
    /\b__vector_\s*##|##\s*__vector_|\b_VECTOR\s*\(\s*[^\s\d)]/.test(code) ||
    /\b_ZTV\w*/.test(code)
  )
    found.add('interrupt_peripheral');
  // v6 (ops C20 follow-up): pieces of a vector name. A bare `__vector_` (no number: pasted or
  // stringified next to its number) and a standalone `_vect` token (pasted, or split by a comment).
  if (/\b__vector_(?!\d|default\b)|\b_vect(?:_num)?\b/.test(code))
    found.add('interrupt_peripheral');
  // v6: a handler macro whose vector argument is not a vector name as written (a macro computes it).
  for (const m of code.matchAll(HANDLER_MACRO)) {
    const arg = m[1]!;
    const call = m[2] === '(';
    if (call ? arg !== '_VECTOR' : !VECTOR_NAME.test(arg)) found.add('interrupt_peripheral');
  }
  // v6: token pasting can assemble any identifier from pieces no rule can see; with a handler
  // attribute or a `vect` piece in the same program, the pasted name may be a vector.
  if (/##/.test(code) && (/vect/i.test(code) || HANDLER_ATTRIBUTE.test(code)))
    found.add('interrupt_peripheral');
  return [...found];
}

/** v6: avr-libc's handler macros and their first (vector) argument; linear (disjoint classes). */
const HANDLER_MACRO =
  /\b(?:ISR|SIGNAL|EMPTY_INTERRUPT|ISR_ALIAS|ISR_ALIASOF)\s*\(\s*(\w*)\s*(\(?)/g;
const VECTOR_NAME = /^(?:[A-Z][A-Z0-9_]*_vect(?:_num)?|__vector_(?:\d{1,3}|default))$/;
const HANDLER_ATTRIBUTE = /\b__attribute__\s*\(\s*\([^()]*\b(?:signal|interrupt)\b/;

/**
 * v6 (ops C20 follow-up): translation phase 2. A backslash-newline joins two lines (inside an
 * identifier, a literal or a `//` comment), so the analysis reads the spliced text.
 * v8 (ops POST bfe7417 item 6): as in GCC, horizontal blanks may stand between the backslash and
 * the newline (GCC warns, but splices). Linear: the blank runs after distinct backslashes are disjoint.
 */
export function spliceLines(source: string): string {
  return source.replace(SPLICE, '');
}
const SPLICE = /\\[ \t\f\v]*\n/g;

/**
 * v9 (ops POST 5ec98be item 4): translation phase 1. GCC ends a line at LF, CR LF or a lone CR
 * (GCC cpp manual, "Initial processing"), so `// x<CR>TCCR1A = 1;` is code. Every view is read
 * after this; the other functions see only LF. Raw string bodies too: phase 1 precedes the
 * lexing of raw strings ([lex.phases]; only splices and UCNs are reverted inside them), checked
 * with host g++ 15.2.0, which compiles `R"(a<CR>b<CR><LF>c)"` to "a\nb\nc" (avr-gcc 7.3:
 * inferred, same libcpp line handling).
 */
export function normaliseNewlines(source: string): string {
  return source.replace(/\r\n?/g, '\n');
}

/** v8: the index of the newline that ends a splice starting at `source[k] === '\\'`, or -1. */
function spliceEnd(source: string, k: number): number {
  let j = k + 1;
  while (j < source.length && ' \t\f\v'.includes(source[j]!)) j++;
  return source[j] === '\n' ? j : -1;
}

/**
 * The value of the escape sequence at `source[k] === '\\'` and the index after it.
 * Numeric escapes keep their low byte (a symbol name is bytes); any other escaped char is itself.
 */
function unescape(source: string, k: number): [string, number] {
  const e = source[k + 1];
  if (e === undefined) return ['', k + 1];
  const simple: Record<string, string> = {
    n: '\n',
    t: '\t',
    r: '\r',
    a: '\x07',
    b: '\b',
    f: '\f',
    v: '\v',
  };
  if (simple[e]) return [simple[e], k + 2];
  if (e === 'x' || e === 'u' || e === 'U') {
    const max = e === 'x' ? Infinity : e === 'u' ? 4 : 8;
    let j = k + 2;
    let v = 0;
    while (j < source.length && j - k - 2 < max && /[0-9A-Fa-f]/.test(source[j]!))
      v = (v * 16 + parseInt(source[j++]!, 16)) % 0x110000;
    return [String.fromCodePoint(e === 'x' ? v & 0xff : v), j];
  }
  if (e >= '0' && e <= '7') {
    let j = k + 1;
    let v = 0;
    while (j < source.length && j < k + 4 && source[j]! >= '0' && source[j]! <= '7')
      v = v * 8 + Number(source[j++]);
    return [String.fromCharCode(v & 0xff), j];
  }
  return [e, k + 2];
}

/**
 * v5 (ops C20): the text of the program's string literals (comments dropped). An asm label
 * (`__asm__("__vector_18")`) names a symbol only inside a literal, which `codeOnly` blanks.
 * v6: as the compiler reads them: escapes decoded, raw strings (`R"d(...)d"`) and encoding
 * prefixes read, and adjacent string literals (only blanks and comments between) joined into
 * one, so `"__vec" "tor_18"` is `__vector_18`. Expects `spliceLines` text. Linear.
 */
function literalText(source: string): string {
  let out = '';
  // Only blanks or comments since the last string literal: the next one continues it.
  let adjacent = false;
  let i = 0;
  while (i < source.length) {
    const c = source[i]!;
    const n = source[i + 1];
    if (c === '/' && n === '/') {
      const end = source.indexOf('\n', i);
      i = end < 0 ? source.length : end;
      continue;
    }
    if (c === '/' && n === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end < 0 ? source.length : end + 2;
      continue;
    }
    // An encoding prefix (u8, u, U, L) and/or R right before a quote, not inside an identifier.
    STRING_PREFIX.lastIndex = i;
    const pre = !/\w/.test(source[i - 1] ?? '') && STRING_PREFIX.exec(source);
    if (pre && pre[0].endsWith('R"')) {
      // A valid delimiter is at most 16 characters, so look for '(' only in the next 17: a search
      // to the end of the file on every invalid `R"` would make the scan quadratic (ops POST day2202).
      const from = i + pre[0].length;
      const found = source.slice(from, from + 17).indexOf('(');
      const open = found < 0 ? -1 : from + found;
      const delim = open < 0 ? '' : source.slice(from, open);
      if (open < 0 || delim.length > 16 || /[\s\\()]/.test(delim)) {
        i += pre[0].length; // not a valid raw string: the compiler rejects it
        adjacent = false;
        continue;
      }
      const close = source.indexOf(`)${delim}"`, open + 1);
      const end = close < 0 ? source.length : close;
      out += (adjacent ? '' : ' ') + source.slice(open + 1, end);
      adjacent = true;
      i = close < 0 ? source.length : close + delim.length + 2;
      continue;
    }
    if (pre || c === '"' || c === "'") {
      const q = pre ? '"' : c;
      let k = pre ? i + pre[0].length : i + 1;
      let lit = '';
      while (k < source.length && source[k] !== q && source[k] !== '\n') {
        if (source[k] === '\\') {
          const [ch, next] = unescape(source, k);
          lit += ch;
          k = next;
        } else lit += source[k++];
      }
      const str = q === '"';
      out += (str && adjacent ? '' : ' ') + lit;
      adjacent = str;
      i = source[k] === q ? k + 1 : k;
      continue;
    }
    if (!/\s/.test(c)) adjacent = false;
    i++;
  }
  return out;
}
const STRING_PREFIX = /(?:u8|[uUL])?R?"/y;

/**
 * v7 (ops JOB 1 LOW note, L2 slice): the spliced text with every raw string literal rewritten as
 * an ordinary one, as the compiler reads it. `codeOnly` does not know raw strings, so a raw string
 * over several lines or holding a `"` made it take code after the literal for string text; and
 * splices are applied before an `R"` is recognised but reverted between its quotes, so
 * `)d\<NL>"` does not close `R"d(`. Comments, ordinary literals and digit separators are skipped
 * as `codeOnly` does. Linear: one pass, one search per literal, a binary search per close.
 */
export function rawAsPlain(source: string): string {
  const keep: number[] = []; // keep[j]: index in `source` of spliced char j
  for (let k = 0; k < source.length; k++) {
    if (source[k] === '\\') {
      const nl = spliceEnd(source, k);
      if (nl >= 0) {
        k = nl;
        continue;
      }
    }
    keep.push(k);
  }
  const s = keep.map((k) => source[k]).join('');
  const separator = new Set<number>();
  for (const m of s.matchAll(/\b\d[\dA-Fa-fxXbB']*/g))
    for (let j = m[0].indexOf("'"); j >= 0; j = m[0].indexOf("'", j + 1))
      separator.add(m.index + j);
  /** The first spliced index at or after source index `o`. */
  const toSpliced = (o: number) => {
    let lo = 0;
    let hi = keep.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (keep[mid]! < o) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  let out = '';
  let last = 0;
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (c === '/' && s[i + 1] === '/') {
      const end = s.indexOf('\n', i);
      i = end < 0 ? s.length : end;
      continue;
    }
    if (c === '/' && s[i + 1] === '*') {
      const end = s.indexOf('*/', i + 2);
      i = end < 0 ? s.length : end + 2;
      continue;
    }
    STRING_PREFIX.lastIndex = i;
    const pre = !/\w/.test(s[i - 1] ?? '') && STRING_PREFIX.exec(s);
    if (pre && pre[0].endsWith('R"')) {
      const from = keep[i + pre[0].length - 1]! + 1; // after the opening quote, in `source`
      const found = source.slice(from, from + 17).indexOf('(');
      const delim = found < 0 ? '' : source.slice(from, from + found);
      if (found < 0 || /[\s\\()]/.test(delim)) {
        i += pre[0].length; // not a valid raw string: the compiler rejects it
        continue;
      }
      const close = source.indexOf(`)${delim}"`, from + found + 1);
      const body = source.slice(from + found + 1, close < 0 ? source.length : close);
      const plain = body.replace(/[\\"\r\n]/g, (x) =>
        x === '\n' ? '\\n' : x === '\r' ? '\\r' : `\\${x}`,
      );
      out += `${s.slice(last, i)}${pre[0].slice(0, -2)}"${plain}"`;
      i = last = close < 0 ? s.length : toSpliced(close + delim.length + 2);
      continue;
    }
    if (pre || c === '"' || (c === "'" && !separator.has(i))) {
      const q = pre ? '"' : c;
      let k = pre ? i + pre[0].length : i + 1;
      while (k < s.length && s[k] !== q && s[k] !== '\n') k += s[k] === '\\' ? 2 : 1;
      i = s[k] === q ? k + 1 : k;
      continue;
    }
    i++;
  }
  return out + s.slice(last);
}

/** v5 (ops C20): vector and vtable symbols named in string literals (asm labels). */
function literalVectors(sources: readonly string[]): string[] {
  const found = new Set<string>();
  for (const src of sources) {
    const text = literalText(src);
    for (const m of text.matchAll(/__vector_(\d{1,3})\b/g)) found.add(vectorFacility(Number(m[1])));
    if (/__vector_default|_ZTV/.test(text)) found.add('interrupt_peripheral');
  }
  return [...found];
}

/**
 * v4: the facility of a strong vector symbol of the final ELF (weak ones, the toolchain's
 * `__bad_interrupt` defaults, never reach the analysis), or null for the core's own handlers:
 * TIMER0_OVF (millis; wiring.c is always linked, so a program's own one cannot link), the
 * USART0 handlers when the core's `Serial` object and HardwareSerial vtable are linked (v5), and TIMER2_COMPA when the core's
 * Tone.cpp is linked (its tables `tone_pins` and `timer2_toggle_count` are present: `tone` then).
 */
function elfVector(name: string, symbols: ReadonlySet<string>): string | null {
  if (name === '__vector_default') return 'interrupt_peripheral';
  const m = /^__vector_(\d{1,3})$/.exec(name);
  if (!m) return null;
  const n = Number(m[1]);
  if (n === 16) return null;
  // v5 (ops C20): the core's handlers only with the core Serial object AND its vtable linked
  // (a Serial.print sketch keeps both after LTO: recorded symbols, p3 runtime test).
  if ((n === 18 || n === 19) && symbols.has('Serial') && symbols.has('_ZTV14HardwareSerial'))
    return null;
  if (n === 7 && symbols.has('_ZL9tone_pins') && symbols.has('timer2_toggle_count')) return 'tone';
  return vectorFacility(n);
}

/** Linked symbols that mean a facility is used (when not inlined away). */
const SYMBOLS: [RegExp, string][] = [
  [/^analogWrite$/, 'pwm'],
  [/^analogRead$/, 'adc'],
  // v4: tone() and noTone() are C++ (mangled names); Tone.cpp's pin table stays when they inline.
  [/^(tone|noTone|_ZL9tone_pins)$|^_Z4tonehjm|^_Z6noToneh/, 'tone'],
  [/^(pulseIn|pulseInLong|countPulseASM)$/, 'pulse_in'],
  [/^(attachInterrupt|detachInterrupt)$/, 'interrupt'],
  [/^twi_(init|writeTo|readFrom)$/, 'i2c'],
  // v3: avr-libc's EEPROM routines live in libc.a (never LTO-inlined); SoftwareSerial is C++.
  [/^eeprom_(read|write|update)_\w+$/, 'eeprom'],
  [/SoftwareSerial/, 'software_serial'],
];

/** Libraries arduino-cli may link for an Uno sketch, by facility; any other one is `library:<Name>`. */
const LIBRARY_FACILITY: Record<string, string> = {
  Wire: 'i2c',
  SPI: 'spi',
  EEPROM: 'eeprom',
  SoftwareSerial: 'software_serial',
  HID: 'hid',
  Keyboard: 'hid',
  Mouse: 'hid',
};

/**
 * v3: headers a sketch may include without naming a facility: the core's and plain avr-libc ones
 * (lower-cased, without `.h`). A header in `HEADER_FACILITY` names its facility; any other header
 * that is not a project file is an unknown library (`library:<Name>`), so a sketch using Servo or
 * LiquidCrystal is refused by name although its compile fails (no such library in the profile).
 */
const PLAIN_HEADERS = new Set([
  'arduino',
  'hardwareserial',
  'print',
  'printable',
  'stream',
  'wstring',
  'wcharacter',
  'binary',
  'pins_arduino',
  'new',
  'avr/io',
  'avr/pgmspace',
  'avr/interrupt',
  'avr/cpufunc',
  'avr/sfr_defs',
  'util/delay',
  'util/atomic',
  'assert',
  'ctype',
  'errno',
  'float',
  'inttypes',
  'limits',
  'math',
  'stdbool',
  'stddef',
  'stdint',
  'stdio',
  'stdlib',
  'string',
]);
const HEADER_FACILITY: Record<string, string> = {
  wire: 'i2c',
  'utility/twi': 'i2c',
  spi: 'spi',
  eeprom: 'eeprom',
  'avr/eeprom': 'eeprom',
  softwareserial: 'software_serial',
  hid: 'hid',
  keyboard: 'hid',
  mouse: 'hid',
  'avr/wdt': 'watchdog',
  'avr/sleep': 'sleep',
  // Peripheral power-down (PRR) and the clock prescaler.
  'avr/power': 'sleep',
};

/** Every facility code an Uno feature report can name (`library:<Name>` is listed as `library`). */
export const AVR_FEATURE_CODES: readonly string[] = [
  ...new Set([
    ...TOKENS.map(([, f]) => f),
    ...SYMBOLS.map(([, f]) => f),
    ...Object.values(LIBRARY_FACILITY),
    ...Object.values(HEADER_FACILITY),
    ...Object.values(VECTOR_FACILITY),
    'interrupt_peripheral',
    'adc_advanced',
    'library',
  ]),
];

// Linear: one bounded class run, no nested quantifier; the name is trimmed afterwards (ops B1).
// A longer name is cut at 128 chars (never silently skipped) and reads as library:unknown.
const INCLUDE = /^[ \t]*#[ \t]*include[ \t]*[<"]([^>"\n]{1,128})/gm;
/** Lines longer than this are never an include (and are not scanned). */
const MAX_INCLUDE_LINE = 512;
const SAFE_LIBRARY_NAME = /^[A-Za-z0-9_]{1,32}$/;

/**
 * The facilities named by the program's `#include` lines. Each header name is first turned into
 * an identifier (hex), so `codeOnly` drops an include inside a comment but keeps a real one.
 * `files`: the project's own file names; `#include "helpers.h"` of a project file names nothing.
 */
export function includedFacilities(
  sources: readonly string[],
  files: readonly string[] = [],
  managed: readonly Managed[] = [],
): string[] {
  const found = new Set<string>();
  // v10 (S5b, ops C-S5b-6): a header a REQUESTED managed library provides names no library; the
  // headers it includes itself (Wire.h) are not the program's, and Wire is still found from the
  // program's own include and from the linked library list.
  const provided = new Set(managed.flatMap((l) => l.provides));
  // v9: lone CR / CR LF end a line; the raw lines and (ops LOW item 5) the spliced lines, so
  // `#include <Wi\<NL>re.h>` is read too. A header found in either counts (never weaker).
  const lines = sources.flatMap((s) => {
    const n = normaliseNewlines(s);
    const sp = spliceLines(n);
    return sp === n ? [n] : [n, sp];
  });
  for (const src of lines) {
    const marked = src
      .split('\n')
      .map((line) =>
        line.length > MAX_INCLUDE_LINE
          ? line
          : line.replace(INCLUDE, (whole: string, raw: string) => {
              const name = raw.trim();
              return name === '' ? whole : `#include TBI_INC_${Buffer.from(name).toString('hex')}`;
            }),
      )
      .join('\n');
    for (const m of codeOnly(marked).matchAll(/#[ \t]*include TBI_INC_([0-9a-f]+)/g)) {
      const header = Buffer.from(m[1]!, 'hex').toString('utf8');
      if (files.some((f) => f === header || f.endsWith(`/${header}`))) continue;
      if (provided.has(header)) continue;
      const key = header.replace(/\.h$/i, '').toLowerCase();
      if (PLAIN_HEADERS.has(key)) continue;
      const name = header.replace(/\.h$/i, '').split('/').pop()!;
      found.add(
        HEADER_FACILITY[key] ?? `library:${SAFE_LIBRARY_NAME.test(name) ? name : 'unknown'}`,
      );
    }
  }
  return [...found].sort();
}

/** v3: `analogReference(DEFAULT)` keeps the modelled 5 V reference; any other call does not. */
function changesAdcReference(code: string): boolean {
  const all = code.match(/\banalogReference\s*\(/g)?.length ?? 0;
  const dflt = code.match(/\banalogReference\s*\(\s*DEFAULT\s*\)/g)?.length ?? 0;
  return all > dflt;
}

/** Facilities the in-browser runtime provides when it announces their capability (domain). */
const RUNTIME_GATED = UNO_FIRMWARE_FACILITIES.filter((f) => f.requiresRuntime !== undefined);

export function analyzeAvrFeatures(input: {
  /** Each project file's text (stripped separately). */
  sources: readonly string[];
  /** Defined symbols of the final ELF. */
  symbols: readonly string[];
  /** Libraries arduino-cli linked (`used_libraries`). */
  libraries: readonly string[];
  /** The project's file names (for `#include "<project file>"`). */
  files?: readonly string[];
  /** Capabilities of the in-browser runtime (`UNO_RUNTIME_CAPABILITIES`; absent: none). */
  capabilities?: readonly string[];
  /** v10: the managed libraries the request pinned (absent: none). */
  managed?: readonly Managed[];
}): FeatureReport {
  const managed = input.managed ?? [];
  const found = new Set<string>();
  // v9: line endings first (phase 1), then every view reads LF only.
  const sources = input.sources.map(normaliseNewlines);
  // v6: the spliced text (C20 follow-up); includes read the raw and the spliced lines.
  const spliced = sources.map(spliceLines);
  // v7: also the compiler's reading of raw strings; a facility found in either view counts.
  const plain = sources.map(rawAsPlain).filter((p, i) => p !== spliced[i]);
  const views = [...spliced, ...plain];
  const code = views.map(codeOnly).join('\n');
  for (const [re, f] of TOKENS) if (re.test(code)) found.add(f);
  if (changesAdcReference(code)) found.add('adc_advanced');
  for (const f of includedFacilities(sources, input.files, managed)) found.add(f);
  for (const f of sourceVectors(code)) found.add(f);
  for (const f of literalVectors(views)) found.add(f);
  const symbols = new Set(input.symbols);
  for (const s of symbols) {
    for (const [re, f] of SYMBOLS) if (re.test(s)) found.add(f);
    const v = elfVector(s, symbols);
    if (v) found.add(v);
  }
  for (const lib of input.libraries)
    if (!managed.some((m) => m.name === lib)) found.add(LIBRARY_FACILITY[lib] ?? `library:${lib}`);
  const requires = new Set<string>();
  for (const f of RUNTIME_GATED) {
    if (!found.has(f.id) || !input.capabilities?.includes(f.requiresRuntime!)) continue;
    found.delete(f.id);
    requires.add(f.requiresRuntime!);
  }
  return {
    // The runtime models the pull-up (PORTx set with DDRx clear) and the INT0/INT1/PCINT
    // interrupts from the chip's own registers, so no pin is declared in these ESP32-shaped lists.
    internalPull: [],
    gpioInterrupt: [],
    restart: found.has('watchdog'),
    unsupported: [...found].sort().slice(0, MAX_DIAGNOSTICS),
    ...(requires.size ? { requires: [...requires].sort() } : {}),
  };
}

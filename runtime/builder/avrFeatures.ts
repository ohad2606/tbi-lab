/**
 * PLAN-UNO Phase 3: feature analysis for Arduino/C++ on the Arduino Uno (ATmega328P).
 * Conservative on purpose: only what the in-browser Uno runtime models may run. Digital I/O, the
 * serial port (USART0) and timing (millis/delay/micros on Timer0) always pass; INPUT_PULLUP,
 * analogRead and analogWrite pass when `UNO_RUNTIME_CAPABILITIES` (domain: the one list stream A
 * updates) names their capability, and are then `requires`d. EVERY other facility the program
 * uses is reported `unsupported`, by name, and the product refuses the Run with that reason
 * instead of running unmodelled behaviour (slice 3: the full table, design note §2).
 *
 * Evidence: tokens in the program's own files (comments and literals stripped: the core's own
 * `init()` configures Timer0 and the ADC prescaler, so the core cannot be judged by its source),
 * its `#include` lines (a header that is neither the core's, a plain avr-libc one nor a project
 * file is an unknown library and refused), symbols of the final ELF (`avr-nm`; with -flto a small
 * function may be inlined away, so symbols alone are no proof of absence) and the libraries
 * arduino-cli linked. Static analysis cannot see through every macro; the runtime's fault on an
 * unmodelled peripheral access stays the backstop.
 */
import { UNO_FIRMWARE_FACILITIES } from '@tbi-lab/domain';
import { codeOnly } from './features.js';
import type { FeatureReport } from './protocol.js';

const MAX_DIAGNOSTICS = 100;

/** Version of these rules; part of the Uno profile hash, so a rule change rebuilds. */
export const AVR_FEATURES_ANALYZER = 3;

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
  [
    // v2 (ops N2): a handler written as a raw vector name or with the old SIGNAL() macro.
    /\b(attachInterrupt|detachInterrupt)\s*\(|\b(ISR|SIGNAL)\s*\(|\b__vector_\d+\b|\b(PCICR|PCIFR|PCMSK[0-2]|EICRA|EIMSK|EIFR)\b/,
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

/** Linked symbols that mean a facility is used (when not inlined away). */
const SYMBOLS: [RegExp, string][] = [
  [/^analogWrite$/, 'pwm'],
  [/^analogRead$/, 'adc'],
  [/^(tone|noTone)$/, 'tone'],
  [/^(pulseIn|pulseInLong|countPulseASM)$/, 'pulse_in'],
  [/^(attachInterrupt|detachInterrupt)$/, 'interrupt'],
  [/^__vector_(1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|17|21|22|23|24|25)$/, 'interrupt'],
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
): string[] {
  const found = new Set<string>();
  for (const src of sources) {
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
}): FeatureReport {
  const found = new Set<string>();
  const code = input.sources.map(codeOnly).join('\n');
  for (const [re, f] of TOKENS) if (re.test(code)) found.add(f);
  if (changesAdcReference(code)) found.add('adc_advanced');
  for (const f of includedFacilities(input.sources, input.files)) found.add(f);
  for (const s of input.symbols) for (const [re, f] of SYMBOLS) if (re.test(s)) found.add(f);
  for (const lib of input.libraries) found.add(LIBRARY_FACILITY[lib] ?? `library:${lib}`);
  const requires = new Set<string>();
  for (const f of RUNTIME_GATED) {
    if (!found.has(f.id) || !input.capabilities?.includes(f.requiresRuntime!)) continue;
    found.delete(f.id);
    requires.add(f.requiresRuntime!);
  }
  return {
    // The runtime models the pull-up itself (PORTx set with DDRx clear) and interrupts are
    // refused, so no pin is declared in these ESP32-shaped lists.
    internalPull: [],
    gpioInterrupt: [],
    restart: found.has('watchdog'),
    unsupported: [...found].sort().slice(0, MAX_DIAGNOSTICS),
    ...(requires.size ? { requires: [...requires].sort() } : {}),
  };
}

/**
 * PLAN-UNO Phase 3 (slice 1): feature analysis for Arduino/C++ on the Arduino Uno (ATmega328P).
 * Conservative on purpose: the in-browser AVR runtime of Phase 4 models digital I/O, the serial
 * port (USART0) and timing (millis/delay/micros on Timer0) only, so EVERY other facility the
 * program uses is reported `unsupported` and the product refuses the Run with that reason instead
 * of running unmodelled behaviour. Later phases open facilities one by one (design note §2 table).
 *
 * Evidence: tokens in the program's own files (comments and literals stripped: the core's own
 * `init()` configures Timer0 and the ADC prescaler, so the core cannot be judged by its source),
 * symbols of the final ELF (`avr-nm`; with -flto a small function may be inlined away, so symbols
 * alone are no proof of absence) and the libraries arduino-cli linked. Static analysis cannot see
 * through every macro; the runtime's fault on an unmodelled peripheral access stays the backstop.
 */
import { codeOnly } from './features.js';
import type { FeatureReport } from './protocol.js';

/** Version of these rules; part of the Uno profile hash, so a rule change rebuilds. */
export const AVR_FEATURES_ANALYZER = 2;

/** Facilities named by API calls, macros or registers in the program's own code. */
const TOKENS: [RegExp, string][] = [
  [/\banalogWrite\s*\(/, 'pwm'],
  [/\b(analogRead|analogReference)\s*\(|\b(ADCSRA|ADCSRB|ADMUX|ADCL|ADCH|ADC|DIDR0)\b/, 'adc'],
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

/** Every facility code an Uno feature report can name (`library:<Name>` is listed as `library`). */
export const AVR_FEATURE_CODES: readonly string[] = [
  ...new Set([
    ...TOKENS.map(([, f]) => f),
    ...SYMBOLS.map(([, f]) => f),
    ...Object.values(LIBRARY_FACILITY),
    'library',
  ]),
];

export function analyzeAvrFeatures(input: {
  /** Each project file's text (stripped separately). */
  sources: readonly string[];
  /** Defined symbols of the final ELF. */
  symbols: readonly string[];
  /** Libraries arduino-cli linked (`used_libraries`). */
  libraries: readonly string[];
}): FeatureReport {
  const found = new Set<string>();
  const code = input.sources.map(codeOnly).join('\n');
  for (const [re, f] of TOKENS) if (re.test(code)) found.add(f);
  for (const s of input.symbols) for (const [re, f] of SYMBOLS) if (re.test(s)) found.add(f);
  for (const lib of input.libraries) found.add(LIBRARY_FACILITY[lib] ?? `library:${lib}`);
  return {
    // Internal pulls and interrupts are refused outright (above), so no pin is declared for them.
    internalPull: [],
    gpioInterrupt: [],
    restart: found.has('watchdog'),
    unsupported: [...found].sort(),
  };
}

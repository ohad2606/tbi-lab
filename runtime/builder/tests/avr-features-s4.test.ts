/**
 * PLAN-UNO Phase 3 slice 4: the Uno build lets through what the in-browser runtime models since
 * Phase 6 S1 (runtime capabilities v2): tone, pulseIn, the data EEPROM and the INT0/INT1/PCINT
 * interrupts. Every other interrupt vector, and every facility refused before, stays refused.
 *
 * `fixtures/avr/s4-symbols.json`: each sketch's strong ELF symbols as recorded from the pinned
 * toolchain (arduino-cli 1.5.1, arduino:avr 1.8.8, avr-gcc 7.3.0; `avr-nm --defined-only`, weak
 * symbols and the toolchain's own `__*` / section symbols left out, `__vector_*` kept) and the
 * libraries arduino-cli linked.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { canonicalJson, UNO_FIRMWARE_FACILITIES, UNO_RUNTIME_CAPABILITIES } from '@tbi-lab/domain';
import { ArduinoAvrProvider, type ArduinoAvrProfileRecord } from '../arduinoAvr.js';
import { analyzeAvrFeatures, AVR_FEATURE_CODES, AVR_FEATURES_ANALYZER } from '../avrFeatures.js';
import record from '../profiles/uno-avr-1.8.8.json' with { type: 'json' };
import { UNO_AVR_PROFILE } from '@tbi-lab/domain';

interface Recorded {
  source: string;
  symbols: string[];
  libraries: string[];
}
const REC: Record<string, Recorded> = JSON.parse(
  readFileSync(new URL('./fixtures/avr/s4-symbols.json', import.meta.url), 'utf8'),
) as Record<string, Recorded>;

const CAPS = UNO_RUNTIME_CAPABILITIES.capabilities;
const analyse = (
  sources: string[],
  o: { symbols?: string[]; libraries?: string[]; caps?: readonly string[] } = {},
) =>
  analyzeAvrFeatures({
    sources,
    symbols: o.symbols ?? [],
    libraries: o.libraries ?? [],
    ...(o.caps ? { capabilities: o.caps } : {}),
  });
const recorded = (name: string, caps: readonly string[] | undefined = CAPS) => {
  const r = REC[name]!;
  return analyse([r.source], {
    symbols: r.symbols,
    libraries: r.libraries,
    ...(caps ? { caps } : {}),
  });
};
const wrap = (code: string) => `void setup() { ${code} }\nvoid loop() {}\n`;
/** The vectors the core itself always or usually links (millis; Serial). */
const CORE = [
  'main',
  '__vector_16',
  '__vector_18',
  '__vector_19',
  'Serial',
  '_ZTV14HardwareSerial',
];

describe('runtime v2: the student sketches build (recorded real ELF symbols)', () => {
  it.each([
    ['tone', 'tone'],
    ['pulse', 'pulse-in'],
    ['eeprom', 'eeprom'],
    ['eepromlibc', 'eeprom'],
    ['int0', 'interrupt'],
    ['pcint', 'interrupt'],
  ])('%s → requires exactly [%s], nothing refused', (name, cap) => {
    const r = recorded(name);
    expect(r.unsupported).toEqual([]);
    expect(r.requires).toEqual([cap]);
  });

  it('the recorded evidence is what the rules read (mangled tone, the core vectors)', () => {
    expect(REC.tone!.symbols).toEqual(
      expect.arrayContaining(['_Z4tonehjm.constprop.2', '__vector_7']),
    );
    expect(REC.int0!.symbols).toEqual(expect.arrayContaining(['__vector_1', '__vector_2']));
    expect(REC.pcint!.symbols).toContain('__vector_5');
    expect(REC.eeprom!.libraries).toEqual(['EEPROM']);
    // With tone() inlined away, Tone.cpp's tables still name it (and its Timer2 handler).
    expect(REC.tonetimer!.symbols.some((s) => s.startsWith('_Z4tone'))).toBe(false);
  });

  it('on a runtime without the v2 capabilities each is refused by name, nothing granted', () => {
    const v1 = ['input-pullup', 'adc', 'pwm'];
    for (const [name, id] of [
      ['tone', 'tone'],
      ['pulse', 'pulse_in'],
      ['eeprom', 'eeprom'],
      ['int0', 'interrupt'],
      ['pcint', 'interrupt'],
    ] as const) {
      const r = recorded(name, v1);
      expect(r.unsupported, name).toEqual([id]);
      expect(r.requires, name).toBeUndefined();
    }
  });

  it('tone with a direct TCCR2 write: tone granted, the timer still refused', () => {
    const r = recorded('tonetimer');
    expect(r.unsupported).toEqual(['timer']);
    expect(r.requires).toEqual(['tone']);
  });

  it('a program-defined TIMER2_COMPA handler without Tone.cpp is a timer, not tone', () => {
    const r = analyse(['ISR(TIMER2_COMPA_vect) {}\nvoid setup() {}\nvoid loop() {}\n'], {
      symbols: ['main', '__vector_16', '__vector_7'],
      caps: CAPS,
    });
    expect(r.unsupported).toEqual(['timer']);
    expect(r.requires).toBeUndefined();
    // The ELF alone decides as well (a vector name hidden behind a macro).
    expect(
      analyse([wrap('')], { symbols: ['main', '__vector_7'], caps: CAPS }).unsupported,
    ).toEqual(['timer']);
  });
});

describe('every other vector stays refused (decided from the ELF, and from the source name)', () => {
  it.each([
    ['WDT', 6, 'watchdog'],
    ['TIMER2_OVF', 9, 'timer'],
    ['TIMER1_CAPT', 10, 'timer'],
    ['TIMER1_COMPA', 11, 'timer'],
    ['TIMER0_COMPA', 14, 'timer'],
    ['SPI_STC', 17, 'spi'],
    ['USART_TX', 20, 'interrupt_peripheral'],
    ['ADC', 21, 'adc_advanced'],
    ['EE_READY', 22, 'interrupt_peripheral'],
    ['ANALOG_COMP', 23, 'adc_advanced'],
    ['SPM_READY', 25, 'interrupt_peripheral'],
  ])('ISR(%s_vect) / __vector_%i → %s', (name, n, id) => {
    const bySymbol = analyse([wrap('')], { symbols: [...CORE, `__vector_${n}`], caps: CAPS });
    const bySource = analyse([`ISR(${name}_vect) {}\n${wrap('')}`], { symbols: CORE, caps: CAPS });
    for (const r of [bySymbol, bySource]) {
      expect(r.unsupported).toEqual([id]);
      expect(r.requires ?? []).not.toContain(id);
      expect(r.requires).toBeUndefined();
    }
  });

  it('USART handlers of the program (no core Serial linked) are refused; the core ones are not', () => {
    const own = analyse([wrap('')], {
      symbols: ['main', '__vector_16', '__vector_18'],
      caps: CAPS,
    });
    expect(own.unsupported).toEqual(['interrupt_peripheral']);
    const src = analyse([`ISR(USART_RX_vect) {}\n${wrap('')}`], { symbols: CORE, caps: CAPS });
    expect(src.unsupported).toEqual(['interrupt_peripheral']);
    expect(
      analyse([wrap('Serial.begin(9600);')], { symbols: CORE, caps: CAPS }).unsupported,
    ).toEqual([]);
  });

  it('raw vector forms, BADISR and a vector the chip does not have', () => {
    for (const [code, id] of [
      ['extern "C" void __vector_11(void) __attribute__((signal));', 'timer'],
      ['ISR(_VECTOR(22)) {}', 'interrupt_peripheral'],
      ['SIGNAL(TIMER1_OVF_vect) {}', 'timer'],
      ['ISR(BADISR_vect) {}', 'interrupt_peripheral'],
      ['ISR(TIMER3_COMPA_vect) {}', 'interrupt_peripheral'],
      ['EMPTY_INTERRUPT(ADC_vect);', 'adc_advanced'],
    ] as const)
      expect(analyse([`${code}\n${wrap('')}`], { caps: CAPS }).unsupported, code).toEqual([id]);
    for (const sym of ['__vector_default', '__vector_26'])
      expect(analyse([wrap('')], { symbols: [sym], caps: CAPS }).unsupported, sym).toEqual([
        'interrupt_peripheral',
      ]);
  });

  it('INT0/INT1/PCINT handlers by name, raw vector and _VECTOR() are interrupts (granted)', () => {
    for (const code of [
      'ISR(INT0_vect) {}',
      'ISR(INT1_vect) {}',
      'ISR(PCINT0_vect) {}',
      'SIGNAL(PCINT1_vect) {}',
      'ISR(_VECTOR(5)) {}',
      'extern "C" void __vector_2(void) __attribute__((signal));',
    ]) {
      const r = analyse([`${code}\n${wrap('')}`], { caps: CAPS });
      expect(r.unsupported, code).toEqual([]);
      expect(r.requires, code).toEqual(['interrupt']);
    }
  });

  it('an ISR( token alone decides nothing; vector words in comments and strings do not count', () => {
    const r = analyse(['// ISR(TIMER1_COMPA_vect)\nconst char *s = "SPI_STC_vect";\n' + wrap('')], {
      caps: CAPS,
    });
    expect(r.unsupported).toEqual([]);
  });
});

describe('I2C (runtime v3, C-S5b-7)', () => {
  const wire = ['#include <Wire.h>\n' + wrap('Wire.begin();')];
  const twiHandler = ['__vector_24', 'twi_init', 'twi_writeTo'];
  it('Wire is granted as the i2c capability; its TWI handler is not interrupt_peripheral', () => {
    const r = analyse(wire, { symbols: twiHandler, libraries: ['Wire'], caps: CAPS });
    expect(r.unsupported).toEqual([]);
    expect(r.requires).toEqual(['i2c']);
  });
  it('a TWI handler by name or symbol is the i2c facility: granted with the capability only', () => {
    for (const r of [
      analyse([wrap('')], { symbols: [...CORE, '__vector_24'], caps: CAPS }),
      analyse([`ISR(TWI_vect) {}\n${wrap('')}`], { symbols: CORE, caps: CAPS }),
    ]) {
      expect(r.unsupported).toEqual([]);
      expect(r.requires).toEqual(['i2c']);
    }
    const old = analyse([wrap('')], { symbols: [...CORE, '__vector_24'], caps: ['adc'] });
    expect(old.unsupported).toEqual(['i2c']);
  });
  it('a runtime without the i2c capability still refuses it, handler included', () => {
    const r = analyse(wire, { symbols: twiHandler, libraries: ['Wire'], caps: ['adc'] });
    expect(r.unsupported).toEqual(['i2c']);
  });
});

describe('facilities refused before slice 4 stay refused, never granted', () => {
  it.each([
    ['#include <SPI.h>\n' + wrap('SPI.begin();'), [], ['SPI'], 'spi'],
    [wrap('TCCR1B = 1;'), [], [], 'timer'],
    [
      '#include <SoftwareSerial.h>\nSoftwareSerial s(10, 11);\n' + wrap(''),
      [],
      [],
      'software_serial',
    ],
    ['#include <avr/wdt.h>\n' + wrap('wdt_enable(WDTO_1S);'), [], [], 'watchdog'],
    ['#include <avr/sleep.h>\n' + wrap('sleep_cpu();'), [], [], 'sleep'],
    ['#include <Servo.h>\n' + wrap(''), [], [], 'library:Servo'],
    [wrap('analogReference(INTERNAL);'), [], [], 'adc_advanced'],
  ])('%#: %s → %s', (src, symbols, libraries, id) => {
    const r = analyse([src], { symbols, libraries, caps: CAPS });
    expect(r.unsupported).toContain(id);
    expect(r.requires ?? []).not.toContain(id);
  });
});

describe('runtime capability list v2 and the cache key', () => {
  it('names the four new capabilities exactly; ESP32 gpio-irq is not reused', () => {
    expect(UNO_RUNTIME_CAPABILITIES.version).toBe(3);
    expect(CAPS).toEqual(expect.arrayContaining(['tone', 'pulse-in', 'eeprom', 'interrupt']));
    expect(CAPS).not.toContain('gpio-irq');
    const gate = (id: string) => UNO_FIRMWARE_FACILITIES.find((f) => f.id === id)?.requiresRuntime;
    expect(['tone', 'pulse_in', 'eeprom', 'interrupt'].map(gate)).toEqual([
      'tone',
      'pulse-in',
      'eeprom',
      'interrupt',
    ]);
    expect(AVR_FEATURES_ANALYZER).toBe(10);
    expect(AVR_FEATURE_CODES).toContain('interrupt_peripheral');
  });

  it('a build analysed under runtime v1 (or analyser v3) has another profile hash: not reused', () => {
    const rec = record as ArduinoAvrProfileRecord;
    const hash = (analyzer: number, runtime: unknown) =>
      createHash('sha256')
        .update(canonicalJson({ record: rec, analyzer, runtime }))
        .digest('hex');
    const now = new ArduinoAvrProvider({
      profile: UNO_AVR_PROFILE,
      record: rec,
      home: '/nonexistent/avr-home',
      retainedOutputBytes: 1024,
    }).profileHash;
    const v1 = { version: 1, capabilities: ['input-pullup', 'adc', 'pwm'] };
    expect(now).toBe(hash(AVR_FEATURES_ANALYZER, UNO_RUNTIME_CAPABILITIES));
    expect(now).not.toBe(hash(3, v1));
    expect(now).not.toBe(hash(AVR_FEATURES_ANALYZER, v1));
    expect(now).not.toBe(hash(3, UNO_RUNTIME_CAPABILITIES));
  });
});

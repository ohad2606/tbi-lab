/**
 * PLAN-UNO Phase 3 (slice 3): the full Uno feature table. One fixture per facility, by source
 * token and (where the facility links one) by ELF symbol; `#include` evidence; gating by the
 * in-browser runtime's capability list (domain `UNO_RUNTIME_CAPABILITIES`); per-board facility
 * registry in sync with the analyser; ESP32 registry unchanged.
 */
import { describe, expect, it } from 'vitest';
import {
  FIRMWARE_FACILITIES,
  FIRMWARE_FACILITIES_BY_BOARD,
  UNO_FIRMWARE_FACILITIES,
  UNO_RUNTIME_CAPABILITIES,
  facilityForFeature,
} from '@tbi-lab/domain';
import { analyzeAvrFeatures, AVR_FEATURE_CODES, includedFacilities } from '../avrFeatures.js';

const CAPS = UNO_RUNTIME_CAPABILITIES.capabilities;
const wrap = (code: string) => `void setup() { ${code} }\nvoid loop() {}\n`;
const analyse = (
  src: string,
  o: { symbols?: string[]; libraries?: string[]; files?: string[]; caps?: readonly string[] } = {},
) =>
  analyzeAvrFeatures({
    sources: [src],
    symbols: o.symbols ?? [],
    libraries: o.libraries ?? [],
    ...(o.files ? { files: o.files } : {}),
    ...(o.caps ? { capabilities: o.caps } : {}),
  });

/** Runtime v1 (slice 3): tone, pulse_in, eeprom and interrupt are granted from v2 (avr-features-s4). */
const CAPS_V1 = ['input-pullup', 'adc', 'pwm'];

describe('Uno table: refused facilities, by token (with the v1 runtime capabilities)', () => {
  it.each([
    ['analogReference(EXTERNAL);', 'adc_advanced'],
    ['analogReference(INTERNAL);', 'adc_advanced'],
    ['ADMUX = 0x40;', 'adc_advanced'],
    ['ACSR = 0;', 'adc_advanced'],
    ['tone(8, 440, 100);', 'tone'],
    ['noTone(8);', 'tone'],
    ['pulseInLong(7, HIGH);', 'pulse_in'],
    ['attachInterrupt(digitalPinToInterrupt(2), f, FALLING);', 'interrupt'],
    ['PCICR |= 1;', 'interrupt'],
    ['OCR2A = 10;', 'timer'],
    ['TWBR = 72;', 'i2c'],
    ['SPDR = 1;', 'spi'],
    ['SoftwareSerial s(10, 11);', 'software_serial'],
    ['EEDR = 1;', 'eeprom'],
    ['eeprom_update_byte(0, 1);', 'eeprom'],
    ['wdt_reset();', 'watchdog'],
    ['sleep_cpu();', 'sleep'],
    ['clock_prescale_set(clock_div_2);', 'cpu_frequency'],
  ])('%s → %s', (code, facility) => {
    const r = analyse(wrap(code), { caps: CAPS_V1 });
    expect(r.unsupported).toContain(facility);
  });

  it('the watchdog also marks a restart request', () => {
    expect(analyse(wrap('wdt_enable(WDTO_1S);'), { caps: CAPS_V1 }).restart).toBe(true);
  });
});

describe('Uno table: refused facilities, by symbol (LTO may drop the token path, not these)', () => {
  it.each([
    ['tone', 'tone'],
    ['countPulseASM', 'pulse_in'],
    ['attachInterrupt', 'interrupt'],
    ['__vector_1', 'interrupt'],
    ['twi_init', 'i2c'],
    ['eeprom_read_byte', 'eeprom'],
    ['_ZN14SoftwareSerial5beginEl', 'software_serial'],
  ])('%s → %s', (symbol, facility) => {
    expect(analyse(wrap(''), { symbols: [symbol], caps: CAPS_V1 }).unsupported).toEqual([facility]);
  });

  it('the Timer0 and USART vectors of the core are not interrupts', () => {
    // v4: the USART handlers are the core's when its Serial object is linked (USART_TX, 20, is
    // never the core's: avr-features-s4).
    const syms = [
      '__vector_16',
      '__vector_18',
      '__vector_19',
      'Serial',
      '_ZTV14HardwareSerial',
      'main',
    ];
    expect(analyse(wrap(''), { symbols: syms, caps: CAPS }).unsupported).toEqual([]);
  });
});

describe('Uno table: #include evidence', () => {
  it.each([
    ['#include <Servo.h>', 'library:Servo'],
    ['#include <LiquidCrystal.h>', 'library:LiquidCrystal'],
    ['#include "LiquidCrystal_I2C.h"', 'library:LiquidCrystal_I2C'],
    ['#include <Wire.h>', 'i2c'],
    ['#include <SPI.h>', 'spi'],
    ['#include <EEPROM.h>', 'eeprom'],
    ['#include <avr/eeprom.h>', 'eeprom'],
    ['#include <SoftwareSerial.h>', 'software_serial'],
    ['#include <Keyboard.h>', 'hid'],
    ['# include <avr/wdt.h>', 'watchdog'],
    ['#include <avr/sleep.h>', 'sleep'],
  ])('%s → %s', (line, facility) => {
    expect(includedFacilities([`${line}\nvoid setup() {}\nvoid loop() {}\n`])).toEqual([facility]);
  });

  it('core, plain avr-libc and project headers pass; includes in comments do not count', () => {
    const src =
      '#include <Arduino.h>\n#include <avr/io.h>\n#include <avr/pgmspace.h>\n#include <util/delay.h>\n' +
      '#include <string.h>\n#include "pins.h"\n#include "lib/util.h"\n' +
      '// #include <Servo.h>\n/* #include <Wire.h>\n */\nconst char *s = "#include <SPI.h>";\n';
    expect(includedFacilities([src], ['sketch.ino', 'pins.h', 'lib/util.h'])).toEqual([]);
    // Without the project file names, the quoted header is an unknown library: refused.
    expect(includedFacilities([src], ['sketch.ino'])).toEqual(['library:pins', 'library:util']);
  });
});

describe('Uno table: facilities the in-browser runtime runs', () => {
  const sketch =
    '#include <Arduino.h>\nvoid setup() { pinMode(2, INPUT_PULLUP); analogReference(DEFAULT); Serial.begin(9600); }\n' +
    'void loop() { int v = analogRead(A0); analogWrite(9, v / 4); Serial.println(millis()); delay(10); }\n';
  const symbols = [
    'analogRead',
    'analogWrite',
    'main',
    '__vector_16',
    '__vector_18',
    'Serial',
    '_ZTV14HardwareSerial',
  ];

  it('with the capability list: supported and required, nothing refused', () => {
    const r = analyse(sketch, { symbols, caps: CAPS });
    expect(r.unsupported).toEqual([]);
    expect(r.requires).toEqual(['adc', 'input-pullup', 'pwm']);
    expect(r.internalPull).toEqual([]);
  });

  it('without it (an older runtime): each refused by name, nothing required', () => {
    const r = analyse(sketch, { symbols });
    expect(r.unsupported).toEqual(['adc', 'internal_pull', 'pwm']);
    expect(r.requires).toBeUndefined();
  });

  it('the capability list is data with a version; it names only gated facilities', () => {
    expect(UNO_RUNTIME_CAPABILITIES.version).toBeGreaterThanOrEqual(1);
    const gates = UNO_FIRMWARE_FACILITIES.flatMap((f) =>
      f.requiresRuntime ? [f.requiresRuntime] : [],
    );
    for (const c of CAPS) expect(gates, c).toContain(c);
  });
});

describe('per-board facility registry', () => {
  it('ESP32 entry is the unchanged ESP32 registry; default board is the ESP32', () => {
    expect(FIRMWARE_FACILITIES_BY_BOARD['board.esp32_devkitc_wroom32']).toBe(FIRMWARE_FACILITIES);
    expect(facilityForFeature('adc')).toMatchObject({ status: 'unsupported' });
    expect(facilityForFeature('adc', 'board.arduino_uno_r3')).toMatchObject({
      requiresRuntime: 'adc',
    });
    expect(facilityForFeature('library:Servo', 'board.arduino_uno_r3')?.id).toBe('library');
    expect(facilityForFeature('adc', 'board.unknown')).toBeUndefined();
  });

  it('Uno registry and analyser agree both ways', () => {
    const ids = UNO_FIRMWARE_FACILITIES.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const code of AVR_FEATURE_CODES) {
      const f = facilityForFeature(code, 'board.arduino_uno_r3');
      expect(f, code).toBeDefined();
      expect(f!.refusedByBuild || f!.requiresRuntime !== undefined, code).toBe(true);
    }
    for (const f of UNO_FIRMWARE_FACILITIES.filter((x) => x.refusedByBuild || x.requiresRuntime))
      expect(AVR_FEATURE_CODES, f.id).toContain(f.id);
    for (const f of UNO_FIRMWARE_FACILITIES)
      expect(f.refusedByBuild, f.id).toBe(f.status === 'unsupported');
  });
});

describe('ops B1/N1: linear scans, bounded library names', () => {
  const BIG = 256 * 1024;
  const time = (f: () => void): number => {
    const t = performance.now();
    f();
    return performance.now() - t;
  };
  const adversarial: Record<string, string> = {
    'include open, spaces': '#include <' + ' '.repeat(200_000),
    'include quote, tabs': '#include "' + '\t'.repeat(BIG),
    'hash spaces': '#' + ' '.repeat(BIG),
    'unclosed block comment': '/*'.repeat(BIG / 2),
    'unclosed block comment, long': '/* ' + 'a'.repeat(BIG),
    'identifier run': 'a'.repeat(BIG),
    'digit run with quotes': '1' + "'1".repeat(BIG / 2),
    'hex digit run': '0x' + 'F'.repeat(BIG),
    spaces: ' '.repeat(BIG),
    'unterminated quotes': '"\\'.repeat(BIG / 2),
    'many include lines': '#include <'.concat('\n#include <'.repeat(BIG / 11)),
  };
  for (const [label, src] of Object.entries(adversarial)) {
    it(`scans in linear time: ${label}`, () => {
      const ms = time(() => analyzeAvrFeatures({ sources: [src], symbols: [], libraries: [] }));
      console.log(`timing ${label}: ${ms.toFixed(1)} ms`);
      // Limits catch quadratic scans (seconds at this size), not small CI slowdowns: 100 ms flaked
      // on CI at 101 ms after analyser v9 reads includes in two views (PR #277 run 48662548062).
      expect(ms).toBeLessThan(label.startsWith('include open') ? 1000 : 2000);
    });
  }

  it('still reads normal includes, trimming the name', () => {
    expect(includedFacilities(['#include < Wire.h >\n'])).toEqual(['i2c']);
    expect(includedFacilities(['  #  include<Servo.h>\n'])).toEqual(['library:Servo']);
  });

  it('an odd or oversized header name is library:unknown', () => {
    expect(includedFacilities([`#include <ab\u202Ecd.h>\n`])).toEqual(['library:unknown']);
    expect(includedFacilities(['#include <a\u0001b.h>\n'])).toEqual(['library:unknown']);
    expect(includedFacilities([`#include <${'x'.repeat(200)}.h>\n`])).toEqual(['library:unknown']);
    expect(includedFacilities([`#include <${'x'.repeat(33)}.h>\n`])).toEqual(['library:unknown']);
  });

  it('the unsupported list is capped at 100', () => {
    const src = Array.from({ length: 300 }, (_, i) => `#include <Lib${i}.h>`).join('\n');
    const r = analyzeAvrFeatures({ sources: [src], symbols: [], libraries: [] });
    expect(r.unsupported.length).toBe(100);
  });
});

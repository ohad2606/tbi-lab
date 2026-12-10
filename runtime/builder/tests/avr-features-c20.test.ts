/**
 * PLAN-UNO Phase 3 s5, ops C20: the USART0 handlers (vectors 18 RX, 19 UDRE) pass only as the
 * core's own. A handler the program writes itself is refused even when the core's Serial is
 * linked, and the exemption needs the core's HardwareSerial vtable, a symbol a program cannot
 * name or fake without its own files saying so (identifier, asm label or token pasting).
 *
 * The real toolchain side (a Serial.print sketch still links `_ZTV14HardwareSerial` after LTO)
 * is in runtime/tests/p3-avr-build.runtime.test.ts and in the recorded symbols below.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { UNO_RUNTIME_CAPABILITIES } from '@tbi-lab/domain';
import { analyzeAvrFeatures, AVR_FEATURES_ANALYZER } from '../avrFeatures.js';

const CAPS = UNO_RUNTIME_CAPABILITIES.capabilities;
const wrap = (code: string) => `void setup() { ${code} }\nvoid loop() {}\n`;
const analyse = (sources: string[], symbols: string[]) =>
  analyzeAvrFeatures({ sources, symbols, libraries: [], capabilities: CAPS });
/** What the core links for a sketch that uses Serial (recorded: fixtures/avr/s4-symbols.json). */
const SERIAL = [
  'main',
  '__vector_16',
  '__vector_18',
  '__vector_19',
  'Serial',
  '_ZTV14HardwareSerial',
];

describe('C20: USART vectors 18/19 only as the core Serial handlers', () => {
  it('the core Serial (object + vtable) linked: its handlers pass', () => {
    expect(analyse([wrap('Serial.begin(9600);')], SERIAL).unsupported).toEqual([]);
  });

  it('recorded real ELFs of Serial sketches carry both Serial and its vtable', () => {
    const rec = JSON.parse(
      readFileSync(new URL('./fixtures/avr/s4-symbols.json', import.meta.url), 'utf8'),
    ) as Record<string, { symbols: string[] }>;
    const withUsart = Object.values(rec).filter((r) => r.symbols.includes('__vector_18'));
    expect(withUsart.length).toBeGreaterThan(0);
    for (const r of withUsart) {
      expect(r.symbols).toContain('Serial');
      expect(r.symbols).toContain('_ZTV14HardwareSerial');
    }
  });

  it('a `Serial` symbol alone (no HardwareSerial vtable) does not exempt 18/19', () => {
    for (const v of ['__vector_18', '__vector_19'])
      expect(analyse([wrap('')], ['main', '__vector_16', v, 'Serial']).unsupported, v).toEqual([
        'interrupt_peripheral',
      ]);
  });

  it.each([
    'ISR(USART_RX_vect) {}',
    'ISR(USART_UDRE_vect) {}',
    'SIGNAL(USART_RX_vect) {}',
    'SIGNAL(USART_UDRE_vect) {}',
    'ISR(_VECTOR(18)) {}',
    'ISR(_VECTOR( 19 )) {}',
    'ISR(__vector_18) {}',
    'extern "C" void __vector_19(void) __attribute__((signal, used));',
    'ISR(USART_RX_vect_num) {}',
  ])('own handler %s is refused even with the core Serial linked', (code) => {
    expect(analyse([`${code}\n${wrap('Serial.begin(9600);')}`], SERIAL).unsupported).toEqual([
      'interrupt_peripheral',
    ]);
  });

  it('a handler in a second project file is refused as well', () => {
    const helper = '#include <avr/interrupt.h>\nISR(USART_UDRE_vect) { }\n';
    expect(analyse([wrap('Serial.begin(9600);'), helper], SERIAL).unsupported).toEqual([
      'interrupt_peripheral',
    ]);
  });

  it.each([
    // asm labels: the vector name or the vtable only inside a string literal
    'extern "C" void rx(void) __asm__("__vector_18") __attribute__((signal, used));',
    'extern "C" char fake __asm__("_ZTV14HardwareSerial");',
    // the vtable named in code, or built by token pasting
    'extern "C" { char _ZTV14HardwareSerial[8]; }',
    '#define V(n) __vector_ ## n\nextern "C" void V(18)(void) __attribute__((signal));',
    '#define V(n) _VECTOR(n)\nISR(V(19)) {}',
  ])('a program that names or builds them indirectly is refused: %s', (code) => {
    expect(analyse([`${code}\n${wrap('Serial.begin(9600);')}`], SERIAL).unsupported).toContain(
      'interrupt_peripheral',
    );
  });

  it('comments that mention the vectors refuse nothing', () => {
    const src = `// ISR(USART_RX_vect) and __vector_18 belong to the core\n/* "_ZTV14HardwareSerial" */\n${wrap('Serial.begin(9600);')}`;
    expect(analyse([src], SERIAL).unsupported).toEqual([]);
  });

  it('the rule change is a new analyser version (old analyses are not reused)', () => {
    expect(AVR_FEATURES_ANALYZER).toBe(5);
  });
});

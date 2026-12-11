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
import {
  analyzeAvrFeatures,
  AVR_FEATURES_ANALYZER,
  includedFacilities,
  rawAsPlain,
} from '../avrFeatures.js';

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
});

/**
 * C20 follow-up (ops POST day1838): the vector name assembled from pieces the C/C++ translation
 * phases join (adjacent string literals, escapes, line splices, token pasting) or written next to
 * a comment. Each was not refused before v6.
 */
describe('C20 follow-up: vector names built from pieces', () => {
  const withSerial = (code: string) =>
    analyse([`${code}\n${wrap('Serial.begin(9600);')}`], SERIAL).unsupported;

  it.each([
    // adjacent string literals are one literal after translation phase 6
    'extern "C" void rx(void) __asm__("__vec" "tor_18") __attribute__((signal, used));',
    'extern "C" void rx(void) __asm__("__vector_" /* x */ "19") __attribute__((signal, used));',
    'extern "C" void rx(void) __asm__("__vector_"\n  "18") __attribute__((signal, used));',
    'extern "C" void rx(void) __asm__(u8"__vector_" R"(18)") __attribute__((signal, used));',
    'extern "C" char fake __asm__("_Z" "TV14HardwareSerial");',
    // escapes inside the literal
    'extern "C" void rx(void) __asm__("\\x5f_vector_18") __attribute__((signal, used));',
    'extern "C" void rx(void) __asm__("\\137_vector_19") __attribute__((signal, used));',
    // a line splice (backslash-newline) inside a literal or an identifier
    'extern "C" void rx(void) __asm__("__vector_\\\n18") __attribute__((signal, used));',
    'ISR(USART_RX_\\\nvect) {}',
    'extern "C" void __vector_\\\n19(void) __attribute__((signal, used));',
    // token pasting from a generic macro, or a stringified fragment next to a literal
    '#define CAT(a, b) a ## b\nISR(CAT(USART_RX_, vect)) {}',
    '#define CAT(a, b) a##b\nextern "C" void CAT(__vector_, 18)(void) __attribute__((signal));',
    '#define CAT(a, b) a##b\n#define RXV CAT(USART_RX_v, ect)\nISR(RXV) {}',
    '#define CAT(a, b) a##b\nextern "C" void CAT(__vec, tor_18)(void) __attribute__((signal, used));',
    '#define S(x) #x\nextern "C" void rx(void) __asm__(S(__vector_) "18") __attribute__((signal));',
    '#define V(n) n##_vect\nISR(V(USART_RX)) {}',
    // a comment between the pieces
    'ISR(USART_RX/**/_vect) {}',
  ])('refused: %s', (code) => {
    expect(withSerial(code)).toContain('interrupt_peripheral');
  });

  it.each([
    'ISR(INT0_vect) {}',
    'ISR(INT1_vect, ISR_NOBLOCK) {}',
    'ISR(_VECTOR(1)) {}',
    'ISR(PCINT0_vect) {}',
  ])('a modelled interrupt handler still passes: %s', (code) => {
    expect(withSerial(code)).toEqual([]);
  });

  it('pasting, literals and splices unrelated to vectors refuse nothing', () => {
    const code = [
      '#define CAT(a, b) a##b',
      'int CAT(my, Count) = 0;',
      'const char *msg = "vector " "of " "values\\x21";',
      '// a comment that continues \\',
      'ISR(USART_RX_vect) {}',
    ].join('\n');
    expect(withSerial(code)).toEqual([]);
    expect(withSerial('int vect = 1;')).toEqual([]);
  });

  it('the rule change is analyser v9 (v6: pieces; v7: raw strings as the compiler reads them; v8: blank splices; v9: lone CR is a newline)', () => {
    expect(AVR_FEATURES_ANALYZER).toBe(10);
  });

  describe('linear time on 1 MB adversarial input', () => {
    const MB = 1024 * 1024;
    const inputs: Record<string, string> = {
      'adjacent literals': '"a" '.repeat(MB / 4),
      'escape runs': `"${'\\x'.repeat(MB / 2)}`,
      'hex escape digits': `"\\x${'f'.repeat(MB)}"`,
      'raw string unterminated': `R"${'('.repeat(MB)}`,
      'raw delimiter search': `R"d(${')d'.repeat(MB / 2)}`,
      'closed raw strings': 'R"(x)" '.repeat(MB / 7),
      'raw strings across splices': 'R"d(\\\n)d" '.repeat(MB / 10),
      'digit separators': "1'1".repeat(MB / 3),
      'invalid raw openings, no paren': 'R"'.repeat(MB / 2),
      'invalid raw openings, paren at end': `${'R"'.repeat(MB / 2)}(`,
      'line splices': '\\\n'.repeat(MB / 2),
      // v8: a splice may have blanks between the backslash and the newline
      'blank splices': '\\ \t\f\v\r\n'.repeat(MB / 6),
      'backslash and blanks, no newline': `\\${' '.repeat(MB)}`,
      'backslash-blank pairs': '\\ '.repeat(MB / 2),
      'raw strings across blank splices': 'R"d(\\ \n)d\\\t\n" '.repeat(MB / 14),
      // v9: a lone CR ends a line
      'lone CRs': '\r'.repeat(MB),
      'line comments ended by lone CRs': '//\r'.repeat(MB / 3),
      'ISR openings': 'ISR( '.repeat(MB / 5),
      'vector fragments': '__vector_ '.repeat(MB / 10),
      'token pastes': 'a ## '.repeat(MB / 5),
      'attribute openings': '__attribute__((signal'.repeat(MB / 21),
    };
    for (const [label, src] of Object.entries(inputs)) {
      it(label, () => {
        const t = performance.now();
        analyzeAvrFeatures({ sources: [src], symbols: [], libraries: [] });
        const ms = performance.now() - t;
        console.log(`timing 1MB ${label}: ${ms.toFixed(1)} ms`);
        // 3000 ms: linear scans take 0.1–0.5 s here even under load; quadratic ones take tens of seconds.
        expect(ms).toBeLessThan(3000);
      });
    }
  });
});

/**
 * ops JOB 1 LOW note (day2248), L2 slice: a raw string literal as the compiler reads it. Splices
 * are applied before `R"` is recognised but reverted between its quotes, so `)d\<NL>"` does NOT
 * close `R"d(`; a raw string may hold `"` and newlines. Before v7 the code view (codeOnly) did not
 * know raw strings and took code after such a literal for string text: a register write there was
 * not refused, and the ELF cannot see register writes (only vectors).
 */
describe('v7: raw string literals as the compiler reads them', () => {
  const timer = (src: string) =>
    analyse([`${src}\n${wrap('')}`], ['main', '__vector_16']).unsupported;

  it.each([
    // the LOW note: the splice before the quote does not close; the real close is the second `)d"`
    [
      'splice before the closing quote',
      'const char *s = R"d(x)d\\\n" )d"; void f(){ TCCR1A = 1; }',
    ],
    [
      'CRLF splice before the closing quote',
      'const char *s = R"d(x)d\\\r\n" )d"; void f(){ TCCR1A = 1; }',
    ],
    ['a raw string over several lines', 'const char *s = R"(\nhello\n)"; void f(){ TCCR1A = 1; }'],
    ['a quote inside a raw string', 'const char *s = R"(a"b)"; void f(){ TCCR1A = 1; }'],
    ['a prefixed raw string', 'const char *s = u8R"x(a"\nb)x"; void f(){ TCCR1A = 1; }'],
  ])('code after the literal is analysed: %s', (_n, src) => {
    expect(timer(src)).toEqual(['timer']);
  });

  it('the LOW note with a vector: refused by the source and, independently, by the ELF', () => {
    const src =
      'const char *s = R"d(x)d\\\n" )d"; extern "C" void rx(void) __asm__("__vector_11") __attribute__((signal, used));';
    expect(timer(src)).toEqual(['timer']);
    // The ELF strong-vector check alone (no source hint) refuses the linked handler too.
    expect(analyse([wrap('')], ['main', '__vector_16', '__vector_11']).unsupported).toEqual([
      'timer',
    ]);
  });

  it('text inside a raw string is not code; the spliced view still counts (stricter, never weaker)', () => {
    expect(timer('const char *s = R"(TCCR1A)";')).toEqual([]);
    // The compiler reads string text here; the spliced view (v6) reads code: refused, as before.
    expect(timer('const char *s = R"d(x)d\\\n" TCCR1A = 1; )d";')).toEqual(['timer']);
  });

  it('the rewritten view: splices reverted inside, applied outside; comments, literals, separators skipped', () => {
    expect(rawAsPlain('a\\\nb R"d(x)d\\\n" )d" c')).toBe('ab "x)d\\\\\\n\\" " c');
    expect(rawAsPlain('R\\\n"(q)"')).toBe('"q"');
    expect(rawAsPlain('// R"(\nx')).toBe('// R"(\nx');
    expect(rawAsPlain('"R\\"(" x')).toBe('"R\\"(" x');
    expect(rawAsPlain('int n = 1\'000; char c = \'"\'; R"(z)"')).toBe(
      'int n = 1\'000; char c = \'"\'; "z"',
    );
    expect(rawAsPlain('LR"(a)" uR"(b)"')).toBe('L"a" u"b"');
    expect(rawAsPlain('fooR"(a)"')).toBe('fooR"(a)"'); // not a prefix: an identifier
  });

  it('an asm label in a raw string is still read (literal view)', () => {
    const SER = [
      'main',
      '__vector_16',
      '__vector_18',
      '__vector_19',
      'Serial',
      '_ZTV14HardwareSerial',
    ];
    expect(
      analyse(
        [
          `extern "C" void rx(void) __asm__(R"(__vector_18)") __attribute__((signal, used));\n${wrap('Serial.begin(9600);')}`,
        ],
        SER,
      ).unsupported,
    ).toContain('interrupt_peripheral');
  });
});

/**
 * ops POST bfe7417 item 6 (MEDIUM, pre-existing): GCC also splices a backslash followed by
 * horizontal blanks (space, tab, form feed, vertical tab) and then a newline (it warns
 * "backslash and newline separated by space"). Before v8 only `\<NL>` was spliced, so
 * a comment closed by `*`, backslash, space, newline, `/` ran on in the analyser's view and hid
 * the register write after it (`/* *\ <NL>/ TCCR1A = 1;` and a later comment).
 */
describe('v8: backslash, blanks, newline is a splice', () => {
  const timer = (src: string) =>
    analyse([`${src}\n${wrap('')}`], ['main', '__vector_16']).unsupported;

  it.each([
    ['space', '/* *\\ \n/ TCCR1A = 1; /* */'],
    ['tab', '/* *\\\t\n/ TCCR1A = 1; /* */'],
    ['space CRLF', '/* *\\ \r\n/ TCCR1A = 1; /* */'],
    ['form feed, vertical tab, spaces', '/* *\\\f\v  \n/ TCCR1A = 1; /* */'],
    ['inside an identifier', 'void f(){ TCC\\  \nR1A = 1; }'],
    // a `//` comment continued by the splice swallows the `/*` that would hide the next line
    ['a line comment continued', '// note \\ \n/*\nvoid f(){ TCCR1A = 1; } // */'],
  ])('a register write behind a blank splice is refused: %s', (_n, src) => {
    expect(timer(src)).toEqual(['timer']);
  });

  it('a blank splice inside a handler name is read', () => {
    expect(
      analyse([`ISR(USART_RX_\\ \t\nvect) {}\n${wrap('Serial.begin(9600);')}`], SERIAL).unsupported,
    ).toContain('interrupt_peripheral');
  });

  it('a backslash and blanks without a newline is not a splice', () => {
    // the code stays code: nothing joins, nothing is hidden
    expect(timer('int a; // x \\ y\nvoid f(){ TCCR1A = 1; }')).toEqual(['timer']);
    expect(rawAsPlain('a\\ b')).toBe('a\\ b');
  });

  it('the rewritten view: blank splices applied outside raw strings, reverted inside', () => {
    expect(rawAsPlain('a\\ \t\nb R"d(x)d\\ \n" )d" c')).toBe('ab "x)d\\\\ \\n\\" " c');
    expect(rawAsPlain('R\\ \n"(q)"')).toBe('"q"');
  });

  // ops JOB 1 LOW note (day2248): a splice before the closing quote, `)d\<NL>"` or with blanks.
  // The compiler reverts it inside the raw string, so the literal does not close there; the
  // analyser reads both views (spliced and compiler) and a facility in either counts, so it is
  // never weaker than the compiler. A vector hidden that way is also refused by the ELF check.
  it.each([
    ['no blank', '\\\n'],
    ['space', '\\ \n'],
    ['tab CRLF', '\\\t\r\n'],
  ])('a splice before the closing raw quote (%s): not weaker than the compiler', (_n, sp) => {
    // code after the real close
    expect(timer(`const char *s = R"d(x)d${sp}" )d"; void f(){ TCCR1A = 1; }`)).toEqual(['timer']);
    // text the compiler reads as string, the spliced view as code: refused (stricter)
    expect(timer(`const char *s = R"d(x)d${sp}" TCCR1A = 1; )d";`)).toEqual(['timer']);
    // a handler named after the real close: refused by the source and by the ELF alone
    const src = `const char *s = R"d(x)d${sp}" )d"; extern "C" void rx(void) __asm__("__vector_11") __attribute__((signal, used));`;
    expect(timer(src)).toEqual(['timer']);
    expect(
      analyse([`${src}\n${wrap('')}`], ['main', '__vector_16', '__vector_11']).unsupported,
    ).toEqual(['timer']);
  });
});

/**
 * ops POST 5ec98be item 4 (MEDIUM, pre-existing): GCC accepts LF, CR LF and a lone CR as the end
 * of a line (verified with host gcc 15.2.0: `// c <CR>int HIDDEN3;` compiles `HIDDEN3` as code).
 * Before v9 a `//` comment and an include line ended only at LF, so a lone CR before a register
 * write hid it from both views of the analyser.
 * ops LOW item 5: an include whose name is split by a (blank) splice is read too.
 */
describe('v9: a lone CR ends a line, as in GCC', () => {
  const timer = (src: string) =>
    analyse([`${src}\n${wrap('')}`], ['main', '__vector_16']).unsupported;

  it.each([
    ['lone CR ends a line comment', '// x\rvoid f(){ TCCR1A = 1; }'],
    ['lone CR after a line comment, CR-only file', '// x\rvoid f(){\rTCCR1A = 1;\r}\r'],
    ['lone-CR splice inside an identifier', 'void f(){ TCC\\\rR1A = 1; }'],
    ['lone-CR blank splice closes a comment', '/* *\\ \r/ TCCR1A = 1; /* */'],
    ['CRLF still ends a line comment', '// x\r\nvoid f(){ TCCR1A = 1; }'],
    ['CRLF splice still splices', 'void f(){ TCC\\\r\nR1A = 1; }'],
  ])('a register write is refused: %s', (_n, src) => {
    expect(timer(src)).toEqual(['timer']);
  });

  it('a lone-CR splice continues a line comment (the write stays hidden, as in GCC)', () => {
    expect(timer('// x \\\rvoid f(){ TCCR1A = 1; }')).toEqual([]);
  });

  it.each([
    ['after a lone-CR line', '// note\r#include <Wire.h>\r'],
    ['CR-only file', 'int a;\r#include <Wire.h>\rvoid g(){}\r'],
    ['after a CRLF line', '// note\r\n#include <Wire.h>\r\n'],
  ])('#include <Wire.h> is found %s', (_n, src) => {
    expect(includedFacilities([src])).toEqual(['i2c']);
    expect(analyse([`${src}\n${wrap('')}`], ['main']).unsupported).toContain('i2c');
  });

  it('an include name split by a splice is read (ops LOW item 5)', () => {
    // the raw line still reads `Wi\` as well (library:unknown): stricter, never weaker
    expect(includedFacilities(['#include <Wi\\ \nre.h>\n'])).toContain('i2c');
    expect(includedFacilities(['#include <Wi\\\rre.h>\n'])).toContain('i2c');
  });

  it('a lone-CR splice before the closing raw quote does not close it (both views)', () => {
    // GCC phase 1 (line endings) precedes raw-string lexing: host g++ 15.2.0 compiles
    // R"(a<CR>b<CR><LF>c)" to "a\\nb\\nc", so the analyser normalises first, then splices.
    expect(timer('const char *s = R"d(x)d\\\r" )d"; void f(){ TCCR1A = 1; }')).toEqual(['timer']);
    expect(timer('const char *s = R"d(x)d\\\r" TCCR1A = 1; )d";')).toEqual(['timer']);
  });
});

/**
 * PLAN-UNO Phase 3 (slice 1): the Uno provider with the REAL pinned toolchain (provision.sh
 * arduino-avr; TBI_ARDUINO_AVR_HOME, default $TBI_RUNTIME_HOME/arduino-avr). Skipped where it is
 * not provisioned (CI never downloads it). Run under the `runtime` pipeline lock.
 *
 * - The installed toolchain matches every pin of the profile record.
 * - Blink built three times in fresh job directories gives the same Intel HEX, byte for byte, and
 *   it is the pinned hash.
 * - The 34 764 B flash and 2 109 B RAM fixtures are refused as `size_limit` with those numbers,
 *   without an external link or a server path.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { UNO_AVR_PROFILE } from '@tbi-lab/domain';
import { ArduinoAvrProvider, type ArduinoAvrProfileRecord } from '../builder/arduinoAvr.js';
import record from '../builder/profiles/uno-avr-1.8.8.json' with { type: 'json' };

const HOME =
  process.env.TBI_ARDUINO_AVR_HOME ??
  (process.env.TBI_RUNTIME_HOME ? join(process.env.TBI_RUNTIME_HOME, 'arduino-avr') : '');
const PROVISIONED = HOME !== '' && existsSync(join(HOME, 'bin', 'arduino-cli'));
/** Blink's HEX with arduino-cli 1.5.1 + arduino:avr 1.8.8 (924 B program). */
const BLINK_HEX_SHA256 = 'fca1d74f3e16ea45d3e7aaf7d3b89f0dabb462a645d241aa5cf74dce11fb84c3';
const sketch = (name: string) =>
  readFileSync(new URL(`./fixtures/avr/${name}.ino`, import.meta.url), 'utf8');

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const provider = () =>
  new ArduinoAvrProvider({
    profile: UNO_AVR_PROFILE,
    record: record as ArduinoAvrProfileRecord,
    home: HOME,
    retainedOutputBytes: 256 * 1024,
  });

async function build(text: string) {
  const job = mkdtempSync(join('/var/tmp', 'p3-avr-job-'));
  dirs.push(job);
  const out = await provider().build({
    dir: job,
    files: [{ name: 'sketch.ino', text }],
    signal: AbortSignal.timeout(240_000),
  });
  return { out, job };
}

describe.skipIf(!PROVISIONED)('P3 Uno build with the real pinned toolchain', () => {
  it('the provisioned toolchain matches the profile record', async () => {
    await expect(provider().verifyToolchain()).resolves.toBeUndefined();
  });

  it('blink three times: byte-identical HEX, the pinned hash, nothing unsupported', async () => {
    const shas: string[] = [];
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      const { out } = await build(sketch('blink'));
      expect(out.ok, JSON.stringify(out.diagnostics)).toBe(true);
      expect(out.features?.unsupported).toEqual([]);
      expect(out.sizes).toEqual({ program: 924, programMax: 32256, data: 9, dataMax: 2048 });
      shas.push(createHash('sha256').update(readFileSync(out.imagePath!)).digest('hex'));
      console.log(`blink build ${i + 1}: ${Math.round(performance.now() - t0)} ms (unsandboxed)`);
    }
    expect(new Set(shas)).toEqual(new Set([BLINK_HEX_SHA256]));
  });

  it('slice 2: the real HEX passes the artifact rule; arduino-cli writes nothing in bin/ or data/', async () => {
    const before = Date.now() - 1000;
    const { out } = await build(sketch('blink'));
    expect(out.ok).toBe(true);
    const hex = readFileSync(out.imagePath!);
    expect(provider().artifactRule.accept(hex, out, ['/var/tmp/p3-avr-job-'])).toBe(true);
    // The sandbox binds bin/ and data/ read-only: the build must not need to write there.
    const changed = execFileSync(
      'find',
      [join(HOME, 'bin'), join(HOME, 'data'), '-newermt', `@${Math.floor(before / 1000)}`],
      { encoding: 'utf8' },
    ).trim();
    expect(changed).toBe('');
  });

  it('slice 2 (ops R1): __FILE__ built outside the sandbox names the job path and is refused', async () => {
    const { out, job } = await build(sketch('file-macro'));
    expect(out.ok).toBe(true);
    const hex = readFileSync(out.imagePath!);
    // The decoded program really holds the job path (no prefix map covers __FILE__ in GCC 7).
    const data = Buffer.concat(
      hex
        .toString('ascii')
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.startsWith(':') && l.slice(7, 9) === '00')
        .map((l) => Buffer.from(l.slice(9, -2), 'hex')),
    );
    expect(data.includes(Buffer.from(job))).toBe(true);
    expect(provider().artifactRule.accept(hex, out, ['/var/tmp/p3-avr-job-'])).toBe(false);
  });

  it.each([
    ['flash-over', 'flash_too_large', 34764, 32256],
    ['ram-over', 'ram_too_large', 2109, 2048],
  ] as const)('%s is refused as size_limit with its numbers', async (name, code, used, max) => {
    const { out, job } = await build(sketch(name));
    expect(out.failure).toBe('size_limit');
    expect(out.diagnostics).toEqual([expect.objectContaining({ code, used, max })]);
    const all = JSON.stringify(out);
    expect(all).not.toMatch(/arduino\.cc|https?:\/\//);
    expect(all).not.toContain(job);
    expect(all).not.toContain(HOME);
  });

  // s5 (ops C20): the USART handlers pass only with the core's Serial object AND its vtable in the
  // final ELF, so a Serial.print sketch passing proves `_ZTV14HardwareSerial` survives LTO.
  it('C20: a Serial.print sketch still links Serial and _ZTV14HardwareSerial after LTO', async () => {
    const { out } = await build(
      'void setup() { Serial.begin(9600); }\nvoid loop() { Serial.print(millis()); delay(100); }\n',
    );
    expect(out.ok, JSON.stringify(out.diagnostics)).toBe(true);
    expect(out.features?.unsupported).toEqual([]);
  });

  it("C20: the sketch's own USART handler is refused or fails to link, never passes", async () => {
    const { out } = await build(
      'ISR(USART_RX_vect) { }\nvoid setup() { Serial.begin(9600); }\nvoid loop() { Serial.print(1); }\n',
    );
    if (out.ok) expect(out.features?.unsupported).toContain('interrupt_peripheral');
    else expect(out.failure).toBe('compile_error');
  });

  // Slice 3: the feature table on real builds (LTO may inline a call; the report must still name
  // the facility). One small sketch per facility group.
  it('slice 3: pull-up, analogRead and analogWrite run (required capabilities), nothing refused', async () => {
    const { out } = await build(
      'void setup() { pinMode(2, INPUT_PULLUP); analogReference(DEFAULT); }\n' +
        'void loop() { analogWrite(9, analogRead(A0) / 4); delay(10); }\n',
    );
    expect(out.ok, JSON.stringify(out.diagnostics)).toBe(true);
    expect(out.features?.unsupported).toEqual([]);
    expect(out.features?.requires).toEqual(['adc', 'input-pullup', 'pwm']);
  });

  it.each([
    [
      'void setup() { analogReference(INTERNAL); }\nvoid loop() { analogRead(A0); }',
      'adc_advanced',
    ],
    ['#include <SPI.h>\nvoid setup() { SPI.begin(); }\nvoid loop() {}', 'spi'],
    // Slice 4: a handler is judged by its vector; only INT0/INT1/PCINT are modelled.
    ['ISR(TIMER1_COMPA_vect) {}\nvoid setup() {}\nvoid loop() {}', 'timer'],
    ['ISR(EE_READY_vect) {}\nvoid setup() {}\nvoid loop() {}', 'interrupt_peripheral'],
    ['void setup() { tone(8, 440); TCCR2B = (TCCR2B & 0xF8) | 1; }\nvoid loop() {}', 'timer'],
    [
      '#include <SoftwareSerial.h>\nSoftwareSerial s(10, 11);\nvoid setup() { s.begin(9600); }\nvoid loop() {}',
      'software_serial',
    ],
    ['#include <avr/wdt.h>\nvoid setup() { wdt_enable(WDTO_1S); }\nvoid loop() {}', 'watchdog'],
  ] as const)('slice 3: real build %# names its facility', async (text, facility) => {
    const { out } = await build(text);
    expect(out.ok, JSON.stringify(out.diagnostics)).toBe(true);
    expect(out.features?.unsupported).toContain(facility);
  });

  it.each([
    ['void setup() { tone(8, 440); }\nvoid loop() {}', 'tone'],
    ['void setup() {}\nvoid loop() { volatile unsigned long d = pulseIn(7, HIGH); }', 'pulse-in'],
    ['void f() {}\nvoid setup() { attachInterrupt(0, f, RISING); }\nvoid loop() {}', 'interrupt'],
    [
      'ISR(PCINT2_vect) {}\nvoid setup() { PCICR |= 4; PCMSK2 |= 16; }\nvoid loop() {}',
      'interrupt',
    ],
    ['#include <EEPROM.h>\nvoid setup() { EEPROM.write(0, 1); }\nvoid loop() {}', 'eeprom'],
    // Runtime v3: Wire as controller (its own TWI handler is not refused).
    ['#include <Wire.h>\nvoid setup() { Wire.begin(); }\nvoid loop() {}', 'i2c'],
  ] as const)(
    'slice 4: real build %# runs on the runtime, requiring only its capability',
    async (text, cap) => {
      const { out } = await build(text);
      expect(out.ok, JSON.stringify(out.diagnostics)).toBe(true);
      expect(out.features?.unsupported).toEqual([]);
      expect(out.features?.requires).toEqual([cap]);
    },
  );

  it('slice 3: Servo (no such library in the profile) fails to compile, named first', async () => {
    const { out } = await build(
      '#include <Servo.h>\nServo s;\nvoid setup() { s.attach(9); }\nvoid loop() {}',
    );
    expect(out.failure).toBe('compile_error');
    expect(out.diagnostics[0]).toMatchObject({
      code: 'feature_unsupported',
      feature: 'library:Servo',
    });
  });
});

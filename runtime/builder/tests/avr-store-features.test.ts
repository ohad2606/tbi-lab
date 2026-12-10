/**
 * PLAN-UNO Phase 3 (slice 1): the conservative Uno feature analysis, and ops C0: the artifact
 * store records the build profile at publish; a file without a manifest is never any profile's
 * artifact (`profileOf` = not found), while ESP32 reference-image behaviour stays as it was.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeAvrFeatures } from '../avrFeatures.js';
import { ArtifactStore } from '../store.js';
import { fakeImage, tempDir } from './support.js';

const blink =
  'void setup() { pinMode(13, OUTPUT); Serial.begin(9600); }\n' +
  'void loop() { digitalWrite(13, HIGH); delay(500); Serial.println(millis()); }\n';
const report = (src: string, symbols: string[] = [], libraries: string[] = []) =>
  analyzeAvrFeatures({ sources: [src], symbols, libraries }).unsupported;

describe('Uno feature analysis (only digital I/O, serial and timing pass)', () => {
  it('blink with serial and timing passes', () => {
    // v5: the core's USART handlers come with its Serial object and vtable (a real ELF has all).
    expect(
      report(blink, [
        '__vector_16',
        '__vector_18',
        '__vector_19',
        'Serial',
        '_ZTV14HardwareSerial',
        'main',
      ]),
    ).toEqual([]);
  });

  it.each([
    ['analogWrite(9, 128);', 'pwm'],
    ['int v = analogRead(A0);', 'adc'],
    ['pinMode(2, INPUT_PULLUP);', 'internal_pull'],
    ['tone(8, 440);', 'tone'],
    ['pulseIn(7, HIGH);', 'pulse_in'],
    ['attachInterrupt(0, f, RISING);', 'interrupt'],
    // v4 (slice 4): a handler is judged by its vector; Timer1 compare A is a timer.
    ['ISR(TIMER1_COMPA_vect) {}', 'timer'],
    // ops N2 (analyzer v2): a raw vector name and the old SIGNAL() macro.
    ['extern "C" void __vector_11(void) __attribute__((signal));', 'timer'],
    ['SIGNAL(INT0_vect) {}', 'interrupt'],
    ['TCCR1A = 0;', 'timer'],
    ['SPCR = 0;', 'spi'],
    ['TWCR = 0;', 'i2c'],
    ['wdt_enable(WDTO_1S);', 'watchdog'],
    ['set_sleep_mode(SLEEP_MODE_PWR_DOWN);', 'sleep'],
    ['eeprom_read_byte(0);', 'eeprom'],
    ['CLKPR = 0x80;', 'cpu_frequency'],
  ])('%s is refused as %s', (code, facility) => {
    expect(report(`void setup() { ${code} }\nvoid loop() {}`)).toContain(facility);
  });

  it('tokens in comments and strings do not count; symbols and libraries do', () => {
    expect(report('// analogWrite(9, 1);\nconst char* s = "tone(1)";')).toEqual([]);
    expect(report(blink, ['analogRead'])).toEqual(['adc']);
    expect(report(blink, [], ['Wire', 'Servo'])).toEqual(['i2c', 'library:Servo']);
  });
});

describe('artifact store: profile recorded at publish (ops C0)', () => {
  it('a reference image without a manifest is not found as any profile; ESP32 use unchanged', async () => {
    const dir = tempDir('tbi-avr-store-');
    const ref = fakeImage('reference');
    const sha = createHash('sha256').update(ref).digest('hex');
    writeFileSync(join(dir, `${sha}.bin`), ref, { mode: 0o444 });
    const store = new ArtifactStore({ dir, capBytes: 64 << 20, graceMs: 0 });
    await store.load();
    expect(store.profileOf(sha)).toBeUndefined();
    // Unchanged: still the R1 reference image the Session Host may lease (ESP32).
    expect(store.isReference(sha)).toBe(true);
    expect(store.lease(sha, 1000)).not.toBeNull();
    // Publishing the same bytes never gives it a manifest (or a profile).
    await store.publish(ref, 'build', 'uno-avr-1.8.8');
    expect(store.profileOf(sha)).toBeUndefined();
    expect(store.manifest(sha)).toBeUndefined();
  });

  it('a build records its profile in the manifest; it survives a restart; prebuilt has none', async () => {
    const dir = tempDir('tbi-avr-store-');
    const store = new ArtifactStore({ dir, capBytes: 64 << 20, graceMs: 0 });
    const hex = Buffer.from(':00000001FF\n');
    const a = await store.publish(hex, 'build', 'uno-avr-1.8.8');
    const b = await store.publish(fakeImage('upload'), 'prebuilt');
    expect(store.profileOf(a.sha256)).toBe('uno-avr-1.8.8');
    expect(store.profileOf(b.sha256)).toBeUndefined();
    expect(JSON.parse(readFileSync(join(dir, `${a.sha256}.json`), 'utf8'))).toMatchObject({
      profile: 'uno-avr-1.8.8',
      origin: 'build',
    });
    const again = new ArtifactStore({ dir, capBytes: 64 << 20, graceMs: 0 });
    await again.load();
    expect(again.profileOf(a.sha256)).toBe('uno-avr-1.8.8');
    expect(again.profileOf('../' + a.sha256)).toBeUndefined();
    expect(again.profileOf(a.sha256.toUpperCase())).toBeUndefined();
    // An existing manifest is never rewritten by a later publish.
    await again.publish(hex, 'build', 'esp32-arduino-3.3.12');
    expect(again.profileOf(a.sha256)).toBe('uno-avr-1.8.8');
    await expect(again.publish(hex, 'build', '../x')).rejects.toThrow('bad profile id');
  });
});

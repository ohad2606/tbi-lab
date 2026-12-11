/**
 * PLAN-UNO Phase 6 S5b (EX-10 I2C LCD): an Uno sketch with Wire + LiquidCrystal_PCF8574 (managed
 * library 2.2.0, vendored) built by the Uno provider with the REAL pinned toolchain
 * (provision.sh arduino-avr; TBI_ARDUINO_AVR_HOME, default $TBI_RUNTIME_HOME/arduino-avr), and the
 * HEX, kept in memory only (DEC-64: no HEX file in the repository), run on avr8js (UnoHost)
 * against the engine's PCF8574 + HD44780 model. Skipped where the toolchain is not provisioned
 * (CI never downloads it). Run under the `runtime` pipeline lock.
 *
 * Every operation the registry lists as validated is called: begin, setBacklight, clear, home,
 * setCursor, print. The avr8js half is packages/mcu/tests/uno-lcd-ex10.test.ts, run here as a
 * child vitest process with the HEX in its environment.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { managedLibrary, UNO_AVR_PROFILE } from '@tbi-lab/domain';
import { ArduinoAvrProvider, type ArduinoAvrProfileRecord } from '../builder/arduinoAvr.js';
import record from '../builder/profiles/uno-avr-1.8.8.json' with { type: 'json' };

const HOME =
  process.env.TBI_ARDUINO_AVR_HOME ??
  (process.env.TBI_RUNTIME_HOME ? join(process.env.TBI_RUNTIME_HOME, 'arduino-avr') : '');
const PROVISIONED = HOME !== '' && existsSync(join(HOME, 'bin', 'arduino-cli'));
const LCD = managedLibrary('arduino.liquidcrystal-pcf8574', '2.2.0')!;

const EX10 = `#include <Wire.h>
#include <LiquidCrystal_PCF8574.h>

LiquidCrystal_PCF8574 lcd(0x27);

void setup() {
  lcd.begin(16, 2);
  lcd.setBacklight(255);
  lcd.clear();
  lcd.home();
  lcd.print("Hello, TBI Lab!");
  lcd.setCursor(0, 1);
  lcd.print("Uno EX-10 ");
  lcd.print(42);
}

void loop() {}
`;

const REPO = new URL('../../', import.meta.url).pathname;
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe.skipIf(!PROVISIONED)('S5b EX-10: I2C LCD sketch on the real toolchain and avr8js', () => {
  it('builds with the managed library, and its HEX shows the printed text on the 16x2 model', async () => {
    const provider = new ArduinoAvrProvider({
      profile: UNO_AVR_PROFILE,
      record: record as ArduinoAvrProfileRecord,
      home: HOME,
      retainedOutputBytes: 256 * 1024,
    });
    await expect(provider.verifyToolchain()).resolves.toBeUndefined();
    const job = mkdtempSync(join('/var/tmp', 's5b-avr-job-'));
    dirs.push(job);
    const t0 = performance.now();
    const out = await provider.build({
      dir: job,
      files: [{ name: 'sketch.ino', text: EX10 }],
      libraries: [LCD],
      signal: AbortSignal.timeout(240_000),
    });
    console.log(`EX-10 build: ${Math.round(performance.now() - t0)} ms (unsandboxed)`);
    expect(out.ok, JSON.stringify(out.diagnostics)).toBe(true);
    // Only Wire's facility (the library names none of its own, analyser v10); the Uno runtime
    // serves I2C as controller (v3), so nothing is unsupported and Wire's TWI handler is not refused.
    expect(out.features?.unsupported).toEqual([]);
    expect(out.features?.requires).toContain('i2c');
    expect(out.sizes!.programMax).toBe(32256);
    expect(out.sizes!.program).toBeLessThan(8192);
    // C-S5b-11: offline, nothing downloaded.
    expect(readdirSync(join(job, 'downloads'))).toEqual([]);
    // The HEX in memory only; the job directory goes now.
    const hex = readFileSync(out.imagePath!);
    expect(provider.artifactRule.accept(hex, out, ['/var/tmp/s5b-avr-job-'])).toBe(true);
    rmSync(job, { recursive: true, force: true });

    // On avr8js in a separate vitest process (check-boundaries.mjs: runtime/** may not import
    // @tbi-lab/mcu), the HEX handed over in memory (environment), never as a file.
    const run = spawnSync(
      join(REPO, 'node_modules', '.bin', 'vitest'),
      ['run', 'packages/mcu/tests/uno-lcd-ex10.test.ts'],
      {
        cwd: REPO,
        env: {
          ...process.env,
          NO_COLOR: '1',
          FORCE_COLOR: '0',
          TBI_S5B_EX10_HEX: hex.toString('ascii'),
        },
        encoding: 'utf8',
        timeout: 240_000,
      },
    );
    const text = `${run.stdout}${run.stderr}`;
    expect(run.status, text).toBe(0);
    expect(text).toMatch(/Tests\s+1 passed \(1\)/);
  });
});

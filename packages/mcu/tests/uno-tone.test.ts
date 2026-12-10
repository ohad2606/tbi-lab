/**
 * PLAN-UNO Phase 6 slice S1 (design/PHASE6-LIBRARIES.md §2.1): `tone()` / `noTone()` on a real
 * Arduino-core hex (fixtures/tone_out). Timer 2 in CTC mode; its compare interrupt toggles the pin
 * in code, so the edges carry interrupt latency. Virtual time only.
 *
 * Edge jitter measured on this fixture before choosing the allowance (2026-12-10): at 440 Hz the
 * periods were within -10/+12 CPU cycles of nominal (36 352); at 1000 Hz 97 of 100 periods were
 * exact and three were off by -62, -40 and +40 cycles (Timer 0's overflow routine delays the tone
 * routine). With the timer-pin allowance (8 cycles) the 440 Hz wave was withdrawn and reported
 * again 5 times in 300 ms. Code-made edges now get 128 cycles (8 µs, `toleranceNs` = 8000);
 * timer compare outputs keep 8 cycles (500 ns, asserted in uno-analog.test.ts).
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { UnoHost, parseIntelHex, type PadEvent, type PwmEvent } from '../src/index.js';
import { MS, fixtureHexText } from './helpers.js';

const CODE_TOLERANCE_NS = 128 * 62.5;

function run(untilNs: number): { pads: PadEvent[]; pwm: PwmEvent[] } {
  const pads: PadEvent[] = [];
  const pwm: PwmEvent[] = [];
  const host = new UnoHost({ onPad: (e) => pads.push(e), onPwm: (e) => pwm.push(e) });
  host.load(parseIntelHex(fixtureHexText('tone_out'), 0x8000));
  // 1 ms stretches, as `RunLoop` does.
  while (host.timeNs < untilNs) host.runUntil(host.timeNs + MS);
  return { pads, pwm };
}
const lastRise = (pads: PadEvent[], pad: string): number =>
  pads.filter((p) => p.pad === pad && p.drive === 'output-high').at(-1)!.timeNs;

describe('Uno tone() on Timer 2', () => {
  it('the fixture is the documented build', () => {
    expect(createHash('sha256').update(fixtureHexText('tone_out')).digest('hex')).toBe(
      'b388f6fffcc507a4cb012b9bd39c191f33fac4a09676849d41fcd6876213f820',
    );
  });

  it('tone(8, 440): one waveform of 2 272 000 ns at duty 0.5, withdrawn after noTone', () => {
    const { pads, pwm } = run(700 * MS);
    const d8 = pwm.filter((e) => e.pad === 'D8');
    // Reported once while it plays, withdrawn once: no flapping from interrupt latency.
    expect(d8.map((e) => e.wave === null)).toEqual([false, true]);
    const wave = d8[0]!.wave!;
    expect(wave.toleranceNs).toBe(CODE_TOLERANCE_NS);
    // The core's arithmetic: prescaler 128, OCR2A = 141, half period 142 * 128 cycles = 1136 µs.
    expect(Math.abs(wave.periodNs - 2_272_000)).toBeLessThanOrEqual(wave.toleranceNs);
    expect(Math.abs(wave.highNs - wave.periodNs / 2)).toBeLessThanOrEqual(wave.toleranceNs);
    expect(d8[0]!.timeNs).toBeLessThan(10 * MS); // the third rising edge, about 7 ms in
    // noTone after delay(300): withdrawn at most two periods after the last rising edge.
    const last = lastRise(pads, 'D8');
    expect(last).toBeGreaterThan(300 * MS);
    expect(d8[1]!.timeNs).toBeGreaterThan(last);
    expect(d8[1]!.timeNs).toBeLessThanOrEqual(last + 2 * wave.periodNs);
    expect(pads.filter((p) => p.pad === 'D8').at(-1)!.drive).toBe('output-low');
  });

  it('tone(9, 1000, 100) stops by itself after 100 ms', () => {
    const { pads, pwm } = run(700 * MS);
    const d9 = pwm.filter((e) => e.pad === 'D9');
    expect(d9.map((e) => e.wave === null)).toEqual([false, true]);
    const wave = d9[0]!.wave!;
    // Prescaler 32, OCR2A = 249: half period 250 * 32 cycles = 500 µs.
    expect(Math.abs(wave.periodNs - 1_000_000)).toBeLessThanOrEqual(wave.toleranceNs);
    expect(Math.abs(wave.highNs - 500_000)).toBeLessThanOrEqual(wave.toleranceNs);
    const rises = pads.filter((p) => p.pad === 'D9' && p.drive === 'output-high');
    // 100 ms at 1000 Hz: the core counts 200 toggles, so 100 rising edges, the first after 400 ms.
    expect(rises.length).toBe(100);
    expect(rises[0]!.timeNs).toBeGreaterThan(400 * MS);
    const last = lastRise(pads, 'D9');
    expect(last).toBeLessThan(500.5 * MS);
    expect(d9[1]!.timeNs).toBeLessThanOrEqual(last + 2 * wave.periodNs);
    expect(pads.filter((p) => p.pad === 'D9').at(-1)!.drive).toBe('output-low');
  });
});

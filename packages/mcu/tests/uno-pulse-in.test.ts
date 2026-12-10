/**
 * PLAN-UNO Phase 6 slice S1 (design/PHASE6-LIBRARIES.md §2.2): `pulseIn` on a real Arduino-core
 * hex (fixtures/pulse_in), and an input scheduled from INSIDE a host callback for a time inside
 * the current `runUntil` stretch (the HC-SR04 model answering the trigger edge). Virtual time only.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { UnoHost, parseIntelHex, type McuHostEvents, type PadEvent } from '../src/index.js';
import { MS, fixtureHexText } from './helpers.js';

const US = 1e3;
const image = (): Uint8Array => parseIntelHex(fixtureHexText('pulse_in'), 0x8000);

/**
 * Bound on |printed - true pulse width| in µs, measured on the first run and then frozen: the
 * counting loop in `countPulseASM` takes 16 cycles (1 µs) per pass, and every Timer 0 overflow
 * interrupt inside the pulse (one per 1024 µs) steals its cycles from the count, so the result
 * is a little short, as on the real chip. Measured 2026-12-10 (virtual time, so on any PC):
 * 1000 µs -> 994 or 995 depending on where the pulse falls against the Timer 0 ticks (-6/-5 µs);
 * 100 µs -> 100 and 10 µs -> 10 (no tick inside); 5824 µs (HC-SR04, 100 cm) -> 5788 (-36 µs,
 * -0.6 %: about 6 µs per Timer 0 interrupt). The bound below is for the 1000 µs tests only.
 */
const PULSE_IN_LOW_US = 8;
const PULSE_IN_HIGH_US = 1;

interface Rig {
  host: UnoHost;
  pads: PadEvent[];
  lines(): string[];
}
function rig(
  extra: Partial<McuHostEvents> = {},
  onPad?: (e: PadEvent, host: UnoHost) => void,
): Rig {
  const pads: PadEvent[] = [];
  let text = '';
  const host: UnoHost = new UnoHost({
    ...extra,
    onPad: (e) => {
      pads.push(e);
      onPad?.(e, host);
    },
    onSerial: (bytes) => (text += String.fromCharCode(bytes[0]!)),
  });
  host.load(image());
  return { host, pads, lines: () => text.split('\r\n').slice(0, -1) };
}
/** Run in 1 ms stretches, as `RunLoop` does (its default `stepNs`). */
function runInSteps(host: UnoHost, untilNs: number): void {
  while (host.timeNs < untilNs) host.runUntil(Math.min(untilNs, host.timeNs + MS));
}

describe('Uno pulseIn (counting loop on PINx)', () => {
  it('the fixture is the documented build', () => {
    expect(createHash('sha256').update(fixtureHexText('pulse_in')).digest('hex')).toBe(
      'e184c148ed4a8648e24ceafc102fa865b6f91fc8139bb68111bf9d39c29e7577',
    );
  });

  it('(a) a 1000 µs pulse scheduled up front is measured within -8/+1 µs', () => {
    const r = rig();
    r.host.scheduleInput('D7', 1, 3 * MS);
    r.host.scheduleInput('D7', 0, 4 * MS);
    runInSteps(r.host, 10 * MS);
    const first = Number(r.lines()[0]);
    expect(first).toBeGreaterThanOrEqual(1000 - PULSE_IN_LOW_US);
    expect(first).toBeLessThanOrEqual(1000 + PULSE_IN_HIGH_US);
  });

  it('(b) the same pulse scheduled from inside onPad (the trigger edge) is applied on time', () => {
    let triggers = 0;
    const r = rig({}, (e, host) => {
      // The echo answers the end of the first trigger pulse: high 500 µs later, for 1000 µs.
      if (e.pad !== 'D8' || e.drive !== 'output-low' || triggers++ > 0) return;
      host.scheduleInput('D7', 1, e.timeNs + 500 * US);
      host.scheduleInput('D7', 0, e.timeNs + 1500 * US);
    });
    runInSteps(r.host, 10 * MS);
    expect(triggers).toBeGreaterThan(0);
    const first = Number(r.lines()[0]);
    expect(first).toBeGreaterThanOrEqual(1000 - PULSE_IN_LOW_US);
    expect(first).toBeLessThanOrEqual(1000 + PULSE_IN_HIGH_US);
  });

  it('inside ONE long stretch both edges from the callback still apply at their own time', () => {
    // Before the fix both edges waited for the end of the 10 ms stretch: the pulse never reached
    // the core and pulseIn timed out.
    let armed = false;
    const r = rig({}, (e, host) => {
      if (e.pad !== 'D8' || e.drive !== 'output-low' || armed) return;
      armed = true;
      host.scheduleInput('D7', 1, e.timeNs + 500 * US);
      host.scheduleInput('D7', 0, e.timeNs + 1500 * US);
    });
    r.host.runUntil(10 * MS);
    const first = Number(r.lines()[0]);
    expect(first).toBeGreaterThanOrEqual(1000 - PULSE_IN_LOW_US);
    expect(first).toBeLessThanOrEqual(1000 + PULSE_IN_HIGH_US);
  });
});

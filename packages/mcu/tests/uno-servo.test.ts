/**
 * PLAN-UNO Phase 6 slice S2 on the host: the Servo library (1.3.0, Timer1 compare ISR) on D9.
 * Real hex (fixtures/servo_sweep); every assertion is on virtual time (1 CPU cycle = 62.5 ns).
 *
 * The pulse edges are made by code (`digitalWrite` inside the ISR), so they move with interrupt
 * latency, as on the chip. Measured before freezing the bounds below (fixture `servo_sweep`, 0-1 s,
 * and a hold-at-90 sketch for 60 s of virtual time, 2997 pulses):
 *   high time minus the commanded width: -0.56 us .. +0.44 us for 99.6 % of the pulses,
 *     up to +5.06 us when the Timer0 overflow ISR (`millis`) delays an edge;
 *   frame (rising edge to rising edge): 20 002.8 us .. 20 008.8 us (20 ms + the ISR's own time).
 */
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { UnoHost, parseIntelHex, type PadEvent, type PwmEvent } from '../src/index.js';
import { MS, fixtureHexText } from './helpers.js';

const US = 1000;
/**
 * Frozen tolerance on the high time against the commanded width (see the header). The upper bound
 * allows one Timer0 overflow ISR on an edge: up to 7.75 us measured with the port_regs fixture.
 */
const HIGH_MIN_US = -1;
const HIGH_MAX_US = +8;
/** Frozen bounds of the 20 ms frame. */
const FRAME_MIN_US = 20_002;
const FRAME_MAX_US = 20_010;

interface Pulse {
  readonly riseNs: number;
  readonly highNs: number;
}
function run(untilMs: number): { pads: PadEvent[]; pwm: PwmEvent[]; pulses: Pulse[] } {
  const pads: PadEvent[] = [];
  const pwm: PwmEvent[] = [];
  const host = new UnoHost({
    onPad: (e) => {
      if (e.pad === 'D9') pads.push(e);
    },
    onPwm: (e) => {
      if (e.pad === 'D9') pwm.push(e);
    },
  });
  host.load(parseIntelHex(fixtureHexText('servo_sweep'), 0x8000));
  host.runUntil(untilMs * MS);
  const pulses: Pulse[] = [];
  let rise = -1;
  for (const p of pads) {
    if (p.drive === 'output-high') rise = p.timeNs;
    else if (p.drive === 'output-low' && rise >= 0) {
      pulses.push({ riseNs: rise, highNs: p.timeNs - rise });
      rise = -1;
    }
  }
  return { pads, pwm, pulses };
}
const within = (pulses: Pulse[], fromMs: number, toMs: number): Pulse[] =>
  pulses.filter((p) => p.riseNs >= fromMs * MS && p.riseNs < toMs * MS);

/** The sketch's steps: [from ms, to ms, commanded width in us (the library's map for write())]. */
const STEPS: [number, number, number][] = [
  [0, 200, 544], // write(0)
  [200, 400, 1472], // write(90): map(90, 0, 180, 544, 2400)
  [400, 600, 2400], // write(180)
  [600, 800, 1500], // writeMicroseconds(1500)
];

describe('Uno Servo library on D9 (Timer1 compare ISR)', () => {
  it('the fixture is the documented build', () => {
    const sha = createHash('sha256').update(fixtureHexText('servo_sweep')).digest('hex');
    expect(sha).toBe('5cfb9f5ce0e2828c497c7e705e360967db90464a989c7777fbd7fc09477d1312');
  });

  let r: ReturnType<typeof run>;
  beforeAll(() => {
    r = run(1000);
  });

  it('write(0/90/180) and writeMicroseconds(1500): every pulse is the commanded width', () => {
    for (const [from, to, us] of STEPS) {
      // A position change takes effect at the next frame: skip the pulse that straddles it.
      const pulses = within(r.pulses, from + 21, to);
      expect(pulses.length, `${from}-${to} ms`).toBeGreaterThanOrEqual(7);
      for (const p of pulses) {
        expect(p.highNs, `${us} us at ${p.riseNs} ns`).toBeGreaterThanOrEqual(
          (us + HIGH_MIN_US) * US,
        );
        expect(p.highNs, `${us} us at ${p.riseNs} ns`).toBeLessThanOrEqual((us + HIGH_MAX_US) * US);
      }
    }
    // The DEC-61 Q2 number: write(90) is 1472 us on the pad (measured mode 1472.0 us), not 1500.
    const ninety = within(r.pulses, 221, 400).map((p) => p.highNs);
    expect(Math.min(...ninety)).toBeGreaterThanOrEqual(1471.4 * US);
    expect(Math.max(...ninety)).toBeLessThanOrEqual(1472.5 * US);
  });

  it('the frame is 20 ms plus the ISR time, from the first pulse until detach()', () => {
    const rises = r.pulses.map((p) => p.riseNs);
    // attach() starts Timer1 with OCR1A = 0 just after TCNT1 is cleared: the first compare match
    // comes after a full 65 536-tick wrap (32.768 ms), then one 20 ms frame before the first pulse.
    expect(rises[0]).toBeGreaterThan(52 * MS);
    expect(rises[0]).toBeLessThan(54 * MS);
    for (let i = 1; i < rises.length; i++) {
      const frame = rises[i]! - rises[i - 1]!;
      expect(frame).toBeGreaterThanOrEqual(FRAME_MIN_US * US);
      expect(frame).toBeLessThanOrEqual(FRAME_MAX_US * US);
    }
    expect(rises.length).toBe(38); // 52.8 ms .. 800 ms
  });

  it('detach() ends the pulses and leaves D9 an output driven low', () => {
    expect(within(r.pulses, 800, 1000)).toEqual([]);
    expect(r.pads.at(-1)!.drive).toBe('output-low');
    expect(r.pads.at(-1)!.timeNs).toBeLessThan(800 * MS);
  });

  it('onPwm reports only true figures of the servo frame, and nothing after detach()', () => {
    const reported = r.pwm.filter((e) => e.wave !== null);
    expect(reported.length).toBeGreaterThan(0);
    for (const e of reported) {
      // The figures belong to the period that the confirming rising edge closes.
      const rise = e.timeNs - e.wave!.periodNs;
      const step = STEPS.find(([from, to]) => rise >= from * MS && rise < to * MS)!;
      expect(step, `report at ${e.timeNs} ns`).toBeDefined();
      expect(e.wave!.highNs).toBeGreaterThanOrEqual((step[2] + HIGH_MIN_US) * US);
      expect(e.wave!.highNs).toBeLessThanOrEqual((step[2] + HIGH_MAX_US) * US);
      expect(e.wave!.periodNs).toBeGreaterThanOrEqual(FRAME_MIN_US * US);
      expect(e.wave!.periodNs).toBeLessThanOrEqual(FRAME_MAX_US * US);
    }
    // Withdrawn at most two frames after the last pulse (McuHost rule 7).
    const last = r.pwm.at(-1)!;
    expect(last.wave).toBeNull();
    expect(last.timeNs).toBeLessThanOrEqual(r.pulses.at(-1)!.riseNs + 2 * FRAME_MAX_US * US);
  });
});

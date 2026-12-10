/**
 * PLAN-UNO Phase 6 S3, DEC-61(1): the SG90 driven by the Arduino Servo library (1.3.0) maps the
 * library's own pulse range, 544-2400 us, to 0-180 degrees, so `write(90)` (1472 us on the pad)
 * shows 90 degrees. The default SG90 spec (1.0-2.0 ms) stays for the ESP32 runtime (its golden and
 * runtime tests, e.g. T-R4-4, assert that map).
 */
import { describe, expect, it } from 'vitest';
import { SG90, SG90_SERVO_LIBRARY, Servo } from '../src/index.js';

const MS = 1_000_000n;
/** `frames` pulses of `widthUs`, 20 ms apart from `t0Ms`; returns the time after the last frame. */
function drive(s: Servo, widthUs: number, frames: number, t0Ms = 0): number {
  for (let i = 0; i < frames; i++) {
    const rise = BigInt(t0Ms + 20 * i) * MS;
    s.edge(rise, 1);
    s.edge(rise + BigInt(Math.round(widthUs * 1000)), 0);
  }
  return t0Ms + 20 * frames;
}

describe('SG90 with the Servo library range (Uno, DEC-61(1))', () => {
  it('is the SG90 with only the pulse range changed', () => {
    expect(SG90_SERVO_LIBRARY).toEqual({ ...SG90, minPulseUs: 544, maxPulseUs: 2400 });
    // The ESP32 default is untouched.
    expect(SG90).toMatchObject({ minPulseUs: 1000, maxPulseUs: 2000, travelDeg: 180 });
  });

  it('write(0/90/180) as measured on the in-browser Uno command 0 / 90 / 180 degrees', () => {
    const deg = (us: number) => ((us - 544) / (2400 - 544)) * 180;
    // Measured high times (learning log): write(0) 543.5-543.9, write(90) 1471.5-1472.2,
    // write(180) 2399.4-2400.25 us.
    for (const [us, want] of [
      [543.5, 0],
      [543.9, 0],
      [1471.5, deg(1471.5)],
      [1472.2, deg(1472.2)],
      [2399.4, deg(2399.4)],
      [2400.25, 180],
    ] as const) {
      const s = new Servo(SG90_SERVO_LIBRARY);
      drive(s, us, 1);
      expect(s.commandedDeg, `${us} us`).toBeCloseTo(want, 9);
    }
    const s = new Servo(SG90_SERVO_LIBRARY);
    drive(s, 1472, 1);
    expect(s.commandedDeg).toBeCloseTo(90, 0); // 89.97 deg, not the 84.96 of the 1-2 ms map
    expect(Math.abs(s.commandedDeg - 90)).toBeLessThan(0.05);
  });

  it('a Timer0 detour of +7.75 us on one pulse moves nothing (inside the 10 us deadband)', () => {
    const s = new Servo(SG90_SERVO_LIBRARY);
    let t = drive(s, 1472, 10);
    const held = s.commandedDeg;
    t = drive(s, 1472 + 7.75, 1, t);
    t = drive(s, 1471.5, 1, t);
    expect(s.commandedDeg).toBe(held);
    expect(s.acceptedPulseUs).toBe(1472);
    drive(s, 1472, 5, t);
    expect(s.angleDeg).toBe(held);
  });

  it('pulses outside 400-2600 us are ignored and the servo holds; no pulses: it holds too', () => {
    const s = new Servo(SG90_SERVO_LIBRARY);
    let t = drive(s, 2400, 20);
    expect(s.angleDeg).toBe(180);
    t = drive(s, 300, 5, t);
    t = drive(s, 2700, 5, t);
    expect(s.commandedDeg).toBe(180);
    expect(s.pulses.slice(-10).every((p) => !p.accepted)).toBe(true);
    s.advanceTo(BigInt(t + 5000) * MS);
    expect(s.angleDeg).toBe(180);
  });
});

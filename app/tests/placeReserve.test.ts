import { describe, expect, it } from 'vitest';
import { placeReserve } from '../src/ui/placeReserve.js';

const ctl = { left: 700, right: 788, bottom: 150 };
describe('placeReserve', () => {
  it('rounds up to a multiple of 8 and ignores a few px of jitter', () => {
    const a = placeReserve({ rootPx: 16, controls: ctl, viewW: 800, hintH: 30, short: false });
    const b = placeReserve({
      rootPx: 16,
      controls: { ...ctl, left: 697 },
      viewW: 800,
      hintH: 33,
      short: false,
    });
    expect(a).toEqual(b);
    expect(a.right % 8).toBe(0);
    expect(a.bottom).toBe(72);
    expect(a.right).toBe(112); // max(own 92+8=100.. , 800-700+8=108) -> 112
  });
  it('grows with the root font size', () => {
    const r = placeReserve({ rootPx: 32, controls: null, viewW: 800, hintH: 0, short: false });
    expect(r.right).toBe(Math.ceil(((2 * 1.75 + 0.25 + 0.75) * 32 + 8) / 8) * 8);
    expect(r.right).toBeGreaterThan(
      placeReserve({ rootPx: 16, controls: null, viewW: 800, hintH: 0, short: false }).right,
    );
  });
  it('reserves the height of a tall (Hebrew, narrow) hint', () => {
    const r = placeReserve({ rootPx: 16, controls: ctl, viewW: 800, hintH: 150, short: false });
    expect(r.bottom).toBe(Math.ceil((150 + 9.6) / 8) * 8);
  });
  it('puts the reserve on the left when the controls are there (RTL)', () => {
    const r = placeReserve({
      rootPx: 16,
      controls: { left: 12, right: 100, bottom: 150 },
      viewW: 800,
      hintH: 0,
      short: false,
    });
    expect(r.right).toBe(0);
    expect(r.left).toBe(112);
  });
  it('a short view keeps the top row and the hint', () => {
    const r = placeReserve({
      rootPx: 16,
      controls: { left: 100, right: 780, bottom: 40 },
      viewW: 800,
      hintH: 40,
      short: true,
    });
    expect(r.left + r.right).toBe(0);
    expect(r.top).toBe(48);
    expect(r.bottom).toBe(56);
    expect(placeReserve({ rootPx: 16, controls: null, viewW: 800, hintH: 0, short: true })).toEqual(
      { left: 0, top: 48, right: 0, bottom: 0 },
    );
  });
});

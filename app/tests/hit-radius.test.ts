/** BETA-G3 / WCAG 2.5.8: hit radius of pins and junctions in the Circuit view. */
import { describe, expect, test } from 'vitest';
import { hitRadii, type HitInput } from '../src/ui/hitRadius.js';

const pin = (x: number, y: number) => ({ at: { x, y }, base: 9 });
const run = (scale: number, input: Partial<HitInput>) =>
  hitRadii({ targets: [], wires: [], bodies: [], ownBodies: [], ...input }, scale);

describe('hitRadii', () => {
  test('a lone target is 24 CSS px across', () => {
    for (const scale of [0.65, 0.8, 1, 1.25]) {
      const [r] = run(scale, { targets: [pin(0, 0)] });
      expect(2 * r! * scale).toBeCloseTo(24, 5);
    }
  });

  test('never smaller than before, and capped in world units when zoomed far out', () => {
    expect(run(2, { targets: [pin(0, 0)] })).toEqual([9]);
    expect(run(0.25, { targets: [pin(0, 0)] })).toEqual([19]);
    expect(run(0.25, { targets: [{ at: { x: 0, y: 0 }, base: 8 }] })).toEqual([19]);
  });

  test('neighbouring targets do not come to overlap', () => {
    expect(run(0.5, { targets: [pin(0, 0), pin(20, 0)] })).toEqual([10, 10]);
    expect(run(0.5, { targets: [pin(0, 0), pin(30, 0)] })).toEqual([15, 15]);
    // Closer than the old circles: unchanged, not smaller.
    expect(run(0.5, { targets: [pin(0, 0), pin(10, 0)] })).toEqual([9, 9]);
  });

  test("another wire's clickable stroke stays clear", () => {
    const wires = [
      {
        points: [
          { x: -50, y: 20 },
          { x: 50, y: 20 },
        ],
      },
    ];
    expect(run(0.5, { targets: [pin(0, 0)], wires })).toEqual([14]);
  });

  test("the target's own wire keeps at least half its length", () => {
    const wires = [
      {
        points: [
          { x: 0, y: 0 },
          { x: 48, y: 0 },
        ],
      },
    ];
    expect(run(0.5, { targets: [pin(0, 0)], wires })).toEqual([12]);
    // The same wire seen from its other end.
    expect(run(0.5, { targets: [pin(48, 0)], wires })).toEqual([12]);
  });

  test("most of an own wire's end segment stays clickable", () => {
    // Long as a whole, short at both ends: a quarter of the total would swallow either end.
    const wires = [
      {
        points: [
          { x: 0, y: 0 },
          { x: 36, y: 0 },
          { x: 36, y: 200 },
          { x: 69, y: 200 },
        ],
      },
    ];
    expect(run(0.5, { targets: [pin(0, 0)], wires })).toEqual([12]);
    expect(run(0.5, { targets: [pin(69, 200)], wires })).toEqual([11]);
    // A repeated point is not the end segment; a very short one never goes below the base.
    const stub = [
      {
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 0 },
          { x: 12, y: 0 },
          { x: 12, y: 200 },
        ],
      },
    ];
    expect(run(0.5, { targets: [pin(0, 0)], wires: stub })).toEqual([9]);
  });

  test('other bodies and the middle of the own part stay clickable', () => {
    const body = { minX: 15, minY: -10, maxX: 60, maxY: 10 };
    expect(run(0.5, { targets: [pin(0, 0)], bodies: [body] })).toEqual([15]);
    const own = { minX: 0, minY: -10, maxX: 32, maxY: 10 };
    expect(run(0.5, { targets: [pin(0, 0)], ownBodies: [own] })).toEqual([12]);
  });
});

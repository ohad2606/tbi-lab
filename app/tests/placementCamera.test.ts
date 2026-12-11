import { describe, expect, it } from 'vitest';
import { placementCamera, type Rect } from '../src/ui/placementCamera.js';

const size = { w: 800, h: 600 };
const reserve = { left: 0, top: 0, right: 60, bottom: 80 };
const cam = { x: 0, y: 0, scale: 1 };
const box = (minX: number, minY: number, maxX: number, maxY: number): Rect => ({
  minX,
  minY,
  maxX,
  maxY,
});
const MARGIN = 16;

/** The part is inside the visible area (the view minus the reserved strips and the margin). */
function inView(c: typeof cam, b: Rect): boolean {
  const left = c.x + MARGIN / c.scale;
  const right = c.x + (size.w - reserve.right - MARGIN) / c.scale;
  const top = c.y + MARGIN / c.scale;
  const bottom = c.y + (size.h - reserve.bottom - MARGIN) / c.scale;
  return b.minX >= left && b.maxX <= right && b.minY >= top && b.maxY <= bottom;
}

describe('placementCamera', () => {
  it('does not move when everything is already in view', () => {
    const added = box(100, 100, 300, 250);
    expect(placementCamera(cam, size, added, [box(400, 300, 450, 340)], reserve, MARGIN)).toEqual(
      cam,
    );
  });

  it('is deterministic: the same input always gives the same camera', () => {
    const added = box(600, 100, 1000, 300);
    const others = [box(20, 20, 60, 60), box(500, 400, 560, 440)];
    const a = placementCamera(cam, size, added, others, reserve, MARGIN);
    for (let i = 0; i < 5; i++)
      expect(placementCamera(cam, size, added, [...others].reverse(), reserve, MARGIN)).toEqual(a);
  });

  it('brings the wide new part and the existing parts into view when they all fit', () => {
    const added = box(700, 100, 1000, 300); // partly out on the right
    const others = [box(380, 120, 440, 180)];
    const next = placementCamera(cam, size, added, others, reserve, MARGIN);
    expect(inView(next, added)).toBe(true);
    expect(inView(next, others[0]!)).toBe(true);
    expect(next.scale).toBe(1);
  });

  it('keeps the new part in view and drops only the existing parts that cannot fit with it', () => {
    const added = box(1000, 100, 1600, 300); // 600 wide
    const far = box(0, 100, 50, 150); // cannot be in view together with `added`
    const near = box(950, 400, 1010, 450);
    const next = placementCamera(cam, size, added, [far, near], reserve, MARGIN);
    expect(inView(next, added)).toBe(true);
    expect(inView(next, near)).toBe(true);
    expect(inView(next, far)).toBe(false);
  });

  it('centres a part wider than the view instead of cutting an arbitrary side', () => {
    const added = box(0, 100, 1200, 300);
    const next = placementCamera(cam, size, added, [], reserve, MARGIN);
    const visible = (size.w - reserve.right) / 2;
    expect(next.x + visible).toBeCloseTo(600, 5);
  });

  it('respects the camera scale', () => {
    const c = { x: 0, y: 0, scale: 0.5 };
    const added = box(1500, 100, 1700, 300);
    const next = placementCamera(c, size, added, [], reserve, MARGIN);
    expect(next.scale).toBe(0.5);
    const left = next.x + MARGIN / 0.5;
    const right = next.x + (size.w - reserve.right - MARGIN) / 0.5;
    expect(added.minX).toBeGreaterThanOrEqual(left);
    expect(added.maxX).toBeLessThanOrEqual(right);
  });
});

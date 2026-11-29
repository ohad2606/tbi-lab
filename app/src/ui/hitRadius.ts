/**
 * WCAG 2.5.8: the radius (world units) of the invisible circle that takes pointer input for each
 * pin and junction. It grows towards 24 CSS px as the view zooms out, but only into free space:
 * never over a neighbouring target's circle, another wire's clickable stroke, a part's body or
 * switch lever, the middle of its own part, more than a quarter of its own wire per end, or more
 * than a third of that wire's end segment (most of the segment stays clickable). It is
 * never smaller than the base radius, so dense pins at a small zoom stay under 24 px.
 */
import type { Point } from '@tbi-lab/domain';

export interface HitBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface HitInput {
  targets: readonly { at: Point; base: number }[];
  wires: readonly { points: readonly Point[] }[];
  /** Areas that belong to something else: a target's circle stays outside them. */
  bodies: readonly HitBox[];
  /** Part boxes: a pin on a box may reach into it, but not to its middle. */
  ownBodies: readonly HitBox[];
}

const HALF_TARGET_PX = 12;
/** Under one grid pitch (20), so a click on the next grid point is never taken. */
const MAX_RADIUS = 19;
/** Half the width of `.wire-hit` (styles.css). */
const WIRE_HALF = 6;
/** Kept free around the middle of the target's own part. */
const CENTRE_MARGIN = 4;
const TOUCH = 0.5;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function toSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const u = len ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return distance(p, { x: a.x + u * dx, y: a.y + u * dy });
}

const toBox = (p: Point, b: HitBox) =>
  Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minY - p.y, 0, p.y - b.maxY));

const inside = (p: Point, b: HitBox) =>
  p.x >= b.minX - TOUCH && p.x <= b.maxX + TOUCH && p.y >= b.minY - TOUCH && p.y <= b.maxY + TOUCH;

export function hitRadii(input: HitInput, scale: number): number[] {
  const want = Math.min(MAX_RADIUS, HALF_TARGET_PX / scale);
  return input.targets.map(({ at, base }, i) => {
    if (want <= base) return base;
    let limit = want;
    const keep = (r: number) => {
      if (r < limit) limit = r;
    };
    input.targets.forEach((other, j) => {
      if (j !== i) keep(distance(at, other.at) / 2);
    });
    for (const { points } of input.wires) {
      let own = false;
      for (const fromEnd of [false, true]) {
        const path = fromEnd ? [...points].reverse() : points;
        const end = path[0];
        if (!end || distance(at, end) >= TOUCH) continue;
        own = true;
        // The end segment runs to the first point that differs (a repeated point has no length).
        const next = path.find((p) => distance(end, p) >= TOUCH);
        if (next) keep(distance(end, next) / 3);
      }
      let length = 0;
      for (let k = 1; k < points.length; k++) {
        const a = points[k - 1]!;
        const b = points[k]!;
        if (own) length += distance(a, b);
        else keep(toSegment(at, a, b) - WIRE_HALF);
      }
      if (own) keep(length / 4);
    }
    for (const body of input.bodies) keep(toBox(at, body));
    for (const body of input.ownBodies) {
      // A pin sits on its own part's edge: only the part's middle is kept free.
      if (inside(at, body))
        keep(
          distance(at, { x: (body.minX + body.maxX) / 2, y: (body.minY + body.maxY) / 2 }) -
            CENTRE_MARGIN,
        );
      else keep(toBox(at, body));
    }
    return Math.max(base, limit);
  });
}

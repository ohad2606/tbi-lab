/**
 * Where the 2D camera goes after a part is placed from the keyboard (UNO-FU3, tbi-qa on #320).
 * Pure and deterministic: it uses only world boxes, the view size and fixed reserved strips (the
 * view controls and the hint), never a measured DOM rectangle, so the same placement always gives
 * the same pan (the old pan followed the hint's height, which differs by a few px between runs).
 *
 * The new part is always brought into view (centred when it is wider than the view). Existing parts
 * are kept in view as far as they fit together with it, nearest first. The scale never changes.
 */
export interface Rect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Reserve {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Cam {
  x: number;
  y: number;
  scale: number;
}

/** How far to shift [a, b] so it lies in [lo, hi]; a span longer than the range is centred. */
function shift(a: number, b: number, lo: number, hi: number): number {
  if (b - a > hi - lo) return (a + b - lo - hi) / 2;
  return a < lo ? a - lo : b > hi ? b - hi : 0;
}

const union = (a: Rect, b: Rect): Rect => ({
  minX: Math.min(a.minX, b.minX),
  minY: Math.min(a.minY, b.minY),
  maxX: Math.max(a.maxX, b.maxX),
  maxY: Math.max(a.maxY, b.maxY),
});

export function placementCamera<C extends Cam>(
  camera: C,
  size: { w: number; h: number },
  added: Rect,
  others: readonly Rect[],
  reserve: Reserve,
  margin: number,
): C {
  const s = camera.scale;
  const spanX = (size.w - reserve.left - reserve.right - 2 * margin) / s;
  const spanY = (size.h - reserve.top - reserve.bottom - 2 * margin) / s;
  const cx = (r: Rect) => (r.minX + r.maxX) / 2;
  const cy = (r: Rect) => (r.minY + r.maxY) / 2;
  // Nearest first; ties broken by position so the order never depends on the document order.
  const d = (r: Rect) => Math.hypot(cx(r) - cx(added), cy(r) - cy(added));
  const order = [...others].sort(
    (a, b) =>
      d(a) - d(b) || a.minX - b.minX || a.minY - b.minY || a.maxX - b.maxX || a.maxY - b.maxY,
  );
  let keep = added;
  if (added.maxX - added.minX <= spanX && added.maxY - added.minY <= spanY)
    for (const r of order) {
      const u = union(keep, r);
      if (u.maxX - u.minX <= spanX && u.maxY - u.minY <= spanY) keep = u;
    }
  const lo = {
    x: camera.x + (reserve.left + margin) / s,
    y: camera.y + (reserve.top + margin) / s,
  };
  const dx = shift(keep.minX, keep.maxX, lo.x, lo.x + spanX);
  const dy = shift(keep.minY, keep.maxY, lo.y, lo.y + spanY);
  if (!dx && !dy) return camera;
  return { ...camera, x: camera.x + dx, y: camera.y + dy };
}

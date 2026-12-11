import type { Reserve } from './placementCamera.js';

/**
 * The strips the placement pan keeps clear, derived at call time from the real sizes (UNO-FU3,
 * a11y 2.4.11) and rounded UP to a multiple of 8 px, so the few px a measured rectangle differs
 * between runs do not change the pan. Pure: the caller measures, this only computes.
 */
export interface ReserveInput {
  /** Root font size in px (text size and zoom change it). */
  rootPx: number;
  /** The view controls' box relative to the view, or null when not drawn. */
  controls: { left: number; right: number; bottom: number } | null;
  /** The view's width and the hint's height (0 when there is none). */
  viewW: number;
  hintH: number;
  short: boolean;
}

const STEP = 8;
const ceil8 = (n: number) => Math.ceil(n / STEP) * STEP;
const MIN_BOTTOM = 72;
const MIN_SHORT_TOP = 44;

export function placeReserve(i: ReserveInput): Reserve {
  const root = i.rootPx > 0 ? i.rootPx : 16;
  // The hint sits 0.6rem above the bottom edge; the pan buttons are 2 x 1.75rem + 0.25rem gap,
  // inset 0.75rem (styles.css).
  const hint = i.hintH > 0 ? i.hintH + 0.6 * root : 0;
  const bottom = ceil8(i.short ? hint : Math.max(MIN_BOTTOM, hint));
  if (i.short) {
    const top = i.controls
      ? Math.max(MIN_SHORT_TOP, i.controls.bottom + 0.25 * root)
      : MIN_SHORT_TOP;
    return { left: 0, top: ceil8(top), right: 0, bottom };
  }
  const own = (2 * 1.75 + 0.25 + 0.75) * root + STEP;
  const c = i.controls;
  const onLeft = c ? c.left + c.right < i.viewW : false; // RTL: the column is at the left edge
  const side = ceil8(Math.max(own, c ? (onLeft ? c.right : i.viewW - c.left) + STEP : 0));
  return { left: onLeft ? side : 0, top: 0, right: onLeft ? 0 : side, bottom };
}

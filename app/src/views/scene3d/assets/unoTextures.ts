/**
 * Surface texture of the Uno R3 board (PLAN-UNO Phase 7, D5), drawn at runtime on a canvas: solder
 * mask, copper rings round the mounting holes, short traces from the header pins, and the white
 * silkscreen (pin names beside each header, part names, the board's own text). All text goes through
 * the project's stroke font (assets/strokeFont.ts), so no font is needed and nothing is downloaded.
 * Drawn once per viewer (OwnedResources.lasting), shared by every Uno; 2048 px wide on the full tier,
 * half on `reduced`, no extra maps in either.
 *
 * No vendor name or logo: the only brand-like text is the board's own "UNO-COMPATIBLE" line.
 * Layout: unoLayout.ts (the same table as the geometry).
 */
import * as THREE from 'three';
import { drawTexture, type OwnedResources } from '../kit.js';
import { strokeText, strokeWidth } from './strokeFont.js';
import {
  UNO_HOLES,
  UNO_LEDS,
  UNO_MARKINGS,
  UNO_PARTS as P,
  UNO_PCB,
  UNO_PINS,
} from './unoLayout.js';

const MASK = '#12305c';
const MASK_COPPER = '#17396d';
const COPPER = '#c9a15a';
const SILK = '#ece9dd';
/** Extra text printed beside a pin's number (the USB serial lines). */
const SUFFIX: Record<string, string> = { d1: ' TX', d0: ' RX' };

/** A short wave (the PWM mark), `size` px wide, centred on (x, y). */
function tilde(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(
    x + size * 0.25,
    y - size * 0.45,
    x + size * 0.4,
    y - size * 0.45,
    x + size * 0.5,
    y,
  );
  ctx.bezierCurveTo(x + size * 0.6, y + size * 0.45, x + size * 0.75, y + size * 0.45, x + size, y);
  ctx.stroke();
}

/** Pin text running along the board (rotated 90 degrees), starting at (x, y) in px. */
function pinText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  cap: number,
  dir: 1 | -1,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((dir * Math.PI) / 2);
  let at = 0;
  if (text.startsWith('~')) {
    tilde(ctx, 0, 0, cap * 0.9);
    at = cap * 1.2;
    text = text.slice(1);
  }
  strokeText(ctx, text, at, 0, { height: cap, weight: 0.14 });
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, k: number) {
  const X = (x: number) => (x + UNO_PCB.width / 2) * k;
  const Z = (z: number) => (z + UNO_PCB.depth / 2) * k;
  const W = UNO_PCB.width * k;
  const H = UNO_PCB.depth * k;
  ctx.fillStyle = MASK;
  ctx.fillRect(0, 0, W, H);
  // A lighter band of mask over the copper pour along the middle of the board.
  ctx.fillStyle = MASK_COPPER;
  ctx.fillRect(X(-34), Z(-6), 68 * k, 10 * k);

  // Copper rings round the mounting holes.
  ctx.strokeStyle = COPPER;
  ctx.lineWidth = 0.45 * k;
  for (const h of UNO_HOLES) {
    ctx.beginPath();
    ctx.arc(X(h.x), Z(h.z), 3.0 * k, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Traces: a short run from each header pin towards the middle of the board.
  ctx.strokeStyle = MASK_COPPER;
  ctx.lineWidth = 0.5 * k;
  for (const p of UNO_PINS) {
    const dir = p.z < 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(X(p.x), Z(p.z));
    ctx.lineTo(X(p.x), Z(p.z + dir * 3.2));
    ctx.lineTo(
      X(p.x + (p.header === 'A' || p.header === 'power' ? -1 : 1) * 1.2),
      Z(p.z + dir * 4.4),
    );
    ctx.stroke();
  }

  // Silkscreen.
  ctx.strokeStyle = SILK;
  ctx.fillStyle = SILK;
  const cap = 1.55 * k;
  for (const p of UNO_PINS) {
    const top = p.z < 0;
    const text = p.label + (SUFFIX[p.id] ?? '');
    // Starts just inside the header and runs towards the middle of the board.
    pinText(ctx, text, X(p.x), Z(p.z + (top ? 1 : -1) * 2.0), cap, top ? 1 : -1);
  }
  const section = (text: string, x: number, z: number) =>
    strokeText(ctx, text, X(x), Z(z), { height: 1.7 * k, align: 'center', weight: 0.14 });
  section('DIGITAL', 4, -13.2);
  section('POWER', -7, 13.4);
  section('ANALOG IN', 24.5, 13.4);
  // Part names.
  strokeText(ctx, 'RESET', X(P.reset.x + 4.3), Z(P.reset.z), { height: 1.4 * k, weight: 0.14 });
  for (const l of UNO_LEDS)
    strokeText(ctx, l.label, X(l.x + 2.2), Z(l.z), { height: 1.4 * k, weight: 0.14 });
  strokeText(ctx, 'ICSP', X(P.icsp.x), Z(P.icsp.z + P.icsp.length / 2 + 1.7), {
    height: 1.4 * k,
    align: 'center',
    weight: 0.14,
  });
  // The board's own text.
  const t0 = X(-1);
  strokeText(ctx, UNO_MARKINGS.line1, t0, Z(-3.2), { height: 1.6 * k, weight: 0.14 });
  ctx.beginPath();
  ctx.arc(t0 + 0.5 * k, Z(-0.2), 0.32 * k, 0, Math.PI * 2);
  ctx.fill();
  strokeText(ctx, UNO_MARKINGS.line2, t0 + 1.6 * k, Z(-0.2), { height: 1.6 * k, weight: 0.14 });
}

/** The board's top-face texture for this viewer (drawn on first use, then kept). */
export function unoTextures(own: OwnedResources): {
  top: THREE.Texture;
  widthPx: number;
  heightPx: number;
} {
  const k = own.tier === 'full' ? 2048 / UNO_PCB.width : 1024 / UNO_PCB.width;
  const w = Math.round(UNO_PCB.width * k);
  const h = Math.round(UNO_PCB.depth * k);
  const top = own.lasting(`uno:top:${w}`, () =>
    drawTexture(w, h, (ctx) => draw(ctx, k), true, `uno:top:${w}`),
  );
  return { top, widthPx: w, heightPx: h };
}

/** Width of the longest printed line in mm at the cap height used (tests: the text fits its place). */
export const silkWidthMm = (text: string, capMm = 1.6) => (strokeWidth(text) * capMm) / 6;

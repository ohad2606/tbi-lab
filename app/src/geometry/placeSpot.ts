/**
 * "Place at centre" (palette by keyboard, Sprint 13 OS-04): the nearest grid spot to the centre of
 * the view where a new part can go, searched ring by ring in a fixed order. Pure, so it is tested
 * without the canvas.
 *
 * A spot is free when the new part's body overlaps nothing AND none of its terminals lands on
 * another part's terminal (UNO-REL): such a landing is a contact (domain contacts.ts), a connection
 * the student never asked for. Dropping a part on a lead by pointer still makes one on purpose.
 */
import {
  GRID,
  addComponent,
  contacts,
  type ComponentTypeId,
  type Point,
  type ProjectDocument,
} from '@tbi-lab/domain';
import { bodyOverlaps } from './overlap.js';

/** Rings searched around the centre before the centre itself is used anyway (the edit gate decides). */
const RINGS = 24;

export function placeSpot(doc: ProjectDocument, type: ComponentTypeId, center: Point): Point {
  const before = contacts(doc).length;
  const free = (p: Point) => {
    const r = addComponent(doc, type, p);
    return (
      r.ok && bodyOverlaps(r.doc, new Set([r.id])).length === 0 && contacts(r.doc).length === before
    );
  };
  if (free(center)) return center;
  for (let ring = 1; ring <= RINGS; ring++)
    for (let dy = -ring; dy <= ring; dy++)
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const p = { x: center.x + dx * GRID * 2, y: center.y + dy * GRID * 2 };
        if (free(p)) return p;
      }
  return center;
}

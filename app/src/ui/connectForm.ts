/**
 * G3 / DEC-49 (WCAG 2.5.8): the "connect two points" form of the Connections panel. Pure logic, no
 * DOM. A single-pointer (and keyboard) alternative to dragging between the small terminal dots.
 * `connectPoints` makes the SAME domain edit as the pointer (`addWire`, an automatic wire routed
 * by the same router), so the netlist is identical; it adds no electrics. Refusals and the
 * announcement of a made wire are the store's and `ConnectionAnnouncer`'s, not this module's.
 */
import {
  CATALOG,
  addWire,
  autoRouteVertices,
  routeObstacles,
  terminalPosition,
  type EditResult,
  type ProjectDocument,
} from '@tbi-lab/domain';
import { componentBoxes } from './routing.js';

export interface PointChoice {
  component: string;
  terminal: string;
}

/** What is missing before a wire can be asked for. */
export type ConnectCheck = 'ok' | 'missingFirst' | 'missingSecond';

export interface ConnectOption {
  id: string;
  /** Catalog key of the part's type name. */
  typeNameKey: string;
  terminals: { id: string; labelKey: string }[];
}

/** Every placed part with its terminals, in document order (catalog order for terminals). */
export function connectOptions(doc: ProjectDocument): ConnectOption[] {
  return doc.components.map((c) => ({
    id: c.id,
    typeNameKey: CATALOG[c.type].nameKey,
    terminals: CATALOG[c.type].terminals.map((t) => ({ id: t.id, labelKey: t.labelKey })),
  }));
}

const complete = (p: Partial<PointChoice> | undefined): p is PointChoice =>
  !!p?.component && !!p.terminal;

export function checkChoice(a: Partial<PointChoice>, b: Partial<PointChoice>): ConnectCheck {
  if (!complete(a)) return 'missingFirst';
  if (!complete(b)) return 'missingSecond';
  return 'ok';
}

/**
 * The wire between two chosen points, or null when a choice is not a real terminal of the
 * document (a stale selection after a delete). The route is the router's, as for a pointer wire.
 */
export function connectPoints(
  doc: ProjectDocument,
  a: PointChoice,
  b: PointChoice,
): EditResult<{ id: string }> | null {
  const pa = terminalPosition(doc, a.component, a.terminal);
  const pb = terminalPosition(doc, b.component, b.terminal);
  if (!pa || !pb) return null;
  const vertices = autoRouteVertices([pa, pb], routeObstacles(doc, componentBoxes(doc)));
  return addWire(doc, { kind: 'terminal', ...a }, { kind: 'terminal', ...b }, vertices, {
    waypoints: [],
  });
}

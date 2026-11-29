/**
 * BETA-G3 (A11Y-028): what one edit did to the circuit's connections, for the one polite
 * announcement (`ConnectionAnnouncer`). Pure: it compares the document before and after, so every
 * path (keyboard, pointer, delete, undo/redo, lists) says the same thing. One exception: a keyboard
 * re-pick also says which wire it moved.
 */
import { CATALOG, type ProjectDocument, type Wire, type WireEnd } from '@tbi-lab/domain';
import { catalogText, isolateLtr, type LocaleInfo, type MessageKey } from '../i18n/i18n.js';

type Ends = Pick<Wire, 'id' | 'from' | 'to'>;

export interface ConnectionChange {
  added: Ends[];
  removed: Ends[];
  /** Same wire, other ends; `n` is its 1-based position in the Wires list now. */
  changed: (Ends & { n: number })[];
  partsAdded: string[];
  partsRemoved: string[];
  junctionsRemoved: string[];
  /**
   * A wire's ends changed in an edit that also made or dissolved a junction. The two documents
   * alone cannot tell which wire was moved and which one only absorbed a joined half, so no wire
   * is named and nothing is counted.
   */
  unattributable: boolean;
}

const key = (e: WireEnd) =>
  e.kind === 'terminal' ? `${e.component}\u0000${e.terminal}` : `\u0000${e.junction}`;
const touches = (w: Ends, j: string) => [w.from, w.to].some((e) => key(e) === `\u0000${j}`);
const otherEnd = (w: Ends, j: string) => (key(w.from) === `\u0000${j}` ? w.to : w.from);
const sameEnds = (a: Ends, b: Ends) =>
  [key(a.from), key(a.to)].sort().join('|') === [key(b.from), key(b.to)].sort().join('|');

/**
 * A junction that appears splits a wire in two, and one that goes joins two into one. Neither
 * changes what the user connected, so both halves are folded back into the surviving wire:
 * `whole` is the side without the junction, `split` the side with it.
 */
function fold(
  split: Map<string, Ends>,
  whole: ReadonlyMap<string, Ends>,
  junctions: readonly string[],
): void {
  let again = true;
  while (again) {
    again = false;
    for (const j of junctions) {
      for (const kept of split.values()) {
        const target = whole.get(kept.id);
        if (!target || !touches(kept, j) || touches(target, j)) continue;
        const path = joinedPath(split, whole, junctions, kept, target, j);
        if (!path) continue;
        split.set(kept.id, { id: kept.id, from: otherEnd(kept, j), to: path.end });
        for (const id of path.halves) split.delete(id);
        again = true;
        break;
      }
      if (again) break;
    }
  }
}

/**
 * The wires that were joined onto `kept` at junction `j`: the shortest chain, through junctions
 * still to be folded, that ends where `target` ends. A wire that was merely deleted next to the
 * join (junction to junction) is on no shortest chain, so it stays reported by its own ends.
 */
function joinedPath(
  split: ReadonlyMap<string, Ends>,
  whole: ReadonlyMap<string, Ends>,
  junctions: readonly string[],
  kept: Ends,
  target: Ends,
  j: string,
): { end: WireEnd; halves: string[] } | null {
  const near = key(otherEnd(kept, j));
  const goal = [key(target.from), key(target.to)];
  const queue = [{ at: j, halves: [] as string[] }];
  const seen = new Set([j]);
  for (const step of queue) {
    for (const half of split.values()) {
      if (half.id === kept.id || whole.has(half.id) || !touches(half, step.at)) continue;
      const far = otherEnd(half, step.at);
      const halves = [...step.halves, half.id];
      if (goal.includes(key(far)) && key(far) !== near) return { end: far, halves };
      if (far.kind === 'junction' && junctions.includes(far.junction) && !seen.has(far.junction)) {
        seen.add(far.junction);
        queue.push({ at: far.junction, halves });
      }
    }
  }
  return null;
}

/** The connection change from `before` to `after`, or null when no wire was made, lost or moved. */
export function connectionChange(
  before: ProjectDocument,
  after: ProjectDocument,
): ConnectionChange | null {
  const ends = (d: ProjectDocument) =>
    new Map<string, Ends>(d.layout.wires.map(({ id, from, to }) => [id, { id, from, to }]));
  const was = ends(before);
  const now = ends(after);
  const ids = (d: ProjectDocument) => new Set(d.layout.junctions.map((j) => j.id));
  const oldJ = ids(before);
  const newJ = ids(after);
  const gone = [...oldJ].filter((j) => !newJ.has(j));
  fold(was, now, gone);
  fold(
    now,
    was,
    [...newJ].filter((j) => !oldJ.has(j)),
  );
  const added = [...now.values()].filter((w) => !was.has(w.id));
  const removed = [...was.values()].filter((w) => !now.has(w.id));
  const changed = after.layout.wires.flatMap((w, i) => {
    const a = was.get(w.id);
    const b = now.get(w.id);
    return a && b && !sameEnds(a, b) ? [{ ...b, n: i + 1 }] : [];
  });
  if (!added.length && !removed.length && !changed.length) return null;
  const parts = (d: ProjectDocument) => d.components.map((c) => c.id);
  return {
    added,
    removed,
    changed,
    partsAdded: parts(after).filter((id) => !parts(before).includes(id)),
    partsRemoved: parts(before).filter((id) => !parts(after).includes(id)),
    // A junction that went with its wires (not one dissolved because two wires were joined).
    junctionsRemoved: gone.filter((j) => removed.filter((w) => touches(w, j)).length > 1),
    unattributable: changed.length > 0 && (gone.length > 0 || [...newJ].some((j) => !oldJ.has(j))),
  };
}

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

/**
 * The wire the user said they were moving (a keyboard re-pick), as it is after the edit, or null
 * when naming it would not be truthful: it is gone (merged or removed), or not exactly one of its
 * own ends differs. Only the named wire is looked at; which wire moved is never guessed.
 */
function movedWireNow(before: ProjectDocument, after: ProjectDocument, id: string) {
  const was = before.layout.wires.find((w) => w.id === id);
  const i = after.layout.wires.findIndex((w) => w.id === id);
  const now = after.layout.wires[i];
  if (!was || !now) return null;
  const kept = (['from', 'to'] as const).filter((side) => key(was[side]) === key(now[side]));
  return kept.length === 1 ? { ...now, n: i + 1 } : null;
}

/**
 * The one message for an edit's connection change, or null when there is none to say.
 * `movedWire` is the intent of the edit, when the control that made it knows it.
 */
export function connectionMessage(
  before: ProjectDocument,
  after: ProjectDocument,
  locale: LocaleInfo,
  t: Translate,
  movedWire?: string,
): string | null {
  const moved = movedWire === undefined ? null : movedWireNow(before, after, movedWire);
  const change = connectionChange(before, after);
  if (!change && !moved) return null;
  // The same names as the connections text list and the Wires list. A removed part is named
  // from the document that still has it.
  const parts = [...after.components, ...before.components];
  const name = (end: WireEnd) => {
    if (end.kind === 'junction') return t('kbwire.endJunction', { id: isolateLtr(end.junction) });
    const c = parts.find((x) => x.id === end.component);
    const pin = c && CATALOG[c.type].terminals.find((x) => x.id === end.terminal);
    return isolateLtr(`${end.component} ${pin ? catalogText(locale, pin.labelKey) : end.terminal}`);
  };
  const both = (w: Ends) => ({ from: name(w.from), to: name(w.to) });
  if (moved) {
    // A junction the re-pick dissolved (its two other wires were joined) is said after the wire.
    const dissolved = before.layout.junctions
      .filter((j) => !after.layout.junctions.some((x) => x.id === j.id))
      .map((j) => t('connchange.junctionDissolved', { id: isolateLtr(j.id) }));
    return [t('kbwire.repick.done', { n: moved.n, ...both(moved) }), ...dissolved].join('. ');
  }
  const { added, removed, changed, partsAdded, partsRemoved, junctionsRemoved } = change!;
  const said: string[] = [];
  const partClause = (list: string[], one: MessageKey, many: MessageKey) => {
    if (list.length === 1) said.push(t(one, { id: isolateLtr(list[0]!) }));
    else if (list.length) said.push(t(many, { n: list.length }));
  };
  partClause(partsRemoved, 'inspector.partRemoved', 'connchange.partsRemoved');
  partClause(partsAdded, 'connchange.partAdded', 'connchange.partsAdded');
  if (!partsRemoved.length && junctionsRemoved.length === 1)
    said.push(t('junctions.removed', { id: isolateLtr(junctionsRemoved[0]!) }));
  if (change!.unattributable) said.push(t('connchange.rearranged'));
  else if (added.length + removed.length + changed.length === 1) {
    if (added[0]) said.push(t('kbwire.done', both(added[0])));
    if (removed[0]) said.push(t('kbwire.wireRemoved', both(removed[0])));
    if (changed[0]) said.push(t('kbwire.repick.done', { n: changed[0].n, ...both(changed[0]) }));
  } else {
    if (removed.length) said.push(t('connchange.removed', { n: removed.length }));
    if (added.length) said.push(t('connchange.added', { n: added.length }));
    if (changed.length) said.push(t('connchange.changed', { n: changed.length }));
  }
  return said.join('. ');
}

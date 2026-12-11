/**
 * Flow C of the board picker (UNO-BOARD-PICKER-SPEC §4): change the one board of a project. Pure,
 * so it is tested without the UI. DEC-66: one board per project; the change drops the old board's
 * code (Undo brings everything back as ONE step); wires on the board's pins stay only by pin ROLE
 * (ground, 5 V, 3.3 V); every other wire on the old board's pins is removed, never guessed
 * (ESP32 GPIO13 is not Uno D13). Wires that do not touch the board never change.
 */
import {
  addComponent,
  CATALOG,
  cloneDocument,
  deleteSelection,
  isBoardId,
  placementBlock,
  reconnectWire,
  type ComponentTypeId,
  type EditResult,
  type PlacementBlock,
  type ProjectDocument,
  type WireEnd,
} from '@tbi-lab/domain';
import type { BoardChoice } from './boardChoice.js';

export type PinRole = 'ground' | 'v5' | 'v33';

/** What a board terminal is, by its language-neutral id; null = a signal pin (never mapped). */
export function pinRole(terminal: string): PinRole | null {
  if (/^gnd\d*$/.test(terminal)) return 'ground';
  if (terminal === '5v') return 'v5';
  if (terminal === '3v3') return 'v33';
  return null;
}

/** The board's terminals of a role, in catalog (pin-focus) order. */
function terminalsOf(type: ComponentTypeId, role: PinRole): string[] {
  return CATALOG[type].terminals.map((t) => t.id).filter((id) => pinRole(id) === role);
}

export interface RemovedWire {
  wireId: string;
  /** The wire's other end: a part and its pin, or a junction (`terminal` null). */
  other: { component: string; terminal: string | null } | { junction: string };
  /** The old board's pin this wire was on (terminal id). */
  oldPin: string;
}

export interface KeptWire {
  wireId: string;
  end: 'from' | 'to';
  oldPin: string;
  newPin: string;
}

export interface BoardChangePlan {
  boardId: string;
  /** The board component placed instead; null = "No board". */
  target: ComponentTypeId | null;
  kept: KeptWire[];
  removed: RemovedWire[];
}

/** The project's one board, if any. */
export function boardOf(doc: Pick<ProjectDocument, 'components'>) {
  return doc.components.find((c) => isBoardId(c.type)) ?? null;
}

/** Why `type` cannot be placed because of the one-board rule (DEC-66), else the usual reasons. */
export function placementBlockWithBoard(
  doc: Pick<ProjectDocument, 'components'>,
  type: ComponentTypeId,
): PlacementBlock | 'one_board' | null {
  if (isBoardId(type) && boardOf(doc)) return 'one_board';
  return placementBlock(doc, type);
}

export function choiceOf(type: string): BoardChoice {
  return type === 'board.arduino_uno_r3'
    ? 'uno'
    : type === 'board.esp32_devkitc_wroom32'
      ? 'esp32'
      : 'none';
}

/** Decide what a change to `target` keeps and removes. Does not touch the document. */
export function planBoardChange(
  doc: ProjectDocument,
  boardId: string,
  target: ComponentTypeId | null,
): BoardChangePlan {
  const plan: BoardChangePlan = { boardId, target, kept: [], removed: [] };
  // Source ground pins, in the order the wires meet them, map onto the new board's grounds in order.
  const seen: string[] = [];
  for (const w of doc.layout.wires) {
    const ends = (['from', 'to'] as const).filter((e) => {
      const x = w[e];
      return x.kind === 'terminal' && x.component === boardId;
    });
    if (ends.length === 0) continue;
    const pins = ends.map((e) => (w[e] as Extract<WireEnd, { kind: 'terminal' }>).terminal);
    const mapped = ends.map((e, i) => {
      const role = pinRole(pins[i]!);
      if (!role || !target) return null;
      if (role === 'ground' && !seen.includes(pins[i]!)) seen.push(pins[i]!);
      const to = terminalsOf(target, role);
      const slot = role === 'ground' ? seen.indexOf(pins[i]!) : 0;
      const pin = to[Math.min(slot, to.length - 1)];
      return pin ? { end: e, oldPin: pins[i]!, newPin: pin } : null;
    });
    if (mapped.every((m) => m !== null)) {
      plan.kept.push(...(mapped as KeptWire[]).map((m) => ({ ...m, wireId: w.id })));
      continue;
    }
    const otherEnd = ends.length === 2 ? null : w[ends[0] === 'from' ? 'to' : 'from'];
    plan.removed.push({
      wireId: w.id,
      other:
        otherEnd?.kind === 'terminal'
          ? { component: otherEnd.component, terminal: otherEnd.terminal }
          : otherEnd?.kind === 'junction'
            ? { junction: otherEnd.junction }
            : { component: boardId, terminal: pins[1] ?? null },
      oldPin: pins[0]!,
    });
  }
  return plan;
}

/**
 * The document after the change: ONE edit result (so one undo step). The new board is placed
 * where the old one was and starts with its starter program; the old board, its program and every
 * wire not kept go away. Kept wires keep their id, colour and other end.
 */
export function applyBoardChange(
  doc: ProjectDocument,
  plan: BoardChangePlan,
): EditResult<{ boardId: string | null; removedCount: number }> {
  const at = doc.layout.components[plan.boardId] ?? { x: 0, y: 0 };
  let work = cloneDocument(doc);
  let boardId: string | null = null;
  const failed = new Set<string>();
  if (plan.target) {
    // The old program goes first, so the new board gets ITS starter program (one program per project).
    delete work.programs[plan.boardId];
    const placed = addComponent(work, plan.target, { x: at.x, y: at.y });
    if (!placed.ok) return placed;
    work = placed.doc;
    boardId = placed.id;
    for (const k of plan.kept) {
      const r = reconnectWire(work, k.wireId, k.end, {
        kind: 'terminal',
        component: boardId,
        terminal: k.newPin,
      });
      if (r.ok) {
        work = r.doc;
      } else failed.add(k.wireId);
    }
  }
  const gone = deleteSelection(work, { components: [plan.boardId], wires: [], junctions: [] });
  if (!gone.ok) return gone;
  return { ...gone, boardId, removedCount: plan.removed.length + failed.size };
}

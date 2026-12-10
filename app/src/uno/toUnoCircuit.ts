/**
 * PLAN-UNO Phase 7 S2a: the student's project document -> the circuit the Uno Worker solves
 * (packages/mcu `UnoCircuit`). Pure: no I/O, no clock, no randomness; the document is not modified.
 *
 *  - The single `board.arduino_uno_r3` is taken out of the snapshot (the engine models the board's
 *    pads itself) together with its connections; a net left with no other terminal is dropped.
 *  - Each Uno pin terminal (`d0`-`d13`, `a0`-`a5`) that shares a net with at least one other
 *    component terminal becomes a pin attachment: the Arduino pin number (A0 = 14) and that
 *    component terminal (the first in document order). A pin nothing is wired to is omitted.
 *  - Power and ground nets stay: the net of the Uno's GND terminal keeps its `ground` role and every
 *    other terminal on it, and gets a `component.ground` (id `GND_UNO`) in place of the board pin, so
 *    the engine has its reference part.
 *
 * Errors are stable codes, never text (nothing surfaces them in this slice; the dev bench shows
 * `circuit_<code>` beside its generic message).
 */
import { createSnapshot, type ProjectDocument } from '@tbi-lab/domain';
import { ARDUINO_UNO_R3_BOARD } from '@tbi-lab/domain';
import type { UnoCircuit } from '@tbi-lab/mcu';

export const UNO_TYPE = 'board.arduino_uno_r3';

export type UnoCircuitErrorCode =
  /** The document has no Arduino Uno board. */
  | 'no_board'
  /** More than one Arduino Uno board (one board per project). */
  | 'multiple_boards'
  /** An ESP32 is in the document too: one board per project. */
  | 'esp32_present';

export interface UnoCircuitError {
  readonly error: UnoCircuitErrorCode;
}

export function isUnoCircuitError(r: UnoCircuit | UnoCircuitError): r is UnoCircuitError {
  return 'error' in r;
}

/** Whether the document holds an Uno board (the run then uses the student's circuit). */
export function hasUnoBoard(doc: Pick<ProjectDocument, 'components'>): boolean {
  return doc.components.some((c) => c.type === UNO_TYPE);
}

const PIN_BY_TERMINAL = new Map(ARDUINO_UNO_R3_BOARD.pins.map((p) => [p.terminal, p.mcuPin]));

export function toUnoCircuit(doc: ProjectDocument): UnoCircuit | UnoCircuitError {
  if (doc.components.some((c) => c.type.startsWith('board.') && c.type !== UNO_TYPE))
    return { error: 'esp32_present' };
  const boards = doc.components.filter((c) => c.type === UNO_TYPE);
  if (boards.length === 0) return { error: 'no_board' };
  if (boards.length > 1) return { error: 'multiple_boards' };
  const board = boards[0]!;

  // The Uno's GND terminal is the circuit reference (catalog `groundTerminal`). With the board
  // gone the engine still needs a reference part on that net: a ground symbol stands in for it.
  const gndNet = doc.connections.find((c) => c.component === board.id && c.terminal === 'gnd')?.net;
  const ids = new Set(doc.components.map((c) => c.id));
  let groundId = 'GND_UNO';
  for (let i = 2; ids.has(groundId); i++) groundId = `GND_UNO${i}`;
  const connections = [
    ...doc.connections.filter((c) => c.component !== board.id),
    ...(gndNet === undefined ? [] : [{ component: groundId, terminal: 'ref', net: gndNet }]),
  ];
  const used = new Set(connections.map((c) => c.net));
  const reduced: ProjectDocument = {
    ...doc,
    components: [
      ...doc.components.filter((c) => c.id !== board.id),
      ...(gndNet === undefined
        ? []
        : [{ id: groundId, type: 'component.ground' as const, typeVersion: 1, params: {} }]),
    ],
    connections,
    nets: doc.nets.filter((n) => used.has(n.id)),
  };

  const pins: { gpio: number; component: string; terminal: string }[] = [];
  for (const c of doc.connections) {
    if (c.component !== board.id) continue;
    const gpio = PIN_BY_TERMINAL.get(c.terminal);
    if (gpio === undefined) continue; // gnd
    const other = connections.find((k) => k.net === c.net && k.component !== groundId);
    if (other) pins.push({ gpio, component: other.component, terminal: other.terminal });
  }
  pins.sort((a, b) => a.gpio - b.gpio);
  return { board: UNO_TYPE, snapshot: createSnapshot(reduced), pins };
}

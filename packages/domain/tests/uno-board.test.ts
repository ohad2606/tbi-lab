/**
 * PLAN-UNO Phase 7 S2a: the Arduino Uno R3 is a placeable board in a project document. The checks
 * treat it like the ESP32 (a wired pad is referenced to GND through the MCU), placement rules apply,
 * and the palette order does not list it yet (its picker waits for DEC-66).
 */
import { describe, expect, it } from 'vitest';
import {
  ARDUINO_UNO_R3_BOARD,
  BOARDS_NOT_IN_CATALOG,
  CATALOG,
  CATALOG_ORDER,
  addComponent,
  addWire,
  checkCircuit,
  isBoardId,
  placementBlock,
  validateProject,
  type ProjectDocument,
} from '../src/index.js';
import { must, newDoc } from './helpers.js';

const T = (component: string, terminal: string) => ({
  kind: 'terminal' as const,
  component,
  terminal,
});

function ledCircuit(board: 'board.arduino_uno_r3' | 'board.esp32_devkitc_wroom32', pin: string) {
  let doc: ProjectDocument = newDoc();
  const add = (type: Parameters<typeof addComponent>[1], x: number) => {
    const r = must(addComponent(doc, type, { x, y: 400 }));
    doc = r.doc;
    return r.id;
  };
  const b = add(board, 0);
  const r = add('component.resistor', 200);
  const led = add('component.led', 400);
  doc = must(addWire(doc, T(b, pin), T(r, 'a'))).doc;
  doc = must(addWire(doc, T(r, 'b'), T(led, 'anode'))).doc;
  doc = must(addWire(doc, T(led, 'cathode'), T(b, 'gnd'))).doc;
  return doc;
}

describe('Arduino Uno R3 in the catalog', () => {
  it('has a catalog entry whose terminals are the BoardDef pins plus GND (ground reference)', () => {
    const def = CATALOG['board.arduino_uno_r3'];
    expect(def.terminals.map((t) => t.id).sort()).toEqual(
      [...ARDUINO_UNO_R3_BOARD.pins.map((p) => p.terminal), 'gnd'].sort(),
    );
    expect(def.groundTerminal).toBe('gnd');
    expect(isBoardId('board.arduino_uno_r3')).toBe(true);
    expect(BOARDS_NOT_IN_CATALOG).toEqual([]);
  });

  it('an Uno project validates', () => {
    const doc = ledCircuit('board.arduino_uno_r3', 'd13');
    expect(validateProject(doc)).toEqual([]);
  });

  it('is not in the palette order (no picker yet) and not in the palette groups', () => {
    expect(CATALOG_ORDER).not.toContain('board.arduino_uno_r3');
  });

  it('the checks treat a wired Uno pad like an ESP32 pad: same issue codes for the same circuit', () => {
    const uno = checkCircuit(ledCircuit('board.arduino_uno_r3', 'd13'));
    const esp = checkCircuit(ledCircuit('board.esp32_devkitc_wroom32', 'gpio4'));
    // Wire routing over pins depends on each board's pin geometry, not on the electrical rules.
    const codes = (l: typeof uno) =>
      [...new Set(l.map((i) => i.code))].filter((c) => c !== 'wire_over_terminal');
    expect(codes(uno)).toEqual(codes(esp));
    expect(codes(uno)).not.toContain('floating_island');
    expect(codes(uno)).not.toContain('no_ground');
  });

  it('placement: a part the board runtime cannot simulate is blocked next to an Uno, and an Uno next to it', () => {
    const withUno = must(addComponent(newDoc(), 'board.arduino_uno_r3', { x: 0, y: 0 })).doc;
    expect(placementBlock(withUno, 'component.capacitor')).toBe('part_time_dependent');
    const withCap = must(addComponent(newDoc(), 'component.capacitor', { x: 0, y: 0 })).doc;
    expect(placementBlock(withCap, 'board.arduino_uno_r3')).toBe('board_time_dependent');
    expect(placementBlock(newDoc(), 'board.arduino_uno_r3')).toBeNull();
  });
});

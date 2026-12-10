/** PLAN-UNO Phase 7 S2a: the project document -> UnoCircuit mapping (pure). */
import { describe, expect, it } from 'vitest';
import { validateProject } from '@tbi-lab/domain';
import { isUnoCircuitError, toUnoCircuit } from '../src/uno/toUnoCircuit.js';
import { UnoDoc, ledOnD13 } from './uno-circuit-doc.js';

function ok(doc: Parameters<typeof toUnoCircuit>[0]) {
  const c = toUnoCircuit(doc);
  if (isUnoCircuitError(c)) throw new Error(c.error);
  return c;
}

describe('toUnoCircuit', () => {
  it('LED + 220 ohm on D13 to GND: the board is gone, D13 sits on the resistor, GND stays a ground net', () => {
    const { d, uno, r, led } = ledOnD13();
    expect(validateProject(d.doc)).toEqual([]);
    const c = ok(d.doc);
    expect(c.board).toBe('board.arduino_uno_r3');
    expect(c.pins).toEqual([{ gpio: 13, component: r, terminal: 'a' }]);
    expect(c.snapshot.components.map((x) => x.id).sort()).toEqual(
      [led, r, 'GND1', 'GND_UNO', 'PSU1'].sort(),
    );
    expect(c.snapshot.connections.some((k) => k.component === uno)).toBe(false);
    // The LED cathode net is the ground reference (the Uno's gnd made it so).
    const cathode = c.snapshot.connections.find(
      (k) => k.component === led && k.terminal === 'cathode',
    )!;
    expect(c.snapshot.nets.find((n) => n.id === cathode.net)!.role).toBe('ground');
    // Every net left has a terminal; the D13 net still joins the resistor to nothing else but the pin.
    for (const n of c.snapshot.nets)
      expect(c.snapshot.connections.some((k) => k.net === n.id)).toBe(true);
  });

  it('a button on D2 to GND maps D2 (pin 2) to the button terminal', () => {
    const d = new UnoDoc();
    const uno = d.add('board.arduino_uno_r3');
    const sw = d.add('component.push_button');
    d.wire(`${uno}.d2`, `${sw}.a`).wire(`${sw}.b`, `${uno}.gnd`);
    expect(ok(d.doc).pins).toEqual([{ gpio: 2, component: sw, terminal: 'a' }]);
  });

  it('analog pins use Arduino numbers (A0 = 14); pins come out in pin order; unwired pins are omitted', () => {
    const d = new UnoDoc();
    const uno = d.add('board.arduino_uno_r3');
    const r1 = d.add('component.resistor');
    const r2 = d.add('component.resistor');
    d.wire(`${uno}.a0`, `${r1}.a`).wire(`${uno}.d7`, `${r2}.a`);
    const pins = ok(d.doc).pins;
    expect(pins).toEqual([
      { gpio: 7, component: r2, terminal: 'a' },
      { gpio: 14, component: r1, terminal: 'a' },
    ]);
    // D13 and everything else are not wired: not attached.
    expect(pins.some((p) => p.gpio === 13)).toBe(false);
  });

  it('a board with nothing wired gives an empty circuit', () => {
    const d = new UnoDoc();
    d.add('board.arduino_uno_r3');
    const c = ok(d.doc);
    expect(c.pins).toEqual([]);
    // Only the starter project's own PSU and ground remain.
    expect(c.snapshot.components.map((x) => x.id)).toEqual(['PSU1', 'GND1']); // no GND wired: no stand-in
    expect(c.snapshot.connections.every((k) => !k.component.startsWith('U'))).toBe(true);
  });

  it('does not modify the document and is deterministic', () => {
    const { d } = ledOnD13();
    const before = JSON.stringify(d.doc);
    const a = ok(d.doc);
    expect(JSON.stringify(d.doc)).toBe(before);
    expect(ok(d.doc)).toEqual(a);
  });

  it('no board -> no_board', () => {
    const d = new UnoDoc();
    d.add('component.resistor');
    expect(toUnoCircuit(d.doc)).toEqual({ error: 'no_board' });
  });

  it('two boards -> multiple_boards', () => {
    const d = new UnoDoc();
    d.add('board.arduino_uno_r3');
    d.add('board.arduino_uno_r3');
    expect(toUnoCircuit(d.doc)).toEqual({ error: 'multiple_boards' });
  });

  it('an ESP32 in the document -> esp32_present (also next to an Uno)', () => {
    const d = new UnoDoc();
    d.add('board.esp32_devkitc_wroom32');
    expect(toUnoCircuit(d.doc)).toEqual({ error: 'esp32_present' });
    d.add('board.arduino_uno_r3');
    expect(toUnoCircuit(d.doc)).toEqual({ error: 'esp32_present' });
  });
});

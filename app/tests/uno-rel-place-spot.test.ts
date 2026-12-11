/**
 * UNO-REL: "place at centre" must never connect the new part by itself. The spot search looked only
 * at body overlap, so a part could land with a lead exactly on a neighbour's lead, which the domain
 * turns into a contact (contacts.ts). In the Uno lesson circuit (Uno, resistor, LED, push button
 * placed from the palette) the button's lead landed on the LED cathode for some view centres: D2
 * was tied to GND and the sketch never saw a release (about 1 browser run in 10, as the view
 * centre moves between placements).
 */
import { describe, expect, it } from 'vitest';
import {
  GRID,
  addComponent,
  contacts,
  createProject,
  type ComponentTypeId,
  type ProjectDocument,
} from '@tbi-lab/domain';
import { placeSpot } from '../src/geometry/placeSpot.js';

const PARTS: ComponentTypeId[] = [
  'board.arduino_uno_r3',
  'component.resistor',
  'component.led',
  'component.push_button',
];

/** The first part at `first`, every later one at `later` (the view moved in between). */
function placeAll(first: { x: number; y: number }, later: { x: number; y: number }) {
  let doc: ProjectDocument = createProject({
    projectId: 'prj_unorel',
    deviceId: 'd',
    name: 'UNO-REL',
    appVersion: '0',
  });
  PARTS.forEach((type, i) => {
    const r = addComponent(doc, type, placeSpot(doc, type, i === 0 ? first : later));
    if (!r.ok) throw new Error(r.error);
    doc = r.doc;
  });
  return doc;
}

describe('place at centre (UNO-REL)', () => {
  it('never makes a contact, wherever the view centre is between placements', () => {
    const touching: string[] = [];
    for (let dx = -12; dx <= 12; dx++)
      for (let dy = -8; dy <= 8; dy++) {
        const doc = placeAll({ x: 400, y: 300 }, { x: 400 + dx * GRID, y: 300 + dy * GRID });
        if (contacts(doc).length || doc.connections.length) touching.push(`${dx},${dy}`);
      }
    expect(touching).toEqual([]);
  });

  it('still uses the centre itself when it is free', () => {
    const doc = createProject({ projectId: 'prj_x', deviceId: 'd', name: 'x', appVersion: '0' });
    expect(placeSpot(doc, 'component.led', { x: 200, y: 100 })).toEqual({ x: 200, y: 100 });
  });
});

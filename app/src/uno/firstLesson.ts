/**
 * The dev-only first lesson (EX-01 stand-in, UNO-BOARD-PICKER-SPEC section 6): an Uno, a 220 ohm
 * resistor and an LED on D13, built through the normal domain operations (the same circuit the dev
 * bench blinks). Reached only through `unoLessonLoader()` in flag.ts, so no production bundle has it.
 * No program image here: the hex comes from the dev bench source (devHex.ts) until S5 ships EX-01.
 */
import {
  addComponent,
  addWire,
  createProject,
  setParam,
  type ComponentTypeId,
  type ProjectDocument,
} from '@tbi-lab/domain';

export const FIRST_LESSON_ID = 'uno-blink';

const UNO = 'board.arduino_uno_r3' as ComponentTypeId;

export function firstLessonDocument(): ProjectDocument {
  let doc = createProject({
    projectId: 'prj_lesson',
    deviceId: 'lesson',
    name: 'x',
    appVersion: '0',
  });
  const add = (type: ComponentTypeId, x: number, y: number): string => {
    const r = addComponent(doc, type, { x, y });
    if (!r.ok) throw new Error(`${type}: ${r.error}`);
    doc = r.doc;
    return r.id;
  };
  const uno = add(UNO, 400, 300);
  const res = add('component.resistor' as ComponentTypeId, 760, 200);
  const led = add('component.led' as ComponentTypeId, 760, 340);
  const ohms = setParam(doc, res, 'resistance', { value: 220, unit: 'ohm' });
  if (!ohms.ok) throw new Error(ohms.error);
  doc = ohms.doc;
  const wire = (a: [string, string], b: [string, string]) => {
    const r = addWire(
      doc,
      { kind: 'terminal', component: a[0], terminal: a[1] },
      { kind: 'terminal', component: b[0], terminal: b[1] },
    );
    if (!r.ok) throw new Error(r.error);
    doc = r.doc;
  };
  wire([uno, 'd13'], [res, 'a']);
  wire([res, 'b'], [led, 'anode']);
  wire([led, 'cathode'], [uno, 'gnd']);
  return doc;
}

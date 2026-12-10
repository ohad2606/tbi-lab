/** Test helper (S2a): build project documents with the Uno board through the domain operations. */
import {
  addComponent,
  addWire,
  createProject,
  setParam,
  type ComponentTypeId,
  type ParamValue,
  type ProjectDocument,
} from '@tbi-lab/domain';

export class UnoDoc {
  doc: ProjectDocument = createProject({
    projectId: 'prj_unodoc01',
    deviceId: 'd',
    name: 'Uno',
    appVersion: '0',
  });
  private x = 0;
  add(type: ComponentTypeId, params: Record<string, ParamValue> = {}): string {
    const r = addComponent(this.doc, type, { x: (this.x += 200), y: 400 });
    if (!r.ok) throw new Error(`${type}: ${r.error}`);
    this.doc = r.doc;
    for (const [k, v] of Object.entries(params)) {
      const s = setParam(this.doc, r.id, k, v);
      if (!s.ok) throw new Error(`${r.id}.${k}: ${s.error}`);
      this.doc = s.doc;
    }
    return r.id;
  }
  wire(a: string, b: string): this {
    const [ac, at] = a.split('.') as [string, string];
    const [bc, bt] = b.split('.') as [string, string];
    const r = addWire(
      this.doc,
      { kind: 'terminal', component: ac, terminal: at },
      { kind: 'terminal', component: bc, terminal: bt },
    );
    if (!r.ok) throw new Error(`${a}->${b}: ${r.error}`);
    this.doc = r.doc;
    return this;
  }
}
export const ohm = (value: number): ParamValue => ({ value, unit: 'ohm' });

/** An Uno with D13 -> 220 ohm -> LED -> board GND. */
export function ledOnD13(d = new UnoDoc()) {
  const uno = d.add('board.arduino_uno_r3');
  const r = d.add('component.resistor', { resistance: ohm(220) });
  const led = d.add('component.led');
  d.wire(`${uno}.d13`, `${r}.a`)
    .wire(`${r}.b`, `${led}.anode`)
    .wire(`${led}.cathode`, `${uno}.gnd`);
  return { d, uno, r, led };
}

/** Board picker Flow C (UNO-BOARD-PICKER-SPEC §4, DEC-66): the change planner and the one undo step. */
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import {
  addComponent,
  addWire,
  createProject,
  type ComponentTypeId,
  type ProjectDocument,
} from '@tbi-lab/domain';
import { ProjectStore } from '../src/persistence/store.js';
import { AppStore, type Preferences } from '../src/state/app.js';
import {
  applyBoardChange,
  boardOf,
  placementBlockWithBoard,
  planBoardChange,
} from '../src/state/boardChange.js';

const ESP = 'board.esp32_devkitc_wroom32' as ComponentTypeId;
const UNO = 'board.arduino_uno_r3' as ComponentTypeId;
const LED = 'component.led' as ComponentTypeId;
const RES = 'component.resistor' as ComponentTypeId;

function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}

/** ESP32 at (400,300), an LED and a resistor; LED anode <- GPIO13, LED cathode -> board GND, R1 free. */
function project(): { doc: ProjectDocument; board: string; led: string; res: string } {
  let doc = createProject({
    projectId: 'p1',
    deviceId: 'd',
    name: 'n',
    appVersion: '0',
  });
  const b = ok(addComponent(doc, ESP, { x: 400, y: 300 }));
  const l = ok(addComponent(b.doc, LED, { x: 100, y: 100 }));
  const r = ok(addComponent(l.doc, RES, { x: 100, y: 400 }));
  doc = r.doc;
  const w = (a: [string, string], c: [string, string]) =>
    ok(
      addWire(
        doc,
        { kind: 'terminal', component: a[0], terminal: a[1] },
        { kind: 'terminal', component: c[0], terminal: c[1] },
      ),
    ).doc;
  doc = w([b.id, 'gpio13'], [l.id, 'anode']);
  doc = w([l.id, 'cathode'], [b.id, 'gnd']);
  doc = w([r.id, 'a'], [l.id, 'anode']); // not on the board
  return { doc, board: b.id, led: l.id, res: r.id };
}

describe('planBoardChange', () => {
  it('ESP32 to Uno keeps GND by role and removes the GPIO13 wire (never D13)', () => {
    const { doc, board, led } = project();
    const plan = planBoardChange(doc, board, UNO);
    expect(plan.kept).toEqual([expect.objectContaining({ oldPin: 'gnd', newPin: 'gnd' })]);
    expect(plan.removed).toEqual([
      expect.objectContaining({ oldPin: 'gpio13', other: { component: led, terminal: 'anode' } }),
    ]);
    const r = ok(applyBoardChange(doc, plan));
    expect(r.removedCount).toBe(1);
    expect(boardOf(r.doc)?.type).toBe(UNO);
    expect(r.doc.components.filter((c) => c.type === ESP)).toHaveLength(0);
    const uno = boardOf(r.doc)!;
    const onUno = r.doc.layout.wires.filter((x) =>
      [x.from, x.to].some((e) => e.kind === 'terminal' && e.component === uno.id),
    );
    expect(onUno).toHaveLength(1);
    expect(JSON.stringify(onUno[0])).toContain('"terminal":"gnd"');
    expect(JSON.stringify(r.doc.layout.wires)).not.toContain('"d13"');
    // Same position; the new board starts with its starter program, the old program is gone.
    expect(r.doc.layout.components[uno.id]).toMatchObject({ x: 400, y: 300 });
    expect(Object.keys(r.doc.programs)).toEqual([uno.id]);
    expect(r.doc.programs[uno.id]?.profile).toMatch(/uno/i);
  });

  it('Uno to ESP32: GND stays, D13 is removed', () => {
    const { doc, board } = project();
    const toUno = ok(applyBoardChange(doc, planBoardChange(doc, board, UNO)));
    const uno = boardOf(toUno.doc)!;
    const led = toUno.doc.components.find((c) => c.type === LED)!.id;
    const withD13 = ok(
      addWire(
        toUno.doc,
        { kind: 'terminal', component: uno.id, terminal: 'd13' },
        { kind: 'terminal', component: led, terminal: 'anode' },
      ),
    ).doc;
    const plan = planBoardChange(withD13, uno.id, ESP);
    expect(plan.kept.map((k) => k.newPin)).toEqual(['gnd']);
    expect(plan.removed.map((x) => x.oldPin)).toEqual(['d13']);
    const back = ok(applyBoardChange(withD13, plan));
    expect(boardOf(back.doc)?.type).toBe(ESP);
    expect(back.removedCount).toBe(1);
  });

  it('to no board removes the board, its code and all its wires; other wires stay', () => {
    const { doc, board, res, led } = project();
    const plan = planBoardChange(doc, board, null);
    expect(plan.kept).toEqual([]);
    expect(plan.removed).toHaveLength(2);
    const r = ok(applyBoardChange(doc, plan));
    expect(r.boardId).toBeNull();
    expect(boardOf(r.doc)).toBeNull();
    expect(r.doc.programs).toEqual({});
    expect(r.doc.layout.wires).toHaveLength(1);
    expect(JSON.stringify(r.doc.layout.wires[0])).toContain(res);
    expect(JSON.stringify(r.doc.layout.wires[0])).toContain(led);
  });

  it('wires not on the board are untouched', () => {
    const { doc, board } = project();
    const keep = doc.layout.wires.find((w) => JSON.stringify(w).includes('"a"'))!;
    const r = ok(applyBoardChange(doc, planBoardChange(doc, board, UNO)));
    expect(r.doc.layout.wires.find((w) => w.id === keep.id)).toEqual(keep);
  });

  it('several ground pins map onto the new board grounds in order, extra ones onto the last', () => {
    const { doc, board, led, res } = project();
    // A second ground wire from the same pin: both stay, both on the one Uno GND.
    const two = ok(
      addWire(
        doc,
        { kind: 'terminal', component: res, terminal: 'b' },
        { kind: 'terminal', component: board, terminal: 'gnd' },
      ),
    ).doc;
    const plan = planBoardChange(two, board, UNO);
    expect(plan.kept).toHaveLength(2);
    expect(plan.kept.every((k) => k.newPin === 'gnd')).toBe(true);
    expect(ok(applyBoardChange(two, plan)).removedCount).toBe(1);
    void led;
  });

  it('a wire with both ends on the board, one mapping (GND) and one not, is removed whole and counted once', () => {
    const { doc, board } = project();
    const both = ok(
      addWire(
        doc,
        { kind: 'terminal', component: board, terminal: 'gnd' },
        { kind: 'terminal', component: board, terminal: 'gpio13' },
      ),
    ).doc;
    const plan = planBoardChange(both, board, UNO);
    const wire = both.layout.wires[both.layout.wires.length - 1]!;
    expect(plan.removed.map((r) => r.wireId)).toContain(wire.id);
    expect(plan.removed.filter((r) => r.wireId === wire.id)).toHaveLength(1);
    expect(plan.kept.some((k) => k.wireId === wire.id)).toBe(false);
    // The ordinary GND wire (LED cathode) still stays.
    expect(plan.kept).toHaveLength(1);
    const r = ok(applyBoardChange(both, plan));
    expect(r.removedCount).toBe(2);
    expect(r.doc.layout.wires.some((x) => x.id === wire.id)).toBe(false);
  });

  it('a project with parts that cannot run on the target board reports the existing reason', () => {
    const { doc } = project();
    const cap = ok(addComponent(doc, 'component.capacitor' as ComponentTypeId, { x: 0, y: 0 })).doc;
    expect(
      placementBlockWithBoard({ components: cap.components.filter((c) => c.type !== ESP) }, ESP),
    ).toBe('board_time_dependent');
  });
});

describe('one board per project', () => {
  it('blocks a second board with one_board, other parts as before', () => {
    const { doc } = project();
    expect(placementBlockWithBoard(doc, UNO)).toBe('one_board');
    expect(placementBlockWithBoard(doc, ESP)).toBe('one_board');
    expect(placementBlockWithBoard(doc, LED)).toBeNull();
  });
});

describe('AppStore.changeBoard', () => {
  const prefs = (): Preferences => {
    const d: Record<string, string> = {};
    return { get: (k) => d[k] ?? null, set: (k, v) => void (d[k] = v) };
  };
  async function open() {
    let n = 0;
    const app = new AppStore({
      storage: await ProjectStore.open(new IDBFactory()),
      prefs: prefs(),
      languages: ['en-US'],
      newId: () => `id${++n}`,
      autosaveDebounceMs: 1,
    });
    await app.init();
    await app.newProject('t', 'esp32');
    return app;
  }

  it('is one undo step: board, wires and code all come back; announces once', async () => {
    const app = await open();
    const before = app.state.doc!;
    const board = boardOf(before)!;
    const led = ok(addComponent(before, LED, { x: 100, y: 100 }));
    const wired = ok(
      addWire(
        led.doc,
        { kind: 'terminal', component: board.id, terminal: 'gpio13' },
        { kind: 'terminal', component: led.id, terminal: 'anode' },
      ),
    );
    app.apply(wired);
    const undoDepth = app.state.history.undo;
    const snapshot =
      JSON.stringify(app.state.doc!.layout) + JSON.stringify(app.state.doc!.programs);
    const changed = app.changeBoard('uno');
    expect(changed).toBe(true);
    expect(app.state.history.undo).toBe(undoDepth + 1);
    expect(boardOf(app.state.doc!)?.type).toBe(UNO);
    expect(app.state.notice).toMatchObject({ key: 'board.change.done.one', tone: 'info' });
    expect(app.state.selection.components).toEqual([boardOf(app.state.doc!)!.id]);
    expect(app.undo()).toBe(true);
    expect(boardOf(app.state.doc!)?.type).toBe(ESP);
    expect(JSON.stringify(app.state.doc!.layout) + JSON.stringify(app.state.doc!.programs)).toBe(
      snapshot,
    );
  });

  it('refuses while a run is active and says why', async () => {
    const app = await open();
    (app as unknown as { stateValue: { sim: { status: string } } }).stateValue.sim = {
      status: 'running',
    };
    expect(app.runBlocksBoardChange()).toBe(true);
    expect(app.changeBoard('none')).toBe(false);
    expect(boardOf(app.state.doc!)?.type).toBe(ESP);
  });
});

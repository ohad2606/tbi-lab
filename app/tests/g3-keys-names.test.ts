/** BETA-G3: what Enter does is documented, part state is exposed, a held button has holders. */
import { addComponent, createProject, emptySelection, setParam } from '@tbi-lab/domain';
import type { ComponentTypeId, ProjectDocument } from '@tbi-lab/domain';
import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/messages.en.js';
import { he } from '../src/i18n/messages.he.js';
import { createHolds } from '../src/ui/holds.js';
import { partSelectionState, toggledStateKey } from '../src/ui/partState.js';
import { SHORTCUTS } from '../src/ui/shortcuts.js';

describe('Enter on a part is in the shortcuts registry', () => {
  it('lists plain Enter in the Circuit view, separate from Shift + Enter', () => {
    expect(SHORTCUTS.find((s) => s.id === 'partEnter')).toEqual({
      id: 'partEnter',
      scope: 'circuit',
      keys: ['Enter'],
      file: 'Canvas.tsx',
    });
  });
});

describe('how a part exposes its selection', () => {
  const sel = (components: string[], wires: string[] = []) => ({
    ...emptySelection(),
    components,
    wires,
  });

  it('marks the only selected item as current, without changing its name', () => {
    expect(partSelectionState(sel(['R1']), 'R1', false)).toEqual({ current: true, nameKey: null });
    expect(partSelectionState(sel(['R1']), 'R2', false)).toEqual({ current: false, nameKey: null });
    expect(partSelectionState(sel([]), 'R1', false)).toEqual({ current: false, nameKey: null });
  });

  it('names the part "selected" among several selected items, and never also current', () => {
    for (const s of [sel(['R1', 'R2']), sel(['R1'], ['W1'])]) {
      expect(partSelectionState(s, 'R1', false)).toEqual({
        current: false,
        nameKey: 'multi.part.selected',
      });
      expect(partSelectionState(s, 'D1', false).nameKey).toBeNull();
    }
  });

  it('while selecting several, says selected or not selected in the name only', () => {
    expect(partSelectionState(sel(['R1']), 'R1', true)).toEqual({
      current: false,
      nameKey: 'multi.part.selected',
    });
    expect(partSelectionState(sel(['R1']), 'R2', true)).toEqual({
      current: false,
      nameKey: 'multi.part.notSelected',
    });
  });
});

describe('the announced state of a toggled part', () => {
  const place = (type: ComponentTypeId) => {
    const base: ProjectDocument = createProject({
      projectId: 'prj_keys',
      deviceId: 'device-test',
      name: 'keys',
      appVersion: '0.1.0',
      clock: { now: () => new Date('2026-11-29T00:00:00.000Z') },
    });
    const r = addComponent(base, type, { x: 0, y: 0 });
    if (!r.ok) throw new Error('place');
    return r;
  };

  for (const [type, key, off, on] of [
    ['component.toggle_switch', 'closed', 'switch.state.open', 'switch.state.closed'],
    ['sensor.pir_hc_sr501', 'motion', 'switch.state.noMotion', 'switch.state.motion'],
  ] as const)
    it(`${type}: follows the document, with HE and EN text`, () => {
      const r = place(type);
      expect(toggledStateKey(r.doc, r.id)).toBe(off);
      const flipped = setParam(r.doc, r.id, key, true);
      if (!flipped.ok) throw new Error('set');
      expect(toggledStateKey(flipped.doc, r.id)).toBe(on);
      for (const m of [en, he]) {
        expect(m[off]).toBeTruthy();
        expect(m[on]).toBeTruthy();
        expect(m['canvas.partToggled']).toContain('{id}');
        expect(m['canvas.partToggled']).toContain('{state}');
      }
    });

  it('says nothing for a push button or a plain part', () => {
    for (const type of ['component.push_button', 'component.resistor'] as const) {
      const r = place(type);
      expect(toggledStateKey(r.doc, r.id)).toBeNull();
    }
  });
});

describe('a momentary button held by a pointer and keys', () => {
  const make = () => {
    const log: string[] = [];
    return { log, holds: createHolds((id, on) => log.push(`${id}:${on ? 'down' : 'up'}`)) };
  };

  it('is pressed once and released only when every holder has let go', () => {
    const { log, holds } = make();
    holds.hold('pointer', 'SW1');
    holds.hold('key:Enter', 'SW1');
    holds.hold('key: ', 'SW1');
    holds.release('key:Enter');
    holds.release('pointer');
    expect(log).toEqual(['SW1:down']);
    holds.release('key: ');
    expect(log).toEqual(['SW1:down', 'SW1:up']);
  });

  it('ignores a repeat and a release by something that holds nothing', () => {
    const { log, holds } = make();
    holds.release('key:Enter');
    holds.hold('key:Enter', 'SW1');
    holds.hold('key:Enter', 'SW1');
    holds.release('pointer');
    holds.release('key:Enter');
    expect(log).toEqual(['SW1:down', 'SW1:up']);
  });

  it('keeps two different buttons apart', () => {
    const { log, holds } = make();
    holds.hold('pointer', 'SW1');
    holds.hold('key:Enter', 'SW2');
    holds.release('pointer');
    expect(log).toEqual(['SW1:down', 'SW2:down', 'SW1:up']);
  });

  it('releaseAll (blur, pointer cancel) releases at once and leaves nothing pressed', () => {
    const { log, holds } = make();
    holds.hold('pointer', 'SW1');
    holds.hold('key:Enter', 'SW1');
    holds.releaseAll();
    holds.release('key:Enter');
    expect(log).toEqual(['SW1:down', 'SW1:up']);
  });

  it('clear (the simulation stopped) forgets the holders without pressing anything', () => {
    const { log, holds } = make();
    holds.hold('key:Enter', 'SW1');
    holds.clear();
    holds.release('key:Enter');
    holds.hold('pointer', 'SW1');
    expect(log).toEqual(['SW1:down', 'SW1:down']);
  });
});

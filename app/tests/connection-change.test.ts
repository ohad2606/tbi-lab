/** BETA-G3: the one message for an edit's connection change (A11Y-028, WCAG 4.1.3). */
import { describe, expect, it } from 'vitest';
import {
  addWire,
  deleteSelection,
  emptySelection,
  moveSelection,
  reconnectWire,
  wireRoute,
  type EditResult,
  type ProjectDocument,
} from '@tbi-lab/domain';
import { newDoc } from '../../packages/domain/tests/helpers.js';
import { place, wire } from '../../packages/domain/tests/circuits.js';
import { EXAMPLES_WITH_DOCUMENTS } from '../src/examples/documents.js';
import { getLocale, translate } from '../src/i18n/i18n.js';
import { connectionChange, connectionMessage } from '../src/ui/connectionChange.js';

const ok = (r: EditResult): ProjectDocument => {
  if (!r.ok) throw new Error(r.error);
  return r.doc;
};
const say = (a: ProjectDocument, b: ProjectDocument, code = 'en', moved?: string) => {
  const locale = getLocale(code);
  return connectionMessage(a, b, locale, (k, p) => translate(locale, k, p), moved)?.replace(
    /[⁦-⁩‎‏]/g,
    '',
  );
};
const pin = (component: string, terminal: string) =>
  ({ kind: 'terminal', component, terminal }) as const;

/** PSU1 -> R1 -> R2, and an unconnected R3. */
function circuit() {
  let doc = newDoc();
  const ids: string[] = [];
  for (let n = 0; n < 3; n++) {
    const r = place(doc, 'component.resistor', 400 + 300 * n, 400);
    doc = r.doc;
    ids.push(r.id);
  }
  const [r1, r2, r3] = ids as [string, string, string];
  doc = wire(doc, ['PSU1', 'positive'], [r1, 'a']);
  const first = doc;
  doc = wire(doc, [r1, 'b'], [r2, 'a']);
  return { first, doc, r1, r2, r3 };
}

/** A third wire from a point on the PSU1-R1 wire to R3: the wire is split at a new junction. */
function tee() {
  const c = circuit();
  const w = c.doc.layout.wires[0]!;
  const route = wireRoute(c.doc, w)!;
  const [a, b] = [route[0]!, route[1]!];
  const at = { x: Math.round((a.x + b.x) / 20) * 10, y: Math.round((a.y + b.y) / 20) * 10 };
  const joined = ok(addWire(c.doc, pin(c.r3, 'a'), { kind: 'wire', wire: w.id, at }));
  return { ...c, joined, junction: joined.layout.junctions[0]!.id };
}

describe('connectionMessage', () => {
  it('names both ends of a wire that was made or removed', () => {
    const { first, doc, r1, r2 } = circuit();
    const made = say(first, doc)!;
    expect(made).toMatch(new RegExp(`^Connected ${r1} .+ to ${r2} .+$`));
    expect(say(doc, first)).toBe(made.replace('Connected', 'Removed wire:'));
  });

  it('says it in Hebrew too', () => {
    const { first, doc, r1 } = circuit();
    expect(say(first, doc, 'he')).toMatch(new RegExp(`^חובר ${r1} .+ אל `));
    expect(say(doc, first, 'he')).toContain(r1);
  });

  it('is silent when no wire is made, lost or moved', () => {
    const { doc, r1, r3 } = circuit();
    const moved = ok(
      moveSelection(doc, { ...emptySelection(), components: [r1] }, { x: 20, y: 0 }),
    );
    expect(say(doc, moved)).toBeUndefined();
    const gone = ok(deleteSelection(doc, { ...emptySelection(), components: [r3] }));
    expect(connectionChange(doc, gone)).toBeNull();
    expect(connectionChange(doc, doc)).toBeNull();
  });

  it('gives one summary when a part goes with its wires, and when it returns', () => {
    const { doc, r1 } = circuit();
    const gone = ok(deleteSelection(doc, { ...emptySelection(), components: [r1] }));
    expect(say(doc, gone)).toBe(`${r1} removed. Connections removed: 2`);
    expect(say(gone, doc)).toBe(`${r1} added. Connections added: 2`);
  });

  it('names the one wire that goes with a part', () => {
    const { doc, r2 } = circuit();
    const gone = ok(deleteSelection(doc, { ...emptySelection(), components: [r2] }));
    expect(say(doc, gone)).toMatch(new RegExp(`^${r2} removed\\. Removed wire: R1 .+ to ${r2} `));
  });

  it('counts several parts', () => {
    const { doc, r1, r2 } = circuit();
    const gone = ok(deleteSelection(doc, { ...emptySelection(), components: [r1, r2] }));
    expect(say(doc, gone)).toBe('Parts removed: 2. Connections removed: 2');
  });

  it('a wire made onto another wire is one connection, to the new junction', () => {
    const { doc, joined, junction, r3 } = tee();
    expect(say(doc, joined)).toMatch(new RegExp(`^Connected ${r3} .+ to junction ${junction}$`));
    // Undo: the junction goes and the split wire is whole again.
    expect(say(joined, doc)).toMatch(
      new RegExp(`^Removed wire: ${r3} .+ to junction ${junction}$`),
    );
  });

  it('removing one wire of a three-wire junction is one removal', () => {
    const { joined } = tee();
    for (const w of joined.layout.wires.filter((x) =>
      [x.from, x.to].some((e) => e.kind === 'junction'),
    )) {
      const after = ok(deleteSelection(joined, { ...emptySelection(), wires: [w.id] }));
      expect(say(joined, after)).toMatch(/^Removed wire: [^.]+ to [^.]+$/);
      expect(say(after, joined)).toMatch(/^Connected [^.]+ to [^.]+$/);
    }
  });

  it('a deleted junction is named once with its wires', () => {
    const { joined, junction } = tee();
    const after = ok(deleteSelection(joined, { ...emptySelection(), junctions: [junction] }));
    expect(say(joined, after)).toBe(
      `Junction ${junction} and its wires removed. Connections removed: 3`,
    );
  });

  it('a reconnected wire is said with its number and new ends', () => {
    const { doc, r3 } = circuit();
    const w = doc.layout.wires[1]!;
    const after = ok(reconnectWire(doc, w.id, 'to', pin(r3, 'a')));
    expect(say(doc, after)).toMatch(new RegExp(`^Wire 2 reconnected: R1 .+ to ${r3} `));
  });
});

describe('a re-pick that also dissolves a junction', () => {
  it('names no wire when the documents cannot tell which one was moved, both ways', () => {
    const doc = EXAMPLES_WITH_DOCUMENTS.find((e) => e.id === 'rgb-mixer')!.document;
    const after = ok(reconnectWire(doc, 'W11', 'to', pin('SW3', 'a')));
    expect(after.layout.junctions.length).toBeLessThan(doc.layout.junctions.length);
    for (const [a, b] of [
      [doc, after],
      [after, doc],
    ] as const) {
      expect(say(a, b)).toBe('Connections changed');
      expect(say(a, b, 'he')).toBe('החיבורים השתנו');
    }
  });
});

describe('a keyboard re-pick that says which wire it moved', () => {
  const rgb = () => EXAMPLES_WITH_DOCUMENTS.find((e) => e.id === 'rgb-mixer')!.document;
  const dissolved = () => ({
    doc: rgb(),
    after: ok(reconnectWire(rgb(), 'W11', 'to', pin('SW3', 'a'))),
  });

  it('names that wire when a junction was dissolved, in both languages', () => {
    const { doc, after } = dissolved();
    const n = after.layout.wires.findIndex((w) => w.id === 'W11') + 1;
    const gone = doc.layout.junctions.filter(
      (j) => !after.layout.junctions.some((x) => x.id === j.id),
    );
    expect(gone.length).toBeGreaterThan(0);
    const en = say(doc, after, 'en', 'W11')!;
    const he = say(doc, after, 'he', 'W11')!;
    expect(en).toMatch(new RegExp(`^Wire ${n} reconnected: .+ to SW3 [^.]+\\. Junction `));
    expect(he).toMatch(new RegExp(`^חוט ${n} חובר מחדש: .+ אל SW3 `));
    expect(en.endsWith(gone.map((j) => `. Junction ${j.id} removed`).join(''))).toBe(true);
    expect(he.endsWith(gone.map((j) => `. צומת ${j.id} הוסר`).join(''))).toBe(true);
  });

  it('names that wire when the new end made a junction on another wire', () => {
    const { doc, r1, r3 } = circuit();
    const [w1, w2] = doc.layout.wires;
    const withThird = ok(addWire(doc, pin(r3, 'a'), pin(r3, 'b')));
    const w3 = withThird.layout.wires[2]!;
    const route = wireRoute(withThird, w1!)!;
    const [a, b] = [route[0]!, route[1]!];
    const at = { x: Math.round((a.x + b.x) / 20) * 10, y: Math.round((a.y + b.y) / 20) * 10 };
    const after = ok(reconnectWire(withThird, w3.id, 'to', { kind: 'wire', wire: w1!.id, at }));
    const junction = after.layout.junctions[0]!.id;
    expect(w2!.id).not.toBe(w3.id);
    expect(r1).toBe('R1');
    expect(say(withThird, after)).toBe('Connections changed');
    const n = after.layout.wires.findIndex((w) => w.id === w3.id) + 1;
    expect(say(withThird, after, 'en', w3.id)).toMatch(
      new RegExp(`^Wire ${n} reconnected: ${r3} .+ to junction ${junction}$`),
    );
  });

  it('stays generic when the named wire does not describe the change', () => {
    const { doc, after } = dissolved();
    const gone = doc.layout.wires.find((w) => !after.layout.wires.some((x) => x.id === w.id))!;
    const same = after.layout.wires.find((w) => {
      const was = doc.layout.wires.find((x) => x.id === w.id);
      return JSON.stringify([was?.from, was?.to]) === JSON.stringify([w.from, w.to]);
    })!;
    // Removed (merged into another), unchanged, unknown.
    for (const id of [gone.id, same.id, 'W999'])
      expect(say(doc, after, 'en', id), id).toBe('Connections changed');
    // Both ends differ: the wire absorbed another one, or was changed some other way.
    const both = structuredClone(after);
    const w = both.layout.wires.find((x) => x.id === 'W11')!;
    w.from = pin('SW3', 'b');
    expect(say(doc, both, 'en', 'W11')).toBe('Connections changed');
  });
});

describe('deleting any wire of a shipped example', () => {
  it('reports that wire by its own ends, and nothing as changed, both ways', () => {
    const wrong: string[] = [];
    let deletes = 0;
    for (const example of EXAMPLES_WITH_DOCUMENTS) {
      const doc = example.document;
      for (const w of doc.layout.wires) {
        const after = ok(deleteSelection(doc, { ...emptySelection(), wires: [w.id] }));
        deletes++;
        const gone = connectionChange(doc, after);
        const back = connectionChange(after, doc);
        const own = (list: { id: string; from: unknown; to: unknown }[] | undefined) =>
          JSON.stringify(list?.find((x) => x.id === w.id));
        const expected = JSON.stringify({ id: w.id, from: w.from, to: w.to });
        if (
          !gone ||
          !back ||
          gone.changed.length ||
          back.changed.length ||
          gone.added.length ||
          back.removed.length ||
          own(gone.removed) !== expected ||
          own(back.added) !== expected
        )
          wrong.push(`${example.id} ${w.id}`);
      }
    }
    expect(deletes).toBeGreaterThan(500);
    expect(wrong).toEqual([]);
  });
});

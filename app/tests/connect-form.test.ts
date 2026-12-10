/** G3 / DEC-49: the connect-two-points form makes the pointer's edit (addWire) and nothing else. */
import { describe, expect, it } from 'vitest';
import { addWire, connectivity, type ProjectDocument } from '@tbi-lab/domain';
import { newDoc } from '../../packages/domain/tests/helpers.js';
import { place } from '../../packages/domain/tests/circuits.js';
import { en } from '../src/i18n/messages.en.js';
import { he } from '../src/i18n/messages.he.js';
import { checkChoice, connectOptions, connectPoints } from '../src/ui/connectForm.js';

const opt = (doc: ProjectDocument, id: string) => connectOptions(doc).find((x) => x.id === id)!;

function twoResistors(): { doc: ProjectDocument; a: string; b: string } {
  const p = place(newDoc(), 'component.resistor', 400, 400);
  const q = place(p.doc, 'component.resistor', 800, 400);
  return { doc: q.doc, a: p.id, b: q.id };
}

describe('connect form', () => {
  it('lists every part with its terminals', () => {
    const { doc, a } = twoResistors();
    const o = connectOptions(doc);
    expect(o.map((x) => x.id)).toContain(a);
    expect(o.find((x) => x.id === a)!.terminals.length).toBe(2);
  });

  it('checks which end is missing', () => {
    expect(checkChoice({}, {})).toBe('missingFirst');
    expect(checkChoice({ component: 'R1' }, {})).toBe('missingFirst');
    expect(checkChoice({ component: 'R1', terminal: 'a' }, { component: 'R2' })).toBe(
      'missingSecond',
    );
    expect(
      checkChoice({ component: 'R1', terminal: 'a' }, { component: 'R2', terminal: 'b' }),
    ).toBe('ok');
  });

  it('makes the same wire (and netlist) as the pointer path', () => {
    const { doc, a, b } = twoResistors();
    const ta = opt(doc, a).terminals[1]!.id;
    const tb = opt(doc, b).terminals[0]!.id;
    const r = connectPoints(doc, { component: a, terminal: ta }, { component: b, terminal: tb });
    expect(r?.ok).toBe(true);
    if (!r?.ok) return;
    expect(r.doc.layout.wires).toHaveLength(1);
    const w = r.doc.layout.wires[0]!;
    expect(w.auto).toEqual({ waypoints: [] });
    const direct = addWire(
      doc,
      { kind: 'terminal', component: a, terminal: ta },
      { kind: 'terminal', component: b, terminal: tb },
      w.vertices,
      { waypoints: [] },
    );
    expect(direct.ok && JSON.stringify(connectivity(direct.doc))).toBe(
      JSON.stringify(connectivity(r.doc)),
    );
  });

  it('refuses the same point twice with the domain code', () => {
    const { doc, a } = twoResistors();
    const t0 = opt(doc, a).terminals[0]!.id;
    const r = connectPoints(doc, { component: a, terminal: t0 }, { component: a, terminal: t0 });
    expect(r).toMatchObject({ ok: false, error: 'same_endpoint' });
  });

  it('returns null for a part that no longer exists', () => {
    const { doc } = twoResistors();
    expect(
      connectPoints(doc, { component: 'GONE', terminal: 'a' }, { component: 'R1', terminal: 'a' }),
    ).toBeNull();
  });

  it('has the same keys in English and Hebrew', () => {
    const keys = (m: object) => Object.keys(m).filter((k) => k.startsWith('connections.connect.'));
    expect(keys(he).sort()).toEqual(keys(en).sort());
    expect(keys(en)).toHaveLength(10);
  });
});

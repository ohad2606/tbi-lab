import { describe, expect, it } from 'vitest';
import { MAX_PART_GROUPS, partsSummary } from '../src/ui/partsSummary.js';
import { en } from '../src/i18n/messages.en.js';
import { he } from '../src/i18n/messages.he.js';

const tt =
  (m: Record<string, string>) =>
  (k: string, p: Record<string, string | number> = {}) =>
    (m[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => String(p[n]));
const name = (x: string) => x.toUpperCase();

describe('partsSummary', () => {
  it('groups by type with counts, in order of first appearance', () => {
    const out = partsSummary(['led', 'res', 'led', 'uno', 'res', 'led'], name, tt(en) as never);
    expect(out).toBe('Parts shown: LED (3 pieces), RES (2 pieces), UNO');
  });
  it('is empty with no parts', () => {
    expect(partsSummary([], name, tt(en) as never)).toBe('');
  });
  it('caps the list and says how many kinds were left out (EN and HE)', () => {
    const types = Array.from({ length: MAX_PART_GROUPS + 3 }, (_, i) => `t${i}`);
    expect(partsSummary(types, name, tt(en) as never)).toMatch(/, and 3 more kinds of parts$/);
    const out = partsSummary(types, name, tt(he) as never);
    expect(out.startsWith('רכיבים בתצוגה: ')).toBe(true);
    expect(out.endsWith('ועוד 3 סוגי רכיבים')).toBe(true);
    expect(out.split(', ')).toHaveLength(MAX_PART_GROUPS + 1);
  });
  it('says the count in words, never with the × sign (HE and EN text-to-speech)', () => {
    const types = ['led', 'led', 'res'];
    expect(partsSummary(types, name, tt(he) as never)).toBe('רכיבים בתצוגה: LED (2 יחידות), RES');
    expect(partsSummary(types, name, tt(en) as never)).not.toContain('×');
  });
});

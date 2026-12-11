/**
 * The text alternative of the 3D drawing lists the parts GROUPED by type with a count ("LED (3 pieces),
 * Resistor (2 pieces), Uno R3"; words, not "×", so text-to-speech reads it the same in HE and EN),
 * in order of first appearance, and at most MAX_PART_GROUPS groups; the rest is one "and N more kinds" item. A screen-reader user hears a short summary, not one entry per part.
 * Part ids (U1, R1) are not in this summary on purpose: each part's name on the Circuit canvas
 * (canvas.componentLabel) and the Inspector's reference field still give them, one part at a time.
 */
import type { MessageKey } from '../i18n/messages.en.js';

export const MAX_PART_GROUPS = 8;

type T = (key: MessageKey, params?: Record<string, string | number>) => string;

export function partsSummary(
  types: readonly string[],
  nameOf: (type: string) => string,
  t: T,
): string {
  if (types.length === 0) return '';
  const counts = new Map<string, number>();
  for (const type of types) counts.set(type, (counts.get(type) ?? 0) + 1);
  const groups = [...counts].map(([type, n]) =>
    n === 1 ? nameOf(type) : t('view3d.partsGroup', { name: nameOf(type), count: n }),
  );
  const shown = groups.slice(0, MAX_PART_GROUPS);
  if (groups.length > MAX_PART_GROUPS)
    shown.push(t('view3d.partsMore', { count: groups.length - MAX_PART_GROUPS }));
  return t('view3d.parts', { list: shown.join(', ') });
}

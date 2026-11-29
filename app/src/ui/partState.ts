/** What assistive technology is told about a part's state (BETA-G3, WCAG 4.1.2 / 4.1.3). */
import { type ProjectDocument, type Selection } from '@tbi-lab/domain';
import type { MessageKey } from '../i18n/i18n.js';
import { controlState } from './controls.js';

/**
 * How a Circuit view part exposes its selection. A part is a button, which has no "selected"
 * state: the only selected item is the current one (`aria-current`, name unchanged, so focusing
 * a part does not read it twice). Among several selected items, and while selecting several, the
 * word is part of the name instead; never both.
 */
export function partSelectionState(
  selection: Selection,
  componentId: string,
  several: boolean,
): { current: boolean; nameKey: MessageKey | null } {
  const selected = selection.components.includes(componentId);
  if (several)
    return {
      current: false,
      nameKey: selected ? 'multi.part.selected' : 'multi.part.notSelected',
    };
  const count = selection.components.length + selection.wires.length + selection.junctions.length;
  return {
    current: selected && count === 1,
    nameKey: selected && count > 1 ? 'multi.part.selected' : null,
  };
}

/** The new state of a toggled switch or motion sensor, as message keys. */
export function toggledStateKey(doc: ProjectDocument, componentId: string): MessageKey | null {
  const state = controlState(doc, [], componentId);
  if (state?.kind !== 'toggle') return null;
  const type = doc.components.find((c) => c.id === componentId)!.type;
  if (type === 'sensor.pir_hc_sr501')
    return state.on ? 'switch.state.motion' : 'switch.state.noMotion';
  return state.on ? 'switch.state.closed' : 'switch.state.open';
}

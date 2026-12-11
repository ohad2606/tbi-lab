/**
 * Flow A of the board picker (UNO-BOARD-PICKER-SPEC §2): the choice made on Home when a project is
 * created. Pure, so it is tested without the UI. DEC-66: first use = no board; afterwards the last
 * choice on this device. A stored value that is unknown, or names a board this build does not
 * offer, falls back to no board.
 */
import type { ComponentTypeId } from '@tbi-lab/domain';
import type { MessageKey } from '../i18n/i18n.js';

export type BoardChoice = 'uno' | 'esp32' | 'none';

/** Preference key (per device, like the onboarding flag). */
export const PREF_BOARD_CHOICE = 'tbi-lab.boardChoice.v1';

export interface BoardOption {
  choice: BoardChoice;
  nameKey: MessageKey;
  descKey: MessageKey;
  /** Hint in the no-sign-in build (spec §5); none = same as descKey. */
  descAnonKey?: MessageKey;
  /** The board component placed on create; none for "circuit only". */
  type: ComponentTypeId | null;
  /** Technical name: isolated LTR inside Hebrew text. */
  ltrName: boolean;
}

const UNO: BoardOption = {
  choice: 'uno',
  nameKey: 'component.board.arduino_uno_r3.name',
  descKey: 'board.picker.uno.desc',
  descAnonKey: 'board.picker.uno.descAnon',
  type: 'board.arduino_uno_r3' as ComponentTypeId,
  ltrName: true,
};
const ESP32: BoardOption = {
  choice: 'esp32',
  nameKey: 'component.board.esp32_devkitc_wroom32.name',
  descKey: 'board.picker.esp32.desc',
  descAnonKey: 'board.picker.esp32.descAnon',
  type: 'board.esp32_devkitc_wroom32' as ComponentTypeId,
  ltrName: true,
};
const NONE: BoardOption = {
  choice: 'none',
  nameKey: 'board.picker.none.name',
  descKey: 'board.picker.none.desc',
  type: null,
  ltrName: false,
};

/** The options in the spec's order; the Uno only where this build has it. */
export function boardOptions(unoAvailable: boolean): readonly BoardOption[] {
  return unoAvailable ? [UNO, ESP32, NONE] : [ESP32, NONE];
}

export function resolveBoardChoice(stored: unknown, unoAvailable: boolean): BoardChoice {
  return boardOptions(unoAvailable).some((o) => o.choice === stored)
    ? (stored as BoardChoice)
    : 'none';
}

/** Where a new board goes: the middle of the opening view (the opening fit frames the project). */
export const BOARD_CENTRE = { x: 400, y: 300 } as const;

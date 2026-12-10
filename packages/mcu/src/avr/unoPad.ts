/**
 * LOCAL 5 V PAD SHIM. TODO(Phase2-B, needs PR #239): replace this file with the engine's
 * `padModelForBoard('board.arduino_uno_r3')` and `classifyPadInput`. They exist only on the branch
 * of PR #239, which is not an ancestor of this one; every number below equals that board
 * definition (which was read from the datasheet PDF), so the swap changes no result.
 *
 * An output pad is a Thevenin source. The chord resistances are the ATmega328P datasheet DC
 * LIMITS at VCC = 5 V (V_OH >= 4.2 V at 20 mA source -> 40 ohm; V_OL <= 0.9 V at 20 mA sink ->
 * 45 ohm; Table 30-1 of DS40002061B per PR #239). They are worst-case, not typical: a real pin
 * is stiffer, so a real LED is slightly brighter. Beyond 20 mA the chord is an extrapolation.
 *
 * Pull-up: Table 30-1 gives R_PU 20-50 kohm and no typical value. The model uses the midpoint,
 * 35 kohm, the same UNVERIFIED choice as PR #239 (Phase 5 decides). Logic levels do not depend on
 * it as long as the outside circuit is far from that range (a button, a wire).
 */
import type { InputLevel, PadDrive } from '../mcuHost.js';

export const UNO_VCC_V = 5;
export const UNO_R_OH_OHM = (UNO_VCC_V - 4.2) / 0.02;
export const UNO_R_OL_OHM = 0.9 / 0.02;

export const UNO_R_PULLUP_OHM = 35_000;
/** Guaranteed input thresholds: V_IL max 0.3 VCC, V_IH min 0.6 VCC. Between them nothing is promised. */
export const UNO_VIL_V = 0.3 * UNO_VCC_V;
export const UNO_VIH_V = 0.6 * UNO_VCC_V;
/** Absolute maximum DC current per I/O pin (datasheet "Absolute Maximum Ratings"). */
export const UNO_PIN_ABS_MAX_A = 0.04;

export function unoInputLevel(voltageV: number): InputLevel {
  if (voltageV >= UNO_VIH_V) return 1;
  if (voltageV <= UNO_VIL_V) return 0;
  return 'undefined';
}

export interface PadThevenin {
  readonly voltageV: number;
  readonly resistanceOhm: number;
}

/**
 * The source a pad presents to the circuit, or `null` for a high-impedance input (input leakage,
 * at most 1 uA in the datasheet, is not modelled). `input-pullup` is a real resistor to VCC.
 */
export function unoPadThevenin(drive: PadDrive): PadThevenin | null {
  switch (drive) {
    case 'output-high':
      return { voltageV: UNO_VCC_V, resistanceOhm: UNO_R_OH_OHM };
    case 'output-low':
      return { voltageV: 0, resistanceOhm: UNO_R_OL_OHM };
    case 'input':
      return null;
    case 'input-pullup':
      return { voltageV: UNO_VCC_V, resistanceOhm: UNO_R_PULLUP_OHM };
  }
}

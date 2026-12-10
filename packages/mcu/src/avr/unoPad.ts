/**
 * LOCAL 5 V PAD SHIM. TODO(Phase2-B): replace `unoPadThevenin` with the board pad-model factory
 * from stream B (the engine's GPIO pin model is 3.3 V only today); nothing else here knows volts.
 *
 * An output pad is a Thevenin source. The chord resistances are the ATmega328P datasheet DC
 * LIMITS at VCC = 5 V (V_OH >= 4.2 V at 20 mA source -> 40 ohm; V_OL <= 0.9 V at 20 mA sink ->
 * 45 ohm), quoted from memory in the spike and NOT yet re-checked against the PDF (Phase 2-B).
 * They are worst-case, not typical: a real pin is stiffer, so a real LED is slightly brighter.
 */
import type { PadDrive } from '../mcuHost.js';

export const UNO_VCC_V = 5;
export const UNO_R_OH_OHM = (UNO_VCC_V - 4.2) / 0.02;
export const UNO_R_OL_OHM = 0.9 / 0.02;

export interface PadThevenin {
  readonly voltageV: number;
  readonly resistanceOhm: number;
}

/**
 * The source a pad presents to the circuit, or `null` for a high-impedance input (input leakage,
 * at most 1 uA in the datasheet, is not modelled). `input-pullup` is refused until Phase 5 models
 * the 20-50 kohm resistor properly.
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
      throw new Error('pad_pullup_unsupported');
  }
}

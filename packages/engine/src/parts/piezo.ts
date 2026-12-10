/**
 * Passive (externally driven) piezo transducer, Same Sky (formerly CUI Devices) CPT-3095C-300
 * (PLAN-UNO Phase 6 S3, lesson EX-05, DEC-60(3)). Unlike the active `component.buzzer` it has no
 * oscillator: it sounds only while the circuit drives it with an alternating voltage, at the
 * driving frequency (`tone()` on an Uno pin).
 *
 * Source: Same Sky CPT-3095C-300 datasheet dated 09/11/2024 (rev. 1.03), retrieved 2026-12-10
 * from https://www.sameskydevices.com/product/resource/cpt-3095c-300.pdf
 * (SHA-256 825325b8…dbd5a445). Page 1, "externally driven"; SPECIFICATIONS: operating voltage
 * max 30 Vp-p; current consumption max 9 mA at 10 Vp-p, 2,500 Hz square wave; rated frequency
 * 2,500 Hz; SPL min 86 dB at 10 cm, 10 Vp-p, 2,500 Hz square wave; electrostatic capacity
 * 21,000 / 30,000 / 39,000 pF (min / typ / max) at 1,000 Hz / 1 V. Page 2: frequency response
 * curve drawn from 20 Hz to 20 kHz; red and black wire leads.
 *
 * ELECTRICAL MODEL (DC operating point, the only solve this engine does with an MCU):
 * the datasheet characterises the transducer as a capacitance (21-39 nF); it publishes no DC
 * resistance or leakage. A capacitance carries no current at a constant voltage, so the part is
 * an OPEN circuit in the operating point: it adds no element (no invented leakage resistor). Its
 * terminals report the potentials of the nets they sit on; a lead that is unconnected, or on a net
 * nothing drives (e.g. only an input-mode pad, whose solved value is a numerical reference) reports
 * null, and so does the voltage across.
 *
 * SOUND: a DC operating point has no frequency, so this report always says `sounding: false`.
 * The pitch is the frequency of the drive, measured from the edges of the voltage across the
 * part by the MCU host's bridge (packages/mcu/src/avr/piezoBridge.ts, the Uno), which replaces
 * this state while a run is live. `PIEZO_CPT_3095C_300.responseHz` bounds what it calls sounding
 * (the range of the datasheet's frequency response curve).
 *
 * Limits (documented, MODEL_LIMITATIONS `piezo_dc_open`, `piezo_pitch_only`):
 *   - the charge current at each edge (C dV/dt, averaging 2 C V f, e.g. 30 nF x 5 V x 2 x 440 Hz
 *     = 0.13 mA) is not in the solve: the pad current shown is the DC one;
 *   - loudness is not modelled (the SPL figure is for 10 Vp-p at 2.5 kHz only);
 *   - no DC voltage limit is published. The 30 Vp-p operating maximum is checked against the
 *     magnitude of the DC voltage across the part (a square wave between 0 V and that voltage has
 *     that peak-to-peak value); beyond it the result is `unrated` (no damage threshold published).
 */
import { registerPart, validateCard, type PartModel } from '../parts.js';

export const PIEZO_CPT_3095C_300 = {
  /** Electrostatic capacity at 1 kHz / 1 V, farads: min, typ, max (p.1). */
  capacitanceF: [21e-9, 30e-9, 39e-9] as const,
  /** Operating voltage, maximum, volts peak-to-peak (p.1). */
  maxVpp: 30,
  /** Rated (resonant) frequency, Hz (p.1). */
  ratedHz: 2500,
  /** The frequency response curve's axis, Hz (p.2): outside it the datasheet says nothing. */
  responseHz: [20, 20_000] as const,
};

const cards = { 'model.piezo.same_sky_cpt_3095c_300': { partNumber: 'CPT-3095C-300' } };

export const PIEZO_PASSIVE: PartModel = {
  terminals: ['positive', 'negative'],
  cards,
  validate: (ctx) => validateCard(ctx, cards),
  // Open at DC (see the header): no element.
  elements: () => [],
  report: (_ctx, _s, sol) => {
    const at = (t: string) => (sol.undriven?.(t) ? null : sol.potential(t));
    const p = at('positive');
    const n = at('negative');
    return {
      current: 0,
      voltage: p !== null && n !== null ? p - n : null,
      terminals: { positive: p, negative: n },
      state: { sounding: false },
    };
  },
  ratings: (_p, r) =>
    r.voltage !== null && Math.abs(r.voltage) > PIEZO_CPT_3095C_300.maxVpp
      ? [
          {
            kind: 'unrated',
            code: 'voltage',
            value: Math.abs(r.voltage),
            limit: PIEZO_CPT_3095C_300.maxVpp,
          },
        ]
      : [],
};

registerPart('component.piezo_passive', PIEZO_PASSIVE);

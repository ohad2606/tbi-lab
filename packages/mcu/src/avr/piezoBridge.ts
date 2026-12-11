/**
 * PLAN-UNO Phase 6 S3 (tone half, lesson EX-05, DEC-60(3)): passive piezo transducers of the
 * student's circuit on the in-browser Uno. The engine's DC solve says a passive piezo is silent
 * (open at DC, engine parts/piezo.ts); what makes it sound is an alternating drive, and its pitch
 * is that drive's frequency. This bridge measures it from the SOLVED circuit:
 *
 *   - after every solve (each pad edge is solved at its exact virtual time, one CPU cycle =
 *     62.5 ns) it reads the voltage ACROSS the piezo (positive minus negative), so a series
 *     resistor, either lead on a pad, or both leads on two pads are all measured as wired;
 *   - a step of that voltage is an edge (rising or falling); the edges go through the same
 *     `PwmWatch` rule the host uses for `onPwm`: a tone is reported when two periods in a row agree
 *     within the allowance, and withdrawn at the first period that differs or when no rising edge
 *     comes within two periods of the last one (so it stops within two periods of noTone() or the
 *     end of tone()'s duration);
 *   - allowance: 128 CPU cycles (8 us), the host's figure for edges made by code (`tone()` toggles
 *     the pin in Timer 2's interrupt routine; measured on the tone_out fixture: -10/+12 cycles at
 *     440 Hz, up to 62 cycles at 1 kHz, uno-tone.test.ts). The bridge cannot tell which pad drives
 *     the piezo, so every piezo gets this larger allowance (Q3 of design/PHASE6-LIBRARIES.md).
 *     `toleranceHz` is what that allowance means for the frequency: f * d / (T - d), the larger
 *     side of [1 / (T + d), 1 / (T - d)]. For a period of 130 cycles or less (above about 123 kHz)
 *     the allowance alone bounds nothing from above (T - d <= 2 cycles, or <= 0); there the bound
 *     is the core's own limit, a pad changes at most once per cycle, so f <= F_CPU / 2 = 8 MHz:
 *     toleranceHz = 8 MHz - f. Always finite, never an invented precision;
 *
 * `sounding` is claimed only for a reported tone inside the datasheet's frequency response curve
 * (20 Hz - 20 kHz, CPT-3095C-300 p.2); outside it the frequency is still shown but nothing is said
 * about sound. Loudness and the charge current at each edge are not modelled (part limitations).
 */
import { PIEZO_CPT_3095C_300, type ComponentResult } from '@tbi-lab/engine';
import type { SimulationSnapshot } from '@tbi-lab/domain';
import { PwmWatch, type TickWave } from '../pwmWatch.js';
import { UNO_F_CPU_HZ } from './unoHost.js';

/**
 * What drives the piezo:
 * 'none': no voltage across it and no edge in the last 50 ms; 'tone': a steady square wave
 * (`frequencyHz`); 'clicks': edges in the last 50 ms (the period of 20 Hz, the lowest frequency
 * of the datasheet's curve) without a steady period (a tone starting, changing or just stopped);
 * 'static': a constant non-zero voltage; 'undefined': a lead has no defined potential.
 */
export type PiezoDrive = 'none' | 'tone' | 'clicks' | 'static' | 'undefined';

export interface UnoPiezoState {
  readonly id: string;
  readonly drive: PiezoDrive;
  /** A tone within the datasheet's response curve (20 Hz - 20 kHz). */
  readonly sounding: boolean;
  /** The measured drive frequency while `drive` is 'tone', Hz; otherwise null. */
  readonly frequencyHz: number | null;
  /** How far `frequencyHz` can be off (from the 8 us edge allowance), Hz; null with it. */
  readonly toleranceHz: number | null;
  /** Peak-to-peak voltage of the drive (last high minus last low level), V; null with it. */
  readonly amplitudeVpp: number | null;
}

const NS_PER_CYCLE = 1e9 / UNO_F_CPU_HZ;
/** A pad changes at most once per CPU cycle: no drive period is shorter than 2 cycles. */
const MAX_DRIVE_HZ = UNO_F_CPU_HZ / 2;
/** Edge allowance for code-made waveforms, CPU cycles (unoHost.ts CODE_STAMP_SLACK_CYCLES). */
export const PIEZO_EDGE_SLACK_CYCLES = 128;
/**
 * A change of the voltage across the piezo smaller than this is not an edge. A NUMERICAL
 * tolerance only (repeated solves of an unchanged pad state give the same value; a pad swing is
 * about 5 V), so a change elsewhere in the circuit never shows up as a click.
 */
const STEP_V = 1e-3;
/** One period of the lowest frequency on the datasheet's curve (20 Hz), ns. */
const CLICK_WINDOW_NS = 1e9 / PIEZO_CPT_3095C_300.responseHz[0];

interface Tracked {
  readonly id: string;
  /** The voltage across at the last solve; null = undefined. */
  volts: number | null;
  /** Edge level fed to the watcher. */
  level: 0 | 1;
  highV: number | null;
  lowV: number | null;
  lastEdgeNs: number | null;
  wave: TickWave | null;
}

const cycleOf = (timeNs: number): number => Math.round(timeNs / NS_PER_CYCLE);

export class UnoPiezoBridge {
  private readonly piezos = new Map<string, Tracked>();
  private readonly watch = new PwmWatch((id, wave) => {
    this.piezos.get(id)!.wave = wave;
  }, PIEZO_EDGE_SLACK_CYCLES);
  private atNs = 0;

  constructor(snapshot: SimulationSnapshot) {
    for (const c of snapshot.components)
      if (c.type === 'component.piezo_passive')
        this.piezos.set(c.id, {
          id: c.id,
          volts: null,
          level: 0,
          highV: null,
          lowV: null,
          lastEdgeNs: null,
          wave: null,
        });
  }

  get empty(): boolean {
    return this.piezos.size === 0;
  }

  /** After a solve at `timeNs` (non-decreasing): read the voltage across each piezo. */
  observe(timeNs: number, components: Readonly<Record<string, ComponentResult>>): void {
    this.advance(timeNs);
    const tick = cycleOf(timeNs);
    for (const p of this.piezos.values()) {
      const t = components[p.id]?.terminals;
      const pos = t?.positive ?? null;
      const neg = t?.negative ?? null;
      const v = pos !== null && neg !== null ? pos - neg : null;
      if (v === null) {
        // No defined voltage: no edge can be timed across this stretch.
        if (p.volts !== null) this.watch.edge(p.id, null, tick);
        p.volts = null;
        p.highV = p.lowV = null;
        continue;
      }
      if (p.volts === null) {
        // First defined level (or again after an undefined stretch): a start, not an edge.
        p.level = v > STEP_V ? 1 : 0;
        if (p.level === 1) p.highV = v;
        else p.lowV = v;
        this.watch.edge(p.id, p.level, tick);
      } else if (Math.abs(v - p.volts) > STEP_V) {
        p.level = v > p.volts ? 1 : 0;
        if (p.level === 1) p.highV = v;
        else p.lowV = v;
        p.lastEdgeNs = timeNs;
        this.watch.edge(p.id, p.level, tick);
      }
      p.volts = v;
    }
  }

  /** Every piezo's state at `timeNs` (not earlier than the last solve). */
  states(timeNs: number): UnoPiezoState[] {
    this.advance(timeNs);
    return [...this.piezos.values()].map((p) => {
      const base = { id: p.id, sounding: false, frequencyHz: null, toleranceHz: null };
      if (p.volts === null) return { ...base, drive: 'undefined', amplitudeVpp: null };
      const vpp = p.highV !== null && p.lowV !== null ? p.highV - p.lowV : null;
      if (p.wave) {
        const periodNs = p.wave.periodTicks * NS_PER_CYCLE;
        const slackNs = PIEZO_EDGE_SLACK_CYCLES * NS_PER_CYCLE;
        const frequencyHz = 1e9 / periodNs;
        const [lo, hi] = PIEZO_CPT_3095C_300.responseHz;
        return {
          id: p.id,
          drive: 'tone',
          sounding: frequencyHz >= lo && frequencyHz <= hi,
          frequencyHz,
          toleranceHz:
            periodNs > slackNs
              ? Math.min((frequencyHz * slackNs) / (periodNs - slackNs), MAX_DRIVE_HZ - frequencyHz)
              : MAX_DRIVE_HZ - frequencyHz,
          amplitudeVpp: vpp,
        };
      }
      if (p.lastEdgeNs !== null && timeNs - p.lastEdgeNs <= CLICK_WINDOW_NS)
        return { ...base, drive: 'clicks', amplitudeVpp: vpp };
      return {
        ...base,
        drive: Math.abs(p.volts) > STEP_V ? 'static' : 'none',
        amplitudeVpp: null,
      };
    });
  }

  /** The engine reports a piezo silent (DC): replace that state with the measured drive. */
  merge(
    timeNs: number,
    components: Readonly<Record<string, ComponentResult>>,
  ): Readonly<Record<string, ComponentResult>> {
    if (this.empty) return components;
    const merged = { ...components };
    for (const st of this.states(timeNs)) {
      const base = merged[st.id];
      if (!base) continue;
      const { id: _id, frequencyHz, toleranceHz, amplitudeVpp, ...rest } = st;
      merged[st.id] = {
        ...base,
        state: {
          ...base.state,
          ...rest,
          ...(frequencyHz !== null ? { frequencyHz, toleranceHz: toleranceHz! } : {}),
          ...(amplitudeVpp !== null ? { amplitudeVpp } : {}),
        },
      };
    }
    return merged;
  }

  /** Withdraw tones whose next rising edge is overdue at `timeNs`. Throws if time runs backwards. */
  private advance(timeNs: number): void {
    if (timeNs < this.atNs) throw new Error('piezo time must not go backwards');
    this.atNs = timeNs;
    this.watch.expire(cycleOf(timeNs));
  }
}

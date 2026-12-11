/**
 * The potentiometer of the dev bench (PLAN-UNO P7 S3 part 2): the voltage mapping of the slider and the
 * small circuit behind it. Pure: no I/O, no clock.
 *
 * The circuit is the one a student would build: a 5 V supply, a 10 kohm potentiometer from GND (end A) to
 * 5 V (end B) with its wiper on A0, and A3 tied to the 5 V rail (so analog_serial reads 1023 on A3). The
 * slider is in TENTHS of a volt (0 to 50, step 1) so that a keyboard step is a number a student can say;
 * the wiper position is volts / 5 (a percentage on the 0.01 % grid the catalog demands). The Uno reads
 * the solved divider, which the pad's input leakage pulls about half a count low in the middle, so a
 * reading is within 1 count of the ideal `expectedCount`.
 */
import {
  addComponent,
  addWire,
  createProject,
  createSnapshot,
  setParam,
  type ParamValue,
  type ProjectDocument,
} from '@tbi-lab/domain';
import type { UnoCircuit } from '@tbi-lab/mcu';
import { UNO_TYPE } from './toUnoCircuit.js';

/** The supply and the full scale of the converter (reference = AVcc = 5 V). */
export const POT_SUPPLY_V = 5;
/** Slider range in tenths of a volt: 0 V ... 5 V. */
export const POT_MAX_TENTHS = 50;
/** The A3 input is tied to the 5 V rail: 1023 counts. */
export const A3_FIXED_COUNT = 1023;
/** Counts of a 10-bit converter: 0 ... 1023. */
export const ADC_MAX = 1023;

/** A slider value to a whole number of tenths inside 0 ... 50 (anything else is clamped). */
export function clampTenths(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  return Math.min(POT_MAX_TENTHS, Math.max(0, Math.round(raw)));
}

export const voltsOfTenths = (tenths: number): number => clampTenths(tenths) / 10;

/** The reading analogRead(A0) should give for a slider value (ideal converter). */
export function expectedCount(tenths: number): number {
  return Math.round((voltsOfTenths(tenths) / POT_SUPPLY_V) * ADC_MAX);
}

/** Wiper position in percent on the catalog's 0.01 % grid. */
export function positionPercent(tenths: number): number {
  return Math.round((voltsOfTenths(tenths) / POT_SUPPLY_V) * 10_000) / 100;
}

/** One decimal, the way the slider says it ("2.5"); the language adds the unit word. */
export const voltsText = (tenths: number): string => voltsOfTenths(tenths).toFixed(1);

export interface PotCircuit {
  readonly circuit: UnoCircuit;
  /** The id of the potentiometer part, target of the live `control` messages. */
  readonly potId: string;
  /** The revision the circuit was built at; each control message must carry a higher one. */
  readonly revision: number;
  /** The slider value the circuit was built with. */
  readonly tenths: number;
}

function must<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error('pot circuit: domain refused an edit');
  return r as Extract<T, { ok: true }>;
}

/** The pot circuit with the wiper at slider value `tenths`. */
export function buildPotCircuit(tenths: number): PotCircuit {
  let doc: ProjectDocument = createProject({
    projectId: 'prj_uno_pot',
    deviceId: 'dev-bench',
    name: 'Uno pot',
    appVersion: '0',
  });
  const set = (id: string, key: string, value: ParamValue) => {
    doc = must(setParam(doc, id, key, value)).doc;
  };
  const wire = (a: [string, string], b: [string, string]) => {
    doc = must(
      addWire(
        doc,
        { kind: 'terminal', component: a[0], terminal: a[1] },
        { kind: 'terminal', component: b[0], terminal: b[1] },
      ),
    ).doc;
  };
  wire(['PSU1', 'negative'], ['GND1', 'ref']);
  set('PSU1', 'setpointVoltage', { value: POT_SUPPLY_V, unit: 'volt' });
  set('PSU1', 'currentLimit', { value: 0.1, unit: 'ampere' });
  set('PSU1', 'outputEnabled', true);
  const added = must(addComponent(doc, 'component.potentiometer', { x: 200, y: 400 }));
  doc = added.doc;
  const potId = added.id;
  set(potId, 'position', { value: positionPercent(tenths), unit: 'percent' });
  wire([potId, 'a'], ['GND1', 'ref']);
  wire([potId, 'b'], ['PSU1', 'positive']);
  const snapshot = createSnapshot(doc);
  return {
    circuit: {
      board: UNO_TYPE,
      snapshot,
      pins: [
        { gpio: 14, component: potId, terminal: 'wiper' },
        { gpio: 17, component: 'PSU1', terminal: 'positive' },
      ],
    },
    potId,
    revision: snapshot.projectRevision,
    tenths: clampTenths(tenths),
  };
}

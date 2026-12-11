/**
 * The servo of the dev bench (PLAN-UNO P7 S3 part 3): the bench circuit behind servo_sweep and the
 * announcement throttle. Pure: no I/O, no clock (the caller passes `now`).
 *
 * The circuit is the one a student would build: a 5 V supply, an SG90 with its brown wire on GND, its
 * red wire on 5 V and its orange signal wire on D9 (the pin the Servo library of the fixture drives).
 * The Uno side uses the library's 544-2400 us range for 0-180 degrees (DEC-61(1)); the engine's servo
 * model measures the pulses, so the angle shown is the horn position the engine reports, not a guess.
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

/** The Uno pin the servo_sweep fixture attaches its servo to. */
export const SERVO_PIN = 9;

/** The text and the live region follow the angle at most this often. */
export const SERVO_ANNOUNCE_MS = 1000;

function must<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error('servo circuit: domain refused an edit');
  return r as Extract<T, { ok: true }>;
}

export function buildServoCircuit(): { circuit: UnoCircuit } {
  let doc: ProjectDocument = createProject({
    projectId: 'prj_uno_servo',
    deviceId: 'dev-bench',
    name: 'Uno servo',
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
  set('PSU1', 'setpointVoltage', { value: 5, unit: 'volt' });
  set('PSU1', 'currentLimit', { value: 1, unit: 'ampere' });
  set('PSU1', 'outputEnabled', true);
  const added = must(addComponent(doc, 'component.servo_sg90', { x: 200, y: 400 }));
  doc = added.doc;
  const servo = added.id;
  wire([servo, 'vcc'], ['PSU1', 'positive']);
  wire([servo, 'gnd'], ['GND1', 'ref']);
  return {
    circuit: {
      board: UNO_TYPE,
      snapshot: createSnapshot(doc),
      pins: [{ gpio: SERVO_PIN, component: servo, terminal: 'signal' }],
    },
  };
}

/** The horn angle the view keeps: whole degrees inside 0-180. */
export function wholeDegrees(angleDeg: number): number {
  if (!Number.isFinite(angleDeg)) return 0;
  return Math.min(180, Math.max(0, Math.round(angleDeg)));
}

/** CSS rotation of an arm that is drawn pointing right: 0 degrees is left, 90 up, 180 right. */
export const hornRotation = (deg: number): number => wholeDegrees(deg) - 180;

/**
 * Speaks the angle at most once per `SERVO_ANNOUNCE_MS` and only when it changed since the last spoken
 * one. The first angle of a run starts the clock without speaking, so the "Running" announcement is
 * never cut off. `offer` returns the angle to speak now, or null; `waitMs` says when to offer again
 * (null: nothing is waiting).
 */
export class AngleThrottle {
  private spoken: number | null = null;
  private since: number | null = null;

  reset(): void {
    this.spoken = null;
    this.since = null;
  }

  offer(deg: number, now: number): { say: number | null; waitMs: number | null } {
    if (this.since === null) this.since = now;
    const due = this.since + SERVO_ANNOUNCE_MS;
    if (now < due) return { say: null, waitMs: due - now };
    if (deg === this.spoken) return { say: null, waitMs: null };
    this.spoken = deg;
    this.since = now;
    return { say: deg, waitMs: null };
  }
}

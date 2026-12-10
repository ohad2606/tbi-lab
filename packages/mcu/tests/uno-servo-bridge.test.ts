/**
 * PLAN-UNO Phase 6 S3 (servo half), DEC-61(1): the Servo library on the in-browser Uno moves the
 * student's SG90 through the engine session. Real hex: the existing `servo_sweep` fixture (D9:
 * write(0) 0-200 ms, write(90) 200-400 ms, write(180) 400-600 ms, writeMicroseconds(1500)
 * 600-800 ms, then detach()). The servo reads its signal from the SOLVED circuit (its signal
 * potential above its own GND, the part's thresholds) and its supply from the same solve.
 *
 * Tolerance of the shown angle against the library's own map (544-2400 us -> 0-180 deg): 1 degree.
 * Derivation: the measured high times are within -0.56 .. +0.44 us of the commanded width, up to
 * +7.75 us when the Timer0 ISR delays an edge (uno-servo.test.ts); 8 us x 180 / 1856 = 0.78 deg.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  addComponent,
  addWire,
  createProject,
  createSnapshot,
  setParam,
  type ComponentTypeId,
  type ParamValue,
  type ProjectDocument,
} from '@tbi-lab/domain';
import type { McuPinAttachment } from '@tbi-lab/engine';
import {
  SessionBench,
  UNO_BOARD_ID,
  UnoWorkerSession,
  type UnoCircuit,
  type UnoServoState,
  type UnoWorkerMessage,
} from '../src/index.js';
import { FakeClock, MS, fixtureHexText } from './helpers.js';

type Of<T extends UnoWorkerMessage['type']> = Extract<UnoWorkerMessage, { type: T }>;

/** PSU1 (`supplyV`, 1 A limit) -> SG90 VCC; SG90 GND on GND1; D9 -> signal; optional divider. */
function servoCircuit(
  supplyV = 5,
  enabled = true,
  divider = false,
): { circuit: UnoCircuit; servo: string } {
  let doc: ProjectDocument = createProject({
    projectId: 'prj_servo',
    deviceId: 'd',
    name: 'Servo',
    appVersion: '0',
  });
  let x = 0;
  const add = (type: ComponentTypeId): string => {
    const r = addComponent(doc, type, { x: (x += 200), y: 400 });
    if (!r.ok) throw new Error(r.error);
    doc = r.doc;
    return r.id;
  };
  const set = (id: string, key: string, value: ParamValue) => {
    const r = setParam(doc, id, key, value);
    if (!r.ok) throw new Error(`${id}.${key}: ${r.error}`);
    doc = r.doc;
  };
  const wire = (a: string, b: string) => {
    const [ac, at] = a.split('.') as [string, string];
    const [bc, bt] = b.split('.') as [string, string];
    const r = addWire(
      doc,
      { kind: 'terminal', component: ac, terminal: at },
      { kind: 'terminal', component: bc, terminal: bt },
    );
    if (!r.ok) throw new Error(`${a}->${b}: ${r.error}`);
    doc = r.doc;
  };
  wire('PSU1.negative', 'GND1.ref');
  set('PSU1', 'setpointVoltage', { value: supplyV, unit: 'volt' });
  set('PSU1', 'currentLimit', { value: 1, unit: 'ampere' });
  set('PSU1', 'outputEnabled', enabled);
  const servo = add('component.servo_sg90');
  wire(`${servo}.vcc`, 'PSU1.positive');
  wire(`${servo}.gnd`, 'GND1.ref');
  if (divider) {
    const top = add('component.resistor');
    set(top, 'resistance', { value: 33_000, unit: 'ohm' });
    const bottom = add('component.resistor');
    set(bottom, 'resistance', { value: 10_000, unit: 'ohm' });
    wire(`${top}.a`, 'PSU1.positive');
    wire(`${top}.b`, `${servo}.signal`);
    wire(`${bottom}.a`, `${servo}.signal`);
    wire(`${bottom}.b`, 'GND1.ref');
  }
  const pins: McuPinAttachment[] = [{ gpio: 9, component: servo, terminal: 'signal' }];
  return { circuit: { board: UNO_BOARD_ID, snapshot: createSnapshot(doc), pins }, servo };
}

interface Sample extends UnoServoState {
  readonly timeNs: number;
}

function runSweep(wallMs: number, circuit: UnoCircuit, servo: string) {
  const clock = new FakeClock(0.05);
  const out: UnoWorkerMessage[] = [];
  const session = new UnoWorkerSession((m) => out.push(m), clock);
  session.handle({ type: 'start', hex: fixtureHexText('servo_sweep'), circuit });
  clock.runUntil(wallMs);
  const of = <T extends UnoWorkerMessage['type']>(type: T) =>
    out.filter((m): m is Of<T> => m.type === type);
  // Every solve (each D9 edge) carries the servo's state inside its component result.
  const solved: Sample[] = of('solved').map((m) => {
    const st = m.components[servo]!.state!;
    return {
      timeNs: m.timeNs,
      id: servo,
      powered: st.powered as boolean,
      angleDeg: st.angleDeg as number,
      commandedDeg: st.commandedDeg as number,
      pulseUs: (st.pulseUs as number | undefined) ?? null,
      signal: st.signal as UnoServoState['signal'],
    };
  });
  return { out, of, solved, session, clock };
}

/** The library's map (Servo 1.3.0): write(a) = 544 + a * (2400 - 544) / 180 us. */
const libraryDeg = (us: number) => ((us - 544) / (2400 - 544)) * 180;
const TOL_DEG = 1;

/** [from ms, to ms, what the sketch commands, the angle the library range gives for it]. */
const STEPS: [number, number, string, number][] = [
  [0, 200, 'write(0)', 0],
  [200, 400, 'write(90)', 90],
  [400, 600, 'write(180)', 180],
  [600, 800, 'writeMicroseconds(1500)', libraryDeg(1500)],
];

describe('Servo bridge on the Uno session (servo_sweep on D9)', () => {
  const { circuit, servo } = servoCircuit();
  let r: ReturnType<typeof runSweep>;
  beforeAll(() => {
    r = runSweep(1300, circuit, servo);
  });
  const inStep = (from: number, to: number) =>
    r.solved.filter((s) => s.timeNs >= from * MS && s.timeNs < to * MS);

  it('runs without a fault and solves on the servo pulses', () => {
    expect(r.of('fault')).toEqual([]);
    expect(r.solved.length).toBeGreaterThan(2 * 37); // a rising and a falling edge per frame
  });

  it('before the first pulse: powered, no signal, the initial 90 degrees, no pulse width', () => {
    const before = r.solved.filter((s) => s.timeNs < 52 * MS);
    expect(before.length).toBeGreaterThan(0);
    for (const s of before)
      expect(s).toMatchObject({
        powered: true,
        angleDeg: 90,
        commandedDeg: 90,
        pulseUs: null,
        signal: 'none',
      });
  });

  it('write(0/90/180) and writeMicroseconds(1500) command the library angle within 1 degree', () => {
    for (const [from, to, what, deg] of STEPS) {
      // The new width takes effect at the next frame: skip the frame that straddles the change.
      const samples = inStep(from + 21, to).filter((s) => s.pulseUs !== null);
      expect(samples.length, what).toBeGreaterThanOrEqual(14);
      for (const s of samples) {
        expect(Math.abs(s.commandedDeg - deg), `${what} at ${s.timeNs} ns`).toBeLessThanOrEqual(
          TOL_DEG,
        );
        expect(s.signal).toBe('pulses');
        expect(s.powered).toBe(true);
      }
    }
  });

  it('the command does not flicker under the ISR jitter: one commanded value per step', () => {
    for (const [from, to, what] of STEPS) {
      const values = new Set(
        inStep(from + 21, to)
          .filter((s) => s.pulseUs !== null)
          .map((s) => s.commandedDeg),
      );
      expect(values.size, what).toBe(1);
    }
  });

  it('the horn slews at 600 deg/s and reaches the 90 / 180 / 1500 us positions inside each step', () => {
    for (const [from, to, what, deg] of STEPS.slice(1)) {
      const last = inStep(from, to).at(-1)!;
      expect(Math.abs(last.angleDeg - deg), what).toBeLessThanOrEqual(TOL_DEG);
      expect(last.angleDeg).toBe(last.commandedDeg);
    }
    // write(0) starts from 90 degrees at the first pulse (~53.3 ms): 150 ms of travel do not fit
    // before write(90) replaces it, so the angle is still on its way (never jumps).
    const step0 = inStep(53, 200).map((s) => s.angleDeg);
    for (let i = 1; i < step0.length; i++) expect(step0[i]).toBeLessThanOrEqual(step0[i - 1]!);
    const tail = inStep(0, 200).at(-1)!;
    expect(tail.commandedDeg).toBe(0);
    expect(tail.angleDeg).toBeGreaterThan(0);
    expect(tail.angleDeg).toBeLessThan(10);
  });

  it('after detach(): no more pulses, the servo holds its last angle, the line is a static level', () => {
    const settled = inStep(600, 800).at(-1)!;
    const servos = r.of('servos');
    expect(servos.length).toBeGreaterThan(0);
    // The last change: 50 ms (the model's longest frame) after the last edge the wire counts as a
    // static level; after that nothing changes any more, so nothing more is posted.
    const end = servos.at(-1)!;
    expect(end.timeNs).toBeGreaterThan(settled.timeNs + 50 * MS);
    expect(end.timeNs).toBeLessThan(settled.timeNs + 80 * MS);
    expect(end.servos).toEqual([
      {
        id: servo,
        powered: true,
        angleDeg: settled.angleDeg,
        commandedDeg: settled.commandedDeg,
        pulseUs: settled.pulseUs,
        signal: 'static',
      },
    ]);
    // `servos` messages are posted only when something changed, and never run backwards in time.
    for (let i = 1; i < servos.length; i++) {
      expect(servos[i]!.timeNs).toBeGreaterThan(servos[i - 1]!.timeNs);
      expect(servos[i]!.servos).not.toEqual(servos[i - 1]!.servos);
    }
  });
});

describe('Servo bridge: the supply decides whether the servo reads its signal', () => {
  it('PSU off: pulses arrive but the servo is unpowered and does not move', () => {
    const { circuit, servo } = servoCircuit(5, false);
    const r = runSweep(500, circuit, servo);
    expect(r.of('fault')).toEqual([]);
    for (const s of r.solved) expect(s).toMatchObject({ powered: false, angleDeg: 90 });
    expect(r.solved.some((s) => s.signal === 'pulses')).toBe(true);
    expect(r.solved.every((s) => s.pulseUs === null)).toBe(true);
  });

  it('a supply below the 4.8 V the model covers is not powered either (no invented motion)', () => {
    const { circuit, servo } = servoCircuit(4.5);
    const r = runSweep(500, circuit, servo);
    expect(r.of('fault')).toEqual([]);
    for (const s of r.solved) expect(s).toMatchObject({ powered: false, angleDeg: 90 });
  });
});

describe('SessionBench servo state without a running program', () => {
  it('a fresh bench reports the servo at rest with no signal; time must not run backwards', () => {
    const { circuit, servo } = servoCircuit();
    const bench = new SessionBench(circuit);
    const s = bench.solve(0);
    expect(s.components[servo]!.state).toMatchObject({
      powered: true,
      angleDeg: 90,
      commandedDeg: 90,
      signal: 'none',
    });
    expect(bench.servoStates(5 * MS)).toEqual([
      {
        id: servo,
        powered: true,
        angleDeg: 90,
        commandedDeg: 90,
        pulseUs: null,
        signal: 'none',
      },
    ]);
    expect(() => bench.solve(1 * MS)).toThrow(/backwards/);
  });

  it('synthetic pad edges: a level between the thresholds discards the pulse in progress', () => {
    // 33 kohm from the 5 V rail and 10 kohm to GND on the signal wire: with D9 an input the wire
    // sits at 5 * 10 / 43 = 1.16 V, between the servo's 0.8 V and 2.0 V thresholds.
    const { circuit, servo } = servoCircuit(5, true, true);
    const bench = new SessionBench(circuit);
    const edge = (drive: 'output-high' | 'output-low' | 'input', atMs: number) => {
      bench.setDrive('D9', drive);
      return bench.solve(atMs * MS).components[servo]!.state!;
    };
    const first = edge('input', 0);
    expect(first).toMatchObject({ signal: 'undefined' });
    expect(first).not.toHaveProperty('pulseUs');
    edge('output-low', 1);
    edge('output-high', 20);
    expect(edge('output-low', 21.472)).toMatchObject({ pulseUs: 1472, signal: 'pulses' });
    const commanded = bench.servoStates(21.472 * MS)[0]!.commandedDeg;
    expect(Math.abs(commanded - 90)).toBeLessThanOrEqual(TOL_DEG);
    // A pulse interrupted by an undefined level is never measured (no invented width).
    edge('output-high', 40);
    expect(edge('input', 40.5)).toMatchObject({ signal: 'undefined' });
    edge('output-high', 41);
    expect(edge('output-low', 42.4)).toMatchObject({ pulseUs: 1472 });
    expect(bench.servoStates(42.4 * MS)[0]!.commandedDeg).toBe(commanded);
    // The next whole pulse is measured again.
    edge('output-high', 60);
    expect(edge('output-low', 62.4)).toMatchObject({ pulseUs: 2400, commandedDeg: 180 });
  });
});

/**
 * PLAN-UNO Phase 6 S3 (HC-SR04 half), DEC-59 (pulseIn only, no NewPing): the student's HC-SR04
 * on the in-browser Uno. The bridge reads TRIG from the SOLVED circuit (the part's TTL thresholds,
 * engine parts/ultrasonic.ts `hcsr04TrigLevel`), times the trigger pulse at the exact virtual time
 * of the pad events, takes the echo timing from the engine model (peripherals/hcsr04.ts
 * `hcsr04Echo`) and the ECHO pad level from solving the circuit with the module's output high and
 * low; the edges reach the AVR through `scheduleInput` from inside the pad callback.
 *
 * Expected width (§2.2(c), engine peripherals/hcsr04.ts): w = 2 d / c, c = 331.3 + 0.606 T m/s.
 * 100 cm at 20 degC: c = 343.42 m/s, w = 2 / 343.42 s = 5823.77 us (5824 us rounded). The echo rises
 * 200 us (the 8-cycle 40 kHz burst) after the trigger falls. The model rounds both edges to whole
 * ns; the host applies an input at the first CPU cycle at or after its time (62.5 ns), so each
 * edge reaches the core within 62.5 ns after the model's time: tolerance 63 ns per edge.
 */
import { describe, expect, it, vi } from 'vitest';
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
import { hcsr04Echo, type EngineSession, type McuPinAttachment } from '@tbi-lab/engine';
import {
  SessionBench,
  SessionBenchError,
  UNO_BOARD_ID,
  UnoHost,
  UnoWorkerSession,
  parseIntelHex,
  type SessionScheduledInput,
  type UnoCircuit,
  type UnoWorkerMessage,
} from '../src/index.js';
import { FakeClock, MS, fixtureHexText } from './helpers.js';

const US = 1e3;
/** 100 cm at 20 degC, from the engine model's own formula (checked against 5823.77 us below). */
const ECHO_100CM_NS = (2 / (331.3 + 0.606 * 20)) * 1e9;
const BURST_NS = 200 * US;
const EDGE_TOL_NS = 63;

interface Options {
  supplyV?: number;
  enabled?: boolean;
  distanceM?: number;
  tempC?: number;
  /** Wire the module's GND (false: VCC wired, GND open: the module is not supplied). */
  gnd?: boolean;
  /** ECHO -> top -> D7 -> bottom -> GND, ohms (default: D7 straight on ECHO). */
  echoDivider?: [number, number];
}

/** PSU1 -> HC-SR04 VCC, its GND on GND1; Uno D8 -> TRIG, D7 -> ECHO (the pulse_in fixture's pins). */
function sonarCircuit(o: Options = {}): { circuit: UnoCircuit; sonar: string } {
  let doc: ProjectDocument = createProject({
    projectId: 'prj_sonar',
    deviceId: 'd',
    name: 'Sonar',
    appVersion: '0',
  });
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
  let x = 0;
  const add = (type: ComponentTypeId): string => {
    const r = addComponent(doc, type, { x: (x += 200), y: 400 });
    if (!r.ok) throw new Error(r.error);
    doc = r.doc;
    return r.id;
  };
  wire('PSU1.negative', 'GND1.ref');
  set('PSU1', 'setpointVoltage', { value: o.supplyV ?? 5, unit: 'volt' });
  set('PSU1', 'currentLimit', { value: 1, unit: 'ampere' });
  set('PSU1', 'outputEnabled', o.enabled ?? true);
  const sonar = add('sensor.hc_sr04');
  set(sonar, 'distance', { value: o.distanceM ?? 1, unit: 'metre' });
  set(sonar, 'airTemperature', { value: o.tempC ?? 20, unit: 'celsius' });
  wire(`${sonar}.vcc`, 'PSU1.positive');
  if (o.gnd ?? true) wire(`${sonar}.gnd`, 'GND1.ref');
  const pins: McuPinAttachment[] = [{ gpio: 8, component: sonar, terminal: 'trig' }];
  if (o.echoDivider) {
    const [top, bottom] = o.echoDivider.map((ohm) => {
      const id = add('component.resistor');
      set(id, 'resistance', { value: ohm, unit: 'ohm' });
      return id;
    }) as [string, string];
    wire(`${sonar}.echo`, `${top}.a`);
    wire(`${top}.b`, `${bottom}.a`);
    wire(`${bottom}.b`, 'GND1.ref');
    pins.push({ gpio: 7, component: top, terminal: 'b' });
  } else pins.push({ gpio: 7, component: sonar, terminal: 'echo' });
  return { circuit: { board: UNO_BOARD_ID, snapshot: createSnapshot(doc), pins }, sonar };
}

/** A trigger pulse on D8 from `atNs`, `widthNs` long; returns every input scheduled after it. */
function trigger(bench: SessionBench, atNs: number, widthNs: number): SessionScheduledInput[] {
  bench.setDrive('D8', 'output-high');
  const a = bench.solve(atNs).scheduled;
  bench.setDrive('D8', 'output-low');
  return [...a, ...bench.solve(atNs + widthNs).scheduled];
}

/** The last level scheduled for D7 at each time (a later plan for the same time wins). */
function echoEdges(scheduled: readonly SessionScheduledInput[]): [number, 0 | 1 | 'undefined'][] {
  const byTime = new Map<number, 0 | 1 | 'undefined'>();
  for (const s of scheduled) if (s.pad === 'D7') byTime.set(s.atNs, s.level);
  return [...byTime].sort((a, b) => a[0] - b[0]);
}

function bench(o: Options = {}): SessionBench {
  const b = new SessionBench(sonarCircuit(o).circuit);
  b.setDrive('D7', 'input');
  b.setDrive('D8', 'output-low');
  b.solve(0);
  return b;
}

describe('HC-SR04 bridge on the Uno session bench (pad level)', () => {
  it('the expected width is the model value: 100 cm at 20 degC -> 5823.77 us', () => {
    expect(ECHO_100CM_NS / US).toBeCloseTo(5823.77, 2);
    expect(hcsr04Echo(0n, 10, 1, 20)!.widthUs).toBeCloseTo(ECHO_100CM_NS / US, 6);
  });

  it('a 10 us trigger schedules the echo: high 200 us after the fall, for 2 d / c', () => {
    const b = bench();
    const fall = 1 * MS + 10 * US;
    const edges = echoEdges(trigger(b, 1 * MS, 10 * US));
    expect(edges.map(([, l]) => l)).toEqual([1, 0]);
    const [rise, end] = edges.map(([t]) => t) as [number, number];
    expect(Math.abs(rise - (fall + BURST_NS))).toBeLessThanOrEqual(EDGE_TOL_NS);
    expect(Math.abs(end - rise - ECHO_100CM_NS)).toBeLessThanOrEqual(EDGE_TOL_NS);
    const st = b.distanceSensorStates()[0]!;
    expect(st).toMatchObject({ powered: true, output: 'low', response: 'echo' });
    expect(st.echoUs).toBeCloseTo(5823.77, 2);
  });

  it('the echo width follows the air temperature (35 degC: c = 352.51 m/s)', () => {
    const edges = echoEdges(trigger(bench({ tempC: 35 }), 1 * MS, 10 * US));
    const width = edges[1]![0] - edges[0]![0];
    expect(Math.abs(width - (2 / (331.3 + 0.606 * 35)) * 1e9)).toBeLessThanOrEqual(EDGE_TOL_NS);
  });

  it('a trigger shorter than 10 us (159 cycles = 9.9375 us) gives no echo', () => {
    const b = bench();
    expect(echoEdges(trigger(b, 1 * MS, 159 * 62.5))).toEqual([]);
    expect(b.distanceSensorStates()[0]!.response).toBe('short_trigger');
    // 160 cycles = 10 us exactly is enough.
    expect(echoEdges(trigger(b, 2 * MS, 160 * 62.5))).toHaveLength(2);
  });

  it('unpowered (supply off, below 4.5 V, or GND open): no echo, and ECHO drives nothing', () => {
    for (const o of [{ enabled: false }, { supplyV: 4.4 }, { gnd: false }] as Options[]) {
      const b = bench(o);
      expect(echoEdges(trigger(b, 1 * MS, 20 * US))).toEqual([]);
      const st = b.distanceSensorStates()[0]!;
      expect(st.powered).toBe(false);
      expect(st.output).toBe('off');
      expect(st.response).toBeNull();
    }
  });

  it('target outside 2 cm - 4 m: no echo (the model invents no no-target pulse)', () => {
    for (const distanceM of [0.015, 4.5]) {
      const b = bench({ distanceM });
      expect(echoEdges(trigger(b, 1 * MS, 10 * US))).toEqual([]);
      expect(b.distanceSensorStates()[0]!.response).toBe('out_of_range');
    }
  });

  it('a live distance change applies to the next trigger', () => {
    const b = bench();
    b.applyControl(b.distanceSensorStates()[0]!.id, { params: { distance: 2 } }, 0);
    const edges = echoEdges(trigger(b, 1 * MS, 10 * US));
    expect(Math.abs(edges[1]![0] - edges[0]![0] - 2 * ECHO_100CM_NS)).toBeLessThanOrEqual(
      EDGE_TOL_NS,
    );
  });

  it('a re-trigger while the echo is pending is ignored; after the echo a trigger answers', () => {
    const b = bench();
    const first = echoEdges(trigger(b, 1 * MS, 10 * US));
    // A second pulse inside the echo: no new response (the module is busy); what is still to come
    // (the fall) is planned again, at the same time.
    const during = echoEdges(trigger(b, 3 * MS, 10 * US));
    expect(during).toEqual([first[1]]);
    expect(b.distanceSensorStates()[0]!.response).toBe('busy');
    // After the echo fell (1.01 ms + 0.2 + 5.82 = 7.03 ms) the module answers again.
    const again = echoEdges(trigger(b, 10 * MS, 10 * US));
    expect(again).toHaveLength(2);
    expect(again[0]![0]).toBeGreaterThan(10 * MS);
    expect(b.distanceSensorStates()[0]!.response).toBe('echo');
  });

  it('a solve during the echo sees the module driving ECHO high (the published state)', () => {
    const b = bench();
    trigger(b, 1 * MS, 10 * US);
    const s = b.solve(3 * MS);
    expect(s.pads.find((p) => p.pad === 'D7')!.level).toBe(1);
    expect(b.distanceSensorStates()[0]!.output).toBe('high');
    expect(b.solve(8 * MS).pads.find((p) => p.pad === 'D7')!.level).toBe(0);
  });

  it('an echo the pad cannot read as a level stops the run (sensor_level_undefined)', () => {
    // ECHO -> 1 kOhm -> D7 -> 1 kOhm -> GND: the high level is about 2.4 V, between the Uno's
    // V_IL 1.5 V and V_IH 3.0 V; the response cannot be given as levels.
    const b = bench({ echoDivider: [1000, 1000] });
    let error: unknown;
    try {
      trigger(b, 1 * MS, 10 * US);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(SessionBenchError);
    const e = error as SessionBenchError;
    expect(e.code).toBe('circuit_refused');
    expect(e.engine?.code).toBe('sensor_level_undefined');
    expect(e.engine?.param).toBe('D7');
    const v = (e.engine?.detail as { voltage: number }).voltage;
    expect(v).toBeGreaterThan(1.5);
    expect(v).toBeLessThan(3);
  });
});

/**
 * The module's supply at `atNs` (a live control, as the Properties panel sends it): 5 V, or 4.4 V,
 * below the part's 4.5 V minimum (unpowered). Not `outputEnabled: false`: with ECHO idle low that
 * leaves the powered module's 15 mA sink alone on the VCC net and the engine refuses the solve
 * (`singular_circuit`, reported separately; an explicit stop, not a wrong level).
 */
function power(b: SessionBench, on: boolean, atNs: number): SessionScheduledInput[] {
  b.applyControl('PSU1', { setpointVoltage: on ? 5 : 4.4 }, 0);
  const s = b.solve(atNs);
  // The pads as the worker applies them at the solve's time, then what was planned for later.
  return [...s.pads.map((p) => ({ pad: p.pad, level: p.level, atNs })), ...s.scheduled];
}

/** D7 as the host would apply every entry so far (for one time, the last entry wins), after `fromNs`. */
function d7After(entries: readonly SessionScheduledInput[], fromNs: number) {
  return echoEdges(entries).filter(([t]) => t >= fromNs);
}

/** Only the level changes of `edges` (an entry that repeats the previous level is no edge). */
const changes = (edges: [number, 0 | 1 | 'undefined'][]) =>
  edges.filter(([, l], i) => i === 0 || edges[i - 1]![1] !== l);

describe('HC-SR04 bridge: the supply lost during a response (follow-up of #264)', () => {
  // ECHO -> 100 ohm -> D7 -> 10 kOhm -> GND: D7 reads 1 (4.95 V) or 0 while the module is powered
  // and 0 when it is not (nothing drives ECHO), so every level here is defined.
  const pulled = { echoDivider: [100, 10_000] as [number, number] };

  it('power lost mid-echo and back before the planned fall: no stale high, no stale fall', () => {
    const b = bench(pulled);
    const all = trigger(b, 1 * MS, 10 * US);
    const [rise, fall] = echoEdges(all).map(([t]) => t) as [number, number];
    expect(rise).toBeLessThan(3 * MS);
    expect(fall).toBeGreaterThan(5 * MS);
    expect(b.solve(2 * MS).pads.find((p) => p.pad === 'D7')!.level).toBe(1);
    all.push(...power(b, false, 3 * MS));
    expect(b.distanceSensorStates()[0]).toMatchObject({ powered: false, output: 'off' });
    // A real module that lost its supply has no echo left to finish: back on, ECHO idles low.
    all.push(...power(b, true, 4 * MS));
    expect(b.distanceSensorStates()[0]).toMatchObject({ powered: true, output: 'low' });
    expect(b.solve(4.5 * MS).pads.find((p) => p.pad === 'D7')!.level).toBe(0);
    expect(d7After(all, 3 * MS).every(([, level]) => level === 0)).toBe(true);
  });

  it('power lost between the trigger and the planned rise: the rise never comes', () => {
    const b = bench(pulled);
    const all = trigger(b, 1 * MS, 10 * US);
    all.push(...power(b, false, 1.1 * MS), ...power(b, true, 1.15 * MS));
    expect(d7After(all, 1.1 * MS).every(([, level]) => level === 0)).toBe(true);
    expect(b.solve(2 * MS).pads.find((p) => p.pad === 'D7')!.level).toBe(0);
  });

  it('after the aborted echo the module is not left busy: the next trigger is answered', () => {
    // The datasheets give no power-up delay; none is modelled, and none is invented here.
    const b = bench(pulled);
    trigger(b, 1 * MS, 10 * US);
    power(b, false, 3 * MS);
    power(b, true, 4 * MS);
    // (The withdrawn fall time, inside the new echo, is planned high: the newest plan wins there.)
    const edges = changes(echoEdges(trigger(b, 5 * MS, 10 * US)));
    expect(edges.map(([, l]) => l)).toEqual([1, 0]);
    expect(edges[0]![0]).toBeGreaterThan(5 * MS);
    expect(b.distanceSensorStates()[0]!.response).toBe('echo');
  });

  it('ECHO floating after the loss: the withdrawn fall time reads undefined, then low once powered', () => {
    // D7 straight on ECHO: unpowered, the pad floats ('undefined'), it must not get the old 'low'.
    const b = bench();
    const all = trigger(b, 1 * MS, 10 * US);
    const fall = echoEdges(all)[1]![0];
    all.push(...power(b, false, 3 * MS));
    expect(d7After(all, 3 * MS).map(([, l]) => l)).toEqual(['undefined', 'undefined']);
    all.push(...power(b, true, 4 * MS));
    expect(d7After(all, 4 * MS)).toEqual([
      [4 * MS, 0],
      [fall, 0],
    ]);
  });
});

/** The bench's engine session (private), to count or fail its solves. */
const sessionOf = (b: SessionBench) => (b as unknown as { session: EngineSession }).session;

describe('HC-SR04 bridge: the solve that restores the present state is checked (QA note on #264)', () => {
  it('a refused restore solve stops the run instead of being ignored', () => {
    const b = bench();
    b.setDrive('D8', 'output-high');
    b.solve(1 * MS);
    b.setDrive('D8', 'output-low');
    // The falling edge: the bench's solve, one per planned edge (rise, fall), then the restore.
    const session = sessionOf(b);
    const real = session.solve.bind(session);
    let calls = 0;
    vi.spyOn(session, 'solve').mockImplementation(() => {
      const outcome = real();
      if (++calls !== 4) return outcome;
      const { snapshotId, snapshotRevision, appliedRevision, engineVersion } = outcome;
      return {
        ok: false,
        snapshotId,
        snapshotRevision,
        appliedRevision,
        engineVersion,
        error: { code: 'singular_circuit', components: [] },
      };
    });
    let error: unknown;
    try {
      b.solve(1 * MS + 10 * US);
    } catch (e) {
      error = e;
    }
    expect(calls).toBe(4);
    expect(error).toBeInstanceOf(SessionBenchError);
    expect((error as SessionBenchError).code).toBe('circuit_refused');
    expect((error as SessionBenchError).engine?.code).toBe('singular_circuit');
  });
});

/** The worker's closed loop (onPad -> solve -> scheduleInput), on a bare host with a chosen step. */
function hostRun(
  stepNs: number,
  untilNs: number,
  /** Each pad event: its time, pad, drive, and how many engine solves it cost. */
  events?: { timeNs: number; pad: string; drive: string; solves: number }[],
): string[] {
  const b = new SessionBench(sonarCircuit().circuit);
  const session = sessionOf(b);
  const real = session.solve.bind(session);
  let solves = 0;
  vi.spyOn(session, 'solve').mockImplementation(() => (solves++, real()));
  let text = '';
  const apply = (s: ReturnType<SessionBench['solve']>, timeNs: number) => {
    for (const p of s.pads) host.scheduleInput(p.pad, p.level, timeNs);
    for (const x of s.scheduled) host.scheduleInput(x.pad, x.level, x.atNs);
  };
  const host: UnoHost = new UnoHost({
    onPad: (e) => {
      if (!b.has(e.pad)) return;
      const before = solves;
      b.setDrive(e.pad, e.drive);
      apply(b.solve(e.timeNs), e.timeNs);
      events?.push({ timeNs: e.timeNs, pad: e.pad, drive: e.drive, solves: solves - before });
    },
    onSerial: (bytes) => (text += String.fromCharCode(bytes[0]!)),
  });
  host.load(parseIntelHex(fixtureHexText('pulse_in'), 0x8000));
  apply(b.solve(0), 0);
  while (host.timeNs < untilNs) host.runUntil(Math.min(untilNs, host.timeNs + stepNs));
  return text.split('\r\n').slice(0, -1);
}

/**
 * pulseIn's counting loop loses the cycles of every Timer 0 interrupt inside the pulse (one per
 * 1024 us, about 6 us each; uno-pulse-in.test.ts measured 5824 us -> 5788 us): the printed width is
 * up to 6 x 6 us short for a 5.8 ms pulse. Measured 2026-12-10 (virtual time, any PC): 5788 or
 * 5794 us (-36 / -30) depending on where the echo falls against the Timer 0 ticks. Bound -40/+1 us,
 * frozen from that run.
 */
const PRINTED_LOW_US = 40;
const PRINTED_HIGH_US = 1;

describe('HC-SR04 bridge + pulse_in fixture (real Arduino-core hex, D8 trig, D7 echo)', () => {
  it('the printed width does not depend on the run-step size', () => {
    const coarse = hostRun(1 * MS, 40 * MS);
    expect(coarse.length).toBeGreaterThanOrEqual(2);
    for (const step of [37 * US, 40 * MS]) expect(hostRun(step, 40 * MS)).toEqual(coarse);
    const us = Number(coarse[0]);
    expect(us).toBeGreaterThanOrEqual(5824 - PRINTED_LOW_US);
    expect(us).toBeLessThanOrEqual(5824 + PRINTED_HIGH_US);
  });

  /**
   * Measured 2026-12-10 (follow-up item 5; virtual time, so the same on any PC), not optimised:
   * engine solves per pad edge. pulse_in's loop makes three D8 edges per measurement (pinMode low,
   * trigger high, trigger low) and none while the echo is pending (pulseIn only reads D7):
   *   - an edge with no response pending: 1 solve (the bench's own);
   *   - the trigger's falling edge: 4 = the bench's solve + 1 per planned edge (rise, fall) + 1 to
   *     restore the present state;
   *   - an edge while the echo is high (only the fall still pending): 3 = 1 + 1 + 1 (bench test).
   * In general 2 + (pending edges of every module) while a response is pending, else 1.
   */
  it('measured: engine solves per pad edge around an echo (a number to watch)', () => {
    const events: { timeNs: number; pad: string; drive: string; solves: number }[] = [];
    hostRun(1 * MS, 40 * MS, events);
    expect(events.map((e) => `${e.drive}:${e.solves}`)).toEqual([
      'output-low:1',
      'output-high:1',
      'output-low:4',
      'output-high:1',
      'output-low:4',
    ]);
    const b = bench();
    trigger(b, 1 * MS, 10 * US);
    const session = sessionOf(b);
    const real = session.solve.bind(session);
    let solves = 0;
    vi.spyOn(session, 'solve').mockImplementation(() => (solves++, real()));
    b.setDrive('D8', 'output-high');
    b.solve(3 * MS); // inside the echo (1.21 ms - 7.03 ms): a busy trigger edge
    expect(solves).toBe(3);
  });

  it('end to end through the Uno Worker session: duration / 58 = 100 cm (+-1)', () => {
    const clock = new FakeClock(0.05);
    const out: UnoWorkerMessage[] = [];
    const session = new UnoWorkerSession((m) => out.push(m), clock);
    const { circuit, sonar } = sonarCircuit();
    session.handle({ type: 'start', hex: fixtureHexText('pulse_in'), circuit });
    clock.runUntil(400);
    expect(out.filter((m) => m.type === 'fault')).toEqual([]);
    const text = out
      .filter((m): m is Extract<UnoWorkerMessage, { type: 'serial' }> => m.type === 'serial')
      .map((m) => String.fromCharCode(...m.bytes))
      .join('');
    const lines = text.split('\r\n').slice(0, -1).map(Number);
    expect(lines.length).toBeGreaterThanOrEqual(2);
    for (const us of lines) {
      expect(us).toBeGreaterThanOrEqual(5824 - PRINTED_LOW_US);
      expect(us).toBeLessThanOrEqual(5824 + PRINTED_HIGH_US);
      expect(Math.abs(Math.floor(us / 58) - 100)).toBeLessThanOrEqual(1);
    }
    const posted = out.filter(
      (m): m is Extract<UnoWorkerMessage, { type: 'distanceSensors' }> =>
        m.type === 'distanceSensors',
    );
    expect(posted.length).toBeGreaterThan(0);
    expect(posted.at(-1)!.sensors[0]).toMatchObject({ id: sonar, powered: true, response: 'echo' });
  });
});

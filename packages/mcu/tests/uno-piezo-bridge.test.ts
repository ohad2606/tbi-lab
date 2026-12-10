/**
 * PLAN-UNO Phase 6 S3 (tone half, lesson EX-05, DEC-60(3)): a passive piezo of the student's
 * circuit on the in-browser Uno sounds at the frequency the sketch drives it with.
 *
 * End to end on the EXISTING tone_out fixture (no new hex, DEC-64): tone(8, 440) for 300 ms then
 * noTone(8); 100 ms later tone(9, 1000, 100). The core's arithmetic gives 440.14 Hz (half period
 * 142 x 128 cycles) and 1000 Hz (250 x 32 cycles), uno-tone.test.ts. Acceptance (PHASE6-LIBRARIES
 * Q5, EX-05): the shown pitch within 2 % of 440 Hz; silent within two periods after noTone() and
 * after the duration ends. The melody's notes (262/294/330/349 Hz) are not in the fixture: they
 * are checked with synthetic edges at the core's own Timer 2 periods.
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
import type { ComponentResult, McuPinAttachment } from '@tbi-lab/engine';
import {
  PIEZO_EDGE_SLACK_CYCLES,
  SessionBench,
  UNO_BOARD_ID,
  UnoHost,
  UnoPiezoBridge,
  UnoWorkerSession,
  parseIntelHex,
  type PadEvent,
  type UnoCircuit,
  type UnoPiezoState,
  type UnoWorkerMessage,
} from '../src/index.js';
import { FakeClock, MS, fixtureHexText } from './helpers.js';

const CYCLE_NS = 62.5;
const SLACK_NS = PIEZO_EDGE_SLACK_CYCLES * CYCLE_NS;

/** Piezo PZ_D8 on D8 and PZ_D9 on D9, both negative leads on GND1. */
function piezoCircuit(): { circuit: UnoCircuit; d8: string; d9: string } {
  let doc: ProjectDocument = createProject({
    projectId: 'prj_piezo',
    deviceId: 'd',
    name: 'Piezo',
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
  set('PSU1', 'outputEnabled', false);
  const d8 = add('component.piezo_passive');
  const d9 = add('component.piezo_passive');
  wire(`${d8}.negative`, 'GND1.ref');
  wire(`${d9}.negative`, 'GND1.ref');
  const pins: McuPinAttachment[] = [
    { gpio: 8, component: d8, terminal: 'positive' },
    { gpio: 9, component: d9, terminal: 'positive' },
  ];
  return { circuit: { board: UNO_BOARD_ID, snapshot: createSnapshot(doc), pins }, d8, d9 };
}

interface Sample {
  readonly timeNs: number;
  readonly states: Readonly<Record<string, UnoPiezoState>>;
}

/** The host and the bench as the Worker joins them (every wired pad edge solved), sampled each ms. */
function runToneOut(untilNs: number) {
  const { circuit, d8, d9 } = piezoCircuit();
  const bench = new SessionBench(circuit);
  const pads: PadEvent[] = [];
  const solved: { timeNs: number; components: Readonly<Record<string, ComponentResult>> }[] = [];
  const warnings: unknown[] = [];
  const host = new UnoHost({
    onPad: (e) => {
      pads.push(e);
      if (!bench.has(e.pad)) return;
      bench.setDrive(e.pad, e.drive);
      const s = bench.solve(e.timeNs);
      solved.push({ timeNs: e.timeNs, components: s.components });
      warnings.push(...s.warnings);
    },
  });
  host.load(parseIntelHex(fixtureHexText('tone_out'), 0x8000));
  bench.solve(0);
  const samples: Sample[] = [];
  while (host.timeNs < untilNs) {
    host.runUntil(host.timeNs + MS);
    const t = host.timeNs;
    samples.push({
      timeNs: t,
      states: Object.fromEntries(bench.piezoStates(t).map((s) => [s.id, s])),
    });
  }
  const rises = (pad: string) =>
    pads.filter((p) => p.pad === pad && p.drive === 'output-high').map((p) => p.timeNs);
  return { d8, d9, samples, solved, warnings, rises };
}

describe('passive piezo on the Uno session: tone_out end to end', () => {
  let r: ReturnType<typeof runToneOut>;
  beforeAll(() => {
    r = runToneOut(700 * MS);
  });
  const between = (from: number, to: number) =>
    r.samples.filter((s) => s.timeNs >= from && s.timeNs < to);

  it('tone(8, 440): sounds at 440.14 Hz, within 2 % of 440 and within its own tolerance', () => {
    const exact = 1e9 / 2_272_000;
    const playing = between(10 * MS, 300 * MS).map((s) => s.states[r.d8]!);
    expect(playing.length).toBeGreaterThan(280);
    for (const st of playing) {
      expect(st.drive).toBe('tone');
      expect(st.sounding).toBe(true);
      expect(Math.abs(st.frequencyHz! - 440) / 440).toBeLessThanOrEqual(0.02);
      expect(Math.abs(st.frequencyHz! - exact)).toBeLessThanOrEqual(st.toleranceHz!);
      // 8 us of a 2272 us period: about 1.55 Hz.
      expect(st.toleranceHz!).toBeCloseTo((exact * SLACK_NS) / (2_272_000 - SLACK_NS), 1);
      expect(st.amplitudeVpp!).toBeGreaterThan(4.9);
    }
    // The other piezo is on D9, an input until tone(9) at 400 ms: its net is driven by nothing.
    for (const s of between(0, 400 * MS)) {
      expect(s.states[r.d9]!.drive).toBe('undefined');
      expect(s.states[r.d9]!.sounding).toBe(false);
    }
  });

  it('noTone(8): silent within two periods of the last rising edge', () => {
    const last = r.rises('D8').at(-1)!;
    expect(last).toBeGreaterThan(300 * MS);
    const after = r.samples.filter((s) => s.timeNs >= last + 2 * 2_272_000);
    expect(after.length).toBeGreaterThan(0);
    for (const s of after) {
      expect(s.states[r.d8]!.sounding).toBe(false);
      expect(s.states[r.d8]!.frequencyHz).toBeNull();
    }
    // Pin LOW afterwards: no voltage, no edges for 50 ms -> 'none'.
    for (const s of between(last + 60 * MS, 700 * MS)) expect(s.states[r.d8]!.drive).toBe('none');
  });

  it('tone(9, 1000, 100): sounds at 1000 Hz, then stops by itself within two periods', () => {
    const rises = r.rises('D9');
    const [first, last] = [rises[0]!, rises.at(-1)!];
    const playing = between(first + 3 * MS, last).map((s) => s.states[r.d9]!);
    expect(playing.length).toBeGreaterThan(90);
    for (const st of playing) {
      expect(st.sounding).toBe(true);
      expect(Math.abs(st.frequencyHz! - 1000)).toBeLessThanOrEqual(st.toleranceHz!);
    }
    for (const s of r.samples.filter((x) => x.timeNs >= last + 2 * 1_000_000))
      expect(s.states[r.d9]!.sounding).toBe(false);
  });

  it('each solve carries the measured drive in the piezo result; no rating rows', () => {
    const mid = r.solved.find((s) => s.timeNs > 150 * MS)!;
    expect(mid.components[r.d8]!.state).toMatchObject({ drive: 'tone', sounding: true });
    expect(mid.components[r.d8]!.current).toBe(0);
    expect(r.warnings).toEqual([]);
  });
});

describe('passive piezo on the Uno Worker', () => {
  it("posts 'piezos' when the drive changes: 440 Hz, then silent, then 1000 Hz, then silent", () => {
    const { circuit, d8, d9 } = piezoCircuit();
    const clock = new FakeClock(0.05);
    const out: UnoWorkerMessage[] = [];
    const session = new UnoWorkerSession((m) => out.push(m), clock);
    session.handle({ type: 'start', hex: fixtureHexText('tone_out'), circuit });
    clock.runUntil(1000);
    expect(out.filter((m) => m.type === 'fault')).toEqual([]);
    const posts = out.filter(
      (m): m is Extract<UnoWorkerMessage, { type: 'piezos' }> => m.type === 'piezos',
    );
    // Posted only on change: the last is both piezos back to 'none' after the 1 kHz tone (ends
    // at about 500 ms; its last edge plus the 50 ms click window).
    const last = posts.at(-1)!;
    expect(last.timeNs).toBeGreaterThan(550 * MS);
    expect(last.piezos.map((p) => p.drive)).toEqual(['none', 'none']);
    const pitches = (id: string) => {
      const seq: (number | null)[] = [];
      for (const m of posts) {
        const st = m.piezos.find((p) => p.id === id)!;
        const f = st.sounding ? Math.round(st.frequencyHz!) : null;
        if (seq.at(-1) !== f) seq.push(f);
      }
      return seq;
    };
    expect(pitches(d8)).toEqual([null, 440, null]);
    expect(pitches(d9)).toEqual([null, 1000, null]);
  });
});

describe('passive piezo between two driven pads (D8 and D9, antiphase)', () => {
  it('the pitch is the drive frequency and the swing across it is about 2 x 5 V', () => {
    let doc: ProjectDocument = createProject({
      projectId: 'prj_piezo2',
      deviceId: 'd',
      name: 'Piezo2',
      appVersion: '0',
    });
    const r = addComponent(doc, 'component.piezo_passive', { x: 200, y: 400 });
    if (!r.ok) throw new Error(r.error);
    doc = r.doc;
    const w = addWire(
      doc,
      { kind: 'terminal', component: 'PSU1', terminal: 'negative' },
      { kind: 'terminal', component: 'GND1', terminal: 'ref' },
    );
    if (!w.ok) throw new Error(w.error);
    const off = setParam(w.doc, 'PSU1', 'outputEnabled', false);
    if (!off.ok) throw new Error(off.error);
    const bench = new SessionBench({
      board: UNO_BOARD_ID,
      snapshot: createSnapshot(off.doc),
      pins: [
        { gpio: 8, component: r.id, terminal: 'positive' },
        { gpio: 9, component: r.id, terminal: 'negative' },
      ],
    });
    // One port write (PB0, PB1 together) is two pad events at the same cycle, solved in turn:
    // the first leaves both pads at one level for a moment (0 V across), the second completes it.
    const half = 142 * 128 * CYCLE_NS; // the core's 440.14 Hz
    let t = 0;
    for (let i = 0; i < 12; i++, t += half) {
      const d8High = i % 2 === 0;
      bench.setDrive('D8', d8High ? 'output-high' : 'output-low');
      bench.solve(t);
      bench.setDrive('D9', d8High ? 'output-low' : 'output-high');
      bench.solve(t);
    }
    const st = bench.piezoStates(t - 1).find((s) => s.id === r.id)!;
    expect(st).toMatchObject({ drive: 'tone', sounding: true });
    expect(st.frequencyHz).toBeCloseTo(1e9 / (2 * half), 6);
    // +V_OH to -V_OH across the piezo (no load at DC: the pads sit at the rails).
    expect(st.amplitudeVpp!).toBeGreaterThan(2 * 4.9);
    expect(st.amplitudeVpp!).toBeLessThanOrEqual(10 + 1e-9);
  });
});

// ---------------------------------------------------------------------------------------------
// Synthetic edges: the bridge alone, fed solved terminal potentials at chosen virtual times.

const result = (positive: number | null, negative: number | null = 0): ComponentResult => ({
  id: 'BZ1',
  type: 'component.piezo_passive',
  current: 0,
  voltage: positive !== null && negative !== null ? positive - negative : null,
  terminals: { positive, negative },
  state: { sounding: false },
});

function bridge() {
  const { circuit, d8 } = piezoCircuit();
  const b = new UnoPiezoBridge(circuit.snapshot);
  let t = 0;
  const at = (timeNs: number, positive: number | null, negative: number | null = 0) => {
    t = timeNs;
    b.observe(timeNs, { [d8]: { ...result(positive, negative), id: d8 } });
  };
  const state = (timeNs = t) => b.states(timeNs).find((s) => s.id === d8)!;
  /** A 0/5 V square wave of `halfCycles` per half period, `periods` long, from `startNs`. */
  const square = (startNs: number, halfCycles: number, periods: number) => {
    const half = halfCycles * CYCLE_NS;
    for (let i = 0; i < periods; i++) {
      at(startNs + 2 * i * half, 5);
      at(startNs + (2 * i + 1) * half, 0);
    }
    return startNs + 2 * periods * half;
  };
  return { b, at, state, square };
}

/**
 * EX-05's melody at the core's Timer 2 settings (Tone.cpp: prescaler 128 below ~490 Hz at
 * 16 MHz, OCR2A = F_CPU / f / 2 / 128 - 1): half period (OCR2A + 1) x 128 cycles.
 */
const NOTES: [number, number][] = [262, 294, 330, 349].map((f) => [
  f,
  (Math.floor(16e6 / f / 2 / 128 - 1) + 1) * 128,
]);

describe('piezo bridge with synthetic edges', () => {
  it("EX-05's notes (262, 294, 330, 349 Hz, 400 ms each) are each shown within 2 %", () => {
    const { square, state } = bridge();
    let t = 1 * MS;
    for (const [f, half] of NOTES) {
      const end = square(t, half, Math.round((400 * MS) / (2 * half * CYCLE_NS)));
      const st = state(end - 1);
      expect(st.drive, `${f} Hz`).toBe('tone');
      expect(st.sounding).toBe(true);
      expect(Math.abs(st.frequencyHz! - f) / f, `${f} Hz`).toBeLessThanOrEqual(0.02);
      expect(st.frequencyHz).toBeCloseTo(16e6 / (2 * half), 6);
      t = end;
    }
    // After the last note: silent within two periods of its last rising edge.
    const lastHalf = NOTES.at(-1)![1] * CYCLE_NS;
    expect(state(t + 4 * lastHalf - 2 * lastHalf + 1).sounding).toBe(false);
  });

  it('a changed pitch is not averaged: the old tone is withdrawn, the new one confirmed', () => {
    const { square, state } = bridge();
    const end = square(0, NOTES[0]![1], 10);
    expect(state().frequencyHz).toBeCloseTo(16e6 / (2 * NOTES[0]![1]), 6);
    // The new period is seen at the second rising edge of the new note: withdrawn there.
    const h1 = NOTES[1]![1] * CYCLE_NS;
    square(end, NOTES[1]![1], 2);
    expect(state().drive).toBe('clicks');
    expect(state().frequencyHz).toBeNull();
    // Confirmed at the next rising edge (two equal periods in a row).
    square(end + 4 * h1, NOTES[1]![1], 1);
    expect(state().frequencyHz).toBeCloseTo(16e6 / (2 * NOTES[1]![1]), 6);
  });

  it("'none', 'static', 'undefined', and a lead swapped onto the pad", () => {
    const { at, state } = bridge();
    at(0, 0);
    expect(state()).toMatchObject({ drive: 'none', sounding: false, frequencyHz: null });
    at(1 * MS, 5);
    expect(state().drive).toBe('clicks');
    expect(state(200 * MS).drive).toBe('static');
    at(300 * MS, 5, null);
    expect(state()).toMatchObject({ drive: 'undefined', sounding: false, amplitudeVpp: null });
    // Driven on the negative lead (positive to GND): the voltage across is negative, still a tone.
    const half = 2272 * 500; // 440 Hz
    for (let i = 0; i < 6; i++) {
      at(400 * MS + 2 * i * half, 0, 5);
      at(400 * MS + (2 * i + 1) * half, 0, 0);
    }
    expect(state()).toMatchObject({ drive: 'tone', sounding: true });
    expect(state().amplitudeVpp).toBeCloseTo(5, 9);
  });

  it('a steady 10 Hz drive is a measured tone outside the response curve: not claimed to sound', () => {
    const { square, state } = bridge();
    square(0, 800_000, 4); // 10 Hz
    expect(state()).toMatchObject({ drive: 'tone', sounding: false });
    expect(state().frequencyHz).toBeCloseTo(10, 9);
  });

  // Follow-ups of #268 (QA gaps).
  it('a 25 % duty drive (440 Hz) is the same pitch: the period is rise to rise', () => {
    const { at, state } = bridge();
    const period = 2 * 142 * 128 * CYCLE_NS; // the core's 440.14 Hz
    for (let i = 0; i < 6; i++) {
      at(1 * MS + i * period, 5);
      at(1 * MS + i * period + period / 4, 0);
    }
    expect(state()).toMatchObject({ drive: 'tone', sounding: true });
    expect(state().frequencyHz).toBeCloseTo(1e9 / period, 6);
    expect(state().toleranceHz).toBeCloseTo(((1e9 / period) * SLACK_NS) / (period - SLACK_NS), 9);
    expect(state().amplitudeVpp).toBeCloseTo(5, 9);
  });

  it('above 20 kHz: measured, not claimed to sound; toleranceHz stays finite', () => {
    // 25 kHz (half period 320 cycles): f d / (T - d) = 25 kHz x 8 us / 32 us = 6.25 kHz.
    const a = bridge();
    a.square(0, 320, 4);
    expect(a.state()).toMatchObject({ drive: 'tone', sounding: false });
    expect(a.state().frequencyHz).toBeCloseTo(25_000, 6);
    expect(a.state().toleranceHz).toBeCloseTo(6250, 6);
    // 200 kHz (half period 40 cycles, T = 5 us < d = 8 us): the allowance bounds nothing from
    // above, so the bound is the core's: a pad changes at most once per cycle, f <= 8 MHz.
    const b = bridge();
    b.square(0, 40, 4);
    expect(b.state()).toMatchObject({ drive: 'tone', sounding: false });
    expect(b.state().frequencyHz).toBeCloseTo(200_000, 6);
    expect(b.state().toleranceHz).toBeCloseTo(8e6 - 200_000, 6);
    // At exactly T = d + 2 cycles (130 cycles) both bounds meet; never Infinity or negative.
    for (const half of [64, 65, 66, 1, 2]) {
      const c = bridge();
      c.square(0, half, 4);
      const tol = c.state().toleranceHz!;
      expect(Number.isFinite(tol), `half ${half}`).toBe(true);
      expect(tol, `half ${half}`).toBeGreaterThanOrEqual(0);
    }
  });

  it('refuses time that runs backwards', () => {
    const { at, state } = bridge();
    at(5 * MS, 0);
    expect(() => state(4 * MS)).toThrow(/backwards/);
  });
});

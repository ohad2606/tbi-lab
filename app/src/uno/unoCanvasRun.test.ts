/**
 * PLAN-UNO Phase 7 S2 part 2: the Uno run reaches the canvas through the store's sim state. A fake
 * Worker feeds synthetic messages to the run host (`UnoSimHost`); a real `UnoWorkerSession` with the
 * Arduino-core fixtures proves the over-current wording and the fault for an LED without a resistor.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  UnoWorkerSession,
  type RunLoopClock,
  type UnoWorkerMessage,
  type UnoWorkerRequest,
} from '@tbi-lab/mcu';
import { LOCALES, translate } from '../i18n/i18n.js';
import { ratingRow } from '../sim/format.js';
import { warningsFor } from '../sim/ratings.js';
import { UnoDoc, ledOnD13, ohm } from '../../tests/uno-circuit-doc.js';
import { faultText } from './faults.js';
import { toUnoCircuit, isUnoCircuitError } from './toUnoCircuit.js';
import { UnoSimHost } from './unoSimHost.js';
import { SOLVED_INTERVAL_MS, UnoSimulation, type UnoWorkerLike } from './unoSimulation.js';

const loc = (code: string) => LOCALES.find((l) => l.code === code)!;

class FakeWorker implements UnoWorkerLike {
  sent: UnoWorkerRequest[] = [];
  onmessage: UnoWorkerLike['onmessage'] = null;
  onerror: UnoWorkerLike['onerror'] = null;
  postMessage(m: UnoWorkerRequest) {
    this.sent.push(m);
  }
  terminate() {}
  emit(m: UnoWorkerMessage) {
    this.onmessage?.({ data: m });
  }
}

const solved = (led: string, current: number, extra: Partial<UnoWorkerMessage> = {}) =>
  ({
    type: 'solved',
    timeNs: 0,
    pads: [],
    analog: [],
    components: { [led]: { current, voltage: 2, terminals: {}, power: 0 } },
    warnings: [],
    ...extra,
  }) as unknown as UnoWorkerMessage;

function withButton() {
  const { d, uno, led } = ledOnD13();
  const sw = d.add('component.push_button');
  d.wire(`${uno}.d2`, `${sw}.a`).wire(`${sw}.b`, `${uno}.gnd`);
  return { doc: d.doc, led, sw };
}

describe('UnoSimHost: the canvas sees the Uno run as an ordinary run', () => {
  beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
  afterEach(() => vi.useRealTimers());

  async function started() {
    const w = new FakeWorker();
    const sim = new UnoSimulation({ createWorker: () => w, loadHex: async () => ':00000001FF' });
    const host = new UnoSimHost(sim);
    const { doc, led, sw } = withButton();
    await host.run(doc);
    return { w, sim, host, doc, led, sw };
  }

  it('sends the student circuit, and is "starting" until the first solve', async () => {
    const { w, host } = await started();
    const start = w.sent[0] as Extract<UnoWorkerRequest, { type: 'start' }>;
    expect(start.circuit?.pins.map((p) => p.gpio)).toEqual([2, 13]);
    expect(host.state.status).toBe('starting');
    w.emit({ type: 'state', state: 'running', timeNs: 0 });
    expect(host.state.status).toBe('starting');
  });

  it('a run with no canvas circuit is "running" at once, never stuck at "starting"', async () => {
    const w = new FakeWorker();
    const sim = new UnoSimulation({ createWorker: () => w, loadHex: async () => ':00000001FF' });
    const host = new UnoSimHost(sim);
    await sim.run(); // the bare board (and the bench's own pot / servo circuits take this path too)
    expect(host.state.status).toBe('starting'); // the Worker has not said it runs yet
    w.emit({ type: 'state', state: 'running', timeNs: 0 });
    const s = host.state;
    expect(s.status).toBe('running');
    if (s.status === 'running') expect(s.outcome).toMatchObject({ ok: true, components: {} });
    host.stop();
    expect(host.state.status).toBe('stopped');
  });

  it('the solved LED current drives outcome.components, at most 10 times a second', async () => {
    const { w, host, led } = await started();
    w.emit({ type: 'state', state: 'running', timeNs: 0 });
    w.emit(solved(led, 0.0116));
    const s = host.state;
    if (s.status !== 'running' || !s.outcome.ok) throw new Error('not running');
    expect(s.outcome.components[led]!.current).toBe(0.0116);
    expect(host.state).toBe(s); // stable between reads
    w.emit(solved(led, 0));
    expect(host.state).toBe(s); // inside the 100 ms window: held
    vi.advanceTimersByTime(SOLVED_INTERVAL_MS);
    const s2 = host.state;
    if (s2.status !== 'running' || !s2.outcome.ok) throw new Error('not running');
    expect(s2.outcome.components[led]!.current).toBe(0);
  });

  it('a button press reaches the Worker as input and is reported as pressed; Stop drops it', async () => {
    const { w, host, sw, led } = await started();
    expect(host.momentary(sw, true)).toBe(false); // not running yet: nothing queued
    w.emit({ type: 'state', state: 'running', timeNs: 0 });
    w.emit(solved(led, 0));
    expect(host.momentary(sw, true)).toBe(true);
    expect(w.sent.at(-1)).toEqual({ type: 'momentary', component: sw, pressed: true });
    const s = host.state;
    expect(s.status === 'running' && s.pressed).toEqual([sw]);
    expect(host.momentary(sw, false)).toBe(true);
    expect(w.sent.at(-1)).toEqual({ type: 'momentary', component: sw, pressed: false });
    host.momentary(sw, true);
    host.stop();
    expect(host.state).toEqual({ status: 'stopped' });
    expect(w.sent.at(-1)).toEqual({ type: 'stop' });
  });

  it('a fault is not an outcome: the canvas state is stopped', async () => {
    const { w, host } = await started();
    w.emit({ type: 'fault', code: 'pad_current_over_abs_max', timeNs: 0 });
    expect(host.state).toEqual({ status: 'stopped' });
    expect(host.sim.view.fault).toBe('pad_current_over_abs_max');
  });

  it("the Worker's rating rows are what warningsFor returns for the outcome", async () => {
    const { w, host, doc, led } = await started();
    w.emit({ type: 'state', state: 'running', timeNs: 0 });
    const row = { component: 'x', code: 'led_forward_current' } as never;
    w.emit(solved(led, 0.03, { warnings: [row] }));
    const s = host.state;
    if (s.status !== 'running' || !s.outcome.ok) throw new Error('not running');
    expect(warningsFor(doc, s.outcome)).toEqual([row]);
  });
});

// ---- the real Worker logic -------------------------------------------------------------------

const hex = (name: string) =>
  readFileSync(
    new URL(`../../../packages/mcu/tests/fixtures/${name}/${name}.hex`, import.meta.url),
    'utf8',
  );
class Clock implements RunLoopClock {
  t = 0;
  private q: { at: number; fn: () => void }[] = [];
  now() {
    const t = this.t;
    this.t += 0.05;
    return t;
  }
  defer(fn: () => void, ms: number) {
    this.q.push({ at: this.t + ms, fn });
  }
  runUntil(ms: number) {
    while (this.q.length && this.t < ms) {
      this.q.sort((a, b) => a.at - b.at);
      const n = this.q.shift()!;
      this.t = Math.max(this.t, n.at);
      n.fn();
    }
  }
}
function runReal(doc: UnoDoc['doc'], program: string, ms: number) {
  const c = toUnoCircuit(doc);
  if (isUnoCircuitError(c)) throw new Error(c.error);
  const out: UnoWorkerMessage[] = [];
  const clock = new Clock();
  const session = new UnoWorkerSession((m) => out.push(m), clock);
  session.handle({ type: 'start', hex: hex(program), circuit: c });
  clock.runUntil(ms);
  return out;
}

describe('over-current on D13 (real Worker logic)', () => {
  it('a 100 ohm resistor: a pad row names D13 (HE and EN), the run goes on', () => {
    const d = new UnoDoc();
    const { r } = ledOnD13(d);
    d.doc = (() => {
      const comp = d.doc.components.map((c) =>
        c.id === r ? { ...c, params: { resistance: ohm(100) } } : c,
      );
      return { ...d.doc, components: comp };
    })();
    const out = runReal(d.doc, 'blink', 1200);
    expect(out.filter((m) => m.type === 'fault')).toEqual([]);
    const rows = out
      .flatMap((m) => (m.type === 'solved' ? m.warnings : []))
      .filter((w) => w.gpio !== undefined);
    expect(rows.length).toBeGreaterThan(0);
    const en = ratingRow(loc('en'), rows[0]!);
    expect(en).toMatch(/D13/);
    const he = ratingRow(loc('he'), rows[0]!);
    expect(he).toMatch(/D13/);
  });

  it('no resistor: the run stops with pad_current_over_abs_max and a specific text in both languages', () => {
    const d = new UnoDoc();
    const uno = d.add('board.arduino_uno_r3');
    const led = d.add('component.led');
    d.wire(`${uno}.d13`, `${led}.anode`).wire(`${led}.cathode`, `${uno}.gnd`);
    const out = runReal(d.doc, 'blink', 1200);
    const fault = out.find((m) => m.type === 'fault');
    expect(fault).toMatchObject({ code: 'pad_current_over_abs_max' });
    for (const lang of ['en', 'he'] as const) {
      const text = faultText((k, p) => translate(loc(lang), k, p), 'pad_current_over_abs_max');
      expect(text).not.toBe(translate(loc(lang), 'uno.fault.unknown'));
      expect(text).toMatch(/D13/);
    }
  });
});

describe('UnoSimHost.control: the canvas potentiometer moves while the program runs', () => {
  const hex = readFileSync(
    new URL(
      '../../../packages/mcu/tests/fixtures/analog_serial/analog_serial.hex',
      import.meta.url,
    ),
    'utf8',
  );
  class Clock implements RunLoopClock {
    t = 0;
    private q: { at: number; fn: () => void }[] = [];
    now() {
      return (this.t += 0.05);
    }
    defer(fn: () => void, ms: number) {
      this.q.push({ at: this.t + ms, fn });
    }
    runFor(ms: number) {
      const end = this.t + ms;
      while (this.q.length > 0 && this.t < end) {
        this.q.sort((a, b) => a.at - b.at);
        const n = this.q.shift()!;
        this.t = Math.max(this.t, n.at);
        n.fn();
      }
    }
  }

  /** Uno + 5 V supply + pot (ends GND / 5 V, wiper A0), A3 on the rail: what the lesson builds. */
  function potDoc() {
    const d = new UnoDoc();
    const uno = d.add('board.arduino_uno_r3');
    const psu = d.add('instrument.lab_psu', {
      setpointVoltage: { value: 5, unit: 'volt' },
      currentLimit: { value: 0.1, unit: 'ampere' },
      outputEnabled: true,
    });
    const pot = d.add('component.potentiometer');
    d.wire(`${psu}.negative`, `${uno}.gnd`)
      .wire(`${psu}.positive`, `${pot}.b`)
      .wire(`${pot}.a`, `${uno}.gnd`)
      .wire(`${pot}.wiper`, `${uno}.a0`)
      .wire(`${psu}.positive`, `${uno}.a3`);
    return { doc: d.doc, pot, led: d.add('component.led') };
  }

  function rig() {
    const clock = new Clock();
    let text = '';
    const sent: UnoWorkerRequest[] = [];
    const worker: UnoWorkerLike = {
      onmessage: null,
      onerror: null,
      terminate() {},
      postMessage(m) {
        sent.push(m);
        session.handle(m);
      },
    };
    const session = new UnoWorkerSession((m: UnoWorkerMessage) => {
      if (m.type === 'serial') text += new TextDecoder().decode(m.bytes);
      worker.onmessage?.({ data: m });
    }, clock);
    const frames = {
      queue: [] as (() => void)[],
      request(fn: () => void) {
        this.queue.push(fn);
        return this.queue.length;
      },
      cancel() {
        this.queue.length = 0;
      },
      /** The animation frame arrives. */
      tick() {
        const q = this.queue.splice(0);
        for (const f of q) f();
      },
    };
    const host = new UnoSimHost(
      new UnoSimulation({ createWorker: () => worker, loadHex: async () => hex }),
      frames,
    );
    const a0 = () => Number(text.split('\r\n').slice(0, -1).at(-1)!.split(' ')[0]);
    return { clock, host, sent, a0, frames };
  }

  it('a new wiper position changes what analogRead sees, with no restart', async () => {
    const { clock, host, sent, a0, frames } = rig();
    const { doc, pot } = potDoc();
    await host.run(doc);
    clock.runFor(60);
    expect(Math.abs(a0() - 512)).toBeLessThanOrEqual(2);
    const rev = doc.revision.localRevision;
    expect(host.control(pot, { params: { position: 100 } }, rev + 1)).toBe(true);
    frames.tick();
    clock.runFor(60);
    expect(a0()).toBeGreaterThanOrEqual(1020);
    expect(host.control(pot, { params: { position: 0 } }, rev + 2)).toBe(true);
    frames.tick();
    clock.runFor(60);
    expect(a0()).toBeLessThanOrEqual(3);
    expect(sent.filter((m) => m.type === 'start')).toHaveLength(1);
    expect(sent.filter((m) => m.type === 'control')).toHaveLength(2);
  });

  it('refuses a stale revision, other parts, other controls, and a stopped board', async () => {
    const { clock, host, sent, frames } = rig();
    const { doc, pot, led } = potDoc();
    const rev = doc.revision.localRevision;
    expect(host.control(pot, { params: { position: 10 } }, rev + 1)).toBe(false); // not running
    await host.run(doc);
    clock.runFor(10);
    expect(host.control(pot, { params: { position: 10 } }, rev)).toBe(false); // not newer
    expect(host.control(pot, { params: { position: 10 } }, rev + 1)).toBe(true);
    expect(host.control(pot, { params: { position: 20 } }, rev + 1)).toBe(false); // stale now
    expect(host.control(led, { params: { position: 20 } }, rev + 5)).toBe(false); // not a pot
    expect(host.control('nope', { params: { position: 20 } }, rev + 5)).toBe(false);
    expect(host.control(pot, { params: { gain: 2 } }, rev + 5)).toBe(false);
    expect(host.control(pot, { closed: true }, rev + 5)).toBe(false);
    expect(host.control(pot, { params: { position: NaN } }, rev + 5)).toBe(false);
    frames.tick();
    expect(sent.filter((m) => m.type === 'control')).toHaveLength(1);
    host.stop();
    expect(host.control(pot, { params: { position: 30 } }, rev + 9)).toBe(false);
  });

  it('refuses a position outside 0..100 (and NaN, Infinity): nothing is sent', async () => {
    const { clock, host, sent, frames } = rig();
    const { doc, pot } = potDoc();
    await host.run(doc);
    clock.runFor(10);
    const rev = doc.revision.localRevision;
    for (const bad of [-0.01, 100.01, 1000, -5, NaN, Infinity, -Infinity])
      expect(host.control(pot, { params: { position: bad } }, rev + 1)).toBe(false);
    frames.tick();
    expect(sent.filter((m) => m.type === 'control')).toHaveLength(0);
    expect(host.control(pot, { params: { position: 0 } }, rev + 1)).toBe(true); // edges are valid
    expect(host.control(pot, { params: { position: 100 } }, rev + 2)).toBe(true);
  });

  it('coalesces slider moves: one message per animation frame, the last value wins', async () => {
    const { clock, host, sent, a0, frames } = rig();
    const { doc, pot } = potDoc();
    await host.run(doc);
    clock.runFor(60);
    const rev = doc.revision.localRevision;
    const controls = () => sent.filter((m) => m.type === 'control');
    for (let i = 1; i <= 20; i++)
      expect(host.control(pot, { params: { position: i * 5 } }, rev + i)).toBe(true);
    expect(controls()).toHaveLength(0); // nothing yet: the frame has not come
    frames.tick();
    expect(controls()).toHaveLength(1);
    expect(controls()[0]).toMatchObject({
      component: pot,
      control: { params: { position: 100 } },
      projectRevision: rev + 20,
    });
    clock.runFor(60);
    expect(a0()).toBeGreaterThanOrEqual(1020);
    // a later frame is a new batch
    expect(host.control(pot, { params: { position: 50 } }, rev + 21)).toBe(true);
    frames.tick();
    expect(controls()).toHaveLength(2);
    // a move followed by Stop is never sent
    expect(host.control(pot, { params: { position: 10 } }, rev + 22)).toBe(true);
    host.stop();
    frames.tick();
    expect(controls()).toHaveLength(2);
  });
});

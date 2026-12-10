/**
 * PLAN-UNO Phase 7 S2a: the student's project document, through `toUnoCircuit`, solved by the Uno
 * Worker logic (`UnoWorkerSession`, in process, a fake clock) with real Arduino-core hex fixtures.
 * Lives under app/src/uno because only that folder may import @tbi-lab/mcu (check-boundaries).
 * Reference figures: packages/mcu/tests/uno-session-bench.test.ts (#241, stream B): D13 -> 220 ohm
 * -> red LED -> GND carries about 11.64 mA; the 40 ohm pad chord gives 5 - 40 * I at the pad.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { UnoWorkerSession, type RunLoopClock, type UnoWorkerMessage } from '@tbi-lab/mcu';
import { isUnoCircuitError, toUnoCircuit } from './toUnoCircuit.js';
import { UnoDoc, ledOnD13 } from '../../tests/uno-circuit-doc.js';

type Of<T extends UnoWorkerMessage['type']> = Extract<UnoWorkerMessage, { type: T }>;

const hex = (name: string) =>
  readFileSync(
    new URL(`../../../packages/mcu/tests/fixtures/${name}/${name}.hex`, import.meta.url),
    'utf8',
  );

/** Deterministic wall clock: each `now()` costs `costMs`; deferred callbacks run in order. */
class FakeClock implements RunLoopClock {
  t = 0;
  private queue: { at: number; fn: () => void }[] = [];
  constructor(private readonly costMs: number) {}
  now(): number {
    const t = this.t;
    this.t += this.costMs;
    return t;
  }
  defer(fn: () => void, ms: number): void {
    this.queue.push({ at: this.t + ms, fn });
  }
  runUntil(wallMs: number): void {
    while (this.queue.length > 0 && this.t < wallMs) {
      this.queue.sort((a, b) => a.at - b.at);
      const next = this.queue.shift()!;
      this.t = Math.max(this.t, next.at);
      next.fn();
    }
  }
}

function setup() {
  const clock = new FakeClock(0.05);
  const out: UnoWorkerMessage[] = [];
  const session = new UnoWorkerSession((m) => out.push(m), clock);
  const of = <T extends UnoWorkerMessage['type']>(type: T) =>
    out.filter((m): m is Of<T> => m.type === type);
  return { clock, session, of };
}
const pad = (m: Of<'solved'>, name: string) => m.pads.find((p) => p.pad === name)!;

function circuitOf(doc: UnoDoc['doc']) {
  const c = toUnoCircuit(doc);
  if (isUnoCircuitError(c)) throw new Error(c.error);
  return c;
}

describe('the student circuit from a project document runs on the Uno', () => {
  it('blink: LED on D13 through 220 ohm follows the program, about 11.6 mA when on', () => {
    const { d, led } = ledOnD13();
    const { clock, session, of } = setup();
    session.handle({ type: 'start', hex: hex('blink'), circuit: circuitOf(d.doc) });
    clock.runUntil(2100);
    expect(of('fault')).toEqual([]);
    const solved = of('solved');
    const on = solved.filter((m) => pad(m, 'D13').drive === 'output-high');
    const off = solved.slice(1).filter((m) => pad(m, 'D13').drive === 'output-low');
    expect(on.length).toBeGreaterThanOrEqual(2);
    expect(off.length).toBeGreaterThanOrEqual(2);
    for (const m of on) {
      const a = m.components[led]!.current!;
      expect(a).toBeGreaterThan(0.0112);
      expect(a).toBeLessThan(0.012);
      expect(pad(m, 'D13').volts).toBeCloseTo(5 - 40 * a, 9);
    }
    for (const m of off) expect(Math.abs(m.components[led]!.current!)).toBeLessThan(1e-9);
  });

  it('button_serial: a button on D2 to GND (INPUT_PULLUP) lights the LED on D13 while pressed', () => {
    const { d, led } = ledOnD13();
    const sw = d.add('component.push_button');
    d.wire(`${d.doc.components.find((c) => c.type === 'board.arduino_uno_r3')!.id}.d2`, `${sw}.a`);
    d.wire(`${sw}.b`, `${d.doc.components.find((c) => c.type === 'board.arduino_uno_r3')!.id}.gnd`);
    const { clock, session, of } = setup();
    session.handle({ type: 'start', hex: hex('button_serial'), circuit: circuitOf(d.doc) });
    clock.runUntil(50);
    expect(of('fault')).toEqual([]);
    expect(pad(of('solved').at(-1)!, 'D2').level).toBe(1); // open: pulled up
    session.handle({ type: 'momentary', component: sw, pressed: true });
    expect(pad(of('solved').at(-1)!, 'D2').level).toBe(0);
    clock.runUntil(100);
    const lit = of('solved').at(-1)!;
    expect(pad(lit, 'D13').drive).toBe('output-high');
    expect(lit.components[led]!.current).toBeGreaterThan(0.0112);
    session.handle({ type: 'momentary', component: sw, pressed: false });
    clock.runUntil(150);
    expect(pad(of('solved').at(-1)!, 'D13').drive).toBe('output-low');
  });
});

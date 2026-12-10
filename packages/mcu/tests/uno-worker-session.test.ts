/**
 * The Uno Worker protocol (start / reset / stop -> pad, circuit, state, speed, fault) and the paced
 * run loop, without a browser: `UnoWorkerSession` is everything the Worker entry does, driven here
 * by a deterministic fake wall clock.
 */
import { describe, expect, it } from 'vitest';
import { UnoWorkerSession, type UnoWorkerMessage } from '../src/index.js';
import { FakeClock, MS, blinkHexText } from './helpers.js';

type Of<T extends UnoWorkerMessage['type']> = Extract<UnoWorkerMessage, { type: T }>;

function setup(costMs: number) {
  const clock = new FakeClock(costMs);
  const out: UnoWorkerMessage[] = [];
  const session = new UnoWorkerSession((m) => out.push(m), clock);
  const of = <T extends UnoWorkerMessage['type']>(type: T) =>
    out.filter((m): m is Of<T> => m.type === type);
  return { clock, out, session, of };
}

describe('Uno worker session', () => {
  it('start: paced at real time, posts pad edges and the solved LED current', () => {
    const { clock, out, session, of } = setup(0.05); // 1 ms of virtual time costs 0.05 ms: a fast PC
    session.handle({ type: 'start', hex: blinkHexText() });
    expect(out[0]).toEqual({ type: 'state', state: 'running', timeNs: 0 });
    clock.runUntil(2600);
    const lastSpeed = of('speed').at(-1)!; // posted at most 500 ms + one slice before the end
    expect(lastSpeed.timeNs / MS).toBeGreaterThan(2000);
    expect(lastSpeed.timeNs / MS).toBeLessThan(2602); // virtual never leads wall by more than a step
    const pads = of('pad');
    expect(pads.every((p) => p.pad === 'D13')).toBe(true);
    expect(pads.map((p) => p.drive).slice(1)).toEqual([
      'output-high',
      'output-low',
      'output-high',
      'output-low',
      'output-high',
      'output-low',
    ]);
    const circuit = of('circuit');
    expect(circuit.length).toBe(pads.length);
    circuit.forEach((c, i) => {
      expect(c.timeNs).toBe(pads[i]!.timeNs);
      if (pads[i]!.drive === 'output-high') expect(c.ledA).toBeGreaterThan(0.0112);
      else expect(Math.abs(c.ledA)).toBeLessThan(1e-9);
    });
    for (const s of of('speed')) expect(Math.abs(s.speed - 1)).toBeLessThan(0.05);
    expect(of('speed').length).toBeGreaterThanOrEqual(4);
    expect(of('fault')).toEqual([]);
  });

  it('a machine too slow for real time: speed is reported honestly, virtual timing stays exact', () => {
    const { clock, session, of } = setup(2); // 1 ms of virtual time costs 2 ms of wall time
    session.handle({ type: 'start', hex: blinkHexText() });
    clock.runUntil(2600);
    const speeds = of('speed').map((s) => s.speed);
    expect(speeds.length).toBeGreaterThanOrEqual(4);
    for (const s of speeds) {
      expect(s).toBeGreaterThan(0.4);
      expect(s).toBeLessThan(0.55);
    }
    const pads = of('pad');
    expect(pads.length).toBeGreaterThanOrEqual(4); // about 1.3 s of virtual time
    for (let i = 2; i < pads.length; i++)
      expect(Math.abs((pads[i]!.timeNs - pads[i - 1]!.timeNs) / MS - 500)).toBeLessThan(5);
  });

  it('stop: the LED goes dark, the state is stopped and nothing runs afterwards', () => {
    const { clock, out, session } = setup(0.05);
    session.handle({ type: 'start', hex: blinkHexText() });
    clock.runUntil(100); // LED on
    session.handle({ type: 'stop' });
    const tail = out.slice(-3);
    expect(tail.map((m) => m.type)).toEqual(['pad', 'circuit', 'state']);
    expect(tail[0]).toMatchObject({ pad: 'D13', drive: 'input' });
    expect(Math.abs((tail[1] as Of<'circuit'>).ledA)).toBeLessThan(1e-9);
    expect(tail[2]).toMatchObject({ state: 'stopped' });
    const count = out.length;
    clock.runUntil(2000);
    expect(out.length).toBe(count);
    expect(clock.pending).toBe(0);
  });

  it('reset: the program starts over while it keeps running', () => {
    const { clock, session, of } = setup(0.05);
    session.handle({ type: 'start', hex: blinkHexText() });
    clock.runUntil(700);
    const before = of('pad').length;
    session.handle({ type: 'reset' });
    clock.runUntil(1350);
    const after = of('pad').slice(before);
    expect(after.map((p) => p.drive)).toEqual(['input', 'output-low', 'output-high', 'output-low']);
    expect(Math.abs((after[3]!.timeNs - after[2]!.timeNs) / MS - 500)).toBeLessThan(5);
    expect(of('state').map((s) => s.state)).toEqual(['running', 'running']);
  });

  it('start again replaces the running program without two loops running', () => {
    const { clock, out, session, of } = setup(0.05);
    session.handle({ type: 'start', hex: blinkHexText() });
    clock.runUntil(100);
    session.handle({ type: 'start', hex: blinkHexText() });
    // The old program's pad is released before the new one starts at time 0.
    const restart = out.lastIndexOf(of('state').at(-1)!);
    expect(out[restart - 2]).toMatchObject({ type: 'pad', pad: 'D13', drive: 'input' });
    expect(out[restart - 1]).toMatchObject({ type: 'circuit', ledA: 0 });
    expect(of('state').at(-1)).toEqual({ type: 'state', state: 'running', timeNs: 0 });
    clock.runUntil(1200);
    expect(clock.pending).toBe(1);
    expect(Math.abs(of('pad').at(-1)!.timeNs / MS - 1000)).toBeLessThan(10);
  });

  it('faults are explicit: a corrupt hex never runs; reset/stop before start are refused', () => {
    const { clock, out, session } = setup(0.05);
    session.handle({ type: 'reset' });
    session.handle({ type: 'stop' });
    session.handle({
      type: 'start',
      hex: blinkHexText().replace(':100000000C945C00', ':100000000C945C01'),
    });
    expect(out).toEqual([
      { type: 'fault', code: 'mcu_not_loaded', timeNs: 0 },
      { type: 'fault', code: 'mcu_not_loaded', timeNs: 0 },
      { type: 'fault', code: 'hex_bad_checksum', timeNs: 0 },
    ]);
    expect(clock.pending).toBe(0);
  });
});

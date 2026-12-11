/**
 * The Uno Worker protocol (start / reset / stop -> pad, circuit, state, speed, fault) and the paced
 * run loop, without a browser: `UnoWorkerSession` is everything the Worker entry does, driven here
 * by a deterministic fake wall clock.
 */
import { describe, expect, it } from 'vitest';
import { UnoWorkerSession, type UnoWorkerMessage, type UnoWorkerRequest } from '../src/index.js';
import { UnoBench, type Bench } from '../src/avr/unoBench.js';
import { RunLoop, McuHostError, type McuHost } from '../src/index.js';
import { FakeClock, MS, blinkHexText, buttonSerialHexText, fixtureHexText } from './helpers.js';

type Of<T extends UnoWorkerMessage['type']> = Extract<UnoWorkerMessage, { type: T }>;

function setup(costMs: number, bench?: Bench) {
  const clock = new FakeClock(costMs);
  const out: UnoWorkerMessage[] = [];
  const session = new UnoWorkerSession((m) => out.push(m), clock, bench);
  const of = <T extends UnoWorkerMessage['type']>(type: T) =>
    out.filter((m): m is Of<T> => m.type === type);
  return { clock, out, session, of };
}

describe('Uno worker session', () => {
  it('start: paced at real time, posts pad edges and the solved LED current', () => {
    const { clock, out, session, of } = setup(0.05); // 1 ms of virtual time costs 0.05 ms: a fast PC
    session.handle({ type: 'start', hex: blinkHexText() });
    // The bench is solved once before the sketch runs: LED dark, the button pad floating.
    expect(out[0]).toMatchObject({ type: 'circuit', timeNs: 0, ledA: 0, buttonLevel: 'undefined' });
    expect(out[1]).toEqual({ type: 'state', state: 'running', timeNs: 0 });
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
    const circuit = of('circuit').slice(1);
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
    expect(out[restart - 3]).toMatchObject({ type: 'pad', pad: 'D13', drive: 'input' });
    expect(out[restart - 2]).toMatchObject({ type: 'circuit', ledA: 0 });
    expect(out[restart - 1]).toMatchObject({ type: 'circuit', ledA: 0, timeNs: 0 }); // new program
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

  it('an unknown or malformed request is an explicit fault and stops the run', () => {
    const { clock, out, session, of } = setup(0.05);
    session.handle({ type: 'pause' } as unknown as UnoWorkerRequest);
    expect(out).toEqual([{ type: 'fault', code: 'unknown_request', timeNs: 0 }]);
    session.handle({ type: 'start', hex: blinkHexText() });
    clock.runUntil(100);
    for (const bad of [{ type: 'button', pressed: 'yes' }, { type: 'serial', bytes: 'A' }, null]) {
      session.handle(bad as unknown as UnoWorkerRequest);
      // The fault comes first, then the LED pad is released and solved, then the state.
      const tail = out.slice(out.lastIndexOf(of('fault').at(-1)!));
      expect(tail.map((m) => m.type)).toEqual(['fault', 'pad', 'circuit', 'state']);
      expect(of('fault').at(-1)!.code).toBe('unknown_request');
      expect(of('state').at(-1)!.state).toBe('stopped');
      const count = out.length;
      clock.runUntil(clock.t + 50); // the slice that was already queued does nothing
      expect(out.length).toBe(count);
      expect(clock.pending).toBe(0);
      session.handle({ type: 'reset' });
    }
  });

  it('a solver failure is a fault: the run stops and the wrong result is never posted', () => {
    const real = new UnoBench();
    let refuse = false;
    const bench: Bench = {
      setDrive: (pad, drive) => real.setDrive(pad, drive),
      setButton: (pressed) => real.setButton(pressed),
      solve: () => {
        if (refuse) throw new Error('no_convergence');
        return real.solve();
      },
    };
    const { clock, out, session, of } = setup(0.05, bench);
    session.handle({ type: 'start', hex: blinkHexText() });
    clock.runUntil(300);
    refuse = true; // the next pad edge (LED off at 500 ms) cannot be solved
    const circuits = of('circuit').length;
    clock.runUntil(2000);
    expect(of('fault')).toEqual([
      { type: 'fault', code: 'solve_failed', timeNs: of('pad').at(-2)!.timeNs },
    ]);
    expect(Math.abs(of('fault')[0]!.timeNs / MS - 500)).toBeLessThan(5);
    expect(of('circuit').length).toBe(circuits);
    expect(out.at(-1)).toMatchObject({ type: 'state', state: 'stopped' });
    expect(out.at(-2)).toMatchObject({ type: 'pad', pad: 'D13', drive: 'input' }); // released
    expect(clock.pending).toBe(0);
    // Starting again while the solver still refuses must not run either.
    session.handle({ type: 'start', hex: blinkHexText() });
    expect(of('fault').length).toBe(2);
    expect(of('state').at(-1)!.state).toBe('stopped');
    expect(clock.pending).toBe(0);
  });
});

describe('Uno worker session: button -> digitalRead -> LED, and Serial (closed loop)', () => {
  const serialText = (messages: Of<'serial'>[]) =>
    messages.map((m) => new TextDecoder().decode(m.bytes)).join('');

  it('pull-up idles HIGH through the solved circuit; press and release reach the LED and Serial', () => {
    const { clock, session, of } = setup(0.05);
    session.handle({ type: 'start', hex: buttonSerialHexText() });
    clock.runUntil(50);
    // The 35 kohm pull-up into an open button, solved by the engine: 5 V, logic HIGH.
    const idle = of('circuit').at(-1)!;
    expect(idle.buttonV).toBeGreaterThan(4.99);
    expect(idle.buttonLevel).toBe(1);
    expect(
      of('pad')
        .filter((p) => p.pad === 'D2')
        .at(-1)!.drive,
    ).toBe('input-pullup');
    expect(
      of('pad')
        .filter((p) => p.pad === 'D13')
        .map((p) => p.drive),
    ).toEqual(['output-low']);
    expect(serialText(of('serial'))).toBe('ready\r\n');
    expect(of('serial')[0]).toMatchObject({ baud: 9615 });

    session.handle({ type: 'button', pressed: true });
    const pressedAt = of('circuit').at(-1)!;
    // 5 V over 35 kohm into the 0.1 ohm contact: 14 uV on the pad, 0.14 mA through the pull-up.
    expect(pressedAt.buttonV).toBeCloseTo((5 * 0.1) / 35_000.1, 9);
    expect(pressedAt.buttonLevel).toBe(0);
    clock.runUntil(100);
    const on = of('pad').at(-1)!;
    expect(on).toMatchObject({ pad: 'D13', drive: 'output-high' });
    expect(on.timeNs - pressedAt.timeNs).toBeLessThan(0.1 * MS); // one turn of loop()
    expect(of('circuit').at(-1)!.ledA).toBeGreaterThan(0.0112);

    session.handle({ type: 'button', pressed: false });
    clock.runUntil(150);
    expect(of('pad').at(-1)).toMatchObject({ pad: 'D13', drive: 'output-low' });
    expect(serialText(of('serial'))).toBe('ready\r\npressed\r\nreleased\r\n');
    expect(of('fault')).toEqual([]);
  });

  it('reset with the button held: the sketch starts over and sees it pressed; typed text is read', () => {
    const { clock, session, of } = setup(0.05);
    session.handle({ type: 'start', hex: buttonSerialHexText() });
    session.handle({ type: 'button', pressed: true });
    clock.runUntil(50);
    const before = of('serial').length;
    session.handle({ type: 'reset' });
    clock.runUntil(100);
    session.handle({ type: 'serial', bytes: new TextEncoder().encode('7') });
    clock.runUntil(150);
    expect(serialText(of('serial').slice(before))).toBe('ready\r\npressed\r\ngot 7\r\n');
    // Serial is batched: at most one message per run slice, far fewer than bytes.
    expect(of('serial').length).toBeLessThan(40);
  });

  it('relays the count of typed bytes that were not delivered, only when it changes', () => {
    const { clock, session, of } = setup(0.05);
    session.handle({ type: 'start', hex: buttonSerialHexText() });
    clock.runUntil(10);
    session.handle({ type: 'serial', bytes: new Uint8Array(10_000).fill(0x41) });
    const first = of('serialInputDropped');
    expect(first.length).toBe(1);
    expect(first[0]!.stopped).toBe(0);
    expect(first[0]!.overflow).toBeGreaterThan(5000);
    session.handle({ type: 'serial', bytes: new Uint8Array(0) });
    expect(of('serialInputDropped').length).toBe(1);
    session.handle({ type: 'stop' });
    session.handle({ type: 'serial', bytes: new Uint8Array(5) });
    expect(of('serialInputDropped').at(-1)).toMatchObject({ stopped: 5 });
  });

  it('the bench refuses a pad current above the absolute maximum instead of reporting it', () => {
    const bench = new UnoBench();
    bench.setDrive('D2', 'output-high'); // a sketch that drives the button pin HIGH
    expect(bench.solve().buttonV).toBeCloseTo(5, 6); // open button: no current
    bench.setButton(true); // 5 V behind 40 ohm into a short: 125 mA, the limit is 40 mA
    expect(() => bench.solve()).toThrow('pad_current_over_abs_max');
    bench.setDrive('D2', 'input');
    expect(bench.solve()).toMatchObject({ buttonLevel: 0 });
    bench.setButton(false);
    expect(bench.solve().buttonLevel).toBe('undefined'); // floating: no value is claimed
  });
});

describe('Uno worker session: what the bench cannot answer', () => {
  it('analogRead on the Phase 4 bench (nothing on A0) is a fault, and no reading is printed', () => {
    const { clock, out, session, of } = setup(0.05);
    session.handle({ type: 'start', hex: fixtureHexText('analog_serial') });
    clock.runUntil(50);
    expect(of('fault')).toEqual([
      { type: 'fault', code: 'mcu_unsupported_analog', timeNs: 92062.5 },
    ]);
    expect(of('serial')).toEqual([]);
    expect(out.at(-1)).toMatchObject({ type: 'state', state: 'stopped' });
    expect(clock.pending).toBe(0);
  });

  it('run loop: a host that refuses inside runUntil pauses the loop and reports the error once', () => {
    const clock = new FakeClock(0.05);
    const errors: unknown[] = [];
    let timeNs = 0;
    const host = {
      get timeNs() {
        return timeNs;
      },
      runUntil(t: number) {
        if (t > 3 * MS) throw new McuHostError('mcu_unsupported_analog', 'adc_input');
        timeNs = t;
      },
    } as McuHost;
    const loop = new RunLoop(host, clock, { onError: (e) => errors.push(e) });
    loop.start();
    clock.runUntil(100);
    expect(errors).toEqual([new McuHostError('mcu_unsupported_analog', 'adc_input')]);
    expect(loop.isRunning).toBe(false);
    expect(timeNs).toBe(3 * MS);
    expect(clock.pending).toBe(0);
  });
});

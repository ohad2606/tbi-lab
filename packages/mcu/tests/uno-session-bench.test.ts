/**
 * PLAN-UNO stream B (prerequisite of Phase 6 S3): the in-browser Uno driving the STUDENT'S circuit,
 * solved by the engine's `EngineSession` for the Uno board (`SessionBench`), instead of the fixed
 * Phase-4 bench. Real Arduino-core hex fixtures (blink, button_serial, analog_serial); circuits
 * are real project documents built with the domain editing operations, then snapshotted.
 */
import { describe, expect, it } from 'vitest';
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
import { EngineSession, ratingWarnings, type McuPinAttachment } from '@tbi-lab/engine';
import {
  SessionBench,
  UNO_BOARD_ID,
  UnoWorkerSession,
  adcCode,
  type UnoCircuit,
  type UnoWorkerMessage,
  type UnoWorkerRequest,
} from '../src/index.js';
import { UnoBench } from '../src/avr/unoBench.js';
import { FakeClock, blinkHexText, buttonSerialHexText, fixtureHexText } from './helpers.js';

type Of<T extends UnoWorkerMessage['type']> = Extract<UnoWorkerMessage, { type: T }>;

/** A project with PSU1 (its negative on GND1) and GND1, edited through the domain operations. */
class Doc {
  doc: ProjectDocument = createProject({
    projectId: 'prj_uno',
    deviceId: 'd',
    name: 'Uno',
    appVersion: '0',
  });
  private x = 0;
  readonly pins: McuPinAttachment[] = [];
  constructor() {
    this.wire('PSU1.negative', 'GND1.ref');
  }
  add(type: ComponentTypeId, params: Record<string, ParamValue> = {}): string {
    const r = addComponent(this.doc, type, { x: (this.x += 200), y: 400 });
    if (!r.ok) throw new Error(r.error);
    this.doc = r.doc;
    for (const [k, v] of Object.entries(params)) this.set(r.id, k, v);
    return r.id;
  }
  set(id: string, key: string, value: ParamValue): this {
    const r = setParam(this.doc, id, key, value);
    if (!r.ok) throw new Error(`${id}.${key}: ${r.error}`);
    this.doc = r.doc;
    return this;
  }
  wire(a: string, b: string): this {
    const [ac, at] = a.split('.') as [string, string];
    const [bc, bt] = b.split('.') as [string, string];
    const r = addWire(
      this.doc,
      { kind: 'terminal', component: ac, terminal: at },
      { kind: 'terminal', component: bc, terminal: bt },
    );
    if (!r.ok) throw new Error(`${a}->${b}: ${r.error}`);
    this.doc = r.doc;
    return this;
  }
  /** Uno pin `gpio` (A0 = 14) on the net of `at` ("component.terminal"). */
  pin(gpio: number, at: string): this {
    const [component, terminal] = at.split('.') as [string, string];
    this.pins.push({ gpio, component, terminal });
    return this;
  }
  circuit(board: string = UNO_BOARD_ID): UnoCircuit {
    return { board, snapshot: createSnapshot(this.doc), pins: this.pins };
  }
}

/** The Uno pad's input leakage as the engine models it: 1 uA at 5 V (DS40002061B Table 30-1). */
const G_LEAK_S = 1e-6 / 5;
const ohm = (value: number): ParamValue => ({ value, unit: 'ohm' });

/** D13 -> 220 ohm -> red LED -> GND: the fixed bench's LED branch, as the student wires it. */
function ledCircuit(d = new Doc()): { d: Doc; led: string } {
  const r = d.add('component.resistor', { resistance: ohm(220) });
  const led = d.add('component.led');
  d.wire(`${r}.b`, `${led}.anode`).wire(`${led}.cathode`, 'GND1.ref').pin(13, `${r}.a`);
  return { d, led };
}

function setup(costMs = 0.05) {
  const clock = new FakeClock(costMs);
  const out: UnoWorkerMessage[] = [];
  const session = new UnoWorkerSession((m) => out.push(m), clock);
  const of = <T extends UnoWorkerMessage['type']>(type: T) =>
    out.filter((m): m is Of<T> => m.type === type);
  return { clock, out, session, of };
}
const padIn = (m: Of<'solved'>, pad: string) => m.pads.find((p) => p.pad === pad)!;
const serialText = (messages: Of<'serial'>[]) =>
  messages.map((m) => new TextDecoder().decode(m.bytes)).join('');

describe('SessionBench: blink through the student circuit', () => {
  it('D13 -> 220 ohm -> LED -> GND gives the fixed bench LED current (about 11.64 mA)', () => {
    const { d, led } = ledCircuit();
    const { clock, session, of } = setup();
    session.handle({ type: 'start', hex: blinkHexText(), circuit: d.circuit() });
    clock.runUntil(2100);
    expect(of('fault')).toEqual([]);
    expect(of('circuit')).toEqual([]); // the fixed bench is not involved
    const solved = of('solved');
    // Solved once before the sketch runs (LED dark), then on every D13 edge.
    expect(padIn(solved[0]!, 'D13')).toMatchObject({ drive: 'input', currentA: 0 });
    const fixed = new UnoBench();
    fixed.setDrive('D13', 'output-high');
    const reference = fixed.solve().ledA;
    const on = solved.filter((m) => padIn(m, 'D13').drive === 'output-high');
    const off = solved.slice(1).filter((m) => padIn(m, 'D13').drive === 'output-low');
    expect(on.length).toBeGreaterThanOrEqual(2);
    expect(off.length).toBeGreaterThanOrEqual(2);
    for (const m of on) {
      const ledA = m.components[led]!.current!;
      expect(ledA).toBeGreaterThan(0.0112);
      expect(ledA).toBeLessThan(0.012);
      expect(ledA).toBeCloseTo(reference, 9); // same pad model, same LED card: the same physics
      expect(padIn(m, 'D13').currentA).toBeCloseTo(ledA, 12);
      expect(padIn(m, 'D13').volts).toBeCloseTo(5 - 40 * ledA, 9); // the Uno 40 ohm chord
      expect(m.warnings).toEqual([]);
    }
    for (const m of off) expect(Math.abs(m.components[led]!.current!)).toBeLessThan(1e-9);
  });

  it('a pad above its 40 mA absolute maximum stops the run (D13 HIGH straight into GND)', () => {
    const d = new Doc().pin(13, 'GND1.ref');
    const { clock, out, session, of } = setup();
    session.handle({ type: 'start', hex: blinkHexText(), circuit: d.circuit() });
    clock.runUntil(100);
    expect(of('fault').map((f) => f.code)).toEqual(['pad_current_over_abs_max']);
    expect(out.at(-1)).toMatchObject({ type: 'state', state: 'stopped' });
    expect(clock.pending).toBe(0);
  });
});

describe('SessionBench: push button with INPUT_PULLUP (button_serial)', () => {
  it('open button reads HIGH through the 35 kohm pull-up, pressed reads LOW; the LED follows', () => {
    const { d, led } = ledCircuit();
    const sw = d.add('component.push_button');
    d.wire(`${sw}.b`, 'GND1.ref').pin(2, `${sw}.a`);
    const { clock, session, of } = setup();
    session.handle({ type: 'start', hex: buttonSerialHexText(), circuit: d.circuit() });
    // Before setup(): D2 is a plain input on an open button: floating, no level is claimed.
    expect(padIn(of('solved')[0]!, 'D2')).toMatchObject({ drive: 'input', level: 'undefined' });
    clock.runUntil(50);
    const idle = padIn(of('solved').at(-1)!, 'D2');
    expect(idle.drive).toBe('input-pullup');
    // 35 kohm pull-up against the pad's input leakage (1 uA at 5 V = 0.2 uS to GND): 4.965 V.
    expect(idle.volts).toBeCloseTo((5 * (1 / 35_000)) / (1 / 35_000 + G_LEAK_S), 9);
    expect(idle.level).toBe(1);
    expect(serialText(of('serial'))).toBe('ready\r\n');

    session.handle({ type: 'momentary', component: sw, pressed: true });
    const pressed = padIn(of('solved').at(-1)!, 'D2');
    expect(pressed.volts).toBe(0); // the closed contact is an ideal conductor to GND
    expect(pressed.level).toBe(0);
    expect(pressed.currentA).toBeCloseTo(5 / 35_000, 12); // the pull-up current
    clock.runUntil(100);
    const lit = of('solved').at(-1)!;
    expect(padIn(lit, 'D13').drive).toBe('output-high');
    expect(lit.components[led]!.current).toBeGreaterThan(0.0112);

    session.handle({ type: 'momentary', component: sw, pressed: false });
    clock.runUntil(150);
    expect(padIn(of('solved').at(-1)!, 'D2').level).toBe(1);
    expect(padIn(of('solved').at(-1)!, 'D13').drive).toBe('output-low');
    expect(serialText(of('serial'))).toBe('ready\r\npressed\r\nreleased\r\n');
    expect(of('fault')).toEqual([]);
  });
});

describe('SessionBench: potentiometer on A0 (analog_serial)', () => {
  /** RV1 (10 kohm) from GND (end A) to the 5 V supply (end B), wiper on A0; A3 on the 5 V rail. */
  function potCircuit(withA3 = true) {
    const d = new Doc();
    d.set('PSU1', 'setpointVoltage', { value: 5, unit: 'volt' });
    d.set('PSU1', 'currentLimit', { value: 0.1, unit: 'ampere' });
    d.set('PSU1', 'outputEnabled', true);
    const rv = d.add('component.potentiometer');
    d.wire(`${rv}.a`, 'GND1.ref').wire(`${rv}.b`, 'PSU1.positive').pin(14, `${rv}.wiper`);
    if (withA3) d.pin(17, 'PSU1.positive');
    return { d, rv };
  }
  const lastLine = (text: string) => text.split('\r\n').slice(0, -1).at(-1)!.split(' ').map(Number);

  it('analogRead is within 1 LSB of the solved wiper voltage at two wiper positions', () => {
    const { d, rv } = potCircuit();
    const { clock, session, of } = setup();
    session.handle({ type: 'start', hex: fixtureHexText('analog_serial'), circuit: d.circuit() });
    let rev = 1;
    for (const [position, wall] of [
      [25, 100],
      [80, 200],
    ] as const) {
      session.handle({
        type: 'control',
        component: rv,
        control: { params: { position } },
        projectRevision: ++rev,
      });
      const solved = of('solved').at(-1)!;
      const a0 = solved.analog.find((a) => a.pad === 'A0')!.reading!;
      // The solved node voltage: the divider loaded by the pad's leakage (0.2 uS to GND).
      const p = position / 100;
      const rth = 10_000 * p * (1 - p);
      expect(a0.volts).toBeCloseTo((5 * p) / (1 + rth * G_LEAK_S), 9);
      expect(a0.volts).toBe(padIn(solved, 'A0').volts);
      // Source resistance = the two track halves in parallel (the supply is ideal in CV).
      expect(a0.sourceOhm).toBeCloseTo(rth, 3);
      clock.runUntil(wall); // several loops of the sketch with this voltage
      const [code, a3] = lastLine(serialText(of('serial')));
      expect(Math.abs(code! - (a0.volts / 5) * 1023)).toBeLessThanOrEqual(1);
      expect(code).toBe(adcCode(a0.volts, 5));
      expect(a3).toBe(1023);
    }
    expect(of('fault')).toEqual([]);
  });

  it('an analog pad with nothing wired is refused, not read as 0 V', () => {
    const { d } = potCircuit(false); // A3 not wired
    const { clock, out, session, of } = setup();
    session.handle({ type: 'start', hex: fixtureHexText('analog_serial'), circuit: d.circuit() });
    clock.runUntil(50);
    expect(of('fault').map((f) => f.code)).toEqual(['mcu_unsupported_analog']);
    expect(of('serial')).toEqual([]); // no reading reached Serial
    expect(out.at(-1)).toMatchObject({ type: 'state', state: 'stopped' });
  });

  it('a wired analog pad on a floating net is refused too (the host would keep a stale voltage)', () => {
    const d = new Doc();
    const r = d.add('component.resistor', { resistance: ohm(1000) });
    d.pin(14, `${r}.a`).pin(17, `${r}.b`); // A0 and A3 joined by a resistor, nothing else
    const bench = new SessionBench(d.circuit());
    const solved = bench.solve(0);
    expect(solved.analog).toEqual([
      { pad: 'A0', reading: null },
      { pad: 'A3', reading: null },
    ]);
    const { clock, session, of } = setup();
    session.handle({ type: 'start', hex: fixtureHexText('analog_serial'), circuit: d.circuit() });
    clock.runUntil(50);
    expect(of('fault').map((f) => f.code)).toEqual(['mcu_unsupported_analog']);
  });
});

describe('SessionBench: explicit refusals with stable codes', () => {
  const startWith = (circuit: unknown) => {
    const s = setup();
    s.session.handle({ type: 'start', hex: blinkHexText(), circuit } as UnoWorkerRequest);
    return s;
  };

  it('another board, a malformed circuit, an unknown pin: nothing is loaded or run', () => {
    const good = ledCircuit().d.circuit();
    const cases: [unknown, string][] = [
      [{ ...good, board: 'board.esp32_devkitc_wroom32' }, 'circuit_board_unsupported'],
      [{ ...good, snapshot: { ...good.snapshot, format: 'x' } }, 'circuit_invalid'],
      [{ ...good, pins: [{ gpio: '13', component: 'R1', terminal: 'a' }] }, 'circuit_invalid'],
      [{ ...good, pins: [{ gpio: 20, component: 'R1', terminal: 'a' }] }, 'circuit_invalid'],
      [{ ...good, pins: [...good.pins, ...good.pins] }, 'circuit_invalid'],
      [null, 'circuit_invalid'],
    ];
    for (const [circuit, code] of cases) {
      const { clock, out } = startWith(circuit);
      expect(out).toEqual([{ type: 'fault', code, timeNs: 0 }]);
      expect(clock.pending).toBe(0);
    }
  });

  it('a capacitor (time-dependent) is refused until the Worker steps time', () => {
    const { d } = ledCircuit();
    const c = d.add('component.capacitor');
    d.wire(`${c}.a`, 'GND1.ref');
    expect(startWith(d.circuit()).out).toEqual([
      { type: 'fault', code: 'circuit_time_dependent', timeNs: 0 },
    ]);
  });

  it('an engine refusal carries the engine error; the run stops', () => {
    const { d } = ledCircuit();
    d.pin(7, 'NOPE.a'); // an attachment to a component the circuit does not have
    const { out, of } = startWith(d.circuit());
    expect(of('fault')).toHaveLength(1);
    expect(of('fault')[0]).toMatchObject({ code: 'circuit_refused' });
    expect(of('fault')[0]!.engine?.code).toBeTypeOf('string');
    expect(out.at(-1)).toMatchObject({ type: 'state', state: 'stopped' });
  });

  it('requests for the other bench are refused: no fixed button on a circuit run, no parts on the fixed bench', () => {
    const { session, of } = startWith(ledCircuit().d.circuit());
    session.handle({ type: 'button', pressed: true });
    expect(of('fault').at(-1)!.code).toBe('unknown_request');
    const fixed = setup();
    fixed.session.handle({ type: 'start', hex: blinkHexText() });
    fixed.session.handle({ type: 'momentary', component: 'SW1', pressed: true });
    expect(fixed.of('fault').at(-1)!.code).toBe('unknown_request');
  });
});

describe('engine: INPUT_PULLUP and the analog source resistance (PLAN-UNO stream B)', () => {
  it('an Uno pad in input-pullup is driven (never floating) and its ratings treat it as an input', () => {
    const { d } = ledCircuit();
    const { snapshot, pins } = d.circuit();
    const uno = new EngineSession(snapshot, { pins, board: UNO_BOARD_ID });
    expect(uno.setPinMode(13, 'input-pullup')).toBeNull();
    const o = uno.solve();
    if (!o.ok) throw new Error(o.error.code);
    // 35 kohm pull-up into 220 ohm + LED: far below the LED's knee, a few nA flow.
    expect(o.pins![0]).toMatchObject({ mode: 'input-pullup' });
    expect(o.pins![0]!.levelUndefined).toBeUndefined();
    expect(o.pins![0]!.sourceOhm).toBeUndefined(); // D13 is not an analog pin

    // A pull-up pad on the 5 V supply net is an input, not a LOW output shorted to the supply
    // (before this slice the ratings took every non-`input` mode for an output).
    const r = new Doc();
    r.set('PSU1', 'setpointVoltage', { value: 5, unit: 'volt' });
    r.set('PSU1', 'outputEnabled', true);
    const bleed = r.add('component.resistor', { resistance: ohm(10_000) });
    r.wire('PSU1.positive', `${bleed}.a`).wire(`${bleed}.b`, 'GND1.ref').pin(2, 'PSU1.positive');
    const c = r.circuit();
    const mcu = { pins: c.pins, board: UNO_BOARD_ID };
    const s = new EngineSession(c.snapshot, mcu);
    expect(s.setPinMode(2, 'input-pullup')).toBeNull();
    const at5 = s.solve();
    if (!at5.ok) throw new Error(at5.error.code);
    expect(at5.pins![0]!.voltage).toBeCloseTo(5, 9);
    expect(ratingWarnings(c.snapshot, at5, mcu)).toEqual([]);
  });
});

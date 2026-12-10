/**
 * PLAN-UNO Phase 5 slice 1 on the host: `analogRead` (ADC from a voltage given through
 * `setAnalog`) and `analogWrite` (the waveform on the six PWM pads, reported through `onPwm`).
 * Real Arduino-core hex files (fixtures/analog_serial, fixtures/pwm_out); virtual time only.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Circuit, Resistor, VoltageSource } from '@tbi-lab/engine';
import {
  McuHostError,
  PwmWatch,
  UnoHost,
  adcCode,
  parseIntelHex,
  type AnalogReadEvent,
  type PadEvent,
  type PwmEvent,
  type TickWave,
} from '../src/index.js';
import { MS, asm, fixtureHexText, program } from './helpers.js';

const sha = (name: string): string =>
  createHash('sha256').update(fixtureHexText(name)).digest('hex');
const image = (name: string): Uint8Array => parseIntelHex(fixtureHexText(name), 0x8000);

interface Rig {
  host: UnoHost;
  pads: PadEvent[];
  pwm: PwmEvent[];
  reads: AnalogReadEvent[];
  /** Complete lines the sketch printed so far. */
  lines(): string[];
}
function rig(flash: Uint8Array): Rig {
  const pads: PadEvent[] = [];
  const pwm: PwmEvent[] = [];
  const reads: AnalogReadEvent[] = [];
  let text = '';
  const host = new UnoHost({
    onPad: (e) => pads.push(e),
    onPwm: (e) => pwm.push(e),
    onAnalogRead: (e) => reads.push(e),
    onSerial: (bytes) => (text += String.fromCharCode(bytes[0]!)),
  });
  host.load(flash);
  return { host, pads, pwm, reads, lines: () => text.split('\r\n').slice(0, -1) };
}
/** The last event on `pad`. */
const lastOn = (pads: PadEvent[], pad: string): PadEvent | undefined =>
  pads.filter((p) => p.pad === pad).at(-1);
/** The last complete `analog_serial` line: [A0, A3, microseconds of one analogRead]. */
const lastLine = (r: Rig): number[] => r.lines().at(-1)!.split(' ').map(Number);

describe('Uno analogRead (ADC, 10 bit, AVcc = 5 V)', () => {
  it('the fixtures are the documented builds', () => {
    expect(sha('analog_serial')).toBe(
      '7be3cd4c52927f385ec3fcc5a90e913623b3e4a1623070c1d79704d086030547',
    );
    expect(sha('pwm_out')).toBe('5967a7893d1db42d44edf2bb9917fe2e701fe98f0a42ebd8d4fa70ca2b623dde');
  });

  it('the ideal transfer function: transitions half an LSB below each code, saturating', () => {
    const lsb = 5 / 1024;
    expect(adcCode(0, 5)).toBe(0);
    expect(adcCode(0.49 * lsb, 5)).toBe(0);
    expect(adcCode(0.51 * lsb, 5)).toBe(1);
    expect(adcCode(2.5, 5)).toBe(512);
    expect(adcCode(5 - 1.51 * lsb, 5)).toBe(1022);
    expect(adcCode(5 - 1.49 * lsb, 5)).toBe(1023);
    expect(adcCode(5, 5)).toBe(1023);
    expect(adcCode(5.4, 5)).toBe(1023); // above the reference the real converter saturates too
    expect(adcCode(-0.3, 5)).toBe(0);
  });

  it('0 V, 2.5 V, 5 V and a ramp: Serial shows the reading within 1 LSB of round(V / 5 * 1023)', () => {
    const r = rig(image('analog_serial'));
    const volts = [0, 2.5, 5];
    for (let v = 0.013; v < 5; v += 0.137) volts.push(v);
    const table: [number, number][] = [];
    for (const v of volts) {
      r.host.setAnalog('A0', v, 5000);
      r.host.setAnalog('A3', 5 - v, 5000);
      r.host.runUntil(r.host.timeNs + 8 * MS); // at least two complete loops of the sketch
      const [a0, a3] = lastLine(r);
      table.push([v, a0!]);
      expect(Math.abs(a0! - Math.round((v / 5) * 1023)), `A0 at ${v} V`).toBeLessThanOrEqual(1);
      expect(a0, `A0 at ${v} V`).toBe(adcCode(v, 5));
      expect(a3, `A3 at ${5 - v} V`).toBe(adcCode(5 - v, 5)); // the multiplexer picks the pad
    }
    expect(table.slice(0, 3)).toEqual([
      [0, 0],
      [2.5, 512],
      [5, 1023],
    ]);
  });

  it('one analogRead takes 13 ADC clocks at 125 kHz = 104 us (plus the call), in virtual time', () => {
    const r = rig(image('analog_serial'));
    r.host.setAnalog('A0', 1, 0);
    r.host.setAnalog('A3', 1, 0);
    r.host.runUntil(50 * MS);
    const micros = r.lines().map((l) => Number(l.split(' ')[2]));
    expect(micros.length).toBeGreaterThan(10);
    // micros() has a 4 us resolution; the Arduino core adds a few instructions around the wait.
    for (const us of micros) {
      expect(us).toBeGreaterThanOrEqual(104);
      expect(us).toBeLessThanOrEqual(116);
    }
    // The very first conversion after enabling the ADC takes 25 ADC clocks = 200 us.
    const [first, second] = r.reads;
    expect(first!.pad).toBe('A0');
    expect(second!.pad).toBe('A3');
    expect(second!.timeNs - first!.timeNs).toBeGreaterThanOrEqual(200_000);
    expect(second!.timeNs - first!.timeNs).toBeLessThan(212_000);
  });

  it('every conversion is told with the voltage and source resistance it used; an unset pad says null', () => {
    const r = rig(image('analog_serial'));
    r.host.setAnalog('A0', 3.3, 47_000);
    r.host.runUntil(8 * MS);
    expect(r.reads[0]).toMatchObject({ pad: 'A0', volts: 3.3, sourceOhm: 47_000 });
    // A3 was never set: the conversion completes as 0 V and the event says the value means nothing.
    expect(r.reads[1]).toMatchObject({ pad: 'A3', volts: null, sourceOhm: null });
    expect(lastLine(r).slice(0, 2)).toEqual([adcCode(3.3, 5), 0]);
  });

  it('the voltage belongs to the circuit: it outlives reset', () => {
    const r = rig(image('analog_serial'));
    r.host.setAnalog('A0', 4, 100);
    r.host.setAnalog('A3', 0, 100);
    r.host.runUntil(8 * MS);
    r.host.reset();
    const before = r.lines().length;
    r.host.runUntil(r.host.timeNs + 8 * MS);
    expect(r.lines().length).toBeGreaterThan(before);
    expect(lastLine(r)[0]).toBe(adcCode(4, 5));
  });

  it('pot -> analogRead: within 1 LSB of the voltage the engine solved', () => {
    // 10 kohm potentiometer between 5 V and GND, wiper on A0, solved by the product engine.
    const circuit = new Circuit();
    circuit.add(new VoltageSource('V1', 'vcc', '0', 5));
    const upper = circuit.add(new Resistor('RV1a', 'vcc', 'wiper', 5000));
    const lower = circuit.add(new Resistor('RV1b', 'wiper', '0', 5000));
    const r = rig(image('analog_serial'));
    r.host.setAnalog('A3', 0, 0);
    for (const position of [0.02, 0.25, 0.5, 0.731, 0.98]) {
      lower.resistanceOhm = 10_000 * position;
      upper.resistanceOhm = 10_000 * (1 - position);
      const wiperV = circuit.solve().nodeVoltages.get('wiper')!;
      const sourceOhm = (lower.resistanceOhm * upper.resistanceOhm) / 10_000;
      r.host.setAnalog('A0', wiperV, sourceOhm);
      r.host.runUntil(r.host.timeNs + 8 * MS);
      expect(wiperV).toBeCloseTo(5 * position, 6);
      // 1 LSB = 5 V / 1024; the reading stands for the voltage reading * 5 / 1024.
      expect(Math.abs((lastLine(r)[0]! * 5) / 1024 - wiperV)).toBeLessThanOrEqual(5 / 1024);
      expect(sourceOhm).toBeLessThanOrEqual(2500); // far below the datasheet's 10 kohm
    }
  });

  it('refuses a pad without an ADC input and a value that is not a voltage', () => {
    const r = rig(image('analog_serial'));
    expect(() => r.host.setAnalog('D5', 1, 0)).toThrow(new McuHostError('mcu_unknown_pad', 'D5'));
    expect(() => r.host.setAnalog('A6', 1, 0)).toThrow(new McuHostError('mcu_unknown_pad', 'A6'));
    expect(() => r.host.setAnalog('A0', NaN, 0)).toThrow(new McuHostError('mcu_bad_value', 'A0'));
    expect(() => r.host.setAnalog('A0', 1, -1)).toThrow(new McuHostError('mcu_bad_value', 'A0'));
  });
});

const ADMUX = 0x7c, ADCSRA = 0x7a, ADCL = 0x78, ADCH = 0x79; // prettier-ignore
const DDRB = 0x24, PORTB = 0x25, DDRD = 0x2a, PORTD = 0x2b; // prettier-ignore
/** Start one conversion with `admux`, wait for it, then show the result on PORTD (low 8 bits) and PORTB. */
const convert = (admux: number): Uint8Array =>
  program(
    asm.ldi(16, admux), // word 0
    asm.sts(ADMUX, 16), // 1-2
    asm.ldi(16, 0xc7), // 3: ADEN | ADSC | prescaler 128
    asm.sts(ADCSRA, 16), // 4-5
    asm.lds(17, ADCSRA), // 6-7
    asm.sbrs(17, 6), // 8: ADSC still set -> skip the jump out
    asm.rjmp(9, 11), // 9
    asm.rjmp(10, 6), // 10
    asm.lds(18, ADCL), // 11-12
    asm.lds(19, ADCH), // 13-14
    asm.ldi(16, 0xff), // 15
    asm.sts(DDRD, 16), // 16-17
    asm.sts(DDRB, 16), // 18-19
    asm.sts(PORTD, 18), // 20-21
    asm.sts(PORTB, 19), // 22-23
    asm.rjmp(24, 24), // 24
  );
/** The 10-bit value the `convert` program left on D0-D9. */
function shown(pads: PadEvent[]): number {
  let value = 0;
  for (let bit = 0; bit < 10; bit++)
    if (lastOn(pads, `D${bit}`)?.drive === 'output-high') value |= 1 << bit;
  return value;
}

describe('Uno ADC: references and inputs outside analogRead(A0..A5)', () => {
  it('converts in 25 ADC clocks the first time and reads the 1.1 V bandgap against AVcc as 225', () => {
    const r = rig(convert(0x4e)); // REFS = AVcc, MUX = 14: the internal 1.1 V
    r.host.runUntil(0.19 * MS);
    expect(r.pads).toEqual([]); // 25 * 128 cycles = 200 us: not finished yet
    r.host.runUntil(0.21 * MS);
    expect(shown(r.pads)).toBe(Math.round((1.1 / 5) * 1024));
    expect(r.reads).toEqual([]); // no pad was converted
  });

  it('analogReference(INTERNAL): a pad voltage against 1.1 V', () => {
    const r = rig(convert(0xc2)); // REFS = internal 1.1 V, MUX = ADC2
    r.host.setAnalog('A2', 0.55, 1000);
    r.host.runUntil(1 * MS);
    expect(shown(r.pads)).toBe(512);
    expect(r.reads).toMatchObject([{ pad: 'A2', volts: 0.55 }]);
  });

  it.each([
    [
      'analogReference(EXTERNAL): the AREF pin voltage is not modelled',
      0x00,
      'adc_reference_external',
    ],
    ['ADC6, which the Uno does not have', 0x46, 'adc_input'],
    ['the internal temperature sensor', 0xc8, 'adc_input'],
  ])('refuses %s: an explicit stop, never a made-up reading', (_name, admux, reason) => {
    const r = rig(convert(admux));
    expect(() => r.host.runUntil(1 * MS)).toThrow(
      new McuHostError('mcu_unsupported_analog', reason),
    );
    expect(r.host.timeNs).toBeLessThan(0.01 * MS); // stopped at the instruction that asked
    expect(r.pads).toEqual([]);
    expect(() => r.host.runUntil(2 * MS)).toThrow(new McuHostError('mcu_stopped'));
  });
});

const CYCLE_NS = 62.5;
/** Timer count at the Arduino prescaler of 64: 4 us. */
const COUNT_NS = 64 * CYCLE_NS;
const waves = (r: Rig, pad: string): PwmEvent[] => r.pwm.filter((e) => e.pad === pad);

describe('Uno analogWrite (timers 0/1/2 -> the waveform on the pad)', () => {
  it('six PWM pads: 976.56 Hz on D5/D6, 490.20 Hz on D3/D9/D10/D11, duty from the value written', () => {
    const r = rig(image('pwm_out'));
    r.host.runUntil(95 * MS);
    // Phase-correct PWM (timers 1, 2): period 510 counts, high 2 * value counts.
    for (const [pad, value] of [
      ['D3', 64],
      ['D9', 191],
      ['D10', 1],
      ['D11', 254],
    ] as const) {
      const events = waves(r, pad);
      expect(events, pad).toHaveLength(1); // reported once, never withdrawn while it repeats
      const wave = events[0]!.wave!;
      expect(wave.toleranceNs, pad).toBe(500);
      expect(Math.abs(wave.periodNs - 510 * COUNT_NS), pad).toBeLessThanOrEqual(wave.toleranceNs);
      expect(Math.abs(wave.highNs - 2 * value * COUNT_NS), pad).toBeLessThanOrEqual(
        wave.toleranceNs,
      );
      expect(1e9 / wave.periodNs, pad).toBeCloseTo(490.196, 1);
      expect(wave.highNs / wave.periodNs, pad).toBeCloseTo(value / 255, 3);
      expect(events[0]!.timeNs, pad).toBeLessThan(8 * MS); // known after two periods
    }
    // Fast PWM (timer 0): period 256 counts.
    for (const [pad, value] of [
      ['D5', 64],
      ['D6', 128],
    ] as const) {
      const events = waves(r, pad);
      expect(events, pad).toHaveLength(1);
      const wave = events[0]!.wave!;
      expect(Math.abs(wave.periodNs - 256 * COUNT_NS), pad).toBeLessThanOrEqual(wave.toleranceNs);
      expect(1e9 / wave.periodNs, pad).toBeCloseTo(976.5625, 1);
      // KNOWN LIMIT of avr8js 0.21.1 (see avr8jsAdapter.ts): high for `value` counts. The chip is
      // high for value + 1 counts (datasheet, fast PWM). The model is one count (4 us) short.
      expect(Math.abs(wave.highNs - value * COUNT_NS), pad).toBeLessThanOrEqual(wave.toleranceNs);
      expect(Math.abs(wave.highNs - (value + 1) * COUNT_NS), pad).toBeLessThanOrEqual(
        COUNT_NS + wave.toleranceNs,
      );
    }
    expect(r.pwm.map((e) => e.pad).sort()).toEqual(['D10', 'D11', 'D3', 'D5', 'D6', 'D9']);
  });

  it('a new value: the old waveform is withdrawn and the new one reported within three periods', () => {
    const r = rig(image('pwm_out'));
    r.host.runUntil(150 * MS);
    const [first, gone, second, ...rest] = waves(r, 'D9');
    expect(rest).toEqual([]);
    expect(first!.wave!.highNs / first!.wave!.periodNs).toBeCloseTo(191 / 255, 3);
    expect(gone!.wave).toBeNull();
    expect(gone!.timeNs).toBeGreaterThan(100 * MS);
    expect(second!.wave!.highNs / second!.wave!.periodNs).toBeCloseTo(32 / 255, 3); // the LED dims
    expect(second!.timeNs - gone!.timeNs).toBeLessThanOrEqual(2 * 2.04 * MS);
    expect(second!.timeNs).toBeLessThan(100 * MS + 2 * MS + 3 * 2.04 * MS); // millis() >= 100 is up to 2 ms late
    expect(waves(r, 'D3')).toHaveLength(1); // the other pads are not disturbed
  });

  it('analogWrite 0 and 255 end the waveform: steady LOW / HIGH, told within two periods', () => {
    const r = rig(image('pwm_out'));
    r.host.runUntil(210 * MS);
    for (const [pad, drive] of [
      ['D9', 'output-low'],
      ['D11', 'output-high'],
    ] as const) {
      const end = waves(r, pad).at(-1)!;
      expect(end.wave, pad).toBeNull();
      expect(end.timeNs, pad).toBeGreaterThan(200 * MS - 2.04 * MS);
      expect(end.timeNs, pad).toBeLessThan(202 * MS + 2 * 2.04 * MS);
      expect(lastOn(r.pads, pad)!.drive, pad).toBe(drive);
      // No edge after the end.
      expect(lastOn(r.pads, pad)!.timeNs, pad).toBeLessThanOrEqual(end.timeNs);
    }
    expect(waves(r, 'D5')).toHaveLength(1);
  });

  it('stop withdraws every waveform: the pads are inputs', () => {
    const r = rig(image('pwm_out'));
    r.host.runUntil(50 * MS);
    r.host.stop();
    for (const pad of ['D3', 'D5', 'D6', 'D9', 'D10', 'D11']) {
      expect(waves(r, pad).at(-1), pad).toMatchObject({ wave: null, timeNs: r.host.timeNs });
      expect(lastOn(r.pads, pad)!.drive, pad).toBe('input');
    }
  });

  it('every edge still arrives through onPad (the waveform is a summary, not a replacement)', () => {
    const r = rig(image('pwm_out'));
    r.host.runUntil(95 * MS);
    const edges = r.pads.filter((p) => p.pad === 'D3').length;
    expect(edges).toBeGreaterThanOrEqual(2 * Math.floor(95 / 2.04) - 2);
    expect(edges).toBeLessThanOrEqual(2 * Math.ceil(95 / 2.04) + 1);
  });
});

describe('PwmWatch (edges -> waveform)', () => {
  const watch = (slack = 0) => {
    const out: [string, TickWave | null, number][] = [];
    const w = new PwmWatch((pad, wave, tick) => out.push([pad, wave, tick]), slack);
    /** `count` periods starting at `t0`: rise at t0 + k * period, fall `high` later. */
    const run = (t0: number, period: number, high: number, count: number): void => {
      for (let k = 0; k < count; k++) {
        w.edge('P', 1, t0 + k * period);
        w.edge('P', 0, t0 + k * period + high);
      }
    };
    return { w, out, run };
  };

  it('reports after two equal periods and withdraws at the first different one', () => {
    const { w, out, run } = watch();
    w.edge('P', 0, 0);
    run(100, 1000, 250, 3);
    expect(out).toEqual([['P', { periodTicks: 1000, highTicks: 250 }, 2100]]);
    run(3100, 1000, 400, 3); // the high time changes from the period that starts at 2100 on
    expect(out.slice(1)).toEqual([
      ['P', null, 4100],
      ['P', { periodTicks: 1000, highTicks: 400 }, 5100],
    ]);
    expect(w.deadline).toBe(5100 + 2000);
  });

  it('a steady level is not a waveform; the end is told two periods after the last rising edge', () => {
    const { w, out, run } = watch();
    w.edge('P', 1, 0);
    w.expire(1e9);
    expect(out).toEqual([]);
    expect(w.deadline).toBe(Infinity);
    w.edge('P', 0, 500);
    run(1000, 500, 100, 3);
    w.expire(2999);
    expect(out).toHaveLength(1);
    w.expire(3000);
    expect(out[1]).toEqual(['P', null, 3000]);
    expect(w.deadline).toBe(Infinity);
  });

  it('slack: jitter within it keeps the reported figures; small steps cannot add up unnoticed', () => {
    const { w, out } = watch(2);
    let t = 0;
    const period = (length: number, high: number): void => {
      w.edge('P', 1, t);
      w.edge('P', 0, t + high);
      t += length;
    };
    period(1000, 300);
    period(1001, 301);
    period(999, 299);
    period(1000, 300);
    expect(out).toEqual([['P', { periodTicks: 1001, highTicks: 301 }, 2001]]);
    // The high time creeps by one tick per period: withdrawn once it is 3 away from the report.
    for (const high of [302, 303, 304, 304, 304]) period(1000, high);
    w.edge('P', 1, t);
    expect(out.slice(1)).toEqual([
      ['P', null, 7000],
      ['P', { periodTicks: 1000, highTicks: 304 }, 8000],
    ]);
  });

  it('a pad that stops being an output withdraws its waveform at once', () => {
    const { w, out, run } = watch();
    run(0, 100, 50, 3);
    w.edge('P', null, 260);
    expect(out.at(-1)).toEqual(['P', null, 260]);
    w.edge('Q', null, 300); // never an output: nothing to say
    expect(out).toHaveLength(2);
  });
});

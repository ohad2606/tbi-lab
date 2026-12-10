/**
 * PLAN-UNO Phase 6 slice S2 on the host: external and pin-change interrupts driven by
 * `scheduleInput`, the port registers (DDRx / PORTx / PINx), several pad changes at one virtual
 * time stamp, and `map()` printed over Serial. Real hex files (fixtures/interrupts, port_regs,
 * map_serial); every assertion is on virtual time (1 CPU cycle = 62.5 ns).
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { UnoHost, adcCode, parseIntelHex, type PadEvent } from '../src/index.js';
import { MS, fixtureHexText } from './helpers.js';

const US = 1000;

interface Rig {
  host: UnoHost;
  pads: PadEvent[];
  /** Complete lines the sketch printed so far. */
  lines(): string[];
}
/**
 * The idle circuit behind every pull-up input: the pad reads HIGH from the moment the pull-up is
 * on (nothing else is connected).
 */
function rig(name: string): Rig {
  const pads: PadEvent[] = [];
  let text = '';
  const host: UnoHost = new UnoHost({
    onPad: (e) => {
      pads.push(e);
      if (e.drive === 'input-pullup') host.scheduleInput(e.pad, 1, e.timeNs);
    },
    onSerial: (bytes) => (text += String.fromCharCode(bytes[0]!)),
  });
  host.load(parseIntelHex(fixtureHexText(name), 0x8000));
  return { host, pads, lines: () => text.split('\r\n').slice(0, -1) };
}
const on = (r: Rig, pad: string): PadEvent[] => r.pads.filter((p) => p.pad === pad);
/** The counters of the `interrupts` sketch: [INT0 falls, INT1 rises, D8 changes, A0 changes]. */
const counts = (r: Rig): number[] => r.lines().at(-1)!.split(' ').map(Number);

describe('Uno fixtures of Phase 6 slice S2', () => {
  it('the fixtures are the documented builds', () => {
    const sha = (n: string): string => createHash('sha256').update(fixtureHexText(n)).digest('hex');
    expect(sha('interrupts')).toBe(
      '186c02742305aabeb86cf54afbeb789d2be25c95fc5862086ae323315eef747f',
    );
    expect(sha('port_regs')).toBe(
      'c8e374da8d3ad2b83b64bacc06234aa7fd77b28a2bd168b94eb6a9a0fd4f3a26',
    );
    expect(sha('map_serial')).toBe(
      'b85c700e52fee6ad2db7d9dcdd3ade492fc6309f2c7bfcf35c259aeb5b751ef0',
    );
  });
});

describe('Uno interrupts: attachInterrupt (INT0/INT1) and pin change (PCINT)', () => {
  it('INT0 FALLING counts only falling edges, and its handler runs 3.5 us after the edge', () => {
    const r = rig('interrupts');
    r.host.runUntil(10 * MS);
    expect(counts(r)).toEqual([0, 0, 0, 0]); // pull-ups on before the interrupts: no edge
    const falls: number[] = [];
    for (let i = 0; i < 5; i++) {
      // Odd offsets so the edges meet Timer0 and the main loop at different phases.
      falls.push((20 + i) * MS + i * 37 * US);
      r.host.scheduleInput('D2', 0, falls[i]!);
      r.host.scheduleInput('D2', 1, (20.5 + i) * MS);
    }
    r.host.runUntil(40 * MS);
    expect(counts(r)).toEqual([5, 0, 0, 0]);
    // The handler toggles D13 by writing PINB: one toggle per falling edge, none per rising edge.
    const toggles = on(r, 'D13').filter((p) => p.timeNs > 10 * MS);
    expect(toggles).toHaveLength(5);
    // Interrupt entry + the core's dispatcher + the handler body. Measured: 3.50 .. 3.5625 us.
    // Frozen: 3 .. 12 us (a Timer0 overflow ISR in progress delays it, as on the chip: up to
    // 7.75 us measured with port_regs below).
    toggles.forEach((t, i) => {
      expect(t.timeNs - falls[i]!).toBeGreaterThanOrEqual(3 * US);
      expect(t.timeNs - falls[i]!).toBeLessThanOrEqual(12 * US);
    });
  });

  it('INT1 RISING counts only rising edges; pin change on D8 and A0 counts every change', () => {
    const r = rig('interrupts');
    r.host.runUntil(10 * MS);
    for (let i = 0; i < 3; i++) {
      r.host.scheduleInput('D3', 0, (12 + i) * MS);
      r.host.scheduleInput('D3', 1, (12.4 + i) * MS);
    }
    [0, 1, 0].forEach((level, i) => r.host.scheduleInput('D8', level as 0 | 1, (16 + i) * MS));
    [0, 1, 0, 1].forEach((level, i) => r.host.scheduleInput('A0', level as 0 | 1, (19 + i) * MS));
    // A scheduled level equal to the current one is no change: nothing counts.
    r.host.scheduleInput('A0', 1, 24 * MS);
    r.host.runUntil(30 * MS);
    expect(counts(r)).toEqual([0, 3, 3, 4]);
  });

  it('edges at one time stamp on different pins: every one of them is seen', () => {
    const r = rig('interrupts');
    r.host.runUntil(10 * MS);
    const t = 12 * MS + 1234.5;
    r.host.scheduleInput('D2', 0, t);
    r.host.scheduleInput('D3', 0, t);
    r.host.scheduleInput('D8', 0, t);
    r.host.scheduleInput('A0', 0, t);
    r.host.runUntil(13 * MS);
    for (const pad of ['D2', 'D3', 'D8', 'A0']) r.host.scheduleInput(pad, 1, 13.5 * MS);
    r.host.runUntil(20 * MS);
    // D2 fell once, D3 rose once, D8 and A0 changed twice each.
    expect(counts(r)).toEqual([1, 1, 2, 2]);
  });
});

describe('Uno port registers and same-time-stamp pad changes', () => {
  it('one PORTD write that changes four pads: four events with one time stamp, in bit order, none between', () => {
    const r = rig('port_regs');
    r.host.runUntil(20 * MS);
    const groups = new Map<number, PadEvent[]>();
    for (const p of r.pads.filter((e) => /^D[4-7]$/.test(e.pad))) {
      const group = groups.get(p.timeNs) ?? [];
      group.push(p);
      groups.set(p.timeNs, group);
    }
    const full = [...groups.values()].filter((g) => g.length === 4);
    expect(full.length).toBeGreaterThan(150);
    for (const group of full) {
      expect(group.map((p) => p.pad)).toEqual(['D4', 'D5', 'D6', 'D7']);
      // Contiguous in the event stream: a consumer can solve once per time stamp.
      const first = r.pads.indexOf(group[0]!);
      expect(r.pads.slice(first, first + 4)).toEqual(group);
    }
    // Only the very first write (from all low) changes two pads (D5, D7); every later one four.
    expect(
      [...groups.values()].filter((g) => g.length !== 4).map((g) => g.map((p) => p.pad)),
    ).toEqual([['D5', 'D7']]);
  });

  it('delayMicroseconds(100) between two PORTD writes, and PINB toggling D13', () => {
    const r = rig('port_regs');
    r.host.runUntil(20 * MS);
    // From a write of 0xA0 (D5 rises) to the next write of 0x50 (D4 rises).
    const d5Up = on(r, 'D5').filter((p) => p.drive === 'output-high');
    const d4Up = on(r, 'D4').filter((p) => p.drive === 'output-high');
    const gaps = d5Up.flatMap((u) => {
      const next = d4Up.find((d) => d.timeNs > u.timeNs);
      return next ? [next.timeNs - u.timeNs] : [];
    });
    expect(gaps.length).toBeGreaterThan(80);
    // Measured: 99.0 us (395 four-cycle loops = 98.75 us plus the call; the core's own comment says
    // it is about 1 us short at 16 MHz), and 105.0 / 106.75 us when the Timer0 overflow ISR runs
    // inside (99 gaps in 20 ms). Frozen: exactly 99 us for most, at most 108 us.
    gaps.sort((a, b) => a - b);
    expect(gaps[0]).toBe(99 * US);
    expect(gaps[Math.floor(gaps.length / 2)]).toBe(99 * US);
    expect(gaps.at(-1)).toBeLessThanOrEqual(108 * US);
    // Writing 1 to PINB5 toggles D13: strictly alternating levels.
    const d13 = on(r, 'D13').map((p) => p.drive);
    expect(d13.length).toBeGreaterThan(80);
    d13.slice(1).forEach((drive, i) => expect(drive).not.toBe(d13[i]));
  });

  it('inputs scheduled at one time stamp are read by one PINC read together', () => {
    const r = rig('port_regs');
    r.host.runUntil(5 * MS);
    expect(r.lines()).toEqual(['0']);
    for (const pad of ['A0', 'A1', 'A2', 'A3']) r.host.scheduleInput(pad, 1, 10 * MS);
    r.host.runUntil(15 * MS);
    r.host.scheduleInput('A0', 0, 20 * MS);
    r.host.scheduleInput('A2', 0, 20 * MS);
    r.host.runUntil(25 * MS);
    // Never a half-applied value such as 1, 3 or 7, never 14 or 11.
    expect(r.lines()).toEqual(['0', '15', '10']);
    // The control: the same rises 1 ms apart (several loop passes) are seen one by one.
    for (const pad of ['A1', 'A3']) r.host.scheduleInput(pad, 0, 30 * MS);
    ['A0', 'A1', 'A2', 'A3'].forEach((pad, i) => r.host.scheduleInput(pad, 1, (32 + i) * MS));
    r.host.runUntil(40 * MS);
    expect(r.lines().slice(3)).toEqual(['0', '1', '3', '7', '15']);
  });
});

/** The core's `map()` in the chip's arithmetic: 32-bit `long`, wrapping, division towards zero. */
function avrMap(x: number, inMin: number, inMax: number, outMin: number, outMax: number): number {
  const product = Math.imul((x - inMin) | 0, (outMax - outMin) | 0);
  return (Math.trunc(product / ((inMax - inMin) | 0)) + outMin) | 0;
}

describe('Uno map() (Arduino core WMath.cpp)', () => {
  const CASES: [number, number, number, number, number][] = [
    [512, 0, 1023, 0, 255],
    [1023, 0, 1023, 0, 255],
    [0, 0, 1023, 0, 180],
    [512, 0, 1023, 0, 180],
    [1023, 0, 1023, 0, 180],
    [90, 0, 180, 544, 2400],
    [45, 0, 180, 544, 2400],
    [5, 0, 10, 100, 0],
    [-50, 0, 100, 0, 1000],
    [1500, 0, 1023, 0, 255],
    [7, 0, 3, 0, 1],
    [-7, 0, 3, 0, 1],
    [300, 0, 1023, -100, 100],
    [100000, 0, 1000000, 0, 30000],
  ];

  it('integer results: truncation, no clamping, reversed ranges, and 32-bit overflow as on the chip', () => {
    const r = rig('map_serial');
    r.host.runUntil(10 * MS);
    const printed = r.lines();
    const end = printed.indexOf('end');
    expect(printed.slice(0, end).map(Number)).toEqual(CASES.map((c) => avrMap(...c)));
    // Written out, so the reference cannot hide a mistake: 100000 * 30000 overflows a long.
    expect(printed.slice(0, end)).toEqual([
      '127',
      '255',
      '0',
      '90',
      '180',
      '1472',
      '1008',
      '50',
      '-500',
      '373',
      '2',
      '-2',
      '-42',
      '-1294',
    ]);
  });

  it('the knob line: map(analogRead(A0), 0, 1023, 0, 180) follows the voltage', () => {
    const r = rig('map_serial');
    for (const [volts, degrees] of [
      [0, 0],
      [2.5, 90],
      [5, 180],
      [1.234, avrMap(adcCode(1.234, 5), 0, 1023, 0, 180)],
    ] as const) {
      r.host.setAnalog('A0', volts, 10_000);
      r.host.runUntil(r.host.timeNs + 25 * MS); // two loop passes at least
      expect(Number(r.lines().at(-1)), `${volts} V`).toBe(degrees);
    }
  });
});

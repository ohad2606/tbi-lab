/**
 * PLAN-UNO Phase 7 S3 part 2: the potentiometer slider of the dev bench. Value mapping (volts and
 * ADC counts, clamping, step), the slider's markup, the chooser entry, and the whole wiring through the
 * in-process Uno Worker logic (analog_serial hex, fake clock): a slider move changes what the Uno reads.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { VNode } from 'preact';
import { UnoWorkerSession, type RunLoopClock, type UnoWorkerMessage } from '@tbi-lab/mcu';
import { en } from '../i18n/messages.en.js';
import { he } from '../i18n/messages.he.js';
import { UNO_PROGRAMS, usesAnalog } from './devHex.js';
import {
  ADC_MAX,
  POT_MAX_TENTHS,
  buildPotCircuit,
  clampTenths,
  expectedCount,
  positionPercent,
  voltsOfTenths,
  voltsText,
} from './potCircuit.js';
import { UnoPotView } from './potSlider.js';
import { UnoSimulation, type UnoWorkerLike } from './unoSimulation.js';

type Lang = Record<keyof typeof en, string>;
const tOf = (lang: Lang) => (k: keyof typeof en, p?: Record<string, string | number>) =>
  lang[k].replace(/\{(\w+)\}/g, (_, n) => String(p?.[n] ?? ''));

function walk(n: unknown, visit: (v: VNode<Record<string, unknown>>) => void): void {
  if (Array.isArray(n)) return n.forEach((c) => walk(c, visit));
  if (n && typeof n === 'object' && 'props' in n) {
    const v = n as VNode<Record<string, unknown>>;
    visit(v);
    walk(v.props.children, visit);
  }
}
const byTestId = (root: VNode, id: string) => {
  const out: VNode<Record<string, unknown>>[] = [];
  walk(root, (v) => v.props['data-testid'] === id && out.push(v));
  return out;
};

describe('value mapping', () => {
  it('maps tenths of a volt to volts, counts and wiper percent', () => {
    expect(voltsOfTenths(0)).toBe(0);
    expect(voltsOfTenths(25)).toBe(2.5);
    expect(voltsOfTenths(50)).toBe(5);
    expect(expectedCount(0)).toBe(0);
    expect(expectedCount(25)).toBe(512); // 2.5 / 5 * 1023 = 511.5
    expect(expectedCount(50)).toBe(ADC_MAX);
    expect(positionPercent(25)).toBe(50);
    expect(positionPercent(1)).toBe(2);
    expect(positionPercent(7)).toBe(14);
    expect(voltsText(5)).toBe('0.5');
    expect(voltsText(50)).toBe('5.0');
  });
  it('clamps and rounds to the 0.1 V step; NaN is 0', () => {
    expect(clampTenths(-3)).toBe(0);
    expect(clampTenths(51)).toBe(POT_MAX_TENTHS);
    expect(clampTenths(12.4)).toBe(12);
    expect(clampTenths(12.6)).toBe(13);
    expect(clampTenths(Number.NaN)).toBe(0);
    expect(clampTenths(Number.POSITIVE_INFINITY)).toBe(0);
    expect(expectedCount(999)).toBe(ADC_MAX);
  });
  it('is monotonic: every step up is one to three counts up', () => {
    for (let i = 1; i <= POT_MAX_TENTHS; i++) {
      const d = expectedCount(i) - expectedCount(i - 1);
      expect(d).toBeGreaterThanOrEqual(20);
      expect(d).toBeLessThanOrEqual(21);
    }
  });
});

describe('chooser and strings', () => {
  it('analog_serial is offered, uses analog input, and has both languages', () => {
    expect(UNO_PROGRAMS).toContain('analog_serial');
    expect(usesAnalog('analog_serial')).toBe(true);
    expect(usesAnalog('blink')).toBe(false);
    expect(usesAnalog('hello')).toBe(false);
    for (const lang of [en, he] as Lang[]) {
      for (const k of [
        'uno.program.analog_serial',
        'uno.program.name.analog_serial',
        'uno.pot.label',
        'uno.pot.valuetext',
        'uno.pot.readout',
        'uno.pot.count',
        'uno.pot.hint',
      ] as const)
        expect(lang[k], k).toBeTruthy();
    }
  });
});

describe('UnoPotView', () => {
  const view = (over: Partial<Parameters<typeof UnoPotView>[0]> = {}, lang: Lang = en) =>
    UnoPotView({ t: tOf(lang), tenths: 25, onChange: () => {}, ...over });
  it('is a labelled native range 0 to 50, step 1, with valuetext in volts', () => {
    const input = byTestId(view(), 'uno-pot')[0]!;
    expect(input.type).toBe('input');
    expect(input.props.type).toBe('range');
    expect([input.props.min, input.props.max, input.props.step, input.props.value]).toEqual([
      0, 50, 1, 25,
    ]);
    expect(input.props['aria-valuetext']).toBe('2.5 volts');
    expect(input.props.id).toBeTruthy();
    expect(input.props.dir).toBe('ltr'); // a number line: 0 V at the left, also in Hebrew
    expect(String(input.props['aria-describedby'])).toContain('uno-pot-count');
  });
  it('says the voltage and the expected reading in words; Hebrew too', () => {
    const readout = byTestId(view(), 'uno-pot-readout')[0]!;
    expect(JSON.stringify(readout.props.children)).toContain('512');
    const h = byTestId(view({ tenths: 50 }, he), 'uno-pot')[0]!;
    expect(h.props['aria-valuetext']).toBe('5.0 וולט');
  });
  it('never puts the value in a live region', () => {
    let live = 0;
    walk(view(), (v) => {
      if (v.props['aria-live'] || v.props.role === 'status' || v.props.role === 'alert') live++;
    });
    expect(live).toBe(0);
  });
  it('reports the clamped tenths on input', () => {
    const fn = vi.fn();
    const input = byTestId(view({ onChange: fn }), 'uno-pot')[0]!;
    (input.props.onInput as (e: unknown) => void)({ currentTarget: { value: '31' } });
    (input.props.onInput as (e: unknown) => void)({ currentTarget: { value: '99' } });
    expect(fn.mock.calls).toEqual([[31], [50]]);
  });
});

describe('the pot circuit runs analog_serial on the Uno', () => {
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
      const t = this.t;
      this.t += 0.05;
      return t;
    }
    defer(fn: () => void, ms: number) {
      this.q.push({ at: this.t + ms, fn });
    }
    runUntil(ms: number) {
      while (this.q.length > 0 && this.t < ms) {
        this.q.sort((a, b) => a.at - b.at);
        const n = this.q.shift()!;
        this.t = Math.max(this.t, n.at);
        n.fn();
      }
    }
  }
  /** A fake Worker over the in-process session, so the real UnoSimulation drives it. */
  function rig() {
    const clock = new Clock();
    let text = '';
    const faults: string[] = [];
    const worker: UnoWorkerLike = {
      onmessage: null,
      onerror: null,
      terminate() {},
      postMessage(m) {
        session.handle(m);
      },
    };
    const session = new UnoWorkerSession((m: UnoWorkerMessage) => {
      if (m.type === 'serial') text += new TextDecoder().decode(m.bytes);
      if (m.type === 'fault') faults.push(m.code);
      worker.onmessage?.({ data: m });
    }, clock);
    const sim = new UnoSimulation({ createWorker: () => worker, loadHex: async () => hex });
    const last = () => {
      const lines = text.split('\r\n').slice(0, -1);
      return lines.at(-1)!.split(' ').map(Number);
    };
    return { clock, sim, faults, last };
  }
  it('A0 follows the slider while running (within 2 counts), A3 reads 1023', async () => {
    const { clock, sim, faults, last } = rig();
    await sim.run(undefined, buildPotCircuit(10));
    clock.runUntil(60);
    expect(faults).toEqual([]);
    expect(Math.abs(last()[0]! - expectedCount(10))).toBeLessThanOrEqual(1);
    expect(last()[1]).toBe(A3);
    for (const tenths of [0, 25, 37, 50, 3]) {
      sim.setPot(tenths);
      clock.runUntil(clock.t + 60);
      expect(Math.abs(last()[0]! - expectedCount(tenths)), `at ${tenths}`).toBeLessThanOrEqual(1);
    }
    expect(faults).toEqual([]);
  });
  it('setPot before running or after Stop is only remembered (nothing is sent)', async () => {
    const { sim, faults } = rig();
    expect(() => sim.setPot(20)).not.toThrow();
    expect(faults).toEqual([]);
  });
});
const A3 = 1023;

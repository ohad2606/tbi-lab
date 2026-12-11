/**
 * PLAN-UNO stream B (follow-up to #293): every logic refusal that names an MCU pin names it as on
 * the board when the engine says the board is not the classic ESP32 (`detail.board`, e.g. the Uno's
 * D2 / A0), in English and Hebrew, and never says "ESP32", "GPIO<n>" or "IO<n>". The ESP32's
 * texts (no `detail.board`) are byte-identical to before. Also the a11y finding on #293: two rating
 * rows of one board with the same code render as two distinct list items.
 */
import { describe, expect, it } from 'vitest';
import type { VNode } from 'preact';
import type { EngineError, RatingWarning } from '@tbi-lab/engine';
import { LOCALES, isolateLtr } from '../src/i18n/i18n.js';
import { en as MESSAGES_EN } from '../src/i18n/messages.en.js';
import { he as MESSAGES_HE } from '../src/i18n/messages.he.js';
import { engineErrorMessage } from '../src/sim/format.js';
import { RatingList, ratingRowKeys } from '../src/ui/NoticeBar.js';

const UNO = 'board.arduino_uno_r3';
const en = LOCALES.find((l) => l.code === 'en')!;
const he = LOCALES.find((l) => l.code === 'he')!;

/** EX-03-style refusals: a gate next to the Uno's D2 (button input) / A0. */
const cases: { name: string; error: EngineError; pins: string[] }[] = [
  {
    name: 'input reads an undefined level',
    error: {
      code: 'logic_mcu_input_not_guaranteed',
      components: ['U2'],
      param: 'gpio2',
      detail: { gpio: 2, level: 'undefined', value: 2.7, vil: 1.5, vih: 3 },
    },
    pins: ['D2'],
  },
  {
    name: 'input HIGH not guaranteed',
    error: {
      code: 'logic_mcu_input_not_guaranteed',
      components: ['U2'],
      param: 'gpio2',
      detail: {
        gpio: 2,
        level: 'high',
        value: 2.995,
        vih: 3,
        worst: 2.9,
        causes: ['output_guarantee'],
      },
    },
    pins: ['D2'],
  },
  {
    name: 'input LOW not guaranteed',
    error: {
      code: 'logic_mcu_input_not_guaranteed',
      components: ['U2'],
      param: 'gpio14',
      detail: { gpio: 14, level: 'low', value: 1.4, vil: 1.5, worst: 1.6, causes: ['leakage'] },
    },
    pins: ['A0'],
  },
  {
    name: 'output under load',
    error: {
      code: 'logic_mcu_output_uncharacterized',
      components: ['U2'],
      param: 'gpio13',
      detail: { gpio: 13, level: 'high', limit: 100e-6, value: 1e-3 },
    },
    pins: ['D13'],
  },
  {
    name: 'internal pull holds an input',
    error: {
      code: 'logic_mcu_pull_uncharacterized',
      components: ['U2'],
      param: 'gpio2',
      detail: { gpio: 2, mode: 'input-pullup', role: 'holds' },
    },
    pins: ['D2'],
  },
  {
    name: 'internal pull on a reading input',
    error: {
      code: 'logic_mcu_pull_uncharacterized',
      components: ['U2'],
      param: 'gpio2',
      detail: { gpio: 2, mode: 'input-pullup', role: 'reads' },
    },
    pins: ['D2'],
  },
  {
    name: 'gate input held only by one input-mode pin',
    error: {
      code: 'logic_input_floating',
      components: ['U2'],
      param: 'a',
      detail: { part: 'SN74LVC1G08', pads: [2] },
    },
    pins: ['D2'],
  },
  {
    name: 'gate input held only by input-mode pins',
    error: {
      code: 'logic_input_floating',
      components: ['U2'],
      param: 'a',
      detail: { part: 'SN74LVC1G08', pads: [2, 14] },
    },
    pins: ['D2, A0'],
  },
  {
    name: 'gate input undefined, driven HIGH by a pin',
    error: {
      code: 'logic_input_undefined',
      components: ['U2'],
      param: 'a',
      detail: {
        part: 'SN74LVC1G08',
        value: 3,
        vil: 1.65,
        vih: 3.85,
        vcc: 5.5,
        pads: [13],
        padVoh: 4.2,
      },
    },
    pins: ['D13'],
  },
];

const onUno = (e: EngineError): EngineError => ({ ...e, detail: { ...e.detail, board: UNO } });

describe('Uno logic refusals name the pin as on the board', () => {
  for (const c of cases)
    it(`${c.name}: EN and HE name ${c.pins.join(' ')}, never ESP32 / GPIO / IO<n>`, () => {
      for (const locale of [en, he]) {
        const text = engineErrorMessage(locale, onUno(c.error), null);
        for (const p of c.pins) expect(text).toContain(isolateLtr(p));
        expect(text).not.toMatch(/ESP32|GPIO|\bIO\d/);
        expect(text).not.toMatch(/\{\w+\}/);
      }
    });

  it('the board-neutral HIGH-driver text states the pin’s guaranteed V_OH from the engine', () => {
    const text = engineErrorMessage(en, onUno(cases.at(-1)!.error), null);
    expect(text).toContain(isolateLtr('V_OH ≥ 4.2 V'));
  });

  it('the ESP32 (no detail.board) keeps its exact text', () => {
    const L = isolateLtr;
    expect(engineErrorMessage(en, cases[0]!.error, null)).toBe(
      `${L('U2')}: ${L('GPIO2')}, an ESP32 input, reads this logic output at 2.7 V, between the ESP32’s ${L('V_IL 1.5 V')} and ${L('V_IH 3 V')}: no defined level, so the circuit is not simulated.`,
    );
    for (const c of cases) {
      const text = engineErrorMessage(en, c.error, null);
      expect(text).not.toMatch(/\bD\d+\b|\bA0\b/);
      if (c.error.param?.startsWith('gpio'))
        expect(text).toContain(isolateLtr(`GPIO${c.error.param.slice(4)}`));
    }
  });

  it('every board-neutral (.board) text exists in EN and HE and names no ESP32 / GPIO', () => {
    const keys = Object.keys(MESSAGES_EN).filter((k) => k.endsWith('.board'));
    expect(keys.length).toBeGreaterThanOrEqual(14);
    for (const k of keys) {
      const base = k.slice(0, -'.board'.length);
      expect(MESSAGES_EN).toHaveProperty(base);
      for (const m of [MESSAGES_EN, MESSAGES_HE] as Record<string, string>[]) {
        expect(m[k]).toBeTruthy();
        expect(m[k]).not.toMatch(/ESP32|GPIO|\bIO\d/);
      }
    }
  });
});

describe('a11y (#293): rating rows of one board with the same code', () => {
  const d13: RatingWarning = {
    component: UNO,
    model: UNO,
    kind: 'absolute',
    code: 'gpio_source_current',
    value: 0.0625,
    limit: 0.04,
    gpio: 13,
  };
  const rows = [d13, { ...d13, gpio: 12, value: 0.05 }];

  it('render as two list items with distinct keys, each naming its own pin', () => {
    const list = RatingList({ locale: en, rows }) as VNode<{ children: VNode[] }>;
    const items = list.props.children;
    expect(items).toHaveLength(2);
    expect(new Set(items.map((i) => i.key)).size).toBe(2);
    expect(String(items[0]!.props.children)).toContain(isolateLtr('D13'));
    expect(String(items[1]!.props.children)).toContain(isolateLtr('D12'));
  });

  it('identical rows still get unique keys (index fallback); distinct rows keep stable keys', () => {
    expect(ratingRowKeys([d13, d13])).toEqual([
      'gpio_source_current:13::',
      'gpio_source_current:13::#1',
    ]);
    expect(ratingRowKeys(rows)).toEqual(['gpio_source_current:13::', 'gpio_source_current:12::']);
  });
});

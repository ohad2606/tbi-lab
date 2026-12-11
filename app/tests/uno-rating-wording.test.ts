/**
 * PLAN-UNO stream B (QA #241, #248 follow-up): an over-stressed Uno pad is named as on the board
 * (D13, A0) and its limit by its datasheet kind (ATmega328P DS40002061B: 40 mA absolute maximum,
 * 20 mA test condition = the recommended limit), in English and Hebrew. The ESP32's rows keep
 * their exact text ("IO<n>", "typical drive").
 *
 * The row objects are the engine's own (packages/engine/tests/uno-session.test.ts pins the same
 * shapes from a solved circuit): `model` is the board type, `kind` the engine's choice.
 */
import { describe, expect, it } from 'vitest';
import { ARDUINO_UNO_R3_BOARD } from '@tbi-lab/domain';
import { LOCALES, isolateLtr, translate } from '../src/i18n/i18n.js';
import { ratingRow } from '../src/sim/format.js';

const UNO = 'board.arduino_uno_r3';
const ESP32 = 'board.esp32_devkitc_wroom32';
const en = LOCALES.find((l) => l.code === 'en')!;
const he = LOCALES.find((l) => l.code === 'he')!;

/** EX-01 "failure as the lesson": an LED straight from D13, 62.5 mA, above the 40 mA maximum. */
const unoAbsolute = {
  component: UNO,
  model: UNO,
  kind: 'absolute' as const,
  code: 'gpio_source_current' as const,
  value: 0.0625,
  limit: ARDUINO_UNO_R3_BOARD.absMaxPinCurrentA!,
  gpio: 13,
};
const unoOperating = {
  ...unoAbsolute,
  kind: 'operating' as const,
  value: 0.025,
  limit: ARDUINO_UNO_R3_BOARD.testConditionPinCurrentA!,
};
const esp32Row = {
  component: 'U1',
  model: ESP32,
  kind: 'unrated' as const,
  code: 'gpio_source_current' as const,
  value: 0.0625,
  limit: 0.04,
  gpio: 13,
};

describe('Uno pad rating rows', () => {
  it('the limits come from the Uno BoardDef (DS40002061B), not new figures', () => {
    expect(unoAbsolute.limit).toBe(0.04);
    expect(unoOperating.limit).toBe(0.02);
  });

  it('EN: D13 above the absolute maximum', () => {
    expect(ratingRow(en, unoAbsolute)).toBe(
      `${isolateLtr('D13')} output HIGH sources ${isolateLtr('62.5 mA')} (absolute maximum per pin ${isolateLtr('40 mA')})`,
    );
  });

  it('HE: D13 above the absolute maximum', () => {
    expect(ratingRow(he, unoAbsolute)).toBe(
      `${isolateLtr('D13')} ביציאה HIGH מספק ${isolateLtr('62.5 mA')} (מקסימום מוחלט לפין ${isolateLtr('40 mA')})`,
    );
  });

  it('EN + HE: D13 above the recommended 20 mA', () => {
    expect(ratingRow(en, unoOperating)).toBe(
      `${isolateLtr('D13')} output HIGH sources ${isolateLtr('25 mA')} (recommended maximum per pin ${isolateLtr('20 mA')})`,
    );
    expect(ratingRow(he, unoOperating)).toBe(
      `${isolateLtr('D13')} ביציאה HIGH מספק ${isolateLtr('25 mA')} (מקסימום מומלץ לפין ${isolateLtr('20 mA')})`,
    );
  });

  for (const locale of LOCALES) {
    it(`${locale.code}: analog pins are A0-A5, contention names both pins, no ESP32 wording`, () => {
      const sink = ratingRow(locale, { ...unoAbsolute, code: 'gpio_sink_current', gpio: 14 });
      expect(sink).toContain(isolateLtr('A0'));
      const fight = ratingRow(locale, {
        ...unoAbsolute,
        code: 'gpio_contention',
        gpio: 2,
        otherGpio: 19,
      });
      expect(fight).toContain(isolateLtr('D2'));
      expect(fight).toContain(isolateLtr('A5'));
      const input = ratingRow(locale, {
        ...unoAbsolute,
        code: 'gpio_input_overvoltage',
        value: 6,
        limit: 5.5,
      });
      for (const row of [sink, fight, input]) {
        expect(row).not.toMatch(/IO\d|ESP32|typical|טיפוסית/);
      }
    });

    it(`${locale.code}: a port-sum row names its pins on the board, never the raw channel`, () => {
      const row = ratingRow(locale, {
        component: UNO,
        model: UNO,
        kind: 'operating',
        code: 'gpio_port_current',
        value: 0.16,
        limit: 0.15,
        channel: 'IOH:PB0,PB1,PB2,PB3,PB4,PB5,PD5,PD6,PD7',
      });
      expect(row).toContain(isolateLtr('D5, D6, D7, D8, D9, D10, D11, D12, D13'));
      expect(row).not.toContain('IOH');
      const vcc = ratingRow(locale, {
        component: UNO,
        model: UNO,
        kind: 'absolute',
        code: 'gpio_port_current',
        value: 0.21,
        limit: 0.2,
        channel: 'VCC',
      });
      expect(vcc).toContain('VCC');
      expect(vcc).toContain(isolateLtr('200 mA'));
      expect(vcc).not.toContain('—');
    });
  }
});

describe('ESP32 pad rating rows are unchanged', () => {
  it('EN: IO13 and "typical drive"', () => {
    expect(ratingRow(en, esp32Row)).toBe(
      `${isolateLtr('IO13')} output HIGH sources ${isolateLtr('62.5 mA')} (typical drive ${isolateLtr('40 mA')})`,
    );
  });
  it('HE: IO13 and "הנעה טיפוסית"', () => {
    expect(ratingRow(he, esp32Row)).toBe(
      `${isolateLtr('IO13')} ביציאה HIGH מספק ${isolateLtr('62.5 mA')} (הנעה טיפוסית ${isolateLtr('40 mA')})`,
    );
  });
  it('a row without a model (older callers) is worded as before', () => {
    const { model: _model, ...bare } = esp32Row;
    for (const locale of LOCALES) expect(ratingRow(locale, bare)).toBe(ratingRow(locale, esp32Row));
  });
});

describe('MCU guarantee-band cause tokens (#248 follow-up)', () => {
  for (const locale of LOCALES)
    it(`${locale.code}: mcu_voh / mcu_vol have their own text, with no ESP32 figure`, () => {
      for (const key of ['sim.bound.cause.mcu_voh', 'sim.bound.cause.mcu_vol'] as const) {
        const text = translate(locale, key);
        expect(text).not.toBe(key);
        expect(text).not.toMatch(/ESP32|2\.64|0\.33/);
      }
    });
});

/**
 * PLAN-UNO stream B follow-up (#293/#294 left-overs): on an Uno project no student-facing text
 * says "GPIO<n>" or ESP32-only wording. Covered here: the logic panel's MCU control row, the
 * debugger's family label, pad evidence (label and value) and the template explanations of a
 * sensor read and of a pad family fallback, in English and Hebrew. Every ESP32 string is
 * byte-identical to before.
 */
import { describe, expect, it } from 'vitest';
import type { ComponentInstance, ProjectDocument } from '@tbi-lab/domain';
import type { Finding } from '@tbi-lab/assist';
import { LOCALES, isolateLtr, translate } from '../src/i18n/i18n.js';
import type { MessageKey } from '../src/i18n/messages.en.js';
import { en as MESSAGES_EN } from '../src/i18n/messages.en.js';
import { he as MESSAGES_HE } from '../src/i18n/messages.he.js';
import { evidenceLabel, familyText, pinEvidenceText } from '../src/assist/AssistPanel.js';
import { renderTemplate } from '../src/assist/analyze.js';
import { logicControlRows, logicMcuControlText } from '../src/ui/LogicStateView.js';

const UNO = 'board.arduino_uno_r3';
const ESP32 = 'board.esp32_devkitc_wroom32';
const en = LOCALES.find((l) => l.code === 'en')!;
const he = LOCALES.find((l) => l.code === 'he')!;
const L = isolateLtr;

/** An AND gate whose inputs a and b are wired to two pins of the board. */
function gateDoc(board: string, ta: string, tb: string): ProjectDocument {
  const comp = (id: string, type: string): ComponentInstance =>
    ({ id, type, typeVersion: 1, params: {} }) as unknown as ComponentInstance;
  return {
    components: [comp('B1', board), comp('U1', 'logic.gate_and')],
    nets: [
      { id: 'N1', role: 'signal' },
      { id: 'N2', role: 'signal' },
    ],
    connections: [
      { component: 'U1', terminal: 'a', net: 'N1' },
      { component: 'B1', terminal: ta, net: 'N1' },
      { component: 'U1', terminal: 'b', net: 'N2' },
      { component: 'B1', terminal: tb, net: 'N2' },
    ],
  } as unknown as ProjectDocument;
}

const NO_ESP32 = /ESP32|GPIO\d|IO\d/;

describe('logic panel: the MCU pin that drives an input', () => {
  const texts = (board: string, ta: string, tb: string, locale = en) => {
    const doc = gateDoc(board, ta, tb);
    const t = (k: MessageKey, p?: Record<string, string>) => translate(locale, k, p);
    return logicControlRows(doc, doc.components[1]!, ['a', 'b']).map((r) =>
      logicMcuControlText(t, r),
    );
  };

  it('Uno: names D2 and A0 as on the board (EN)', () => {
    const [a, b] = texts(UNO, 'd2', 'a0');
    expect(a).toBe(`${L('A')}: driven by board pin ${L('D2')} from the program.`);
    expect(b).toBe(`${L('B')}: driven by board pin ${L('A0')} from the program.`);
    for (const s of [a, b]) expect(s).not.toMatch(NO_ESP32);
  });

  it('Uno: Hebrew says פין D2 of the board, never ESP32', () => {
    const [a, b] = texts(UNO, 'd2', 'a0', he);
    expect(a).toBe(`${L('A')}: מוזנת מפין ${L('D2')} של הלוח לפי התוכנית.`);
    expect(b).toContain(`מפין ${L('A0')}`);
    for (const s of [a, b]) expect(s).not.toMatch(NO_ESP32);
  });

  it('ESP32: the text is unchanged', () => {
    expect(texts(ESP32, 'gpio4', 'gpio18')).toEqual([
      `${L('A')}: driven by the ESP32 (${L('GPIO4')}) from the firmware.`,
      `${L('B')}: driven by the ESP32 (${L('GPIO18')}) from the firmware.`,
    ]);
    expect(texts(ESP32, 'gpio4', 'gpio18', he)[0]).toBe(
      `${L('A')}: מוזנת מה-ESP32 ‏(${L('GPIO4')}) לפי הקושחה.`,
    );
  });
});

describe('debugger: family label and pad evidence', () => {
  const finding = (facts: Finding['facts']): Finding =>
    ({ key: 'gpio.contention#0', family: 'gpio_drive', facts }) as unknown as Finding;
  const unoDoc = { doc: gateDoc(UNO, 'd2', 'a0') };
  const espDoc = { doc: gateDoc(ESP32, 'gpio4', 'gpio18') };
  const pin = { gpio: 7, mode: 'output-high', voltage: { value: 4.2 } };

  it('Uno: board-neutral family label (EN + HE)', () => {
    expect(familyText(en, finding({ board: UNO, pinNames: 'D13' }))).toBe('Board pin overloaded');
    expect(familyText(he, finding({ board: UNO }))).toBe('עומס יתר על פין של הלוח');
  });

  it('ESP32: the family label is unchanged', () => {
    expect(familyText(en, finding({ gpio: 13 }))).toBe('ESP32 pad overloaded');
    expect(familyText(he, finding({}))).toBe('עומס יתר על פין של ESP32');
  });

  it('Uno: a pad result names D7 at the Uno level (5 V logic, V_OH 4.2 V)', () => {
    expect(evidenceLabel(en, unoDoc, 'pin')).toBe('Board pin result');
    expect(evidenceLabel(he, unoDoc, 'pin')).toBe('תוצאת פין של הלוח');
    expect(pinEvidenceText(en, unoDoc, pin)).toBe('D7 output-high 4.2 V');
    expect(pinEvidenceText(en, unoDoc, { gpio: 14, mode: 'input' })).toBe('A0 input');
  });

  it('ESP32: pad evidence is unchanged', () => {
    expect(evidenceLabel(en, espDoc, 'pin')).toBe('ESP32 pad result');
    expect(evidenceLabel(en, espDoc, 'net')).toBe('Net voltage');
    expect(pinEvidenceText(en, espDoc, { ...pin, voltage: { value: 3.3 } })).toBe(
      'GPIO7 output-high 3.3 V',
    );
  });
});

describe('debugger templates: board-neutral variants', () => {
  it('Uno sensor read (EN + HE) names the pin and never the ESP32', () => {
    const p = { pins: 'D7' };
    const e = renderTemplate('assist.mock.gpio.sensor_level_undefined.board', p, 'en');
    const h = renderTemplate('assist.mock.gpio.sensor_level_undefined.board', p, 'he');
    expect(e).toContain(`pin ${L('D7')} between the board’s LOW and HIGH thresholds`);
    expect(h).toContain(`פין ${L('D7')}`);
    for (const s of [e, h]) expect(s).not.toMatch(NO_ESP32);
  });

  it('Uno pad family fallback (EN + HE)', () => {
    const p = { pins: 'D13, D12' };
    expect(renderTemplate('assist.mock.family.gpio_drive.board', p, 'en')).toBe(
      `A board pin is driven outside what the datasheet allows (${L('D13, D12')}).`,
    );
    expect(renderTemplate('assist.mock.family.gpio_drive.board', p, 'he')).not.toMatch(NO_ESP32);
  });

  it('every new .board key exists in EN and HE and says no ESP32 / GPIO<n>', () => {
    const keys = [
      'logic.controls.mcu.board',
      'assist.family.gpio_drive.board',
      'assist.evidence.pin.board',
      'assist.mock.gpio.sensor_level_undefined.board',
      'assist.mock.family.gpio_drive.board',
    ] as const;
    for (const k of keys) {
      expect(MESSAGES_EN[k]).toBeTruthy();
      expect(MESSAGES_HE[k]).toBeTruthy();
      expect(MESSAGES_EN[k]).not.toMatch(NO_ESP32);
      expect(MESSAGES_HE[k]).not.toMatch(NO_ESP32);
    }
  });

  it('ESP32 templates are unchanged', () => {
    expect(
      renderTemplate('assist.mock.gpio.sensor_level_undefined', { pins: 'GPIO18' }, 'en'),
    ).toBe(
      `The sensor’s signal would put ${L('GPIO18')} between the ESP32’s LOW and HIGH thresholds, where the chip guarantees no reading, so the run stopped.`,
    );
  });
});

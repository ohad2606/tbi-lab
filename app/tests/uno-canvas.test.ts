/**
 * PLAN-UNO Phase 7 S2 part 1: the Uno R3 as a part on the canvas: its header layout, the terminals
 * toUnoCircuit reads, the flag-gated palette entry and the accessible pin names (EN + HE).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ARDUINO_UNO_R3_BOARD,
  CATALOG,
  CATALOG_ORDER,
  UNO_HEADER_PADS,
  type ComponentTypeId,
} from '@tbi-lab/domain';
import { getLocale } from '../src/i18n/i18n.js';
import { unoPinName } from '../src/uno/boardPinNames.js';
import { paletteGroups } from '../src/ui/Palette.js';
import { SYMBOLS } from '../src/ui/symbols.js';
import { isUnoCircuitError, toUnoCircuit } from '../src/uno/toUnoCircuit.js';
import { ledOnD13 } from './uno-circuit-doc.js';

const UNO: ComponentTypeId = 'board.arduino_uno_r3';
const en = getLocale('en');
const he = getLocale('he');

afterEach(() => vi.unstubAllEnvs());

describe('Uno catalog part and layout', () => {
  it('has every BoardDef pin plus one ground as terminals, each on a header pad and on the grid', () => {
    const ids = CATALOG[UNO].terminals.map((t) => t.id);
    expect([...ids].sort()).toEqual(
      [...ARDUINO_UNO_R3_BOARD.pins.map((p) => p.terminal), 'gnd'].sort(),
    );
    expect(ids).toHaveLength(21);
    for (const t of CATALOG[UNO].terminals) {
      const pad = UNO_HEADER_PADS.find((p) => p.terminal === t.id)!;
      expect(pad, t.id).toBeDefined();
      expect(t.offset).toEqual({ x: pad.x, y: pad.y });
      expect(Math.abs(t.offset.x % 20)).toBe(0);
      expect(Math.abs(t.offset.y % 20)).toBe(0);
    }
  });

  it('draws the named header pads: 14 digital, 6 analog, power, 3 GND, and no two on one spot', () => {
    const labels = UNO_HEADER_PADS.map((p) => p.label);
    for (const l of ['AREF', 'IOREF', 'RESET', '5V', '3V3', 'VIN', 'A0', 'A5', '~11', '13', '0'])
      expect(labels, l).toContain(l);
    expect(labels.filter((l) => l === 'GND')).toHaveLength(3);
    expect(new Set(UNO_HEADER_PADS.map((p) => `${p.x},${p.y}`)).size).toBe(UNO_HEADER_PADS.length);
    // D13 sits beside GND on the top header; D7 and D8 keep the real gap (40 units, two pitches).
    const at = (id: string) => UNO_HEADER_PADS.find((p) => p.id === id)!;
    expect(at('gnd').x - at('d13').x).toBe(-20);
    expect(at('d7').x - at('d8').x).toBe(40);
    expect(at('d0').x - at('d1').x).toBe(20);
  });

  it('the symbol covers every pad (bbox) and is not in the public palette order', () => {
    const [x0, y0, x1, y1] = SYMBOLS[UNO].bbox;
    for (const p of UNO_HEADER_PADS) {
      expect(p.x).toBeGreaterThan(x0);
      expect(p.x).toBeLessThan(x1);
      expect(p.y).toBeGreaterThan(y0);
      expect(p.y).toBeLessThan(y1);
    }
    expect(CATALOG_ORDER).not.toContain(UNO);
  });

  it('a project built through the catalog part with LED + resistor on D13 and GND reaches toUnoCircuit', () => {
    const { d, r } = ledOnD13();
    const c = toUnoCircuit(d.doc);
    expect(isUnoCircuitError(c)).toBe(false);
    if (!isUnoCircuitError(c)) expect(c.pins).toEqual([{ gpio: 13, component: r, terminal: 'a' }]);
  });
});

describe('Uno palette entry', () => {
  const inMcu = () =>
    paletteGroups().find((g) => g.key === 'palette.group.mcu')!.types as readonly string[];

  it('is absent without the flag and the same list as the public palette', () => {
    vi.stubEnv('VITE_UNO_DEV', '');
    expect(inMcu()).toEqual(['board.esp32_devkitc_wroom32']);
  });

  it('is offered next to the ESP32 board under the dev flag', () => {
    vi.stubEnv('VITE_UNO_DEV', '1');
    expect(inMcu()).toEqual(['board.esp32_devkitc_wroom32', UNO]);
  });
});

describe('Uno pin names (UNO-ARTWORK-SPEC section 2)', () => {
  it('EN names from the spec', () => {
    expect(unoPinName(en, 'd13')).toBe(
      'Digital pin 13 (D13), PWM: no, also drives the on-board LED L.',
    );
    expect(unoPinName(en, 'd0')).toContain('used by Serial');
    expect(unoPinName(en, 'a4')).toContain('I2C data (SDA)');
    expect(unoPinName(en, 'ioref')).toBe('⁦IOREF⁩, not simulated in this lab.');
  });

  it('every pad has a distinct, non-empty name in both languages; tokens are LTR-isolated in HE', () => {
    for (const lang of [en, he]) {
      const names = UNO_HEADER_PADS.filter((p) => p.terminal).map((p) => unoPinName(lang, p.id));
      expect(new Set(names).size).toBe(names.length);
      for (const n of [...names, ...UNO_HEADER_PADS.map((p) => unoPinName(lang, p.id))])
        expect(n.length).toBeGreaterThan(3);
    }
    expect(unoPinName(he, 'd9')).toBe('פין דיגיטלי 9 (⁦D9⁩), PWM: כן (~).');
    expect(unoPinName(he, 'a0')).toBe('כניסה אנלוגית ⁦A0⁩.');
    expect(unoPinName(he, 'vin')).toContain('לא מדומה');
  });
});

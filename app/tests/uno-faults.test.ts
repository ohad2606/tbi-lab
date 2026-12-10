/**
 * Phase 7 S1b: Uno fault texts. Any `uno.fault.<code>` key is shown, an unknown code gets the generic
 * fallback (HE and EN), Latin tokens are isolated, and the HE texts avoid the jargon the review flagged.
 */
import { describe, expect, it } from 'vitest';
import { LOCALES, isolateLtr, translate } from '../src/i18n/i18n.js';
import { FAULT_TOKENS, faultKey, faultText } from '../src/uno/faults.js';

const codes = (m: Record<string, string>) =>
  Object.keys(m)
    .filter((k) => k.startsWith('uno.fault.') && k !== 'uno.fault.unknown')
    .map((k) => k.slice('uno.fault.'.length));

for (const locale of LOCALES) {
  const t = (k: Parameters<typeof translate>[1], p?: Parameters<typeof translate>[2]) =>
    translate(locale, k, p);
  describe(`uno faults, ${locale.code}`, () => {
    it('every uno.fault.<code> key maps to itself and has no unresolved placeholder', () => {
      for (const code of codes(locale.messages)) {
        expect(faultKey(code)).toBe(`uno.fault.${code}`);
        expect(faultText(t, code), code).not.toMatch(/\{\w+\}/);
      }
    });
    it('an unknown or empty code shows the generic fallback', () => {
      for (const code of ['no_such_fault', '', 'mcu_unsupported_future_thing']) {
        expect(faultKey(code)).toBe('uno.fault.unknown');
        expect(faultText(t, code)).toBe(t('uno.fault.unknown'));
      }
    });
    it('Latin tokens are isolated', () => {
      const spi = faultText(t, 'mcu_unsupported_spi');
      expect(spi).toContain(isolateLtr('SPI.transfer'));
      expect(FAULT_TOKENS.aref).toBe(isolateLtr('AREF'));
    });
    it('watchdog and comparator texts carry isolated tokens', () => {
      expect(faultText(t, 'mcu_unsupported_watchdog')).toContain(isolateLtr('wdt_enable'));
      const ac = faultText(t, 'mcu_unsupported_analog_comparator');
      for (const tok of ['ACSR', 'D6', 'D7']) expect(ac).toContain(isolateLtr(tok));
    });
    it('no Latin word is left bare outside the isolated tokens', () => {
      for (const code of codes(locale.messages)) {
        const raw = locale.messages[`uno.fault.${code}` as keyof typeof locale.messages] as string;
        if (locale.code !== 'he') continue;
        expect(raw.replace(/\{\w+\}/g, '').replace(/Uno/g, ''), code).not.toMatch(/[A-Za-z]{2,}/);
      }
    });
  });
}

describe('wording', () => {
  const he = LOCALES.find((l) => l.code === 'he')!.messages;
  it('HE avoids the jargon words and EN/HE avoid the brand word', () => {
    for (const l of LOCALES)
      for (const [k, v] of Object.entries(l.messages))
        if (k.startsWith('uno.')) {
          expect(v, `${l.code} ${k}`).not.toMatch(/ספסל|בדיקת הסכום|Arduino/i);
        }
    expect(he['uno.dev.heading']).toContain('{board}');
  });
});

import { describe, expect, it } from 'vitest';
import { LOCALES, translate } from '../i18n/i18n.js';
import { faultKey, faultText, KNOWN_FAULTS } from './faults.js';
import { en as messagesEn } from '../i18n/messages.en.js';
import { he as messagesHe } from '../i18n/messages.he.js';

const RARE = [
  'mcu_stopped',
  'mcu_image_too_large',
  'mcu_time_in_past',
  'mcu_unknown_pad',
  'mcu_bad_value',
] as const;

describe('rare mcu fault codes (UNO-FU3)', () => {
  it.each(RARE)('%s has its own key and is a known fault', (code) => {
    expect(KNOWN_FAULTS).toContain(code);
    expect(faultKey(code)).toBe(`uno.fault.${code}`);
  });

  it.each(RARE)('%s has a specific text in both languages, not the generic one', (code) => {
    for (const messages of [messagesEn, messagesHe] as const) {
      const text = (messages as Record<string, string>)[`uno.fault.${code}`]!;
      expect(text, code).toBeTruthy();
      expect(text).not.toBe((messages as Record<string, string>)['uno.fault.unknown']);
      // Short sentences for students: no sentence longer than 20 words.
      for (const sentence of text.split(/[.!?]\s*/))
        expect(sentence.split(/\s+/).length).toBeLessThanOrEqual(20);
    }
  });

  it('the texts render without leftover placeholders', () => {
    for (const code of RARE)
      for (const lang of ['en', 'he'] as const) {
        const loc = LOCALES.find((l) => l.code === lang)!;
        expect(faultText((k, p) => translate(loc, k, p), code)).not.toMatch(/\{\w+\}/);
      }
  });
});

describe('servo limitation texts (UNO-FU3)', () => {
  it('servo_mapping is split into short sentences, both languages, same numbers', () => {
    for (const messages of [messagesEn, messagesHe] as const) {
      const text = (messages as Record<string, string>)['limitation.servo_mapping']!;
      const sentences = text.split(/(?<=[.!?])\s+/);
      expect(sentences.length).toBeGreaterThanOrEqual(4);
      for (const s of sentences) expect(s.split(/\s+/).length, s).toBeLessThanOrEqual(22);
      for (const n of ['544', '2400', '1.0', '2.0', '10', '600']) expect(text).toContain(n);
    }
  });
});

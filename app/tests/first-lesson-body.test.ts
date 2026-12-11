import { describe, expect, it } from 'vitest';
import { getLocale, translate } from '../src/i18n/i18n.js';

describe('first lesson card body', () => {
  it.each(['en', 'he'])('%s: {board} appears exactly once (the card splits on it)', (lang) => {
    const parts = translate(getLocale(lang), 'home.firstLesson.body', { board: '\u0000' }).split(
      '\u0000',
    );
    expect(parts).toHaveLength(2);
  });
});

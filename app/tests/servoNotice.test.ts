import { describe, expect, it } from 'vitest';
import { LOCALES, isolateLtr, translate } from '../src/i18n/i18n.js';
import { servoSilentIds, servoSilentText } from '../src/ui/servoNotice.js';

const servo = (state: Record<string, unknown>) => ({ type: 'component.servo_sg90', state });

describe('servoSilentIds (UNO-FU3: a servo whose signal pin is not driven)', () => {
  it('lists a powered servo whose signal is undefined, in id order', () => {
    const ids = servoSilentIds(
      [
        { id: 'b', type: 'component.servo_sg90' },
        { id: 'a', type: 'component.servo_sg90' },
        { id: 'r', type: 'component.resistor' },
      ],
      {
        a: { state: { powered: true, signal: 'undefined' } },
        b: { state: { powered: true, signal: 'undefined' } },
        r: { state: { signal: 'undefined' } },
      },
    );
    expect(ids).toEqual(['a', 'b']);
  });

  it('is silent for pulses, a steady level, a quiet low wire, or an unpowered servo', () => {
    for (const state of [
      { powered: true, signal: 'pulses' },
      { powered: true, signal: 'static' },
      { powered: true, signal: 'none' },
      { powered: false, signal: 'undefined' },
      {},
    ])
      expect(servoSilentIds([{ id: 's', type: servo(state).type }], { s: { state } })).toEqual([]);
  });

  it('does not throw on a part without a result', () => {
    expect(servoSilentIds([{ id: 's', type: 'component.servo_sg90' }], {})).toEqual([]);
  });
});

describe('servoSilentText', () => {
  it('names the part and says what to check, in both languages, with the id isolated', () => {
    for (const lang of ['en', 'he'] as const) {
      const loc = LOCALES.find((l) => l.code === lang)!;
      const text = servoSilentText((k, p) => translate(loc, k, p), ['servo1']);
      expect(text).toContain('servo1');
      expect(text).toContain('⁦'); // isolateLtr wraps the id
      expect(text).not.toMatch(/\{\w+\}/);
      expect(text).toBe(
        translate(loc, 'uno.warning.servo_signal', {
          components: isolateLtr('servo1'),
          call: isolateLtr('Servo.attach'),
        }),
      );
    }
  });
});

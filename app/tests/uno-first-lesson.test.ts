/** Home "first lesson" card (spec section 6): present only where the build has the Uno; the dev lesson is the D13 blink circuit. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDocument } from '@tbi-lab/domain';
import { unoLessonLoader } from '../src/uno/flag.js';

afterEach(() => vi.unstubAllEnvs());

describe('unoLessonLoader (card visibility)', () => {
  it('is null in a build without the dev flag (public / anonymous): no card, no lesson module', () => {
    vi.stubEnv('VITE_UNO_DEV', '');
    expect(unoLessonLoader()).toBeNull();
    vi.stubEnv('VITE_UNO_DEV', '0');
    expect(unoLessonLoader()).toBeNull();
  });
  it('is a loader under the dev flag', async () => {
    vi.stubEnv('VITE_UNO_DEV', '1');
    const load = unoLessonLoader();
    expect(load).not.toBeNull();
    expect((await load!()).FIRST_LESSON_ID).toBe('uno-blink');
  });
});

describe('the dev first lesson document', () => {
  it('opens cleanly: one Uno, a 220 ohm resistor and an LED on D13 and GND', async () => {
    const { firstLessonDocument } = await import('../src/uno/firstLesson.js');
    const doc = firstLessonDocument();
    expect(openDocument(doc).status).toBe('ok');
    const types = doc.components.map((c) => c.type);
    for (const t of ['board.arduino_uno_r3', 'component.led', 'component.resistor'])
      expect(types.filter((x) => x === t)).toHaveLength(1);
    const ends = JSON.stringify(doc.layout.wires);
    expect(ends).toContain('"d13"');
    expect(ends).toContain('"gnd"');
  });
});

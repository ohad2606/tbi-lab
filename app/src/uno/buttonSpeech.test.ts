import { describe, expect, it } from 'vitest';
import { BUTTON_SPEECH_MS, ButtonSpeech } from './buttonSpeech.js';

describe('ButtonSpeech', () => {
  it('a single press and its later release are both said', () => {
    const s = new ButtonSpeech();
    expect(s.offer(['SW1'], 1000).say).toEqual([{ id: 'SW1', held: true }]);
    // released 300 ms later: it waits for the window, then is said
    const w = s.offer([], 1300);
    expect(w.say).toEqual([]);
    expect(w.waitMs).toBe(BUTTON_SPEECH_MS - 300);
    expect(s.offer([], 1300 + (w.waitMs ?? 0)).say).toEqual([{ id: 'SW1', held: false }]);
  });

  it('a release after a quiet period is said at once', () => {
    const s = new ButtonSpeech();
    s.offer(['SW1'], 0);
    s.offer(['SW1'], BUTTON_SPEECH_MS); // window over, nothing new
    expect(s.offer([], 5000).say).toEqual([{ id: 'SW1', held: false }]);
  });

  it('rapid taps say one sentence per window, not one per edge', () => {
    const s = new ButtonSpeech();
    let said = 0;
    const count = (r: { say: unknown[] }) => (said += r.say.length);
    count(s.offer(['SW1'], 0));
    for (let t = 100; t < 600; t += 200) {
      count(s.offer([], t));
      count(s.offer(['SW1'], t + 100));
    }
    // 6 edges in 0..600 ms: only the first is said inside the window
    expect(said).toBe(1);
    count(s.offer(['SW1'], BUTTON_SPEECH_MS)); // ends held, as it was said: nothing new
    expect(said).toBe(1);
  });

  it('a tap that ends where it was said stays silent after the window', () => {
    const s = new ButtonSpeech();
    s.offer(['SW1'], 0); // said: pressed
    s.offer([], 100);
    expect(s.offer(['SW1'], 200).say).toEqual([]);
    expect(s.offer(['SW1'], BUTTON_SPEECH_MS).say).toEqual([]);
  });

  it('two buttons keep their own state', () => {
    const s = new ButtonSpeech();
    s.offer(['SW1'], 0);
    const r = s.offer(['SW1', 'SW2'], BUTTON_SPEECH_MS + 1);
    expect(r.say).toEqual([{ id: 'SW2', held: true }]);
  });

  it('reset forgets the run: the next run starts clean', () => {
    const s = new ButtonSpeech();
    s.offer(['SW1'], 0);
    s.reset();
    expect(s.offer(['SW1'], 10).say).toEqual([{ id: 'SW1', held: true }]);
  });
});

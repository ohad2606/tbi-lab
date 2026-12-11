/**
 * PLAN-UNO S4 part 2: two live-region messages in one frame are both spoken (joined, in order), not
 * the last one only. Fails on the old "cancel the pending frame" rule, which kept one message.
 */
import { describe, expect, it } from 'vitest';
import { FrameJoiner } from '../src/ui/announceQueue.js';
import { en } from '../src/i18n/messages.en.js';
import { he } from '../src/i18n/messages.he.js';

describe('FrameJoiner', () => {
  it('keeps both messages of one frame, in order', () => {
    const j = new FrameJoiner();
    expect(j.add('Program changed to Blink.')).toBe(true);
    expect(j.add('Stopped')).toBe(false); // joins the pending frame, no second flush
    expect(j.take()).toBe('Program changed to Blink. Stopped');
  });

  it('adds a full stop only when the earlier message has no closing punctuation', () => {
    const j = new FrameJoiner();
    j.add('Starting');
    j.add('Running');
    expect(j.take()).toBe('Starting. Running');
    j.add('Stopped.');
    j.add('Reset.');
    expect(j.take()).toBe('Stopped. Reset.');
  });

  it('works for Hebrew with the same rule', () => {
    const j = new FrameJoiner();
    j.add('התוכנית הוחלפה לבהוב.');
    j.add('נעצר');
    expect(j.take()).toBe('התוכנית הוחלפה לבהוב. נעצר');
  });

  it('says a repeated message of the frame once', () => {
    const j = new FrameJoiner();
    j.add('Stopped');
    j.add('Stopped');
    j.add('  Stopped ');
    expect(j.take()).toBe('Stopped');
  });

  it('starts a new frame after take()', () => {
    const j = new FrameJoiner();
    j.add('A');
    j.take();
    expect(j.add('B')).toBe(true);
    expect(j.take()).toBe('B');
  });

  it('a repeat moves to the end: A, B, A is said "B. A"', () => {
    const j = new FrameJoiner();
    j.add('A');
    j.add('B');
    j.add('A');
    expect(j.take()).toBe('B. A');
  });

  it('an empty message in the middle of a frame keeps the queued messages', () => {
    const j = new FrameJoiner();
    expect(j.add('Old news')).toBe(true);
    expect(j.add('')).toBe(false);
    j.add('Newer');
    expect(j.take()).toBe('Old news. Newer');
  });

  it('an empty message alone still opens a frame that says nothing, and later text replaces it', () => {
    const j = new FrameJoiner();
    expect(j.add('')).toBe(true);
    expect(j.take()).toBe('');
    expect(j.add('')).toBe(true);
    j.add('B');
    expect(j.take()).toBe('B');
  });

  it('discard drops what is pending', () => {
    const j = new FrameJoiner();
    j.add('X');
    j.discard();
    expect(j.add('Y')).toBe(true);
    expect(j.take()).toBe('Y');
  });
});

describe('real lesson sentences', () => {
  it('program change and stop are both kept (EN and HE)', () => {
    for (const lang of [en, he]) {
      const j = new FrameJoiner();
      j.add(lang['uno.status.stopped']);
      j.add(lang['uno.status.starting']);
      j.add(lang['uno.status.running']);
      const out = j.take();
      for (const k of ['stopped', 'starting', 'running'] as const)
        expect(out).toContain(lang[`uno.status.${k}`]);
    }
  });
});

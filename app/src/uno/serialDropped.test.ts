/**
 * PLAN-UNO Phase 7 S3 follow-up: typed bytes the board did not get are shown and said, never silent.
 * Counter model, sentences (EN + HE), the once-a-second throttle, the message wiring, the markup.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VNode } from 'preact';
import type { UnoWorkerMessage, UnoWorkerRequest } from '@tbi-lab/mcu';
import { SERIAL_RX_BACKLOG_MAX } from '../../../packages/mcu/src/avr/unoHost.js';
import { en } from '../i18n/messages.en.js';
import { he } from '../i18n/messages.he.js';
import {
  AnnounceThrottle,
  type InputDropped,
  RX_BACKLOG_BYTES,
  NO_INPUT_DROPPED,
  droppedSentences,
  takeDropped,
} from './serialDropped.js';
import { UnoSerialMonitorView } from './serialMonitor.js';
import { EMPTY_SERIAL } from './serialBuffer.js';
import { UnoSimulation, type UnoWorkerLike } from './unoSimulation.js';

type Lang = Record<keyof typeof en, string>;
const tOf = (lang: Lang) => (k: keyof typeof en, p?: Record<string, string | number>) =>
  lang[k].replace(/\{(\w+)\}/g, (_, n) => String(p?.[n] ?? ''));
const plain = (s: string) => s.replace(/[⁦-⁩]/g, '');

describe('droppedSentences', () => {
  it('says nothing for zero counts', () => {
    expect(droppedSentences(tOf(en), NO_INPUT_DROPPED)).toEqual([]);
  });
  it('EN: counts in words, one sentence per cause, singular for 1', () => {
    const s = droppedSentences(tOf(en), { stopped: 12, overflow: 1 }).map(plain);
    expect(s).toEqual([
      '12 bytes were not delivered: the board was not running.',
      "1 byte was not delivered: the board's input buffer was full (4096 bytes).",
    ]);
  });
  it('HE: natural sentences, numbers isolated (LRI..PDI)', () => {
    const s = droppedSentences(tOf(he), { stopped: 3, overflow: 200 });
    expect(s[0]).toContain('⁦3⁩ בתים לא נמסרו ללוח');
    expect(s[1]).toContain('⁦200⁩');
    expect(s[1]).toContain('⁦4096⁩');
    expect(droppedSentences(tOf(he), { stopped: 1, overflow: 0 })).toEqual([
      'בית אחד לא נמסר ללוח: הלוח לא היה פעיל.',
    ]);
  });
  it('every key exists in both languages', () => {
    for (const k of Object.keys(en).filter((k) => k.startsWith('uno.serial.notDelivered.')))
      expect(he[k as keyof typeof he], k).toBeTruthy();
  });
});

describe('takeDropped', () => {
  it('clamps junk to 0 and floors', () => {
    expect(takeDropped({ stopped: 4.9, overflow: -3 })).toEqual({ stopped: 4, overflow: 0 });
    expect(takeDropped({ stopped: NaN, overflow: 'x' })).toEqual(NO_INPUT_DROPPED);
  });
});

describe('AnnounceThrottle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
  });
  afterEach(() => vi.useRealTimers());
  it('first at once, then at most one a second carrying the latest text', () => {
    const say = vi.fn();
    const t = new AnnounceThrottle(say);
    t.push('a');
    t.push('b');
    t.push('c');
    expect(say.mock.calls).toEqual([['a']]);
    vi.advanceTimersByTime(999);
    expect(say).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(say.mock.calls).toEqual([['a'], ['c']]);
    vi.advanceTimersByTime(5000);
    expect(say).toHaveBeenCalledTimes(2); // nothing new, nothing said
    t.push('d');
    expect(say).toHaveBeenLastCalledWith('d');
  });
  it('reset forgets the window and the waiting text', () => {
    const say = vi.fn();
    const t = new AnnounceThrottle(say);
    t.push('a');
    t.push('b');
    t.reset();
    vi.advanceTimersByTime(2000);
    expect(say.mock.calls).toEqual([['a']]);
    t.push('e');
    expect(say).toHaveBeenLastCalledWith('e');
  });
});

class W implements UnoWorkerLike {
  sent: UnoWorkerRequest[] = [];
  onmessage: UnoWorkerLike['onmessage'] = null;
  onerror: UnoWorkerLike['onerror'] = null;
  postMessage(m: UnoWorkerRequest) {
    this.sent.push(m);
  }
  terminate() {}
  say(m: UnoWorkerMessage) {
    this.onmessage?.({ data: m });
  }
}

describe('UnoSimulation serialInputDropped', () => {
  let w: W;
  let sim: UnoSimulation;
  beforeEach(async () => {
    w = new W();
    sim = new UnoSimulation({ createWorker: () => w, loadHex: async () => ':00000001FF' });
    await sim.run();
    w.say({ type: 'state', state: 'running', timeNs: 0 });
  });
  afterEach(() => sim.dispose());
  const drop = (stopped: number, overflow: number) =>
    w.say({ type: 'serialInputDropped', stopped, overflow, timeNs: 1 });

  it('starts at zero, accumulates (worker totals are cumulative) and notifies once per change', () => {
    expect(sim.view.inputDropped).toEqual(NO_INPUT_DROPPED);
    const fn = vi.fn();
    sim.subscribe(fn);
    drop(0, 10);
    drop(0, 10); // same totals: no new view
    drop(2, 30);
    expect(sim.view.inputDropped).toEqual({ stopped: 2, overflow: 30 });
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it('stays after Stop and resets on Run', async () => {
    drop(5, 0);
    sim.stop();
    expect(sim.view.inputDropped.stopped).toBe(5);
    await sim.run();
    expect(sim.view.inputDropped).toEqual(NO_INPUT_DROPPED);
  });
  it('ignores a message from a Worker that is no longer current', () => {
    const old = w;
    sim.stop();
    sim.dispose();
    old.say({ type: 'serialInputDropped', stopped: 9, overflow: 9, timeNs: 1 });
    expect(sim.view.inputDropped).toEqual(NO_INPUT_DROPPED);
  });
});

describe('the monitor markup', () => {
  const find = (n: unknown, id: string): VNode | null => {
    if (Array.isArray(n)) return n.map((c) => find(c, id)).find(Boolean) ?? null;
    if (n && typeof n === 'object' && 'props' in n) {
      const v = n as VNode<Record<string, unknown>>;
      return v.props['data-testid'] === id ? v : find(v.props.children, id);
    }
    return null;
  };
  const props = (inputDropped: { stopped: number; overflow: number }) => ({
    t: tOf(en),
    serial: EMPTY_SERIAL,
    baud: null,
    running: true,
    inputDropped,
    speak: false,
    input: '',
    onToggleSpeak: () => {},
    onInput: () => {},
    onSend: () => {},
    onClear: () => {},
  });
  it('shows the notice only with a non-zero count, and it is plain text (not a second live region)', () => {
    expect(
      find(UnoSerialMonitorView(props(NO_INPUT_DROPPED)), 'uno-serial-notdelivered'),
    ).toBeNull();
    const n = find(
      UnoSerialMonitorView(props({ stopped: 12, overflow: 0 })),
      'uno-serial-notdelivered',
    );
    expect(n).not.toBeNull();
    const attrs = n!.props as Record<string, unknown>;
    expect(attrs['aria-live']).toBeUndefined();
    expect(attrs.role).toBeUndefined();
  });
  it('describes the input by the hint, then the notice, only while the notice is shown', () => {
    const inputOf = (d: InputDropped) =>
      find(UnoSerialMonitorView(props(d)), 'uno-serial-input')!.props as Record<string, unknown>;
    expect(inputOf(NO_INPUT_DROPPED)['aria-describedby']).toBe('uno-serial-send-hint');
    expect(inputOf({ stopped: 1, overflow: 0 })['aria-describedby']).toBe(
      'uno-serial-send-hint uno-serial-notdelivered',
    );
    const n = find(
      UnoSerialMonitorView(props({ stopped: 1, overflow: 0 })),
      'uno-serial-notdelivered',
    );
    expect((n!.props as Record<string, unknown>).id).toBe('uno-serial-notdelivered');
  });
  it('names the same backlog size as the board', () => {
    expect(RX_BACKLOG_BYTES).toBe(SERIAL_RX_BACKLOG_MAX);
  });
});

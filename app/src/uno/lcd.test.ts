/**
 * PLAN-UNO Phase 7 EX-10: the Uno LCD grid view, its text alternative, the throttled spoken update
 * and the 10 Hz display plumbing of the run host. Synthetic states and worker messages only (no .hex).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VNode } from 'preact';
import type { UnoI2cDisplayState } from '@tbi-lab/mcu';
import { en } from '../i18n/messages.en.js';
import { he } from '../i18n/messages.he.js';
import { lcdGrid, LcdAnnouncer, lcdSpokenKey } from './lcdModel.js';
import { lcdScreenText, UnoLcdView } from './lcd.js';
import { DISPLAY_INTERVAL_MS, UnoSimulation, type UnoWorkerLike } from './unoSimulation.js';

const pad = (s: string) => s.padEnd(16, ' ');
function state(
  over: Partial<UnoI2cDisplayState> = {},
  l1 = 'Hello',
  l2 = 'World',
): UnoI2cDisplayState {
  return {
    id: 'lcd1',
    address: 0x27,
    powered: true,
    backlight: true,
    displayOn: true,
    cells: [[], []],
    text: [pad(l1), pad(l2)],
    lastAddress: 'ack',
    updatedNs: 1,
    ...over,
  };
}
type Lang = Record<keyof typeof en, string>;
const t = (lang: Lang) => (k: keyof typeof en, p?: Record<string, string | number>) =>
  lang[k].replace(/\{(\w+)\}/g, (_, n) => String(p?.[n] ?? ''));

/** Flatten a vnode tree to its text, and collect nodes by predicate (no DOM needed). */
function walk(n: unknown, visit: (v: VNode) => void): void {
  if (Array.isArray(n)) return n.forEach((c) => walk(c, visit));
  if (n && typeof n === 'object' && 'props' in n) {
    const v = n as VNode<Record<string, unknown>>;
    visit(v);
    walk((v.props as { children?: unknown }).children, visit);
  }
}
function find(root: VNode, pred: (p: Record<string, unknown>) => boolean): VNode[] {
  const out: VNode[] = [];
  walk(root, (v) => pred(v.props as Record<string, unknown>) && out.push(v));
  return out;
}
const textOf = (n: unknown): string =>
  Array.isArray(n)
    ? n.map(textOf).join('')
    : typeof n === 'string' || typeof n === 'number'
      ? String(n)
      : n && typeof n === 'object' && 'props' in n
        ? textOf((n as VNode<{ children?: unknown }>).props.children)
        : '';

describe('lcdGrid', () => {
  it('draws 2 x 16 cells with the text', () => {
    const g = lcdGrid(state());
    expect(g.rows).toHaveLength(2);
    expect(g.rows.every((r) => r.length === 16)).toBe(true);
    expect(
      g.rows[0]!.slice(0, 5)
        .map((c) => c.ch)
        .join(''),
    ).toBe('Hello');
    expect(g.rows[0]![5]!.kind).toBe('blank');
    expect(g.lit).toBe(true);
    expect(g.notice).toBeNull();
  });
  it('shows blank glass when the display is off (backlight state kept)', () => {
    const g = lcdGrid(state({ displayOn: false }));
    expect(g.rows.flat().every((c) => c.kind === 'blank')).toBe(true);
    expect(g.lit).toBe(true);
    expect(g.notice).toBe('displayOff');
  });
  it('is unlit and says why when unpowered or the backlight is off', () => {
    expect(lcdGrid(state({ powered: false })).notice).toBe('unpowered');
    expect(lcdGrid(state({ powered: false })).lit).toBe(false);
    const g = lcdGrid(state({ backlight: false }));
    expect(g.lit).toBe(false);
    expect(g.notice).toBe('noBacklight');
    expect(g.rows[0]![0]!.ch).toBe('H');
  });
  it('marks an undefined character code with a visible placeholder', () => {
    const g = lcdGrid(state({}, 'A�B'));
    expect(g.rows[0]![1]).toEqual({ kind: 'undefined', ch: '▯' });
    expect(g.hasUndefined).toBe(true);
  });
  it('tolerates short rows', () => {
    const g = lcdGrid(state({ text: ['hi'] }));
    expect(g.rows[1]!.every((c) => c.kind === 'blank')).toBe(true);
  });
});

describe('UnoLcdView text alternative', () => {
  it('has the two lines as LTR-isolated text with HE and EN labels', () => {
    for (const lang of [en, he] as Lang[]) {
      const v = UnoLcdView({ state: state({}, 'T=21.5C'), t: t(lang) });
      const items = find(v, (p) => p['data-testid'] === 'uno-lcd-text');
      const text = textOf(items[0]);
      expect(text).toContain('⁦T=21.5C⁩');
      expect(text).toContain('⁦World⁩');
      expect(text).toContain(lang['uno.lcd.line1'].replace('{text}', '').trim());
    }
    expect(en['uno.lcd.line1']).toBe('LCD, line 1: {text}');
  });
  it('grid is aria-hidden, the figure is named, a placeholder reads as ?', () => {
    const v = UnoLcdView({ state: state({}, 'A�'), t: t(en as Lang) });
    expect((v.props as Record<string, unknown>)['aria-label']).toBe(en['uno.lcd.name']);
    expect(find(v, (p) => p['aria-hidden'] === 'true')).toHaveLength(1);
    expect(textOf(find(v, (p) => p['data-testid'] === 'uno-lcd-text')[0])).toContain('A?');
    expect(find(v, (p) => p['data-testid'] === 'uno-lcd-undefined')).toHaveLength(1);
  });
  it('shows the notice as text, not colour alone', () => {
    const v = UnoLcdView({ state: state({ displayOn: false }), t: t(he as Lang) });
    expect(textOf(find(v, (p) => p['data-testid'] === 'uno-lcd-notice')[0])).toBe(
      he['uno.lcd.notice.displayOff'],
    );
  });
  it('speaks with the same LCD term as the hidden list, in both languages', () => {
    const term = { en: 'LCD', he: 'צג LCD' };
    for (const [code, lang] of [
      ['en', en],
      ['he', he],
    ] as [keyof typeof term, Lang][]) {
      const spoken = lcdScreenText(t(lang), state({}, 'Hi', ''));
      expect(spoken).toContain(`${term[code]}, `);
      expect(spoken).toContain('⁦Hi⁩');
      expect(lcdScreenText(t(lang), state({}, '', ''))).toContain(term[code]);
      expect(lang['uno.lcd.line1']).toContain(term[code]);
      expect(lang['uno.lcd.name']).toContain(term[code]);
      for (const k of Object.keys(lang).filter((k) => k.startsWith('uno.lcd.notice.')))
        expect(lang[k as keyof typeof lang]).toContain(term[code]);
    }
    expect(lcdScreenText(t(en as Lang), state({ displayOn: false }))).toContain('LCD blank');
  });
  it('speaks a notice before the screen text', () => {
    const s = lcdScreenText(t(en as Lang), state({ backlight: false }, 'Hi'));
    expect(s.startsWith(en['uno.lcd.notice.noBacklight'])).toBe(true);
    expect(s).toContain('⁦Hi⁩');
  });
  it('never uses the literal placeholder glyph in spoken or caption text', () => {
    for (const lang of [en, he] as Lang[])
      for (const [k, v] of Object.entries(lang))
        if (k.startsWith('uno.lcd.')) expect(v).not.toContain('▯');
    const v = UnoLcdView({ state: state({}, 'A�'), t: t(he as Lang) });
    expect(textOf(find(v, (p) => p['data-testid'] === 'uno-lcd-undefined')[0])).not.toContain('▯');
  });
  it('the LCD region never speaks what the bench region speaks', () => {
    // Two polite regions stay separate (a shared one would drop a bench message that lands in the
    // same frame); this proves their texts can never be the same string.
    for (const lang of [en, he] as Lang[]) {
      const bench = Object.entries(lang)
        .filter(([k]) => k.startsWith('uno.status.') || k.startsWith('uno.announce.'))
        .map(([, v]) => v);
      const lcd = [
        lcdScreenText(t(lang), state({}, 'Reset', 'Running')),
        lcdScreenText(t(lang), state({}, '', '')),
        ...Object.keys(lang)
          .filter((k) => k.startsWith('uno.lcd.notice.'))
          .map((k) => lang[k as keyof typeof lang]),
      ];
      for (const x of lcd) for (const b of bench) expect(x).not.toBe(b);
    }
  });
  it('has the same uno.lcd keys in both languages', () => {
    const keys = (o: object) =>
      Object.keys(o)
        .filter((k) => k.startsWith('uno.lcd.'))
        .sort();
    expect(keys(he)).toEqual(keys(en));
    expect(keys(en).length).toBeGreaterThan(5);
  });
});

describe('LcdAnnouncer', () => {
  let now = 0;
  let timers: { fn: () => void; at: number; id: number }[] = [];
  let spoken: string[] = [];
  const mk = () =>
    new LcdAnnouncer({
      speak: (s) => spoken.push(lcdSpokenKey(s)),
      now: () => now,
      setTimer: (fn, ms) => {
        const id = timers.length + 1;
        timers.push({ fn, at: now + ms, id });
        return id;
      },
      clearTimer: (h) => {
        timers = timers.filter((x) => x.id !== h);
      },
    });
  const advance = (ms: number) => {
    now += ms;
    for (const x of timers.filter((x) => x.at <= now)) {
      timers = timers.filter((y) => y !== x);
      x.fn();
    }
  };
  beforeEach(() => {
    now = 10_000;
    timers = [];
    spoken = [];
  });

  it('is silent for a blank first state and for unchanged text', () => {
    const a = mk();
    a.push(state({}, '', ''));
    a.push(state({}, 'Hi'));
    a.push(state({}, 'Hi'));
    expect(spoken).toEqual(['Hi\nWorld']);
  });
  it('speaks at most once per 2 s and then the latest text only', () => {
    const a = mk();
    a.push(state({}, 'n=1'));
    advance(100);
    a.push(state({}, 'n=2'));
    advance(100);
    a.push(state({}, 'n=3'));
    expect(spoken).toHaveLength(1);
    advance(1799);
    expect(spoken).toHaveLength(1);
    advance(1);
    expect(spoken).toHaveLength(2);
    expect(spoken[1]).toContain('n=3');
    advance(10_000);
    expect(spoken).toHaveLength(2);
  });
  it('a change back to the spoken text cancels the held one', () => {
    const a = mk();
    a.push(state({}, 'A'));
    advance(500);
    a.push(state({}, 'B'));
    a.push(state({}, 'A'));
    advance(5000);
    expect(spoken).toHaveLength(1);
  });
  it('speaks immediately after a quiet interval; dispose drops a held one', () => {
    const a = mk();
    a.push(state({}, 'A'));
    advance(2500);
    a.push(state({}, 'B'));
    expect(spoken).toHaveLength(2);
    advance(100);
    a.push(state({}, 'C'));
    a.dispose();
    advance(5000);
    expect(spoken).toHaveLength(2);
  });
  it('a notice-only change is spoken, still rate-limited', () => {
    const a = mk();
    a.push(state({}, 'A'));
    advance(100);
    a.push(state({ backlight: false }, 'A'));
    expect(spoken).toHaveLength(1);
    advance(1900);
    expect(spoken).toHaveLength(2);
    a.push(state({ backlight: false, powered: false }, 'A'));
    advance(2000);
    expect(spoken).toHaveLength(3);
    expect(new Set(spoken).size).toBe(3);
  });
  it('a display switched off is announced as blank', () => {
    const a = mk();
    a.push(state({}, 'A'));
    advance(2000);
    a.push(state({ displayOn: false }));
    expect(spoken).toEqual(['A\nWorld', 'displayOff|']);
  });
});

class FakeW implements UnoWorkerLike {
  onmessage: UnoWorkerLike['onmessage'] = null;
  onerror: UnoWorkerLike['onerror'] = null;
  postMessage() {}
  terminate() {}
  say(m: unknown) {
    this.onmessage?.({ data: m as never });
  }
}

describe('UnoSimulation display plumbing', () => {
  let w: FakeW;
  let sim: UnoSimulation;
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    w = new FakeW();
    sim = new UnoSimulation({ createWorker: () => w, loadHex: async () => ':00000001FF' });
    await sim.run();
    w.say({ type: 'state', state: 'running', timeNs: 0 });
  });
  afterEach(() => {
    sim.dispose();
    vi.useRealTimers();
  });
  const post = (text: string) =>
    w.say({ type: 'i2cDisplays', timeNs: 1, displays: [state({}, text)] });

  it('has no displays without an LCD message', () => {
    expect(sim.view.displays).toEqual([]);
  });
  it('takes the first state at once, then one per 100 ms with the last content', () => {
    const seen: string[] = [];
    sim.subscribe(() => seen.push(sim.view.displays[0]?.text[0]?.trim() ?? ''));
    post('a');
    for (const c of 'bcdef') {
      vi.advanceTimersByTime(10);
      post(c);
    }
    expect(seen).toEqual(['a']);
    vi.advanceTimersByTime(DISPLAY_INTERVAL_MS);
    expect(seen).toEqual(['a', 'f']);
    // 10 s of 1 kHz messages yield at most ~10 view updates per second.
    seen.length = 0;
    for (let i = 0; i < 10_000; i++) {
      vi.advanceTimersByTime(1);
      post(`n${i}`);
    }
    expect(seen.length).toBeLessThanOrEqual(101);
    expect(seen.length).toBeGreaterThanOrEqual(90);
  });
  it('ignores a message after Stop and clears the glass on Run and Reset', async () => {
    post('a');
    post('b');
    sim.stop();
    vi.advanceTimersByTime(500);
    expect(sim.view.displays[0]?.text[0]?.trim()).toBe('a');
    post('c');
    expect(sim.view.displays[0]?.text[0]?.trim()).toBe('a');
    await sim.run();
    expect(sim.view.displays).toEqual([]);
    w.say({ type: 'state', state: 'running', timeNs: 0 });
    post('d');
    sim.reset();
    expect(sim.view.displays).toEqual([]);
    vi.advanceTimersByTime(500);
    expect(sim.view.displays).toEqual([]);
  });
  it('the first update after a reset is not delayed', () => {
    post('a');
    vi.advanceTimersByTime(10);
    sim.reset();
    post('b');
    expect(sim.view.displays[0]?.text[0]?.trim()).toBe('b');
  });
});

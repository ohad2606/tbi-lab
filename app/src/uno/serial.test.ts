/**
 * PLAN-UNO Phase 7 S3 part 1: serial ring buffer, baud text, batching in the run host, the sender,
 * the program chooser, the monitor's markup (reading aloud OFF by default, a toggle with aria-pressed)
 * and the LCD focus re-home. Synthetic worker messages only (no .hex).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VNode } from 'preact';
import type { UnoWorkerMessage, UnoWorkerRequest } from '@tbi-lab/mcu';
import { en } from '../i18n/messages.en.js';
import { he } from '../i18n/messages.he.js';
import { chooseProgram } from './devBench.js';
import { UNO_PROGRAMS } from './devHex.js';
import { measureOverflow } from './lcd.js';
import {
  EMPTY_SERIAL,
  MAX_BYTES,
  MAX_LINES,
  SerialBuffer,
  baudText,
  newLinesToSpeak,
} from './serialBuffer.js';
import { UnoSerialMonitorView, spokenText } from './serialMonitor.js';
import { SERIAL_INTERVAL_MS, UnoSimulation, type UnoWorkerLike } from './unoSimulation.js';

const bytes = (s: string) => new TextEncoder().encode(s);
type Lang = Record<keyof typeof en, string>;
const tOf = (lang: Lang) => (k: keyof typeof en, p?: Record<string, string | number>) =>
  lang[k].replace(/\{(\w+)\}/g, (_, n) => String(p?.[n] ?? ''));

function walk(n: unknown, visit: (v: VNode<Record<string, unknown>>) => void): void {
  if (Array.isArray(n)) return n.forEach((c) => walk(c, visit));
  if (n && typeof n === 'object' && 'props' in n) {
    const v = n as VNode<Record<string, unknown>>;
    visit(v);
    walk(v.props.children, visit);
  }
}
const byTestId = (root: VNode, id: string) => {
  const out: VNode<Record<string, unknown>>[] = [];
  walk(root, (v) => v.props['data-testid'] === id && out.push(v));
  return out;
};

describe('SerialBuffer', () => {
  it('splits lines on \\n and \\r\\n and keeps the unfinished line apart', () => {
    const b = new SerialBuffer();
    b.push(bytes('ready\r\nt 1000'));
    expect(b.snapshot()).toMatchObject({ lines: ['ready'], partial: 't 1000', completed: 1 });
    b.push(bytes(' 5\n'));
    expect(b.snapshot().lines).toEqual(['ready', 't 1000 5']);
    expect(b.snapshot().partial).toBe('');
  });
  it('is bounded: only the newest MAX_LINES stay and the dropped ones are counted', () => {
    const b = new SerialBuffer();
    for (let i = 0; i < MAX_LINES + 50; i++) b.push(bytes(`n${i}\n`));
    const s = b.snapshot();
    expect(s.lines).toHaveLength(MAX_LINES);
    expect(s.lines[0]).toBe('n50');
    expect(s.dropped).toBe(50);
    expect(s.completed).toBe(MAX_LINES + 50);
  });
  it('cuts one very long unbroken print into bounded lines', () => {
    const b = new SerialBuffer();
    b.push(bytes('x'.repeat(100_000)));
    const s = b.snapshot();
    expect(s.lines.length).toBeLessThanOrEqual(MAX_LINES);
    expect(s.lines.every((l) => l.length <= 120)).toBe(true);
    expect(s.partial.length).toBeLessThan(120);
  });
  it('decodes a multi-byte character split across batches and clears completely', () => {
    const b = new SerialBuffer();
    const e = bytes('é\n');
    b.push(e.slice(0, 1));
    b.push(e.slice(1));
    expect(b.snapshot().lines).toEqual(['é']);
    b.clear();
    expect(b.snapshot()).toEqual(EMPTY_SERIAL);
  });
});

describe('SerialBuffer limits', () => {
  it('keeps at most 64 KiB of text, dropping the oldest lines', () => {
    const b = new SerialBuffer();
    const line = 'y'.repeat(99); // 100 with the newline
    for (let i = 0; i < 1000; i++) b.push(bytes(`${line}\n`));
    const s = b.snapshot();
    expect(s.lines.length * 100).toBeLessThanOrEqual(MAX_BYTES);
    expect(s.dropped).toBe(1000 - s.lines.length);
    expect(s.dropped).toBeGreaterThan(0);
  });
  it('counts real UTF-8 bytes: Hebrew text is 2 bytes per letter', () => {
    const b = new SerialBuffer();
    const line = 'ש'.repeat(99); // 198 bytes + newline = 199
    for (let i = 0; i < 1000; i++) b.push(bytes(`${line}\n`));
    const s = b.snapshot();
    expect(s.lines.length * 199).toBeLessThanOrEqual(MAX_BYTES);
    expect(s.lines.length).toBeGreaterThan(300);
    expect(s.dropped).toBe(1000 - s.lines.length);
  });
  it('a newline right after a forced 120-character split adds no empty line', () => {
    const b = new SerialBuffer();
    b.push(bytes(`${'a'.repeat(120)}\nz\n`));
    expect(b.snapshot().lines.map((l) => l.length)).toEqual([120, 1]);
    const c = new SerialBuffer();
    c.push(bytes(`${'a'.repeat(120)}\r\n\n`)); // a real empty line after it is kept
    expect(c.snapshot().lines.map((l) => l.length)).toEqual([120, 0]);
  });
  it('replaces invalid UTF-8 with the replacement mark and handles CRLF', () => {
    const b = new SerialBuffer();
    b.push(new Uint8Array([0x61, 0xff, 0x62, 0x0d, 0x0a, 0x63, 0x0a]));
    expect(b.snapshot().lines).toEqual(['a\ufffdb', 'c']);
  });
});

describe('baudText', () => {
  it('names the standard rate behind the real one and says nothing for 0', () => {
    expect(baudText(9615)).toBe('9600');
    expect(baudText(115_200)).toBe('115200');
    expect(baudText(115_942)).toBe('115200');
    expect(baudText(12_345)).toBe('12345');
    expect(baudText(0)).toBeNull();
    expect(baudText(undefined)).toBeNull();
  });
});

describe('newLinesToSpeak / spokenText', () => {
  const snap = (n: number) => {
    const b = new SerialBuffer(5);
    for (let i = 0; i < n; i++) b.push(bytes(`l${i}\n`));
    return b.snapshot();
  };
  it('speaks only the newest few new lines and counts the skipped ones', () => {
    const r = newLinesToSpeak(snap(5), 0, 3);
    expect(r).toEqual({ text: ['l2', 'l3', 'l4'], skipped: 2, next: 5 });
    expect(newLinesToSpeak(snap(5), 5)).toEqual({ text: [], skipped: 0, next: 5 });
  });
  it('does not count lines already dropped from the ring as speakable', () => {
    const r = newLinesToSpeak(snap(12), 0, 10);
    expect(r.text).toEqual(['l7', 'l8', 'l9', 'l10', 'l11']);
    expect(r.skipped).toBe(7);
  });
  it('words are in both languages with the text isolated', () => {
    for (const lang of [en, he] as const) {
      const s = spokenText(tOf(lang), { text: ['ready'], skipped: 0 })!;
      expect(s).toContain('ready');
      expect(spokenText(tOf(lang), { text: ['a', 'b'], skipped: 4 })).toContain('4');
    }
    expect(spokenText(tOf(en), { text: [], skipped: 0 })).toBeNull();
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

describe('UnoSimulation serial', () => {
  let w: W;
  let sim: UnoSimulation;
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    w = new W();
    sim = new UnoSimulation({ createWorker: () => w, loadHex: async () => ':00000001FF' });
    await sim.run();
    w.say({ type: 'state', state: 'running', timeNs: 0 });
  });
  afterEach(() => {
    sim.dispose();
    vi.useRealTimers();
  });
  const say = (s: string, baud = 9615) =>
    w.say({ type: 'serial', bytes: bytes(s), timeNs: 1, baud });

  it('batches: at most 20 view updates a second, the last text always arrives', () => {
    const seen: number[] = [];
    sim.subscribe(() => seen.push(sim.view.serial.completed));
    for (let i = 0; i < 1000; i++) {
      vi.advanceTimersByTime(1);
      say(`l${i}\n`);
    }
    vi.advanceTimersByTime(SERIAL_INTERVAL_MS);
    // 20 windows in 1 s, plus the leading edge and the one change of the baud text.
    expect(seen.length).toBeLessThanOrEqual(22);
    expect(sim.view.serial.completed).toBe(1000);
    expect(sim.view.baud).toBe('9600');
  });
  it('keeps the ring bounded under a flood', () => {
    for (let i = 0; i < 5000; i++) say(`l${i}\n`);
    vi.advanceTimersByTime(SERIAL_INTERVAL_MS);
    expect(sim.view.serial.lines.length).toBeLessThanOrEqual(MAX_LINES);
    expect(sim.view.serial.dropped).toBe(5000 - MAX_LINES);
  });
  it('keeps the text after Stop, ignores late bytes, clears on the next Run and on Clear', async () => {
    say('a\n');
    say('b\n'); // inside the 50 ms window: pending
    sim.stop();
    expect(sim.view.serial.lines).toEqual(['a', 'b']);
    say('late\n');
    vi.advanceTimersByTime(200);
    expect(sim.view.serial.lines).toEqual(['a', 'b']);
    sim.clearSerial();
    expect(sim.view.serial).toEqual(EMPTY_SERIAL);
    say('x\n');
    await sim.run();
    expect(sim.view.serial).toEqual(EMPTY_SERIAL);
    expect(sim.view.baud).toBeNull();
  });
  it('sends typed text with a newline only while running', async () => {
    expect(sim.sendSerial('hi')).toBe(true);
    const m = w.sent.at(-1)!;
    expect(m.type).toBe('serial');
    expect(Array.from((m as { bytes: Uint8Array }).bytes)).toEqual([104, 105, 10]);
    sim.stop();
    const n = w.sent.length;
    expect(sim.sendSerial('x')).toBe(false);
    expect(w.sent).toHaveLength(n);
  });
  it('takes the speed to one decimal and drops it on Stop', () => {
    w.say({ type: 'speed', speed: 0.5432, timeNs: 1 });
    expect(sim.view.speed).toBe(0.5);
    sim.stop();
    expect(sim.view.speed).toBeNull();
  });
});

describe('program chooser', () => {
  it('offers only programs with a name and a description in both languages', () => {
    expect(UNO_PROGRAMS.length).toBeGreaterThanOrEqual(2);
    for (const id of UNO_PROGRAMS)
      for (const lang of [en, he] as const) {
        expect(lang[`uno.program.${id}` as keyof typeof en]).toBeTruthy();
        expect(lang[`uno.program.name.${id}` as keyof typeof en]).toBeTruthy();
      }
  });
  it('stops a running program and says so; an idle change only says the change', () => {
    const calls: string[] = [];
    let active = true;
    const sim = {
      get active() {
        return active;
      },
      stop: () => {
        calls.push('stop');
        active = false;
      },
      clearSerial: () => calls.push('clear'),
    };
    const t = tOf(en) as never;
    const first = chooseProgram(sim, t, 'Hello Serial');
    expect(calls).toEqual(['stop', 'clear']);
    expect(first).toBe('Program changed to Hello Serial. The run was stopped. Press Run.');
    const second = chooseProgram(sim, t, 'Blink');
    expect(calls).toEqual(['stop', 'clear', 'clear']);
    expect(second).toBe('Program changed to Blink.');
  });
});

describe('UnoSerialMonitorView', () => {
  const props = (over: Partial<Parameters<typeof UnoSerialMonitorView>[0]> = {}) => ({
    t: tOf(en),
    serial: { lines: ['ready'], partial: 't 10', completed: 1, dropped: 0 },
    baud: '9600',
    running: true,
    inputDropped: { stopped: 0, overflow: 0 },
    speak: false,
    input: '',
    onToggleSpeak: () => {},
    onInput: () => {},
    onSend: () => {},
    onClear: () => {},
    ...over,
  });
  it('reading aloud is off by default: the log is not live, the toggle is not pressed', () => {
    const v = UnoSerialMonitorView(props());
    const log = byTestId(v, 'uno-serial-log')[0]!;
    expect(log.props['aria-live']).toBe('off');
    expect(log.props.role).toBe('log');
    expect(log.props.tabIndex).toBe(0);
    expect(log.props.dir).toBe('ltr');
    expect(byTestId(v, 'uno-serial-speak')[0]!.props['aria-pressed']).toBe('false');
  });
  it('the toggle reports its state with aria-pressed and calls back', () => {
    const fn = vi.fn();
    const v = UnoSerialMonitorView(props({ speak: true, onToggleSpeak: fn }));
    const b = byTestId(v, 'uno-serial-speak')[0]!;
    expect(b.props['aria-pressed']).toBe('true');
    (b.props.onClick as () => void)();
    expect(fn).toHaveBeenCalledOnce();
  });
  it('shows baud text, the lines and the unfinished line; the empty and dropped notices', () => {
    const v = UnoSerialMonitorView(props());
    expect(byTestId(v, 'uno-serial-line')).toHaveLength(1);
    expect(byTestId(v, 'uno-serial-partial')).toHaveLength(1);
    const none = UnoSerialMonitorView(props({ serial: EMPTY_SERIAL, baud: null }));
    expect(byTestId(none, 'uno-serial-line')).toHaveLength(0);
    const dropped = UnoSerialMonitorView(
      props({ serial: { lines: ['x'], partial: '', completed: 300, dropped: 100 } }),
    );
    expect(byTestId(dropped, 'uno-serial-dropped')).toHaveLength(1);
  });
  it('every string is a translation key present in both languages', () => {
    for (const k of Object.keys(en).filter(
      (k) => k.startsWith('uno.serial.') || k.startsWith('uno.speed.'),
    ))
      expect(he[k as keyof typeof he], k).toBeTruthy();
  });
});

describe('measureOverflow (focus re-home)', () => {
  it('moves focus to the figure when the focused scroll box stops overflowing', () => {
    const figure = { focus: vi.fn() };
    const box = { scrollWidth: 100, clientWidth: 100 };
    expect(measureOverflow(box as never, figure, { activeElement: box })).toBe(false);
    expect(figure.focus).toHaveBeenCalledOnce();
  });
  it('leaves focus alone when it still overflows, or focus is elsewhere', () => {
    const figure = { focus: vi.fn() };
    const box = { scrollWidth: 300, clientWidth: 100 };
    expect(measureOverflow(box as never, figure, { activeElement: box })).toBe(true);
    const fit = { scrollWidth: 100, clientWidth: 100 };
    expect(measureOverflow(fit as never, figure, { activeElement: {} })).toBe(false);
    expect(figure.focus).not.toHaveBeenCalled();
  });
});

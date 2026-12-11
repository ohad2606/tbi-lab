/**
 * The Uno LCD view model (PLAN-UNO Phase 7, EX-10): pure functions from the worker's
 * `UnoI2cDisplayState` to what the 16x2 grid draws, the text alternative and the throttled spoken
 * update. No DOM, no hooks, so every rule is unit-tested without a browser.
 */
import type { UnoI2cDisplayState } from '@tbi-lab/mcu';

export const LCD_COLS = 16;
export const LCD_ROWS = 2;
/** At most one spoken update per this long (WCAG 4.1.3 without chatter on a counting display). */
export const LCD_ANNOUNCE_INTERVAL_MS = 2000;
/** The engine gives U+FFFD for a code the character ROM has no text form for. */
const UNDEFINED_CHAR = '�';
/** Drawn for such a cell, so a missing glyph is never an empty-looking blank. */
export const LCD_PLACEHOLDER = '▯';

export type LcdCellKind = 'char' | 'blank' | 'undefined';
export interface LcdCell {
  readonly kind: LcdCellKind;
  /** What is drawn in the cell (a space for blank). */
  readonly ch: string;
}
/** Why the glass shows nothing, when it does not: for the visible caption. */
export type LcdNotice = 'unpowered' | 'displayOff' | 'noBacklight' | null;

export interface LcdGrid {
  readonly rows: readonly (readonly LcdCell[])[];
  readonly lit: boolean;
  readonly notice: LcdNotice;
  readonly hasUndefined: boolean;
}

/** Glass shows characters only while powered and the display is on. */
export function lcdShowsText(state: UnoI2cDisplayState): boolean {
  return state.powered && state.displayOn;
}

export function lcdGrid(state: UnoI2cDisplayState): LcdGrid {
  const show = lcdShowsText(state);
  let hasUndefined = false;
  const rows = Array.from({ length: LCD_ROWS }, (_, r) =>
    Array.from({ length: LCD_COLS }, (_, c): LcdCell => {
      if (!show) return { kind: 'blank', ch: ' ' };
      const ch = state.text[r]?.[c] ?? ' ';
      if (ch === UNDEFINED_CHAR) {
        hasUndefined = true;
        return { kind: 'undefined', ch: LCD_PLACEHOLDER };
      }
      return ch === ' ' ? { kind: 'blank', ch: ' ' } : { kind: 'char', ch };
    }),
  );
  const notice: LcdNotice = !state.powered
    ? 'unpowered'
    : !state.displayOn
      ? 'displayOff'
      : !state.backlight
        ? 'noBacklight'
        : null;
  return { rows, lit: state.powered && state.backlight, notice, hasUndefined };
}

/** One line as plain text (a placeholder is read as "?"), trailing spaces dropped. */
export function lcdLineText(state: UnoI2cDisplayState, row: number): string {
  const g = lcdGrid(state).rows[row] ?? [];
  return g
    .map((c) => (c.kind === 'undefined' ? '?' : c.ch))
    .join('')
    .trimEnd();
}

/** True when the glass shows no character at all. */
export function lcdIsBlank(state: UnoI2cDisplayState): boolean {
  return Array.from({ length: LCD_ROWS }, (_, r) => lcdLineText(state, r)).every((l) => l === '');
}

/** The key the spoken update is compared on: a change of what is shown, or of why it is dark, is news. */
export function lcdSpokenKey(state: UnoI2cDisplayState): string {
  const text = lcdIsBlank(state) ? '' : `${lcdLineText(state, 0)}\n${lcdLineText(state, 1)}`;
  const notice = lcdGrid(state).notice;
  return notice ? `${notice}|${text}` : text;
}

export interface LcdAnnouncerDeps {
  speak: (state: UnoI2cDisplayState) => void;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  intervalMs?: number;
}

/**
 * Rate-limited announcements: speaks when the shown text changed, at most once per interval. A change
 * inside the interval is held and the LAST one is spoken when the interval ends (a counter says its
 * latest value, not every value). A change that returns to the last spoken text cancels the hold.
 * The first sight of a blank display says nothing.
 */
export class LcdAnnouncer {
  private spokenKey = '';
  private lastAt = Number.NEGATIVE_INFINITY;
  private timer: unknown = null;
  private pending: UnoI2cDisplayState | null = null;
  private readonly interval: number;

  constructor(private readonly deps: LcdAnnouncerDeps) {
    this.interval = deps.intervalMs ?? LCD_ANNOUNCE_INTERVAL_MS;
  }

  push(state: UnoI2cDisplayState): void {
    const key = lcdSpokenKey(state);
    if (key === this.spokenKey) {
      this.cancel();
      return;
    }
    const wait = this.lastAt + this.interval - this.deps.now();
    if (wait <= 0) {
      this.cancel();
      this.say(state, key);
      return;
    }
    this.pending = state;
    if (this.timer === null) {
      this.timer = this.deps.setTimer(() => {
        this.timer = null;
        const p = this.pending;
        this.pending = null;
        if (p) this.say(p, lcdSpokenKey(p));
      }, wait);
    }
  }

  private say(state: UnoI2cDisplayState, key: string): void {
    this.spokenKey = key;
    this.lastAt = this.deps.now();
    this.deps.speak(state);
  }

  private cancel(): void {
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
    this.pending = null;
  }

  dispose(): void {
    this.cancel();
  }
}

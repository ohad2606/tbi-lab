/**
 * Typed serial input that did NOT reach the board (PLAN-UNO Phase 7 S3 follow-up). The mcu worker
 * posts cumulative totals; this file turns them into the sentences the student sees and says, and
 * limits how often they are said. Pure: no DOM, no timers of its own except `AnnounceThrottle`.
 */
import type { MessageKey } from '../i18n/messages.en.js';
import { isolateLtr } from '../i18n/i18n.js';

type T = (key: MessageKey, params?: Record<string, string | number>) => string;

/** Bytes not delivered in this run: board not running / input buffer full. */
export interface InputDropped {
  readonly stopped: number;
  readonly overflow: number;
}
export const NO_INPUT_DROPPED: InputDropped = { stopped: 0, overflow: 0 };
/** The board's RX backlog (packages/mcu `unoHost`), named in the sentence so it is not a mystery. */
export const RX_BACKLOG_BYTES = 4096;
/** At most one spoken announcement per window, carrying the latest totals. */
export const DROPPED_SPEAK_INTERVAL_MS = 1000;

/** Totals from a worker message; anything not a count becomes 0 (never throws, never negative). */
export function takeDropped(m: { stopped?: unknown; overflow?: unknown }): InputDropped {
  const n = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  return { stopped: n(m.stopped), overflow: n(m.overflow) };
}

export const sameDropped = (a: InputDropped, b: InputDropped) =>
  a.stopped === b.stopped && a.overflow === b.overflow;

/** One sentence per cause, none for a zero count. Numbers are isolated (they sit in Hebrew text). */
export function droppedSentences(t: T, d: InputDropped): string[] {
  const out: string[] = [];
  if (d.stopped > 0)
    out.push(
      t(
        d.stopped === 1 ? 'uno.serial.notDelivered.stopped.one' : 'uno.serial.notDelivered.stopped',
        {
          count: isolateLtr(String(d.stopped)),
        },
      ),
    );
  if (d.overflow > 0)
    out.push(
      t(d.overflow === 1 ? 'uno.serial.notDelivered.full.one' : 'uno.serial.notDelivered.full', {
        count: isolateLtr(String(d.overflow)),
        size: isolateLtr(String(RX_BACKLOG_BYTES)),
      }),
    );
  return out;
}

/**
 * Leading edge at once, then the LAST value of each window: a paste that overflows again and again
 * is said once a second, not once per message.
 */
export class AnnounceThrottle {
  private at = Number.NEGATIVE_INFINITY;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private latest = '';
  constructor(
    private readonly say: (text: string) => void,
    private readonly now: () => number = Date.now,
    private readonly interval = DROPPED_SPEAK_INTERVAL_MS,
  ) {}
  push(text: string): void {
    this.latest = text;
    const wait = this.at + this.interval - this.now();
    if (wait <= 0) {
      this.cancel();
      this.at = this.now();
      this.say(text);
      return;
    }
    if (this.timer !== null) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.at = this.now();
      this.say(this.latest);
    }, wait);
  }
  /** A new run: forget the window and anything waiting. */
  cancel(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
  reset(): void {
    this.cancel();
    this.at = Number.NEGATIVE_INFINITY;
  }
}

/**
 * The Uno serial monitor's text: a bounded ring of completed lines plus the line still being
 * typed by the sketch. Pure data (no DOM, no Worker), so the bound and the decoding are unit tested.
 * Bytes are decoded as UTF-8 (a sketch prints ASCII; anything else shows as the replacement mark),
 * "\r\n" and "\n" end a line, a lone "\r" is dropped. A line longer than MAX_LINE_CHARS is cut into
 * several lines, so one unbroken print cannot grow memory or the page.
 */
export const MAX_LINES = 2000;
/** Total text kept: UTF-8 bytes of the completed lines (plus one per newline). */
export const MAX_BYTES = 64 * 1024;
export const MAX_LINE_CHARS = 120;

const encoder = new TextEncoder();
/** Real UTF-8 size of a line plus its newline. */
function lineBytes(line: string): number {
  return encoder.encode(line).length + 1;
}

export interface SerialSnapshot {
  /** The newest completed lines (at most MAX_LINES). */
  readonly lines: readonly string[];
  /** The line still being written (no newline yet). */
  readonly partial: string;
  /** Completed lines ever seen since the last clear, including those dropped from the ring. */
  readonly completed: number;
  /** Lines dropped from the ring because it is full. */
  readonly dropped: number;
}

export const EMPTY_SERIAL: SerialSnapshot = { lines: [], partial: '', completed: 0, dropped: 0 };

export class SerialBuffer {
  private lines: string[] = [];
  private partial = '';
  private completed = 0;
  private dropped = 0;
  private size = 0;
  /** The last line ended by the length limit: a newline right after it is the same line's end. */
  private justSplit = false;
  private decoder = new TextDecoder('utf-8');

  constructor(
    private readonly maxLines = MAX_LINES,
    private readonly maxChars = MAX_LINE_CHARS,
    private readonly maxBytes = MAX_BYTES,
  ) {}

  push(bytes: Uint8Array): void {
    const text = this.decoder.decode(bytes, { stream: true });
    for (const ch of text) {
      if (ch === '\r') continue;
      if (ch === '\n') {
        if (this.justSplit) this.justSplit = false;
        else this.endLine();
        continue;
      }
      this.justSplit = false;
      this.partial += ch;
      if (this.partial.length >= this.maxChars) {
        this.endLine();
        this.justSplit = true;
      }
    }
  }

  private endLine(): void {
    this.lines.push(this.partial);
    this.partial = '';
    this.completed++;
    this.size += lineBytes(this.lines[this.lines.length - 1]!);
    while (
      this.lines.length > this.maxLines ||
      (this.size > this.maxBytes && this.lines.length > 1)
    ) {
      this.size -= lineBytes(this.lines.shift()!);
      this.dropped++;
    }
  }

  clear(): void {
    this.lines = [];
    this.partial = '';
    this.completed = 0;
    this.dropped = 0;
    this.size = 0;
    this.justSplit = false;
    this.decoder = new TextDecoder('utf-8');
  }

  snapshot(): SerialSnapshot {
    return {
      lines: this.lines.slice(),
      partial: this.partial,
      completed: this.completed,
      dropped: this.dropped,
    };
  }
}

const STANDARD_BAUD = [300, 1200, 2400, 4800, 9600, 14400, 19200, 28800, 38400, 57600, 115200];

/**
 * The rate the sketch asked for, from the real rate of the chip's registers (9600 -> 9615): the
 * nearest standard rate within 3 %, else the rounded real rate. 0 / unknown -> null.
 */
export function baudText(real: number | null | undefined): string | null {
  if (!real || !Number.isFinite(real) || real <= 0) return null;
  for (const b of STANDARD_BAUD) if (Math.abs(real - b) / b <= 0.03) return String(b);
  return String(Math.round(real));
}

/**
 * The text a polite live region may read since line `from` (an absolute line number): at most
 * `max` new lines, the newest, plus how many were skipped. Pure; the caller throttles it (about 1 s).
 */
export function newLinesToSpeak(
  snap: SerialSnapshot,
  from: number,
  max = 3,
): { text: string[]; skipped: number; next: number } {
  const firstKept = snap.completed - snap.lines.length;
  const start = Math.max(from, firstKept);
  const fresh = snap.lines.slice(start - firstKept);
  const shown = fresh.slice(-max);
  return {
    text: shown,
    skipped: Math.max(0, snap.completed - from) - shown.length,
    next: snap.completed,
  };
}

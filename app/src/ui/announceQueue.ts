/**
 * Messages that land within ONE animation frame are spoken as one live-region update, in order, never
 * dropped (WCAG 4.1.3: a screen-reader user must not lose "Program changed..." when "Stopped" follows in
 * the same frame). A repeated message in the frame is said once, at the place of its last mention. The sentences are joined with
 * a space, after a full stop when the earlier one has no closing punctuation; the same rule serves
 * English and Hebrew (no language branch).
 */
const ENDS = /[.!?:;…]\s*$/u;

export class FrameJoiner {
  private parts: string[] = [];

  /** Adds a message; returns true when it is the first of a new frame (the caller schedules a flush). */
  add(text: string): boolean {
    const first = this.parts.length === 0;
    const t = text.trim();
    if (t === '') {
      // "Say nothing": it opens an (empty) frame when none is pending, but never drops queued news.
      if (first) this.parts = [''];
    } else {
      // A repeat moves to the end (A, B, A is said "B. A"): the newest mention is the one that counts.
      this.parts = this.parts.filter((p) => p !== '' && p !== t);
      this.parts.push(t);
    }
    return first;
  }

  /** The joined text of the frame; the frame is then empty. */
  take(): string {
    const out = this.parts
      .filter((p) => p !== '')
      .reduce((acc, p) => (acc === '' ? p : `${acc}${ENDS.test(acc) ? ' ' : '. '}${p}`), '');
    this.parts = [];
    return out;
  }

  discard(): void {
    this.parts = [];
  }
}

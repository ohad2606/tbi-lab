/**
 * Push-button speech for the canvas circuit (PLAN-UNO S4 part 2). A single press and its release are
 * both said. When presses come fast (a student tapping a key), the sentences would flood the screen
 * reader, so: the first change after quiet is said at once, later changes inside BUTTON_SPEECH_MS wait,
 * and when the wait is over only a button whose held state differs from the last SAID one speaks
 * (press-and-release inside the wait says nothing: the reader never heard it pressed).
 */
export const BUTTON_SPEECH_MS = 700;

export type ButtonSay = { id: string; held: boolean };

export class ButtonSpeech {
  private said = new Map<string, boolean>();
  private wanted = new Map<string, boolean>();
  private since: number | null = null;

  reset(): void {
    this.said.clear();
    this.wanted.clear();
    this.since = null;
  }

  /** The held set changed (or the wait ended: call again with the same set). waitMs: offer again then. */
  offer(held: readonly string[], now: number): { say: ButtonSay[]; waitMs: number | null } {
    const ids = new Set([...this.said.keys(), ...this.wanted.keys(), ...held]);
    for (const id of ids) this.wanted.set(id, held.includes(id));
    if (this.since !== null && now < this.since + BUTTON_SPEECH_MS)
      return { say: [], waitMs: this.since + BUTTON_SPEECH_MS - now };
    const say: ButtonSay[] = [];
    for (const [id, h] of this.wanted)
      if ((this.said.get(id) ?? false) !== h) {
        this.said.set(id, h);
        say.push({ id, held: h });
      }
    if (say.length > 0) this.since = now;
    else this.since = null;
    return { say, waitMs: null };
  }
}

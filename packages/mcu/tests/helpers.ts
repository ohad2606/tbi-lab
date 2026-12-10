import { readFileSync } from 'node:fs';
import type { RunLoopClock } from '../src/index.js';

export const MS = 1e6;
export const blinkHexText = (): string =>
  readFileSync(new URL('./fixtures/blink/blink.hex', import.meta.url), 'utf8');

/**
 * Deterministic wall clock: every `now()` call costs `costMs` (the simulated price of the work done
 * since the previous call); deferred callbacks run in order when `runUntil` advances the clock.
 */
export class FakeClock implements RunLoopClock {
  t = 0;
  private queue: { at: number; fn: () => void }[] = [];
  constructor(private readonly costMs: number) {}
  now(): number {
    const t = this.t;
    this.t += this.costMs;
    return t;
  }
  defer(fn: () => void, ms: number): void {
    this.queue.push({ at: this.t + ms, fn });
  }
  get pending(): number {
    return this.queue.length;
  }
  runUntil(wallMs: number): void {
    while (this.queue.length > 0 && this.t < wallMs) {
      this.queue.sort((a, b) => a.at - b.at);
      const next = this.queue.shift()!;
      this.t = Math.max(this.t, next.at);
      next.fn();
    }
  }
}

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
export const buttonSerialHexText = (): string =>
  readFileSync(new URL('./fixtures/button_serial/button_serial.hex', import.meta.url), 'utf8');

export const fixtureHexText = (name: string): string =>
  readFileSync(new URL(`./fixtures/${name}/${name}.hex`, import.meta.url), 'utf8');

/** A few hand-assembled AVR instructions (16-bit words), so serial tests need no toolchain. */
export const asm = {
  ldi: (r: number, k: number): number[] => [
    0xe000 | ((k & 0xf0) << 4) | ((r - 16) << 4) | (k & 15),
  ],
  sts: (address: number, r: number): number[] => [0x9200 | (r << 4), address],
  lds: (r: number, address: number): number[] => [0x9000 | (r << 4), address],
  /** Skip the next instruction when bit `b` of register `r` is set. */
  sbrs: (r: number, b: number): number[] => [0xfe00 | (r << 4) | b],
  inc: (r: number): number[] => [0x9403 | (r << 4)],
  /** I/O space (0x00-0x3f = data address - 0x20) loads and stores. */
  in: (r: number, io: number): number[] => [0xb000 | ((io & 0x30) << 5) | (r << 4) | (io & 15)],
  out: (io: number, r: number): number[] => [0xb800 | ((io & 0x30) << 5) | (r << 4) | (io & 15)],
  ori: (r: number, k: number): number[] => [
    0x6000 | ((k & 0xf0) << 4) | ((r - 16) << 4) | (k & 15),
  ],
  andi: (r: number, k: number): number[] => [
    0x7000 | ((k & 0xf0) << 4) | ((r - 16) << 4) | (k & 15),
  ],
  /** Skip the next instruction when bit `b` of I/O register `io` (0x00-0x1f) is set / clear. */
  sbis: (io: number, b: number): number[] => [0x9b00 | (io << 3) | b],
  sbic: (io: number, b: number): number[] => [0x9900 | (io << 3) | b],
  /** Skip the next instruction when bit `b` of register `r` is clear. */
  sbrc: (r: number, b: number): number[] => [0xfc00 | (r << 4) | b],
  /** Jump from the instruction at word `from` to word `to`. */
  rjmp: (from: number, to: number): number[] => [0xc000 | ((to - from - 1) & 0xfff)],
};
export function program(...parts: number[][]): Uint8Array {
  const words = parts.flat();
  const bytes = new Uint8Array(words.length * 2);
  words.forEach((w, i) => bytes.set([w & 0xff, w >> 8], i * 2));
  return bytes;
}

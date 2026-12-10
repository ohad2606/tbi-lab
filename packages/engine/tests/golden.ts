/**
 * PLAN-UNO Phase 2 (board abstraction): bit-exact golden records.
 *
 * A golden file records what the engine computes TODAY for the classic ESP32, so that the board
 * abstraction and the 5 V work can prove they change nothing. Numbers are compared exactly
 * (Object.is after a lossless JSON round trip; -0, NaN and the infinities are tagged strings
 * because JSON cannot carry them). A changed golden file is a FINDING to report, never something
 * to regenerate quietly: write mode (TBI_GOLDEN_WRITE=1) rewrites the file and then FAILS the test
 * on purpose, so a regenerated golden can never pass silently in the same run.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { expect } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

/** Lossless JSON form: finite numbers as is (JSON round-trips doubles exactly), the rest tagged. */
export function encode(v: unknown): Json {
  if (typeof v === 'number') {
    if (Object.is(v, -0)) return '#-0';
    if (Number.isNaN(v)) return '#NaN';
    if (v === Infinity) return '#Infinity';
    if (v === -Infinity) return '#-Infinity';
    return v;
  }
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
  if (Array.isArray(v)) return v.map(encode);
  if (typeof v === 'object') {
    const out: { [k: string]: Json } = {};
    for (const k of Object.keys(v as object).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined) out[k] = encode(x);
    }
    return out;
  }
  throw new Error(`golden: cannot encode a ${typeof v}`);
}

/** Compare `actual` with the golden file exactly; in write mode rewrite it and fail. */
export function expectGolden(file: string, actual: Record<string, unknown>): void {
  const enc = encode(actual);
  if (process.env.TBI_GOLDEN_WRITE === '1') {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(enc, null, 2)}\n`);
    throw new Error(
      `golden written to ${file}: review the diff, then rerun without TBI_GOLDEN_WRITE`,
    );
  }
  if (!existsSync(file)) throw new Error(`golden file missing: ${file}`);
  const golden = JSON.parse(readFileSync(file, 'utf8')) as { [k: string]: Json };
  // Case by case, so a failure names the circuit that changed.
  expect(Object.keys(enc as object).sort()).toEqual(Object.keys(golden).sort());
  for (const k of Object.keys(golden))
    expect((enc as { [k: string]: Json })[k], k).toEqual(golden[k]);
}

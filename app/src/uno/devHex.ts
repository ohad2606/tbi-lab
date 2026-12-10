/**
 * The program of the dev bench: the repo's existing blink test fixture (no new .hex, DEC-64). It is
 * read with a dynamic ?raw import ONLY from the dev chunk (devBench.tsx), which exists only behind
 * the flag in flag.ts, so no production bundle can contain it (R1, R2).
 */
export async function loadBlinkHex(): Promise<string> {
  const m = await import('../../../packages/mcu/tests/fixtures/blink/blink.hex?raw');
  return m.default;
}

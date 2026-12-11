/**
 * The programs of the dev bench: the repo's existing test fixtures (no new .hex, DEC-64). Each is
 * read with a dynamic ?raw import ONLY from the dev chunk (devBench.tsx), which exists only behind
 * the flag in flag.ts, so no production bundle can contain any of them (R1, R2). The paths are
 * literal so the bundler sees them; the list is what the chooser offers.
 *
 * Offered: `blink` (the L LED) and `hello` (the button_serial fixture: "ready" at 9600 baud, a time
 * line every second, and an echo of what is typed). Not offered yet: analog_serial and map_serial
 * read A0, which needs a circuit with a potentiometer (S3 part 2); on the bare bench they stop with
 * the "analog not supported" fault.
 */
export const UNO_PROGRAMS = ['blink', 'hello'] as const;
export type UnoProgramId = (typeof UNO_PROGRAMS)[number];

export function isProgramId(x: string): x is UnoProgramId {
  return (UNO_PROGRAMS as readonly string[]).includes(x);
}

export async function loadProgramHex(id: UnoProgramId): Promise<string> {
  const m =
    id === 'hello'
      ? await import('../../../packages/mcu/tests/fixtures/button_serial/button_serial.hex?raw')
      : await import('../../../packages/mcu/tests/fixtures/blink/blink.hex?raw');
  return m.default;
}

export const loadBlinkHex = () => loadProgramHex('blink');

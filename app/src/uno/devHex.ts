import type { HexSource } from './hexSource.js';

/**
 * The programs of the dev bench: the repo's existing test fixtures (no new .hex, DEC-64). Each is
 * read with a dynamic ?raw import ONLY from the dev chunk (devBench.tsx), which exists only behind
 * the flag in flag.ts, so no production bundle can contain any of them (R1, R2). The paths are
 * literal so the bundler sees them; the list is what the chooser offers.
 *
 * Offered: `blink` (the L LED), `hello` (the button_serial fixture: "ready" at 9600 baud, a time
 * line every second, and an echo of what is typed) and `analog_serial` (A0 and A3 printed over
 * Serial; the bench gives it a potentiometer on A0, see potCircuit.ts). map_serial also reads A0 but is not
 * offered; on the bare bench an analog read stops with the "analog not supported" fault. `servo_sweep`
 * (Servo on D9: 0, 90, 180 degrees, then 1500 us) gets an SG90 on D9 from servoModel.ts.
 */
export const UNO_PROGRAMS = ['blink', 'hello', 'analog_serial', 'servo_sweep'] as const;
export type UnoProgramId = (typeof UNO_PROGRAMS)[number];

export function isProgramId(x: string): x is UnoProgramId {
  return (UNO_PROGRAMS as readonly string[]).includes(x);
}

/** The program reads an analog pin, so the bench shows the potentiometer slider and builds its circuit. */
export function usesAnalog(id: UnoProgramId): boolean {
  return id === 'analog_serial';
}

/** The program drives a servo, so the bench wires an SG90 to D9 and shows the horn. */
export function usesServo(id: UnoProgramId): boolean {
  return id === 'servo_sweep';
}

export async function loadProgramHex(id: UnoProgramId): Promise<string> {
  const m =
    id === 'hello'
      ? await import('../../../packages/mcu/tests/fixtures/button_serial/button_serial.hex?raw')
      : id === 'analog_serial'
        ? await import('../../../packages/mcu/tests/fixtures/analog_serial/analog_serial.hex?raw')
        : id === 'servo_sweep'
          ? await import('../../../packages/mcu/tests/fixtures/servo_sweep/servo_sweep.hex?raw')
          : await import('../../../packages/mcu/tests/fixtures/blink/blink.hex?raw');
  return m.default;
}

/** The one live HexSource: the repo fixtures above. An unknown id is "not available", not a throw. */
export const fixtureHexSource: HexSource = {
  kind: 'fixture',
  load: async (id) =>
    isProgramId(id)
      ? { ok: true, kind: 'fixture', hex: await loadProgramHex(id) }
      : { ok: false, kind: 'fixture', reason: 'not_available' },
};

export const loadBlinkHex = () => loadProgramHex('blink');

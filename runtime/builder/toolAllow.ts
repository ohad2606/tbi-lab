/**
 * The tools a sandboxed build step may run (build-job.ts), by read-only toolchain home. Kept apart
 * from the driver (which runs at import) so the list is unit-tested.
 */
import { basename, normalize } from 'node:path';

/**
 * Pinned tools by read-only toolchain home: the Arduino toolchain, (Sprint 19B) the MicroPython
 * build home with tbi-mklfs (the interpreter's file system image) and (Sprint 24) mpy-cross, and
 * (PLAN-UNO Phase 3, ops C7/R4) the Uno toolchain: arduino-cli and avr-nm only. avrdude and
 * arduinoOTA sit in the same home (index dependencies) and are never run.
 */
export const TOOLCHAINS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['/opt/tbi-arduino/', new Set(['arduino-cli', 'esptool', 'xtensa-esp32-elf-nm'])],
  // Sprint 24: and mpy-cross, the interpreter's own compiler (compile only: the Build syntax check).
  ['/opt/tbi-micropython/', new Set(['tbi-mklfs', 'mpy-cross'])],
  ['/opt/tbi-arduino-avr/', new Set(['arduino-cli', 'avr-nm'])],
]);

/** Whether `file` is exactly (no `..`, no doubled slash) an allow-listed tool. */
export function isPinnedTool(file: string): boolean {
  if (typeof file !== 'string' || normalize(file) !== file) return false;
  return [...TOOLCHAINS].some(
    ([home, tools]) => file.startsWith(home) && tools.has(basename(file)),
  );
}

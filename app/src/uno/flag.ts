/**
 * The dev-only Uno switch (R1, R13). ONE use site, written as a literal so the bundler removes the
 * branch (and the dynamic imports inside it) from every production build, whatever the variable is.
 * Unset (the default) = the kill switch: nothing here is reachable.
 */
export type UnoDevModule = typeof import('./devBench.js');

export function unoDevLoader(): (() => Promise<UnoDevModule>) | null {
  if (import.meta.env.DEV && import.meta.env.VITE_UNO_DEV === '1') {
    return () => import('./devBench.js');
  }
  return null;
}

/**
 * The first lesson (EX-01) of the Home card (UNO-BOARD-PICKER-SPEC section 6): present ONLY where this
 * build has the Uno (the same dev literal as above, so the branch and the module behind it vanish from
 * every production build). Until the real EX-01 hex ships (S5) the lesson is the dev blink circuit.
 */
export type UnoLessonModule = typeof import('./firstLesson.js');

export function unoLessonLoader(): (() => Promise<UnoLessonModule>) | null {
  if (import.meta.env.DEV && import.meta.env.VITE_UNO_DEV === '1') {
    return () => import('./firstLesson.js');
  }
  return null;
}

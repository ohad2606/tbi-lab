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

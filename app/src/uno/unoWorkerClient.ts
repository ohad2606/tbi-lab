import type { UnoWorkerLike } from './unoSimulation.js';

/** One module Worker from the bundle's own /assets (no inline, blob or data worker; R8). */
export function createUnoWorker(): UnoWorkerLike {
  return new Worker(new URL('./unoWorker.ts', import.meta.url), {
    type: 'module',
    name: 'tbi-lab-uno',
  }) as unknown as UnoWorkerLike;
}

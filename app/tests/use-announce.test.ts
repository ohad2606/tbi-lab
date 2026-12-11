/**
 * useAnnounce: the pending animation frame is cancelled on unmount (no state set on a gone component).
 * preact/hooks is replaced by a tiny recorder, since the app tests run without a DOM.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cleanups: (() => void)[] = [];
const sets: string[] = [];
vi.mock('preact/hooks', () => ({
  useRef: (v: unknown) => ({ current: v }),
  useState: (v: string) => [v, (x: string) => sets.push(x)],
  useEffect: (fn: () => (() => void) | void) => {
    const c = fn();
    if (c) cleanups.push(c);
  },
}));

describe('useAnnounce', () => {
  let frames: (() => void)[];
  beforeEach(() => {
    frames = [];
    sets.length = 0;
    cleanups.length = 0;
    vi.stubGlobal('requestAnimationFrame', (fn: () => void) => frames.push(fn));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      frames[id - 1] = () => {};
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('cancels the pending frame on unmount', async () => {
    const { useAnnounce } = await import('../src/ui/useAnnounce.js');
    const [, announce] = useAnnounce();
    announce('Running');
    sets.length = 0;
    cleanups.forEach((c) => c()); // unmount
    frames.forEach((f) => f());
    expect(sets).toEqual([]);
  });

  it('joins messages of one frame and does not drop them for an empty one', async () => {
    const { useAnnounce } = await import('../src/ui/useAnnounce.js');
    const [, announce] = useAnnounce();
    announce('A');
    announce('');
    announce('B');
    frames.forEach((f) => f());
    expect(sets.at(-1)?.trim()).toBe('A. B');
  });
});

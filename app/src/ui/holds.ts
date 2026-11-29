/**
 * A momentary control held by several holders at once (a pointer, Space, Enter): pressed by the
 * first, released only when the last lets go. `releaseAll` is for blur and pointer cancel, so
 * nothing stays pressed. Pure: `press` is the one action path (controls.ts).
 */
export function createHolds(press: (id: string, pressed: boolean) => void) {
  const holders = new Map<string, string>();
  const heldId = (id: string) => [...holders.values()].includes(id);
  return {
    /** A holder already holding (key auto-repeat) changes nothing. */
    hold(holder: string, id: string) {
      if (holders.has(holder)) return;
      const already = heldId(id);
      holders.set(holder, id);
      if (!already) press(id, true);
    },
    release(holder: string) {
      const id = holders.get(holder);
      if (id === undefined) return;
      holders.delete(holder);
      if (!heldId(id)) press(id, false);
    },
    releaseAll() {
      const ids = new Set(holders.values());
      holders.clear();
      for (const id of ids) press(id, false);
    },
    /** The session ended: its presses went with it. */
    clear() {
      holders.clear();
    },
  };
}

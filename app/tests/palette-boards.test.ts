/** PLAN-UNO Phase 7 S2a: the Uno is placeable in a document but the Palette still lists only the ESP32. */
import { describe, expect, it } from 'vitest';
import { PALETTE_GROUPS } from '../src/ui/Palette.js';

describe('Palette boards', () => {
  it('lists only the ESP32 board (the Uno waits for the picker)', () => {
    const boards = PALETTE_GROUPS.flatMap((g) => g.types).filter((t) => t.startsWith('board.'));
    expect(boards).toEqual(['board.esp32_devkitc_wroom32']);
  });
});

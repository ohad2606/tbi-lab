/** Board picker Flow A (UNO-BOARD-PICKER-SPEC §2, DEC-66): choice, persistence, fallback, create. */
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { ProjectStore } from '../src/persistence/store.js';
import { AppStore, type Preferences } from '../src/state/app.js';
import { PREF_BOARD_CHOICE, boardOptions, resolveBoardChoice } from '../src/state/boardChoice.js';
import { en } from '../src/i18n/messages.en.js';
import { he } from '../src/i18n/messages.he.js';

function memoryPrefs(initial: Record<string, string> = {}): Preferences {
  const data = { ...initial };
  return { get: (k) => data[k] ?? null, set: (k, v) => void (data[k] = v) };
}
async function setup(prefs = memoryPrefs(), languages = ['en-US']) {
  let n = 0;
  const app = new AppStore({
    storage: await ProjectStore.open(new IDBFactory()),
    prefs,
    languages,
    newId: () => `id${++n}`,
    autosaveDebounceMs: 1,
  });
  await app.init();
  return app;
}

describe('which options render', () => {
  it('lists Uno, ESP32, No board in that order when the Uno is in the build', () => {
    expect(boardOptions(true).map((o) => o.choice)).toEqual(['uno', 'esp32', 'none']);
  });
  it('has no Uno option otherwise', () => {
    expect(boardOptions(false).map((o) => o.choice)).toEqual(['esp32', 'none']);
  });
  it('new picker text never says Arduino, in either language', () => {
    for (const m of [en, he])
      for (const [k, v] of Object.entries(m))
        if (k.startsWith('board.')) expect(v).not.toMatch(/arduino/i);
    expect(
      boardOptions(true)
        .map((o) => en[o.nameKey])
        .join(),
    ).not.toMatch(/arduino/i);
  });
});

describe('no-sign-in hints', () => {
  it('Uno and ESP32 have an anon hint in both languages, None has none', () => {
    for (const o of boardOptions(true)) {
      if (o.choice === 'none') expect(o.descAnonKey).toBeUndefined();
      else {
        expect(en[o.descAnonKey!]).toBeTruthy();
        expect(he[o.descAnonKey!]).toBeTruthy();
      }
    }
  });
});

describe('choice persistence and fallback', () => {
  it('first use is no board', async () => {
    expect((await setup()).lastBoardChoice(true)).toBe('none');
  });
  it('remembers the last choice', async () => {
    const prefs = memoryPrefs();
    (await setup(prefs)).setLastBoardChoice('esp32');
    expect((await setup(prefs)).lastBoardChoice(true)).toBe('esp32');
  });
  it('falls back to no board for junk, empty, or a board this build lacks', () => {
    expect(resolveBoardChoice('mega', true)).toBe('none');
    expect(resolveBoardChoice('', true)).toBe('none');
    expect(resolveBoardChoice(null, true)).toBe('none');
    expect(resolveBoardChoice('uno', false)).toBe('none');
    expect(resolveBoardChoice('uno', true)).toBe('uno');
  });
  it('uses the stored key', async () => {
    const app = await setup(memoryPrefs({ [PREF_BOARD_CHOICE]: 'esp32' }));
    expect(app.lastBoardChoice(false)).toBe('esp32');
  });
});

describe('creating with a board', () => {
  it('no board is the project of today, without a board part', async () => {
    const app = await setup();
    await app.newProject('A');
    expect(app.state.doc!.components.filter((c) => c.type.startsWith('board.'))).toEqual([]);
    expect(app.state.notice).toBeNull();
  });
  it('ESP32: one board with its starter program and one polite message', async () => {
    const app = await setup();
    await app.newProject('B', 'esp32');
    const doc = app.state.doc!;
    const boards = doc.components.filter((c) => c.type.startsWith('board.'));
    expect(boards.map((c) => c.type)).toEqual(['board.esp32_devkitc_wroom32']);
    expect(Object.keys(doc.programs)).toEqual([boards[0]!.id]);
    expect(app.state.notice).toMatchObject({ key: 'board.created', tone: 'info' });
    expect(app.state.notice?.params?.board).toContain('ESP32 DevKitC');
  });
  it('Uno in Hebrew: the name is isolated LTR', async () => {
    const app = await setup(memoryPrefs(), ['he-IL']);
    await app.newProject('C', 'uno');
    expect(
      app.state.doc!.components.filter((c) => c.type.startsWith('board.')).map((c) => c.type),
    ).toEqual(['board.arduino_uno_r3']);
    expect(app.state.notice?.params?.board).toBe('⁦Uno (ATmega328P)⁩');
  });
});

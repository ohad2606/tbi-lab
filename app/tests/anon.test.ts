/**
 * Phase 8 S2: the free version's blocked controls. The rules are pure (anon.ts); the store refuses
 * Run of an ESP32 project, announces the reason once (no alert banner), and Build says the same.
 * Locale parity of the anon.* keys is checked here too (both languages, same placeholders).
 */
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProjectDocument } from '@tbi-lab/domain';
import {
  anonReasons,
  anonRunBlocker,
  announceAnon,
  onAnonAnnounce,
  unoEditedBlocker,
} from '../src/anon.js';
import { EXAMPLES_WITH_DOCUMENTS as EXAMPLES } from '../src/examples/documents.js';
import { en } from '../src/i18n/messages.en.js';
import { he } from '../src/i18n/messages.he.js';
import { ProjectStore } from '../src/persistence/store.js';
import { ProgramBuilds } from '../src/programs/state.js';
import type { SimState, SimulationHost } from '../src/sim/controller.js';
import { AppStore, type Preferences } from '../src/state/app.js';
import { buildBlocker } from '../src/ui/buildAction.js';

afterEach(() => vi.unstubAllEnvs());

const example = (id: string) =>
  structuredClone(EXAMPLES.find((e) => e.id === id)!.document) as ProjectDocument;

describe('anon rules', () => {
  it('an ESP32 project is refused at Run and names both reasons; a DC project has none', () => {
    const esp = example('esp32-blink');
    expect(anonRunBlocker(esp)).toBe('anon.esp32Blocked');
    expect(anonReasons(esp)).toEqual(['anon.esp32Blocked', 'anon.buildBlocked']);
    const dc = example('led-current');
    expect(anonRunBlocker(dc)).toBeNull();
    expect(anonReasons(dc)).toEqual([]);
    expect(anonReasons(null)).toEqual([]);
  });

  it('Uno edited-source rule: only the shipped source runs; line endings do not count', () => {
    const shipped = 'void setup() {}\nvoid loop() {}\n';
    expect(unoEditedBlocker(shipped, shipped)).toBeNull();
    expect(unoEditedBlocker(shipped.replace(/\n/g, '\r\n'), shipped)).toBeNull();
    expect(unoEditedBlocker(shipped + ' ', shipped)).toBe('anon.unoEdited');
    expect(unoEditedBlocker(shipped, null)).toBe('anon.unoEdited'); // nothing precompiled for it
  });

  it('every call to announceAnon reaches the listener once; unsubscribed listeners get nothing', () => {
    const seen: string[] = [];
    const off = onAnonAnnounce((k) => seen.push(k));
    announceAnon('anon.buildBlocked');
    announceAnon('anon.buildBlocked');
    off();
    announceAnon('anon.esp32Blocked');
    expect(seen).toEqual(['anon.buildBlocked', 'anon.buildBlocked']);
  });
});

describe('Build blocker text', () => {
  const opts = { available: false, readOnly: false, simulating: false, view: null };
  it('names the free version in the anonymous build, the service otherwise', () => {
    expect(buildBlocker(opts)).toBe('build.unavailable');
    vi.stubEnv('VITE_ACCESS_MODE', 'anonymous');
    expect(buildBlocker(opts)).toBe('anon.buildBlocked');
  });
});

const prefs = (): Preferences => {
  const d: Record<string, string> = {};
  return { get: (k) => d[k] ?? null, set: (k, v) => void (d[k] = v) };
};

async function store() {
  const runs: ProjectDocument[] = [];
  const sim: SimulationHost = {
    state: { status: 'stopped' } as SimState,
    active: false,
    subscribe: () => () => {},
    run: async (doc) => void runs.push(doc),
    control: () => true,
    momentary: () => true,
    stop: () => {},
    dispose: () => {},
  };
  const app = new AppStore({
    storage: await ProjectStore.open(new IDBFactory()),
    prefs: prefs(),
    languages: ['he'],
    newId: () => 'x1',
    simulation: sim,
    builds: new ProgramBuilds({ client: null, sessionActive: () => false }),
    autosaveDebounceMs: 1,
  });
  await app.init();
  await app.newProject('anon');
  return { app, runs };
}

describe('Run in the free version', () => {
  it('ESP32: refused, announced once per activation, no alert notice, nothing started', async () => {
    vi.stubEnv('VITE_ACCESS_MODE', 'anonymous');
    const { app, runs } = await store();
    app.apply({
      ok: true,
      doc: { ...example('esp32-blink'), projectId: app.state.doc!.projectId },
    });
    const seen: string[] = [];
    const off = onAnonAnnounce((k) => seen.push(k));
    expect(app.runBlocker()).toMatchObject({
      key: 'anon.esp32Blocked',
      params: { esp32: '⁦ESP32⁩', uno: '⁦Arduino Uno⁩' },
    });
    app.run();
    app.run();
    off();
    expect(seen).toEqual(['anon.esp32Blocked', 'anon.esp32Blocked']);
    expect(app.state.notice).toBeNull();
    expect(runs).toHaveLength(0);
  });

  it('a DC project still runs; the signed-in build keeps its old behaviour', async () => {
    vi.stubEnv('VITE_ACCESS_MODE', 'anonymous');
    const a = await store();
    a.app.apply({
      ok: true,
      doc: { ...example('led-current'), projectId: a.app.state.doc!.projectId },
    });
    expect(a.app.runBlocker()).toBeNull();
    a.app.run();
    expect(a.runs).toHaveLength(1);
    vi.unstubAllEnvs();
    const b = await store();
    b.app.apply({
      ok: true,
      doc: { ...example('esp32-blink'), projectId: b.app.state.doc!.projectId },
    });
    expect(b.app.runBlocker()).toBeNull(); // no build client: the old explanation comes at Run
  });
});

describe('anon.* messages', () => {
  const keys = Object.keys(en).filter((k) => k.startsWith('anon.'));
  const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  it('exist in both languages with the same placeholders, and are not empty', () => {
    expect(keys.length).toBeGreaterThanOrEqual(7);
    for (const k of keys) {
      const h = (he as Record<string, string>)[k];
      expect(h, k).toBeTruthy();
      expect(holes(h!), k).toEqual(holes((en as Record<string, string>)[k]!));
    }
  });
  it('the Hebrew reasons start with the same plain phrase students will see', () => {
    for (const k of ['anon.esp32Blocked', 'anon.buildBlocked'] as const)
      expect(he[k]).toMatch(/^לא זמין בגרסה החינמית, דורש התחברות/);
  });
});

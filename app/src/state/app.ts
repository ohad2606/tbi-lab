/**
 * Application state: project lifecycle, the open document, selection, save state and
 * locale. UI-framework independent, so it is unit-testable without a DOM.
 *
 * Ownership (architecture §2, ADR-001): the Project Document in local storage is the source
 * of truth. User preferences (locale, last open project) are stored separately and are never
 * written into a project.
 */

import {
  addComponent,
  CATALOG,
  PROGRAM_FIRMWARE,
  SCHEMA_VERSION,
  copyAsNewProject,
  createPackage,
  createProject,
  emptySelection,
  firstAvailableName,
  projectNameKey,
  projectNameTaken,
  classifyEdit,
  historyTarget,
  liveChanges,
  openDocument,
  packageFileName,
  parsePackage,
  renameProject,
  serializePackage,
  setProgramText,
  addProgramFile,
  renameProgramFile,
  deleteProgramFile,
  unpinLibrary,
  useBoardProgram,
  stampRevision,
  validateProject,
  type EditResult,
  type ImportError,
  type ProjectDocument,
  type Selection,
} from '@tbi-lab/domain';
import {
  negotiateLocale,
  getLocale,
  isolateLtr,
  isolateUserText,
  translate,
  type LocaleInfo,
  type MessageKey,
} from '../i18n/i18n.js';
import {
  BOARD_CENTRE,
  PREF_BOARD_CHOICE,
  boardOptions,
  resolveBoardChoice,
  type BoardChoice,
} from './boardChoice.js';
import { applyBoardChange, boardOf, planBoardChange } from './boardChange.js';
import { Autosave, type SaveState } from '../persistence/autosave.js';
import {
  ProjectExistsError,
  isQuotaError,
  versionOf,
  type ProjectIndexEntry,
  type ProjectStorage,
} from '../persistence/store.js';
import { buildProjectLink, displayName, type BuiltLink } from '../links.js';
import {
  findExample,
  loadExampleDocument,
  withExampleVariant,
  type Example,
  type ExampleProbe,
} from '../examples/catalog.js';
import type { LiveControl } from '@tbi-lab/engine';
import type { SimState, SimulationHost } from '../sim/controller.js';
import type { ProgramBuilds } from '../programs/state.js';
import {
  announceAnon,
  anonParams,
  anonRunBlocker,
  isAnonReason,
  isAnonymousBuild,
} from '../anon.js';
import { bodyOverlaps, type Overlap } from '../geometry/overlap.js';
import { BuildTransportError, type BuildClient } from '../programs/client.js';

interface HistoryEntry {
  before: ProjectDocument;
  after: ProjectDocument;
  /** Consecutive edits with the same tag (typing in the code editor) form one undo step. */
  tag?: string;
  at?: number;
  /**
   * Sprint 20 (owner decision, s20r round 2): the routes adjusted when the project was opened,
   * shown but NOT stored. Undo/redo of it only changes what is shown while nothing has been
   * stored since the project opened; the first genuine edit stores the document (adjusted routes
   * and current schema) like any edit, and this flag is cleared.
   */
  unsaved?: boolean;
}

/** Typing pauses longer than this start a new undo step. */
const COALESCE_MS = 1500;

const HISTORY_LIMIT = 100;

export const APP_VERSION = '0.2.0';

export interface Preferences {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export const PREF_LOCALE = 'tbi-lab.locale';
/** The most recently opened project (a per-device note; the app no longer reopens it on start). */
export const PREF_LAST_PROJECT = 'tbi-lab.lastProject';
/** TBI-014: the first-run welcome was started or dismissed for good on this device. */
export const PREF_FIRST_RUN = 'tbi-lab.firstRun.v1';
/** TBI-014 slice 2: the next-step card in the editor was dismissed on this device. */
export const PREF_NEXT_STEP = 'tbi-lab.nextStep.v1';
/** Sprint 13 H4: the first-run guide was dismissed on this device (versioned: a new guide shows again). */
export const PREF_ONBOARDING = 'tbi-lab.onboarding.v1';

/**
 * One user-facing message. `tone` separates technical failures (`error`: something did not
 * happen) from advice (`warning`) and confirmations (`info`). Text is always a message key:
 * no raw exception text ever reaches the UI.
 */
export type Notice = {
  /** Already announced by the control that caused it: no live-region role (see `apply`). */
  quiet?: boolean;
  key: MessageKey;
  params?: Record<string, string | number>;
  tone?: 'error' | 'warning' | 'info';
  /**
   * Sprint 21 (s21r): further messages shown in the same banner after the main one, so a notice
   * that follows another (an import's "Imported ..." after the open's "routes adjusted") does
   * not hide it.
   */
  also?: readonly MessageKey[];
};

/**
 * Sprint 13 OS-04: the first body overlap an edit would CREATE for a part whose placement it
 * adds or changes (overlaps already in the document are not the edit's doing), or null.
 */
function newOverlap(before: ProjectDocument, after: ProjectDocument): Overlap | null {
  const moved = new Set<string>();
  for (const [id, p] of Object.entries(after.layout.components)) {
    const q = before.layout.components[id];
    if (!q || q.x !== p.x || q.y !== p.y || q.rotation !== p.rotation) moved.add(id);
  }
  if (!moved.size) return null;
  const existing = new Set(bodyOverlaps(before).map((o) => `${o.a}|${o.b}`));
  return bodyOverlaps(after, moved).find((o) => !existing.has(`${o.a}|${o.b}`)) ?? null;
}

/** A project file ready to be handed to the browser as a download. */
export interface ExportedFile {
  fileName: string;
  text: string;
}

export interface AppState {
  screen: 'loading' | 'home' | 'editor' | 'unavailable';
  locale: LocaleInfo;
  projects: ProjectIndexEntry[];
  doc: ProjectDocument | null;
  /** Set when the open project comes from a newer schema: nothing may be written. */
  readOnly: { schemaVersion: number } | null;
  /** A newer-schema project whose content this version cannot display. */
  unreadable: { schemaVersion: number; name: string } | null;
  selection: Selection;
  saveState: SaveState;
  notice: Notice | null;
  /** Runtime simulation state. Never persisted: a reopened project is always stopped. */
  sim: SimState;
  /** Undo/redo depth (the history itself is session state, never persisted). */
  history: { undo: number; redo: number };
  /** Why saving failed, when saveState is 'error'. */
  saveError: 'quota' | 'write' | 'conflict' | null;
  /** Probes an opened example suggests for its project (editor presentation state only). */
  suggestedProbes: { projectId: string; exampleId?: string; probes: ExampleProbe[] } | null;
  /**
   * The name just submitted to create or rename a project reads the same as another project's
   * name in this library (see projectNameKey). Shown inline next to the field; nothing was
   * written.
   */
  nameConflict:
    { scope: 'create'; name: string } | { scope: 'rename'; projectId: string; name: string } | null;
}

export interface AppDeps {
  storage: ProjectStorage | null;
  prefs: Preferences;
  languages: readonly string[];
  newId: () => string;
  clock?: { now(): Date };
  autosaveDebounceMs?: number;
  /** Mode A simulation host. Absent in contexts that never simulate (some unit tests). */
  simulation?: SimulationHost;
  /** Program build state (Sprint 7); absent where no build service is used. */
  builds?: ProgramBuilds;
  /** Build service client, for the Advanced prebuilt image upload. */
  buildClient?: BuildClient;
  /**
   * Layout repair applied to a project when it is opened (Sprint 10): re-routes stored wires
   * that run through an unrelated pin or along a header row (domain `repairWireRoutes`, given
   * the canvas symbol boxes). Presentation only: endpoints and nets never change.
   */
  repairLayout?: (doc: ProjectDocument) => ProjectDocument;
  /**
   * Wire routing integrity: the canonical routes of the automatic wires (domain `routeAutoWires`,
   * given the canvas symbol boxes), applied after every edit that changes the layout's geometry
   * (positions, rotations, parts, junctions, wire ends or constraints), never to an undo/redo
   * (which restores a document exactly as it was). Presentation only: endpoints never change.
   */
  routeLayout?: (doc: ProjectDocument) => ProjectDocument;
}

/**
 * What automatic routes depend on: the parts and their placements, the junctions, every wire's ends
 * and, for a manual wire, its geometry; for an automatic wire its constraints (not its route).
 */
export function layoutGeometryKey(doc: ProjectDocument): string {
  return JSON.stringify([
    doc.components.map((c) => [c.id, c.type]),
    doc.layout.components,
    doc.layout.junctions,
    doc.layout.wires.map((w) => [w.id, w.from, w.to, w.auto ?? w.vertices]),
  ]);
}

export class AppStore {
  /** The repairs applied to a project as it is opened: manual wires' repair, automatic routes. */
  private layoutOnOpen(doc: ProjectDocument): ProjectDocument {
    const repaired = this.deps.repairLayout?.(doc) ?? doc;
    return this.deps.routeLayout?.(repaired) ?? repaired;
  }
  private stateValue: AppState;
  private listeners = new Set<() => void>();
  private opens = 0;
  private moving: string | undefined;
  private autosave: Autosave | null = null;
  /**
   * Undo/redo history of persistent edits: pairs of document contents. Session-only (a
   * reopened project starts with an empty history). Never holds language, Run/Stop, results,
   * button presses, selection or camera: those are not project edits.
   */
  private past: HistoryEntry[] = [];
  private future: HistoryEntry[] = [];
  private deviceId = 'unknown-device';

  constructor(private readonly deps: AppDeps) {
    const stored = deps.prefs.get(PREF_LOCALE);
    this.stateValue = {
      screen: 'loading',
      locale: getLocale(stored ?? negotiateLocale(deps.languages)),
      projects: [],
      doc: null,
      readOnly: null,
      unreadable: null,
      selection: emptySelection(),
      saveState: 'saved',
      notice: null,
      sim: { status: 'stopped' },
      history: { undo: 0, redo: 0 },
      saveError: null,
      suggestedProbes: null,
      nameConflict: null,
    };
    deps.simulation?.subscribe(() => this.set({ sim: deps.simulation!.state }));
  }

  get state(): AppState {
    return this.stateValue;
  }

  /** How many times a stored project was opened: its document replaces, it does not edit. */
  get openCount(): number {
    return this.opens;
  }

  /** The wire the edit being notified moves (see `apply`); undefined at any other time. */
  get movedWire(): string | undefined {
    return this.moving;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private set(patch: Partial<AppState>): void {
    const before = this.stateValue.doc?.projectId;
    this.stateValue = { ...this.stateValue, ...patch };
    for (const l of this.listeners) l();
    const doc = this.stateValue.doc;
    if (doc && doc.projectId !== before) this.lookupBuilds(doc);
  }

  /** Program build state, when a build service is configured. */
  get builds(): ProgramBuilds | null {
    return this.deps.builds ?? null;
  }

  /** A project was opened: recover existing builds of its programs (never builds). */
  private lookupBuilds(doc: ProjectDocument): void {
    const builds = this.deps.builds;
    // The first lesson runs a repo fixture in the browser: it asks the build service for nothing.
    if (!builds || this.openingLesson) return;
    for (const [boardId, program] of Object.entries(doc.programs))
      void builds.lookup(doc.projectId, boardId, program);
  }

  /**
   * Replace a board's program source (exact text). A program edit is ordinary project work:
   * allowed while running (the running session keeps its firmware), autosaved, and one undo
   * step per burst of typing.
   */
  setProgramText(boardId: string, text: string, path?: string): boolean {
    const doc = this.stateValue.doc;
    if (!doc) return false;
    // Sprint 26: one undo step per burst of typing in one file.
    const file = path && path !== doc.programs[boardId]?.fileName ? `:${path}` : '';
    return this.apply(setProgramText(doc, boardId, text, path), undefined, {
      coalesce: `program:${boardId}${file}`,
    });
  }

  /** Sprint 26: a further program file (one undo step each). */
  addProgramFile(boardId: string, path: string, text = ''): EditResult {
    const doc = this.stateValue.doc;
    if (!doc) return { ok: false, error: 'no_program' };
    const r = addProgramFile(doc, boardId, path, text);
    this.apply(r);
    return r;
  }

  renameProgramFile(boardId: string, from: string, to: string): EditResult {
    const doc = this.stateValue.doc;
    if (!doc) return { ok: false, error: 'no_program' };
    const r = renameProgramFile(doc, boardId, from, to);
    this.apply(r);
    return r;
  }

  /** Sprint 26: remove a managed library pinned for a part (not one the code uses). */
  unpinLibrary(boardId: string, id: string): boolean {
    const doc = this.stateValue.doc;
    if (!doc) return false;
    return this.apply(unpinLibrary(doc, boardId, id));
  }

  deleteProgramFile(boardId: string, path: string): boolean {
    const doc = this.stateValue.doc;
    if (!doc) return false;
    return this.apply(deleteProgramFile(doc, boardId, path));
  }

  /** A board on a reference image switches to running its own program (structural). */
  useBoardProgram(boardId: string): boolean {
    const doc = this.stateValue.doc;
    if (!doc) return false;
    return this.apply(useBoardProgram(doc, boardId));
  }

  /** Explicit Build of a board's program. Not while an ESP32 session runs (D-S7-9). */
  async buildProgram(boardId: string): Promise<boolean> {
    const doc = this.stateValue.doc;
    const builds = this.deps.builds;
    const program = doc?.programs[boardId];
    if (!doc || !builds || !program || this.stateValue.readOnly) return false;
    if (this.deps.simulation?.active) {
      this.set({ notice: { key: 'build.blockedRunning' } });
      return false;
    }
    return builds.build(doc.projectId, boardId, program);
  }

  /**
   * Advanced: run a prebuilt merged flash image once. The service computes its identity; the
   * image is not analysed and is never stored in the project.
   */
  async runPrebuilt(file: File): Promise<boolean> {
    const doc = this.stateValue.doc;
    const client = this.deps.buildClient;
    if (!doc || !client || !this.deps.simulation) return false;
    if (this.deps.simulation.active) {
      this.set({ notice: { key: 'sim.stopToEdit' } });
      return false;
    }
    if (this.deps.builds?.busy) {
      this.set({ notice: { key: 'run.blocked.building', tone: 'warning' } });
      return false;
    }
    let artifact;
    try {
      artifact = await client.uploadPrebuilt(await file.arrayBuffer());
    } catch (e) {
      const code = e instanceof BuildTransportError ? e.code : 'unreachable';
      this.set({ notice: { key: `mcu.advanced.error.${code}` as MessageKey } });
      return false;
    }
    this.set({ notice: null });
    void this.deps.simulation.run(doc, { prebuilt: artifact });
    return true;
  }

  /** Load the project list and reopen the last project, as a desktop application would. */
  async init(): Promise<void> {
    const { storage } = this.deps;
    if (!storage) {
      this.set({ screen: 'unavailable' });
      return;
    }
    this.deviceId = await storage.getOrCreateDeviceId(() => `dev_${this.deps.newId()}`);
    this.autosave = new Autosave(
      storage,
      this.deps.autosaveDebounceMs === undefined
        ? {}
        : { debounceMs: this.deps.autosaveDebounceMs },
    );
    this.autosave.onState((saveState) => {
      this.set({ saveState, saveError: saveState === 'error' ? this.autosave!.lastError : null });
      if (saveState === 'saved') void this.refreshProjects().catch(() => undefined);
    });
    try {
      await this.refreshProjects();
    } catch {
      this.set({ screen: 'unavailable' });
      return;
    }
    // The application always opens on the Projects screen (PM, S6): the project library is the
    // entry point, and a project opens only when the user chooses it.
    this.set({ screen: 'home' });
  }

  async refreshProjects(): Promise<void> {
    if (!this.deps.storage) return;
    // Failures propagate to the caller, which decides what to tell the user.
    this.set({ projects: await this.deps.storage.list() });
  }

  setLocale(code: string): void {
    const locale = getLocale(code);
    this.deps.prefs.set(PREF_LOCALE, locale.code);
    this.set({ locale });
  }

  /**
   * Create a project. An empty name gets the first free default name ("Untitled project",
   * "Untitled project 2", ...). A typed name that reads the same as an existing project's name
   * is refused: nothing is created and `nameConflict` explains it inline.
   */
  async newProject(name: string, board: BoardChoice = 'none'): Promise<boolean> {
    let names: string[];
    try {
      names = await this.libraryNames();
    } catch {
      this.set({ notice: { key: 'storage.error.read' } });
      return false;
    }
    const typed = name.trim();
    if (typed !== '' && projectNameTaken(typed, names)) {
      this.set({ nameConflict: { scope: 'create', name: typed } });
      return false;
    }
    this.deps.simulation?.stop();
    let doc = createProject({
      projectId: `prj_${this.deps.newId()}`,
      deviceId: this.deviceId,
      name: typed || this.defaultProjectName(names),
      appVersion: APP_VERSION,
      ...(this.deps.clock ? { clock: this.deps.clock } : {}),
    });
    // Flow A (board picker): the chosen board at the centre, with its starter program (addComponent).
    // "No board" is today's empty project. One status line, once.
    let created: Notice | null = null;
    const option = boardOptions(true).find((o) => o.choice === board);
    if (option?.type) {
      const placed = addComponent(doc, option.type, BOARD_CENTRE);
      if (placed.ok) {
        doc = placed.doc;
        const label = translate(this.stateValue.locale, option.nameKey);
        created = {
          key: 'board.created',
          params: { board: isolateLtr(label) },
          tone: 'info',
        };
      }
    }
    this.deps.prefs.set(PREF_LAST_PROJECT, doc.projectId);
    this.clearHistory();
    this.set({
      screen: 'editor',
      doc,
      readOnly: null,
      unreadable: null,
      selection: emptySelection(),
      notice: created,
      nameConflict: null,
    });
    this.autosave?.queue(doc);
    await this.autosave?.flush();
    return true;
  }

  // -------------------------------------------------------------------------------------------
  // Display names. The project id is the identity; names are compared by projectNameKey so the
  // library never gains two projects a person would read as the same. Existing duplicates (from
  // before this rule) are left exactly as they are and stay openable.

  /** Display names of the projects in this library, optionally without one project. */
  private async libraryNames(exceptId?: string): Promise<string[]> {
    const list = this.deps.storage ? await this.deps.storage.list() : this.stateValue.projects;
    return list.filter((p) => p.projectId !== exceptId).map((p) => p.name);
  }

  /** The first free default name for a new project, in the active locale. */
  defaultProjectName(
    names: readonly string[] = this.stateValue.projects.map((p) => p.name),
  ): string {
    const locale = this.stateValue.locale;
    return firstAvailableName(names, (n) =>
      n === 1
        ? translate(locale, 'home.new.defaultName')
        : translate(locale, 'home.new.defaultNameN', { n }),
    );
  }

  /** `base` if free, else the first free copy name: "base (copy)", "base (copy 2)", ... */
  private uniqueName(base: string, names: readonly string[], forceCopy = false): string {
    const locale = this.stateValue.locale;
    if (!forceCopy && !projectNameTaken(base, names)) return base;
    return firstAvailableName(names, (n) =>
      n === 1
        ? translate(locale, 'library.copyName', { name: base })
        : translate(locale, 'library.copyNameN', { name: base, n }),
    );
  }

  /** A rename to `name` would collide with ANOTHER project (renaming to itself is fine). */
  private renameCollides(current: string, name: string, others: readonly string[]): boolean {
    if (projectNameKey(name) === projectNameKey(current)) return false;
    return projectNameTaken(name, others);
  }

  /** The user edited the name field after a conflict: stop showing it. */
  clearNameConflict(): void {
    if (this.stateValue.nameConflict) this.set({ nameConflict: null });
  }

  async openProject(projectId: string): Promise<void> {
    this.deps.simulation?.stop();
    await this.autosave?.flush();
    let raw: unknown;
    try {
      raw = await this.deps.storage?.load(projectId);
    } catch {
      this.set({ notice: { key: 'storage.error.read' } });
      return;
    }
    if (raw === undefined) {
      this.set({ notice: { key: 'open.error.missing' } });
      await this.refreshProjects().catch(() => undefined);
      return;
    }
    const result = openDocument(raw);
    this.clearHistory();
    const base = {
      selection: emptySelection(),
      notice: null,
      unreadable: null,
      nameConflict: null,
    };
    if (result.status === 'ok') {
      this.deps.prefs.set(PREF_LAST_PROJECT, projectId);
      // The version as stored now: this tab's writes are checked against it (Sprint 13 Task D).
      const stored = raw as Partial<ProjectDocument>;
      if (stored.revision) this.autosave?.know({ projectId, revision: stored.revision });
      // Wire routing integrity (review 1): the automatic wires are routed canonically on open too
      // (after the manual-wire repair), so a route stored by another build or an older router
      // never comes back; the change is the same undoable "routes adjusted" edit.
      const repaired = this.layoutOnOpen(result.doc);
      this.opens++;
      this.set({ ...base, screen: 'editor', doc: result.doc, readOnly: null });
      // Sprint 20 (schema v4): a migrated project is NOT written back on open. The stored record
      // stays exactly as it was (an older build can still open it) until this project is saved
      // in this build: the user's first edit (or the routes-adjusted edit below) commits it at the
      // current schema. Formerly every opened older project was rewritten immediately.
      if (repaired !== result.doc) {
        // Sprint 13 Task D (H3): re-routing stored wires on open (only their drawn routes; never an
        // endpoint, connection or value) is shown with a notice, and one Undo restores the routes
        // as they were stored.
        // Sprint 20 (owner decision): it is NOT stored on open. The stored record stays exactly as
        // it was (an older project is not upgraded to the current schema by merely opening it)
        // until the user makes a genuine edit, which stores the document like any edit.
        this.set({ doc: repaired, notice: { key: 'open.routesAdjusted', tone: 'info' } });
        this.past.push({ before: result.doc, after: repaired, unsaved: true });
        this.syncHistory();
      }
    } else if (result.status === 'newer') {
      // Never guess at a newer schema. If its core still validates under this version's rules,
      // show it read-only; otherwise say plainly that it cannot be displayed.
      const asCurrent = { ...(result.raw as object), schemaVersion: SCHEMA_VERSION };
      const name = String((result.raw as { name?: unknown }).name ?? '');
      if (validateProject(asCurrent).length === 0) {
        this.opens++;
        this.set({
          ...base,
          screen: 'editor',
          doc: asCurrent as ProjectDocument,
          readOnly: { schemaVersion: result.schemaVersion },
        });
      } else {
        this.set({
          ...base,
          screen: 'home',
          doc: null,
          readOnly: null,
          unreadable: { schemaVersion: result.schemaVersion, name },
        });
      }
    } else {
      this.set({
        notice: {
          key: result.status === 'unmigratable' ? 'open.error.unmigratable' : 'open.error.invalid',
        },
      });
    }
  }

  // -------------------------------------------------------------------------------------------
  // Project library (Sprint 5). Every operation is awaited to durability before it reports
  // success, and a failure leaves every stored project exactly as it was.

  /** A stored project as a valid current-schema document, or null (with a notice). */
  private async loadValid(projectId: string): Promise<ProjectDocument | null> {
    if (this.stateValue.doc?.projectId === projectId && !this.stateValue.readOnly) {
      await this.flush();
      return this.stateValue.doc;
    }
    const raw = await this.deps.storage?.load(projectId);
    if (raw === undefined) {
      this.set({ notice: { key: 'open.error.missing' } });
      return null;
    }
    const opened = openDocument(raw);
    if (opened.status !== 'ok') {
      this.set({
        notice: { key: opened.status === 'newer' ? 'library.error.newer' : 'open.error.invalid' },
      });
      return null;
    }
    return opened.doc;
  }

  private storageFailure(e: unknown, key: MessageKey): void {
    this.set({ notice: { key: isQuotaError(e) ? 'storage.error.quota' : key } });
  }

  private newIdentity(name?: string) {
    return {
      projectId: `prj_${this.deps.newId()}`,
      deviceId: this.deviceId,
      appVersion: APP_VERSION,
      ...(name === undefined ? {} : { name }),
      ...(this.deps.clock ? { clock: this.deps.clock } : {}),
    };
  }

  /** Rename a project from the library: the same project (same id), a normal new revision. */
  async renameInLibrary(projectId: string, name: string): Promise<boolean> {
    if (this.stateValue.doc?.projectId === projectId) return this.rename(name);
    try {
      const doc = await this.loadValid(projectId);
      if (!doc) return false;
      const renamed = renameProject(doc, name);
      if (!renamed.ok) {
        this.set({ notice: { key: 'error.edit.name_empty' } });
        return false;
      }
      if (renamed.doc.name === doc.name) {
        this.clearNameConflict();
        return true;
      }
      if (this.renameCollides(doc.name, renamed.doc.name, await this.libraryNames(projectId))) {
        this.set({ nameConflict: { scope: 'rename', projectId, name: renamed.doc.name } });
        return false;
      }
      // Only over exactly the version just read: a concurrent change in another tab is a conflict.
      await this.deps.storage!.save(
        stampRevision(renamed.doc, this.deviceId, this.deps.clock),
        versionOf(doc),
      );
      await this.refreshProjects();
      this.clearNameConflict();
      return true;
    } catch (e) {
      this.storageFailure(e, 'library.error.rename');
      return false;
    }
  }

  /** A new, independent project with the same engineering content. Returns its id. */
  async duplicate(projectId: string): Promise<string | null> {
    try {
      const source = await this.loadValid(projectId);
      if (!source) return null;
      // Always succeeds: the first free "(copy)", "(copy 2)", ... in the active locale.
      const name = this.uniqueName(source.name, await this.libraryNames(), true);
      const copy = copyAsNewProject(source, this.newIdentity(name));
      await this.deps.storage!.add(copy);
      await this.refreshProjects();
      this.set({
        notice: {
          key: 'library.duplicated',
          params: { name: isolateUserText(name) },
          tone: 'info',
        },
      });
      return copy.projectId;
    } catch (e) {
      this.storageFailure(e, 'library.error.duplicate');
      return null;
    }
  }

  /**
   * Delete one project (the UI asks for confirmation first). A pending autosave of it is
   * discarded and any in-flight write awaited BEFORE the delete, so nothing can write the
   * project back afterwards. Deleting the open project returns to the library.
   */
  async deleteProject(projectId: string): Promise<boolean> {
    const open = this.stateValue.doc?.projectId === projectId;
    const name =
      this.stateValue.projects.find((p) => p.projectId === projectId)?.name ??
      this.stateValue.doc?.name ??
      '';
    if (open) this.deps.simulation?.stop();
    const dropped = (await this.autosave?.discard(projectId)) ?? null;
    try {
      await this.deps.storage!.delete(projectId);
    } catch (e) {
      // The project stays: so do its unsaved edits (Sprint 13 Task D, M2).
      if (dropped) this.autosave?.queue(dropped);
      this.storageFailure(e, 'library.error.delete');
      return false;
    }
    if (this.deps.prefs.get(PREF_LAST_PROJECT) === projectId) {
      this.deps.prefs.set(PREF_LAST_PROJECT, '');
    }
    if (open) {
      this.clearHistory();
      this.set({ screen: 'home', doc: null, readOnly: null, selection: emptySelection() });
    }
    await this.refreshProjects().catch(() => undefined);
    this.set({
      notice: { key: 'library.deleted', params: { name: isolateUserText(name) }, tone: 'info' },
    });
    return true;
  }

  /**
   * The portable package of a project. For the open project, pending edits are flushed first
   * and the in-memory document is exported, so an export right after an edit includes it (and
   * still works as a rescue copy if the browser storage is failing).
   */
  /** Sprint 13 H4: whether this device has dismissed the first-run guide. */
  onboardingDismissed(): boolean {
    return this.deps.prefs.get(PREF_ONBOARDING) === 'dismissed';
  }

  /** Remember (per device) that the first-run guide was dismissed; `false` shows it again. */
  setOnboardingDismissed(dismissed: boolean): void {
    this.deps.prefs.set(PREF_ONBOARDING, dismissed ? 'dismissed' : '');
  }

  /** Structural edits wait for a stopped run (the palette's lock); same test for Change board. */
  runBlocksBoardChange(): boolean {
    const s = this.stateValue.sim.status;
    return s === 'running' || s === 'starting' || s === 'stopping';
  }

  /** Activating "Change board…" during a run: say why, in the polite notice (again each time). */
  announceBoardChangeBlocked(): void {
    const notice: Notice = { key: 'board.change.running', tone: 'info' };
    this.set({ notice: null });
    setTimeout(() => this.set({ notice }), 30);
  }

  /**
   * Flow C: replace the project's one board (UNO-BOARD-PICKER-SPEC §4) as ONE undo step: board,
   * wires and code come back together on Undo. Returns whether it was applied.
   */
  changeBoard(choice: BoardChoice): boolean {
    const doc = this.stateValue.doc;
    const board = doc ? boardOf(doc) : null;
    if (!doc || !board || this.stateValue.readOnly) return false;
    if (this.runBlocksBoardChange()) {
      this.announceBoardChangeBlocked();
      return false;
    }
    const option = boardOptions(true).find((o) => o.choice === choice)!;
    const result = applyBoardChange(doc, planBoardChange(doc, board.id, option.type));
    const ok = this.apply(
      result,
      result.ok && result.boardId
        ? { ...emptySelection(), components: [result.boardId] }
        : emptySelection(),
      { allowOverlap: true },
    );
    if (ok && result.ok) {
      const name = translate(this.stateValue.locale, option.nameKey);
      const n = result.removedCount;
      this.set({
        notice: {
          key: (n === 1 ? 'board.change.done.one' : 'board.change.done') as MessageKey,
          params: { board: option.ltrName ? isolateLtr(name) : name, n },
          tone: 'info',
        },
      });
    }
    return ok;
  }

  /** The board last chosen for a new project on this device; unknown or unavailable = no board. */
  lastBoardChoice(unoAvailable: boolean): BoardChoice {
    return resolveBoardChoice(this.deps.prefs.get(PREF_BOARD_CHOICE), unoAvailable);
  }

  /** Remember (per device) the board chosen for the last new project (DEC-66(1)). */
  setLastBoardChoice(choice: BoardChoice): void {
    this.deps.prefs.set(PREF_BOARD_CHOICE, choice);
  }

  /** TBI-014: whether this device has finished with the first-run welcome. */
  firstRunSeen(): boolean {
    return this.deps.prefs.get(PREF_FIRST_RUN) === 'seen';
  }

  setFirstRunSeen(seen: boolean): void {
    this.deps.prefs.set(PREF_FIRST_RUN, seen ? 'seen' : '');
  }

  /** TBI-014 slice 2: whether this device has dismissed the editor's next-step card. */
  nextStepSeen(): boolean {
    return this.deps.prefs.get(PREF_NEXT_STEP) === 'seen';
  }

  setNextStepSeen(seen: boolean): void {
    this.deps.prefs.set(PREF_NEXT_STEP, seen ? 'seen' : '');
  }

  async exportProject(projectId: string): Promise<ExportedFile | null> {
    try {
      // Sprint 13 Task D: when this tab's changes could not be saved because another tab or
      // window changed the project, Export keeps THIS tab's version (the only copy of it).
      const current = this.stateValue.doc;
      const doc =
        this.stateValue.saveError === 'conflict' && current?.projectId === projectId
          ? current
          : await this.loadValid(projectId);
      if (!doc) return null;
      const exportedAt = (this.deps.clock ?? { now: () => new Date() }).now().toISOString();
      const text = serializePackage(createPackage(doc, { appVersion: APP_VERSION, exportedAt }));
      return { fileName: packageFileName(doc.name), text };
    } catch {
      this.set({ notice: { key: 'export.error' } });
      return null;
    }
  }

  /** Report a failure to hand an exported file to the browser. */
  exportFailed(): void {
    this.set({ notice: { key: 'export.error' } });
  }

  /**
   * Import a package. It is parsed and fully validated before anything is written; a
   * project id that already exists locally is never overwritten: the package is imported as
   * an independent copy with a new id, and the user is told. On success the project opens.
   */
  async importPackage(text: string): Promise<boolean> {
    const parsed = parsePackage(text);
    if (!parsed.ok) {
      this.set({ notice: importNotice(parsed.error) });
      return false;
    }
    const storage = this.deps.storage!;
    let doc = parsed.doc;
    let copied = false;
    const original = doc.name;
    let renamed = false;
    try {
      if ((await storage.load(doc.projectId)) !== undefined) {
        doc = copyAsNewProject(doc, this.newIdentity());
        copied = true;
      }
      // Never add a second project with a name that reads the same: take a copy-style name.
      const names = await this.libraryNames();
      if (projectNameTaken(doc.name, names)) {
        doc = { ...doc, name: this.uniqueName(doc.name, names, true) };
        renamed = true;
      }
      try {
        await storage.add(doc);
      } catch (e) {
        // Created by someone else between the check and the write: still never overwrite.
        if (!(e instanceof ProjectExistsError) || copied) throw e;
        doc = copyAsNewProject(doc, this.newIdentity());
        copied = true;
        await storage.add(doc);
      }
    } catch (e) {
      this.storageFailure(e, 'import.error.storage');
      return false;
    }
    // Open first, then refresh the list: re-rendering the whole library just before leaving it
    // was the largest part of the import time with 50+ projects (Sprint 5 measurement).
    await this.openProject(doc.projectId);
    // Sprint 21 (s21r, Sprint 20 UX defect): the open's "routes adjusted" notice stays visible
    // with the import's own confirmation (it was replaced by it).
    const adjusted = this.stateValue.notice?.key === 'open.routesAdjusted';
    await this.refreshProjects().catch(() => undefined);
    this.set({
      notice: {
        ...(adjusted ? { also: ['open.routesAdjusted' as const] } : {}),
        key: renamed
          ? copied
            ? 'import.doneCopyRenamed'
            : 'import.doneRenamed'
          : copied
            ? 'import.doneCopy'
            : 'import.done',
        params: { name: isolateUserText(doc.name), original: isolateUserText(original) },
        tone: 'info',
      },
    });
    return true;
  }

  /**
   * Phase 8 S4 (R5): a project that came from a shared link is saved ONLY after the user confirmed.
   * Always a copy with a new identity and a free name (never overwrites); it is opened, never run.
   */
  async openSharedProject(shared: ProjectDocument): Promise<boolean> {
    this.deps.simulation?.stop();
    await this.autosave?.flush();
    let doc: ProjectDocument;
    try {
      const name = this.uniqueName(displayName(shared.name), await this.libraryNames());
      doc = this.layoutOnOpen(copyAsNewProject(shared, this.newIdentity(name)));
      await this.deps.storage!.add(doc);
    } catch (e) {
      this.storageFailure(e, 'import.error.storage');
      return false;
    }
    this.deps.prefs.set(PREF_LAST_PROJECT, doc.projectId);
    this.clearHistory();
    this.set({
      screen: 'editor',
      doc,
      readOnly: null,
      unreadable: null,
      selection: emptySelection(),
      notice: {
        key: 'link.opened',
        params: { name: isolateUserText(displayName(doc.name)) },
        tone: 'info',
      },
    });
    await this.refreshProjects().catch(() => undefined);
    return true;
  }

  /** The share link of the open project (R7), or why there is none. */
  makeProjectLink(where: { origin: string; pathname: string }): Promise<BuiltLink> {
    const doc = this.stateValue.doc;
    if (!doc) return Promise.resolve({ ok: false, reason: 'failed' });
    const exportedAt = (this.deps.clock ?? { now: () => new Date() }).now().toISOString();
    return buildProjectLink(doc, where, { appVersion: APP_VERSION, exportedAt });
  }

  /**
   * Show a status notice that is announced EVERY time, also when the same message repeats: the
   * previous one is cleared first, so the live region sees a new insertion.
   */
  announceNotice(notice: Notice): void {
    this.set({ notice: null });
    setTimeout(() => this.set({ notice }), 30);
  }

  /** Start a new local project from a curated example. */
  async openExample(exampleId: string): Promise<boolean> {
    const example = findExample(exampleId);
    const document = example
      ? await loadExampleDocument(exampleId).catch(() => undefined)
      : undefined;
    if (!example) {
      this.set({ notice: { key: 'example.error' } });
      return false;
    }
    return this.startFromDocument(document, exampleId, example.titleKey, example.probes, true);
  }

  /**
   * Home "first lesson" card (spec section 6): the lesson document comes from the dev-only loader and opens through
   * the same path as an example. One status line; a failure uses the example error notice.
   */
  private openingLesson = false;

  async openLesson(
    document: ProjectDocument | undefined,
    lessonId: string,
    titleKey: MessageKey,
    openedKey: MessageKey,
  ): Promise<boolean> {
    this.openingLesson = true;
    let ok: boolean;
    try {
      ok = await this.startFromDocument(document, lessonId, titleKey, [], false);
    } finally {
      this.openingLesson = false;
    }
    if (ok) this.set({ notice: { key: openedKey, tone: 'info' } });
    return ok;
  }

  private async startFromDocument(
    document: ProjectDocument | undefined,
    exampleId: string,
    titleKey: MessageKey,
    probes: Example['probes'],
    withVariant: boolean,
  ): Promise<boolean> {
    const opened = document ? openDocument(document) : null;
    if (opened?.status !== 'ok') {
      this.set({ notice: { key: 'example.error' } });
      return false;
    }
    this.deps.simulation?.stop();
    await this.autosave?.flush();
    let doc: ProjectDocument;
    try {
      const title = translate(this.stateValue.locale, titleKey);
      const name = this.uniqueName(title, await this.libraryNames());
      // P1: a verified version in the other language comes with it (kept, not active).
      const fresh = copyAsNewProject(opened.doc, this.newIdentity(name));
      const copy = withVariant ? await withExampleVariant(exampleId, fresh) : fresh;
      doc = this.layoutOnOpen(copy);
      await this.deps.storage!.add(doc);
    } catch (e) {
      this.storageFailure(e, 'library.error.create');
      return false;
    }
    this.deps.prefs.set(PREF_LAST_PROJECT, doc.projectId);
    this.clearHistory();
    this.set({
      screen: 'editor',
      doc,
      readOnly: null,
      unreadable: null,
      selection: emptySelection(),
      notice: null,
      suggestedProbes: { projectId: doc.projectId, exampleId, probes },
    });
    await this.refreshProjects().catch(() => undefined);
    return true;
  }

  async goHome(): Promise<void> {
    this.deps.simulation?.stop();
    this.clearHistory();
    await this.autosave?.flush();
    await this.refreshProjects().catch(() => this.set({ notice: { key: 'storage.error.read' } }));
    this.set({
      screen: 'home',
      doc: null,
      readOnly: null,
      selection: emptySelection(),
      nameConflict: null,
    });
  }

  select(selection: Selection): void {
    this.set({ selection });
  }

  /**
   * Apply the result of a domain edit. A refused edit leaves the document untouched and
   * surfaces its code; an accepted one advances the revision and is autosaved.
   */
  apply(
    result: EditResult,
    selection?: Selection,
    options: {
      record?: boolean;
      coalesce?: string;
      /**
       * Restoring a state the document already had (undo/redo): not a new placement, so the
       * OS-04 overlap gate does not apply (an undo must always be able to go back).
       */
      restore?: boolean;
      /** A replacement in place (Change board): the new part may touch its neighbours; routes are still redone. */
      allowOverlap?: boolean;
      /** The caller announces a refusal itself: its notice is shown but is not a live region. */
      quiet?: boolean;
      /** The one wire the user is moving, for the connection announcement. */
      movedWire?: string;
    } = {},
  ): boolean {
    const current = this.stateValue.doc;
    if (this.stateValue.readOnly || !current) return false;
    const refuse = (notice: Notice) =>
      this.set({ notice: options.quiet ? { ...notice, quiet: true } : notice });
    if (result.ok && this.deps.simulation?.active) {
      // The running simulation holds an immutable snapshot. A STRUCTURAL edit would change
      // what it depends on and is refused, never applied silently: the user stops first.
      // Layout and live edits (PSU settings, toggle position) are allowed.
      if (classifyEdit(current, result.doc) === 'structural') {
        refuse({ key: 'sim.stopToEdit' });
        return false;
      }
    }
    if (!result.ok) {
      const specific: Partial<Record<string, MessageKey>> = {
        same_endpoint: 'error.edit.same_endpoint',
        not_on_wire: 'error.edit.not_on_wire',
        name_empty: 'error.edit.name_empty',
      };
      const key = specific[result.error];
      refuse(key ? { key } : { key: 'error.edit.generic', params: { code: result.error } });
      return false;
    }
    if (
      !options.restore &&
      this.deps.routeLayout &&
      layoutGeometryKey(current) !== layoutGeometryKey(result.doc)
    )
      result = { ...result, doc: this.deps.routeLayout(result.doc) };
    const overlap =
      options.restore || options.allowOverlap ? null : newOverlap(current, result.doc);
    if (overlap) {
      // Sprint 13 OS-04: a part added, moved or rotated onto another part's body is refused
      // (one rule for the Circuit and 3D views, geometry/overlap.ts); the layout stays as it was.
      refuse({
        key: `edit.overlap.${overlap.in}`,
        params: { a: isolateLtr(overlap.a), b: isolateLtr(overlap.b) },
        tone: 'warning',
      });
      return false;
    }
    this.moving = options.movedWire;
    this.commit(result.doc, selection);
    this.moving = undefined;
    if (options.record ?? true) {
      const last = this.past.at(-1);
      const now = Date.now();
      if (
        options.coalesce &&
        last?.tag === options.coalesce &&
        this.future.length === 0 &&
        now - (last.at ?? 0) < COALESCE_MS
      ) {
        last.after = this.stateValue.doc!;
        last.at = now;
      } else {
        this.past.push({
          before: current,
          after: this.stateValue.doc!,
          ...(options.coalesce ? { tag: options.coalesce, at: now } : {}),
        });
        if (this.past.length > HISTORY_LIMIT) this.past.shift();
      }
      this.future = [];
      this.syncHistory();
    }
    this.mirrorLiveChanges(current);
    return true;
  }

  /**
   * Undo the last persistent edit. It is committed like any edit: a NEW revision is stamped
   * and autosaved (revisions never go back), id counters never go back (no id is reissued),
   * and while running it obeys the same rules (structural undo refused; a live undo is
   * persisted first, then mirrored and re-solved).
   */
  undo(): boolean {
    const entry = this.past.at(-1);
    const current = this.stateValue.doc;
    if (!entry || !current) return false;
    if (entry.unsaved) {
      // Nothing stored since the project opened: show the stored routes again, store nothing.
      this.set({
        doc: entry.before,
        selection: pruneSelection(this.stateValue.selection, entry.before),
      });
      this.past.pop();
      this.future.push(entry);
      this.syncHistory();
      return true;
    }
    if (
      !this.apply({ ok: true, doc: historyTarget(current, entry.before) }, undefined, {
        record: false,
        restore: true,
      })
    ) {
      return false;
    }
    this.past.pop();
    this.future.push(entry); // redo returns to entry.after
    this.syncHistory();
    return true;
  }

  redo(): boolean {
    const entry = this.future.at(-1);
    const current = this.stateValue.doc;
    if (!entry || !current) return false;
    if (entry.unsaved) {
      this.set({
        doc: entry.after,
        selection: pruneSelection(this.stateValue.selection, entry.after),
      });
      this.future.pop();
      this.past.push(entry);
      this.syncHistory();
      return true;
    }
    const target = historyTarget(current, entry.after);
    if (!this.apply({ ok: true, doc: target }, undefined, { record: false, restore: true }))
      return false;
    this.future.pop();
    this.past.push(entry); // undo returns to entry.before again
    this.syncHistory();
    return true;
  }

  private clearHistory(): void {
    this.past = [];
    this.future = [];
    this.syncHistory();
  }

  private syncHistory(): void {
    this.set({ history: { undo: this.past.length, redo: this.future.length } });
  }

  /**
   * TRANSIENT runtime interaction: press/release a momentary push button while running. The
   * project document is not touched: no revision, no autosave, no undo entry.
   */
  press(componentId: string, pressed: boolean): boolean {
    const c = this.stateValue.doc?.components.find((x) => x.id === componentId);
    if (!c || !CATALOG[c.type].momentary) return false;
    return this.deps.simulation?.momentary(componentId, pressed) ?? false;
  }

  /**
   * Category-2 edits (architecture §2.2): the change is already persisted in the browser's
   * document at a new revision; only now is it mirrored to the running session.
   */
  private mirrorLiveChanges(before: ProjectDocument): void {
    const sim = this.deps.simulation;
    const after = this.stateValue.doc;
    if (!sim?.active || !after) return;
    for (const change of liveChanges(before, after)) {
      const control: LiveControl = {};
      for (const [key, value] of Object.entries(change.params)) {
        if ((key === 'outputEnabled' || key === 'closed') && typeof value === 'boolean') {
          control[key] = value;
        } else if (
          (key === 'setpointVoltage' || key === 'currentLimit') &&
          typeof value === 'object'
        ) {
          control[key] = value.value;
        } else {
          // Sprint 10 part models: their declared live parameters, in SI units.
          control.params = {
            ...control.params,
            [key]: typeof value === 'object' ? value.value : value,
          };
        }
      }
      sim.control(change.component, control, after.revision.localRevision);
    }
  }

  /**
   * Why Run is not available now (Sprint 13 OS-08), or null. Run never starts while a build is in
   * progress (the build/session exclusion, D-S7-9, in both directions), nor for a board that runs
   * its code without a current successful build of exactly that code (never built, edited since,
   * or failed). The Run button shows the reason; `run()` enforces the same rule for every caller.
   * Without a build service the existing explanation at Run (mcu_build_required) still applies.
   */
  runBlocker(): Notice | null {
    const doc = this.stateValue.doc;
    const builds = this.deps.builds;
    // The free version (no sign-in): an ESP32 project needs our server (Phase 8 S2, anon.ts).
    if (isAnonymousBuild()) {
      const reason = anonRunBlocker(doc);
      if (reason) return { key: reason, params: anonParams(), tone: 'info' };
    }
    if (!doc || !builds?.available) return null;
    if (builds.busy) return { key: 'run.blocked.building', tone: 'warning' };
    const notCurrent: { id: string; phase: string }[] = [];
    for (const c of doc.components) {
      const program = doc.programs[c.id];
      if (c.params.firmware !== PROGRAM_FIRMWARE || !program) continue;
      const phase = builds.view(doc.projectId, c.id, program).phase;
      if (phase !== 'current') notCurrent.push({ id: c.id, phase });
    }
    if (!notCurrent.length) return null;
    const components = isolateLtr(notCurrent.map((b) => b.id).join(', '));
    return notCurrent.some((b) => b.phase === 'failed')
      ? { key: 'run.blocked.buildFailed', params: { components }, tone: 'warning' }
      : { key: 'run.blocked.buildRequired', params: { components }, tone: 'warning' };
  }

  /** Run: simulate the current browser-owned project revision. */
  run(): void {
    const doc = this.stateValue.doc;
    if (!doc || !this.deps.simulation) return;
    const blocked = this.runBlocker();
    if (blocked) {
      // The free version's reason is announced once, politely, instead of an alert banner.
      if (isAnonReason(blocked.key)) announceAnon(blocked.key);
      else this.set({ notice: blocked });
      return;
    }
    this.set({ notice: null });
    void this.deps.simulation.run(doc);
  }

  /** Dev flag (Uno bench): the bench's host takes runs of a project with an Uno board; null detaches. */
  attachUno(host: SimulationHost | null): void {
    this.deps.simulation?.attachUno?.(host);
  }

  /** Stop: discard runtime state only. */
  stop(): void {
    this.deps.simulation?.stop();
  }

  /** K3-3: "keep running" on the idle warning; true once the Session Host accepted it. */
  stillHere(): Promise<boolean> {
    return this.deps.simulation?.stillHere?.() ?? Promise.resolve(false);
  }

  /**
   * Rename the open project. Refused, with nothing written, when the new name reads the same
   * as another project's name in the library.
   */
  rename(name: string): boolean {
    const doc = this.stateValue.doc;
    if (!doc) return false;
    const result = renameProject(doc, name);
    if (result.ok && result.doc.name !== doc.name) {
      const others = this.stateValue.projects
        .filter((p) => p.projectId !== doc.projectId)
        .map((p) => p.name);
      if (this.renameCollides(doc.name, result.doc.name, others)) {
        this.set({
          nameConflict: { scope: 'rename', projectId: doc.projectId, name: result.doc.name },
          notice: {
            key: 'library.error.nameTaken',
            params: { name: isolateUserText(result.doc.name) },
          },
        });
        return false;
      }
    }
    if (!this.apply(result)) return false;
    this.clearNameConflict();
    return true;
  }

  private commit(doc: ProjectDocument, selection?: Selection): void {
    // Revisions only move forward, whatever revision the incoming content carries.
    const latest = Math.max(
      doc.revision.localRevision,
      this.stateValue.doc?.revision.localRevision ?? 0,
    );
    const based = { ...doc, revision: { ...doc.revision, localRevision: latest } };
    const stamped = stampRevision(based, this.deviceId, this.deps.clock);
    this.set({
      doc: stamped,
      notice: null,
      selection: selection ?? pruneSelection(this.stateValue.selection, stamped),
    });
    this.autosave?.queue(stamped);
    // Stored now: an open-time adjustment in the history is an ordinary edit from here on.
    for (const e of [...this.past, ...this.future]) delete e.unsaved;
  }

  /** Show a message from the UI layer (e.g. a file that could not be read). */
  notify(notice: Notice): void {
    this.set({ notice });
  }

  dismissNotice(): void {
    this.set({ notice: null });
  }

  retrySave(): Promise<void> {
    return this.autosave?.retry() ?? Promise.resolve();
  }

  flush(): Promise<void> {
    return this.autosave?.flush() ?? Promise.resolve();
  }

  get hasUnsavedChanges(): boolean {
    return this.autosave?.dirty ?? false;
  }
}

/** Drop selected ids that no longer exist after an edit. */
export function pruneSelection(sel: Selection, doc: ProjectDocument): Selection {
  const comps = new Set(doc.components.map((c) => c.id));
  const wires = new Set(doc.layout.wires.map((w) => w.id));
  const juncs = new Set(doc.layout.junctions.map((j) => j.id));
  return {
    components: sel.components.filter((id) => comps.has(id)),
    wires: sel.wires.filter((id) => wires.has(id)),
    junctions: sel.junctions.filter((id) => juncs.has(id)),
  };
}

/** The localized notice for a refused import. */
export function importNotice(error: ImportError): Notice {
  const keys: Record<ImportError['code'], MessageKey> = {
    too_large: 'import.error.too_large',
    not_json: 'import.error.not_package',
    not_a_package: 'import.error.not_package',
    bad_package: 'import.error.damaged',
    newer_package: 'import.error.newer',
    unsupported_content: 'import.error.newer',
    hash_mismatch: 'import.error.damaged',
    newer_schema: 'import.error.newer',
    unsupported_schema: 'import.error.old',
    invalid_project: 'import.error.invalid',
  };
  return { key: keys[error.code], params: { code: error.code } };
}

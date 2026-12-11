import { GettingStarted } from './GettingStarted.js';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { downloadProject } from './download.js';
import { useImportPicker } from './importFile.js';
import logoUrl from '../assets/brand/tbi-lab-logo.png';
import {
  availableCategories,
  buildExampleIndex,
  exampleBoard,
  matchExamples,
  type ExampleCategory,
} from '../examples/discover.js';
import { CATALOG } from '@tbi-lab/domain';
import { catalogText, formatDateTime, isolateUserText, type LocaleInfo } from '../i18n/i18n.js';
import type { ProjectIndexEntry } from '../persistence/store.js';
import { useAppState, useStore, useT } from './context.js';
import { FIRST_RUN_EXAMPLE } from './firstRun.js';
import { GUIDES } from '../guides/catalog.js';
import { openComponentGuide } from './componentGuideOpen.js';
import { UnoDevLauncher, wantUnoBench } from '../uno/launcher.js';
import { isAnonymousBuild } from '../anon.js';
import { unoDevLoader, unoLessonLoader } from '../uno/flag.js';
import { boardOptions, type BoardChoice } from '../state/boardChoice.js';

/** The project library: new project, examples, import, and every local project. */
export function Home() {
  const state = useAppState();
  const store = useStore();
  const t = useT();
  const [name, setName] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ProjectIndexEntry | null>(null);
  const picker = useImportPicker();
  // Suggest the first free default name, so accepting the suggestion never conflicts.
  const value = name ?? store.defaultProjectName(state.projects.map((p) => p.name));
  // Flow A: the Uno option exists only where this build has the Uno (the one dev gate). The
  // no-sign-in build shows the same picker with its own hint texts (spec §5); nothing is called.
  const anon = isAnonymousBuild();
  const unoAvailable = unoDevLoader() !== null;
  const options = boardOptions(unoAvailable);
  const [board, setBoard] = useState<BoardChoice>(() => store.lastBoardChoice(unoAvailable));
  const createConflict = state.nameConflict?.scope === 'create' ? state.nameConflict : null;
  // Sprint 13 H4: the first-run guide, until dismissed on this device.
  const [guide, setGuide] = useState(() => !store.onboardingDismissed());
  const reopenRef = useRef<HTMLButtonElement>(null);
  // Rows get the locale and translation as props and are rebuilt only when the list or the
  // language changes: 50+ rows each subscribed to the whole app state made every store update
  // re-render the entire library (Sprint 5 measurement).
  const rows = useMemo(
    () =>
      state.projects.map((p) => (
        <ProjectRow
          key={p.projectId}
          entry={p}
          locale={state.locale}
          t={t}
          onDelete={() => setDeleting(p)}
        />
      )),
    [state.projects, state.locale],
  );

  return (
    <main class="home">
      <header class="brand-hero">
        <img
          class="brand-hero-logo"
          src={logoUrl}
          alt={t('brand.logoAlt')}
          width={520}
          height={300}
          decoding="async"
        />
        <div class="brand-hero-text">
          <h1>{t('home.title')}</h1>
          <p>{t('home.subtitle')}</p>
        </div>
      </header>

      {unoLessonLoader() !== null && <FirstLessonCard />}

      <UnoDevLauncher />

      {guide ? (
        <GettingStarted
          onOpenStarter={() => void store.openExample(FIRST_RUN_EXAMPLE)}
          onDismiss={() => {
            store.setOnboardingDismissed(true);
            setGuide(false);
            // The panel is gone: keep keyboard focus on the control that brings it back.
            setTimeout(() => reopenRef.current?.focus(), 0);
          }}
        />
      ) : (
        <p class="getting-started-reopen">
          <button
            type="button"
            class="link-button"
            ref={reopenRef}
            data-testid="onboarding-show"
            onClick={() => {
              store.setOnboardingDismissed(false);
              setGuide(true);
            }}
          >
            {t('onboarding.show')}
          </button>
        </p>
      )}

      {/* Three areas: create something, reopen your work, start from an example. */}
      <div class="home-grid">
        <section class="card home-new" aria-labelledby="new-project-heading" data-testid="home-new">
          <h2 id="new-project-heading">{t('home.new.heading')}</h2>
          <form
            class="new-project"
            onSubmit={(e) => {
              e.preventDefault();
              // Read the submitted field itself, not state that may not have rendered yet.
              const field = e.currentTarget.elements.namedItem('projectName') as HTMLInputElement;
              store.setLastBoardChoice(board);
              void store.newProject(field.value, board);
            }}
          >
            <label>
              <span>{t('home.new.nameLabel')}</span>
              <input
                data-testid="new-project-name"
                name="projectName"
                dir="auto"
                value={value}
                aria-invalid={createConflict ? 'true' : undefined}
                aria-describedby={createConflict ? 'new-project-error' : undefined}
                onInput={(e) => {
                  setName((e.target as HTMLInputElement).value);
                  store.clearNameConflict();
                }}
              />
            </label>
            <fieldset class="board-picker" data-testid="board-picker">
              <legend>{t('board.picker.legend')}</legend>
              {options.map((o) => {
                const nameId = `board-${o.choice}-name`;
                const descId = `board-${o.choice}-desc`;
                const name = t(o.nameKey);
                return (
                  <label
                    key={o.choice}
                    class="board-option"
                    data-testid={`board-option-${o.choice}`}
                  >
                    <input
                      type="radio"
                      name="board"
                      value={o.choice}
                      checked={board === o.choice}
                      aria-labelledby={nameId}
                      aria-describedby={descId}
                      onChange={() => setBoard(o.choice)}
                    />
                    <span class="board-option-text">
                      <span class="board-option-name" id={nameId}>
                        {o.ltrName ? <bdi dir="ltr">{name}</bdi> : name}
                      </span>
                      <span class="muted small" id={descId}>
                        {t(anon && o.descAnonKey ? o.descAnonKey : o.descKey)}
                      </span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
            <button type="submit" class="button button-primary" data-testid="create-project">
              {t('home.new.create')}
            </button>
            {createConflict && (
              <p
                class="field-error"
                id="new-project-error"
                role="alert"
                data-testid="name-conflict"
              >
                {t('library.error.nameTaken', { name: isolateUserText(createConflict.name) })}
              </p>
            )}
          </form>
          <div class="home-import">
            <span class="muted small">{t('home.import.lead')}</span>
            {picker.input}
            <button
              type="button"
              class="button"
              data-testid="import-project"
              title={t('library.import.label')}
              onClick={picker.choose}
            >
              {t('library.import.button')}
            </button>
          </div>
        </section>

        <section
          class="card home-recent"
          aria-labelledby="recent-heading"
          data-testid="home-recent"
        >
          <h2 id="recent-heading">{t('home.recent.heading')}</h2>
          {state.projects.length === 0 ? (
            <p class="muted">{t('home.recent.empty')}</p>
          ) : (
            <ul class="project-list" data-testid="project-list">
              {rows}
            </ul>
          )}
          <p class="muted small">{t('home.browserNote')}</p>
        </section>

        <section
          class="card examples-card home-examples"
          aria-labelledby="examples-heading"
          data-testid="home-examples"
        >
          <h2 id="examples-heading">{t('library.examples.heading')}</h2>
          <p class="muted small">{t('library.examples.intro')}</p>
          <ExampleFinder onOpen={(id) => void store.openExample(id)} />
        </section>

        <section
          class="card home-guides"
          aria-labelledby="component-guides-heading"
          data-testid="home-guides"
        >
          <h2 id="component-guides-heading">{t('guidepanel.home.heading')}</h2>
          <p class="muted small">{t('guidepanel.home.intro')}</p>
          <ul class="guide-list">
            {GUIDES.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  class="button"
                  data-testid={`open-guide-${g.id}`}
                  onClick={(e) => openComponentGuide(g.id, e.currentTarget)}
                >
                  {t(g.titleKey)}
                </button>{' '}
                <span class="muted small">{t('guidepanel.panel.minutes', { n: g.minutes })}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {deleting && (
        <ConfirmDelete
          entry={deleting}
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            const id = deleting.projectId;
            setDeleting(null);
            void store.deleteProject(id);
          }}
        />
      )}
    </main>
  );
}

function ProjectRow({
  entry,
  locale,
  t,
  onDelete,
}: {
  entry: ProjectIndexEntry;
  locale: LocaleInfo;
  t: ReturnType<typeof useT>;
  onDelete: () => void;
}) {
  const store = useStore();
  const [renaming, setRenaming] = useState(false);
  const name = <bdi dir="auto">{entry.name}</bdi>;
  return (
    <li class="project-row" data-testid={`project-${entry.projectId}`} data-name={entry.name}>
      {renaming ? (
        <RenameForm entry={entry} t={t} onDone={() => setRenaming(false)} />
      ) : (
        <button
          type="button"
          class="project-entry"
          data-testid="open-project"
          aria-label={t('library.open', { name: entry.name })}
          onClick={() => void store.openProject(entry.projectId)}
        >
          <span class="project-entry-name">{name}</span>
          <span class="muted small">
            {t('home.recent.updated', { date: formatDateTime(locale, entry.updatedAt) })}
          </span>
        </button>
      )}
      {!renaming && (
        <div
          class="project-actions"
          role="group"
          aria-label={t('library.actions', { name: entry.name })}
        >
          <button
            type="button"
            class="button button-small"
            data-testid="rename-project"
            onClick={() => setRenaming(true)}
          >
            {t('library.rename')}
          </button>
          <button
            type="button"
            class="button button-small"
            data-testid="duplicate-project"
            onClick={() => void store.duplicate(entry.projectId)}
          >
            {t('library.duplicate')}
          </button>
          <button
            type="button"
            class="button button-small"
            data-testid="export-project"
            title={t('export.title')}
            onClick={() => void downloadProject(store, entry.projectId)}
          >
            {t('library.export')}
          </button>
          <button
            type="button"
            class="button button-small button-danger"
            data-testid="delete-project"
            onClick={onDelete}
          >
            {t('library.delete')}
          </button>
        </div>
      )}
    </li>
  );
}

function RenameForm({
  entry,
  t,
  onDone,
}: {
  entry: ProjectIndexEntry;
  t: ReturnType<typeof useT>;
  onDone: () => void;
}) {
  const store = useStore();
  const { nameConflict } = useAppState();
  const conflict =
    nameConflict?.scope === 'rename' && nameConflict.projectId === entry.projectId
      ? nameConflict
      : null;
  const errorId = `rename-error-${entry.projectId}`;
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const close = () => {
    store.clearNameConflict();
    onDone();
  };
  return (
    <form
      class="rename-form"
      onSubmit={(e) => {
        e.preventDefault();
        // Commit the field's own value (never a possibly unrendered draft).
        const field = e.currentTarget.elements.namedItem('newName') as HTMLInputElement;
        void store.renameInLibrary(entry.projectId, field.value).then((ok) => ok && onDone());
      }}
    >
      <input
        ref={input}
        name="newName"
        dir="auto"
        data-testid="rename-input"
        aria-label={t('library.rename.label', { name: entry.name })}
        defaultValue={entry.name}
        aria-invalid={conflict ? 'true' : undefined}
        aria-describedby={conflict ? errorId : undefined}
        onInput={() => store.clearNameConflict()}
        onKeyDown={(e) => e.key === 'Escape' && close()}
      />
      <button type="submit" class="button button-primary" data-testid="rename-save">
        {t('library.rename.save')}
      </button>
      <button type="button" class="button" onClick={close}>
        {t('library.rename.cancel')}
      </button>
      {conflict && (
        <p class="field-error" id={errorId} role="alert" data-testid="name-conflict">
          {t('library.error.nameTaken', { name: isolateUserText(conflict.name) })}
        </p>
      )}
    </form>
  );
}

/** A modal confirmation: keyboard focus starts on the safe choice; Esc keeps the project. */
function ConfirmDelete({
  entry,
  onClose,
  onConfirm,
}: {
  entry: ProjectIndexEntry;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      class="dialog"
      data-testid="delete-dialog"
      aria-labelledby="delete-title"
      aria-describedby="delete-body"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2 id="delete-title">{t('library.delete.title')}</h2>
      <p id="delete-body">{t('library.delete.body', { name: isolateUserText(entry.name) })}</p>
      <div class="dialog-actions">
        <button
          type="button"
          class="button"
          data-testid="delete-cancel"
          autofocus
          onClick={onClose}
        >
          {t('library.delete.cancel')}
        </button>
        <button
          type="button"
          class="button button-danger-solid"
          data-testid="delete-confirm"
          onClick={onConfirm}
        >
          {t('library.delete.confirm')}
        </button>
      </div>
    </dialog>
  );
}

/**
 * OS-12: the example library with search and category filters (examples/discover.ts). Filtering
 * is instant and local; opening an example is unchanged.
 */
function ExampleFinder({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useT();
  const { locale } = useAppState();
  const index = useMemo(() => buildExampleIndex(), []);
  const categories = useMemo(() => availableCategories(index), [index]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<ExampleCategory>>(new Set());
  const shown = matchExamples(index, query, selected);
  const active = query.trim() !== '' || selected.size > 0;
  const searchRef = useRef<HTMLInputElement>(null);
  const clear = () => {
    setQuery('');
    setSelected(new Set());
    searchRef.current?.focus();
  };
  const toggle = (id: ExampleCategory) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <>
      <div class="example-filters">
        <label class="example-search">
          <span>{t('library.examples.search')}</span>
          <input
            ref={searchRef}
            type="search"
            dir="auto"
            data-testid="example-search"
            value={query}
            placeholder={t('library.examples.searchHint')}
            aria-controls="example-list"
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query !== '') {
                e.preventDefault();
                setQuery('');
              }
            }}
          />
        </label>
        <div
          class="example-categories"
          role="group"
          aria-label={t('library.examples.categories')}
          data-testid="example-categories"
        >
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              class="button example-category"
              aria-pressed={selected.has(c.id) ? 'true' : 'false'}
              aria-controls="example-list"
              data-testid={`example-category-${c.id}`}
              onClick={() => toggle(c.id)}
            >
              {selected.has(c.id) && (
                // The selected state is not colour alone: a drawn check mark (the UI font has no
                // reliable \u2713 glyph).
                <svg class="example-category-check" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M2 6.5 5 9.5 10 3" />
                </svg>
              )}
              {t(c.labelKey)}
            </button>
          ))}
        </div>
        <div class="example-result-row">
          <p class="muted small" role="status" aria-live="polite" data-testid="example-count">
            {t('library.examples.count', { shown: shown.length, total: index.length })}
          </p>
          {active && (
            <button type="button" class="link-button" data-testid="example-clear" onClick={clear}>
              {t('library.examples.clear')}
            </button>
          )}
        </div>
      </div>
      {shown.length === 0 ? (
        <p class="example-empty" data-testid="example-empty">
          {t('library.examples.empty')}
        </p>
      ) : null}
      <ul class="example-list" id="example-list" data-testid="example-list">
        {shown.map((ex) => (
          <li key={ex.id} class="example" data-testid={`example-${ex.id}`}>
            <h3>{t(ex.titleKey)}</h3>
            {(() => {
              // Flow B: the board under the title (one muted line); circuit-only examples show none.
              const board = exampleBoard(ex);
              return board ? (
                <p class="muted small example-board" data-testid={`example-board-${ex.id}`}>
                  {t('library.examples.boardLabel')}{' '}
                  <bdi dir="ltr">{catalogText(locale, CATALOG[board].nameKey)}</bdi>
                </p>
              ) : null;
            })()}
            <p class="muted small">{t(ex.summaryKey)}</p>
            <button
              type="button"
              class="button"
              data-testid={`open-example-${ex.id}`}
              aria-label={t('library.examples.openNamed', { name: t(ex.titleKey) })}
              onClick={() => onOpen(ex.id)}
            >
              {t('library.examples.open')}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * UNO-BOARD-PICKER-SPEC section 6: the "first lesson" card. Rendered only where this build has the
 * lesson (flag.ts); never dismissible, no progress. The status line comes from the store, once.
 */
function FirstLessonCard() {
  const store = useStore();
  const t = useT();
  const load = unoLessonLoader();
  const boardName = catalogText(
    useAppState().locale,
    CATALOG['board.arduino_uno_r3' as keyof typeof CATALOG].nameKey,
  );
  // The board token sits in its own LTR <bdi> inside the sentence (Hebrew keeps its order).
  const body = t('home.firstLesson.body', { board: '\u0000' }).split('\u0000');
  const open = async () => {
    // A failed load is the example error notice; the screen stays Home, so focus stays on the button.
    const doc = await load?.()
      .then((m) => ({ id: m.FIRST_LESSON_ID, doc: m.firstLessonDocument() }))
      .catch(() => null);
    if (doc) wantUnoBench();
    const ok = await store.openLesson(
      doc?.doc,
      doc?.id ?? 'uno-blink',
      'home.firstLesson.title',
      'home.firstLesson.opened',
    );
    if (!ok) wantUnoBench(false);
  };
  return (
    <section
      class="card home-first-lesson"
      aria-labelledby="first-lesson-heading"
      data-testid="first-lesson"
    >
      <h2 id="first-lesson-heading">{t('home.firstLesson.title')}</h2>
      <p id="first-lesson-body">
        {body[0]}
        <bdi dir="ltr">{boardName}</bdi>
        {body[1]}
      </p>
      <p class="muted small" data-testid="first-lesson-meta">
        {t(isAnonymousBuild() ? 'home.firstLesson.metaAnon' : 'home.firstLesson.meta')}
      </p>
      <button
        type="button"
        class="button button-primary"
        data-testid="first-lesson-open"
        aria-describedby="first-lesson-body"
        onClick={() => void open()}
      >
        {t('home.firstLesson.open')}
      </button>
    </section>
  );
}

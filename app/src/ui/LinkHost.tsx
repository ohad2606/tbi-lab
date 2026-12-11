/**
 * Phase 8 S4 part 1: account-free links in the interface (grammar, limits and decoding: ../links.ts).
 *
 * - A link in the address bar is read ONCE at start (`takeStartupLink`, before the first render) and
 *   cleared at once (R6). `#example=` opens a built-in example through the store's allow-list;
 *   `#p=` is decoded and validated, then ASKED about (R5): nothing is stored until "Open a copy".
 * - A link that arrives later (hashchange) always goes through the question, examples included.
 * - "Copy link to this project" (menu): clipboard, or a read-only selectable field when the browser
 *   refuses it; above 8 KiB the message points to the file download instead.
 * Nothing here runs a simulation, a build or a request. Focus: the question's primary button; on
 * close back to where the user was, else to the editor's main area (never lost to <body>).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ProjectDocument } from '@tbi-lab/domain';
import { findExample } from '../examples/catalog.js';
import { isolateUserText, translate, type MessageKey } from '../i18n/i18n.js';
import {
  clearFragment,
  displayName,
  parseFragment,
  resolveProjectLink,
  type Link,
} from '../links.js';
import { importNotice } from '../state/app.js';
import { useAppState, useStore, useT } from './context.js';
import { downloadProject } from './download.js';
import { trapTab } from './ShortcutsDialog.js';
import { suppressFirstRunThisSession } from './FirstRun.js';

let startup: Link | null | undefined;

/** The link the page was opened with, consumed (R6: the fragment is removed before anything can fail). */
export function takeStartupLink(): Link | null {
  if (startup !== undefined) return null;
  startup = parseFragment(location.hash);
  if (startup) {
    clearFragment();
    suppressFirstRunThisSession(); // one question at a time: the welcome waits
  }
  return startup;
}
let pendingStartup: Link | null = null;
export function holdStartupLink(): void {
  pendingStartup = takeStartupLink();
}

const copyListeners = new Set<(opener: HTMLElement | null) => void>();
/** The menu entry: copy (or show) the link of the open project. */
export function openCopyLink(opener: HTMLElement | null): void {
  for (const l of copyListeners) l(opener);
}

function restoreFocus(back: HTMLElement | null): void {
  requestAnimationFrame(() => {
    if (back && back !== document.body && back.isConnected) return back.focus();
    // Nothing to go back to (the link came with the page): the editor's main area, else the
    // Projects screen's first field; never <body>.
    document
      .querySelector<HTMLElement>(
        '#main, [data-testid="new-project-name"], [data-testid="app-menu-button"]',
      )
      ?.focus();
  });
}

type Ask =
  { kind: 'project'; doc: ProjectDocument } | { kind: 'example'; id: string; title: string };
type Share = { kind: 'field'; url: string } | { kind: 'tooLong' } | { kind: 'failed' };

export function LinkHost() {
  const state = useAppState();
  const store = useStore();
  const t = useT();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [share, setShare] = useState<Share | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const handled = useRef(false);
  const dialogOpen = useRef(false);
  dialogOpen.current = ask !== null || share !== null;
  const deciding = useRef(false); // F3: a link is being decoded; the first one wins

  const refuse = (error: Awaited<ReturnType<typeof resolveProjectLink>> & { ok: false }) => {
    const e = error.error;
    store.announceNotice(
      e === 'damaged'
        ? { key: 'link.error.damaged', tone: 'error' }
        : e.code === 'too_large'
          ? { key: 'link.error.tooLarge', tone: 'error' }
          : importNotice(e),
    );
  };

  const begin = async (link: Link, viaHash: boolean) => {
    if (link.kind === 'damaged')
      return store.announceNotice({ key: 'link.error.damaged', tone: 'error' });
    if (link.kind === 'example') {
      const example = findExample(link.id); // the only allow-list; the id is never echoed
      if (!example) return store.announceNotice({ key: 'link.unknown', tone: 'warning' });
      if (!viaHash) return void (await store.openExample(link.id));
      opener.current = document.activeElement as HTMLElement | null;
      dialogOpen.current = true;
      return setAsk({
        kind: 'example',
        id: link.id,
        title: translate(store.state.locale, example.titleKey),
      });
    }
    deciding.current = true;
    try {
      const res = await resolveProjectLink(link.data);
      if (!res.ok) return refuse(res);
      opener.current = document.activeElement as HTMLElement | null;
      dialogOpen.current = true; // set before the re-render so a hashchange right now is also dropped
      setAsk({ kind: 'project', doc: res.doc });
    } finally {
      deciding.current = false;
    }
  };

  // The startup link is handled once, when the storage is ready (never before the library loads).
  useEffect(() => {
    if (handled.current || state.screen === 'loading') return;
    handled.current = true;
    const link = pendingStartup;
    pendingStartup = null;
    if (link && state.screen !== 'unavailable') void begin(link, false);
  }, [state.screen]);

  // Later links (the address changed while the app is open): only through the question.
  useEffect(() => {
    const onHash = () => {
      const link = parseFragment(location.hash);
      if (!link) return; // not ours (#admin, #diag3d ...): left alone
      clearFragment(); // ours: never left in the address bar, even when it is dropped (no reopen on reload)
      // F3: a link dialog is open, or the first link is still being decoded: never replace it silently.
      if (dialogOpen.current || deciding.current) return;
      void begin(link, true);
    };
    const onCopy = async (from: HTMLElement | null) => {
      opener.current = from;
      const built = await store.makeProjectLink({
        origin: location.origin,
        pathname: location.pathname,
      });
      if (!built.ok) return setShare({ kind: built.reason === 'too_long' ? 'tooLong' : 'failed' });
      try {
        await navigator.clipboard.writeText(built.url);
        store.announceNotice({ key: 'link.copy.copied', tone: 'info' });
        restoreFocus(from);
      } catch {
        setShare({ kind: 'field', url: built.url });
      }
    };
    window.addEventListener('hashchange', onHash);
    copyListeners.add(onCopy);
    return () => {
      window.removeEventListener('hashchange', onHash);
      copyListeners.delete(onCopy);
    };
  }, [store]);

  const closeAsk = (accepted: boolean) => {
    const current = ask;
    setAsk(null);
    const back = opener.current;
    opener.current = null;
    if (!accepted || !current) return restoreFocus(back);
    void (async () => {
      const ok =
        current.kind === 'project'
          ? await store.openSharedProject(current.doc)
          : await store.openExample(current.id);
      restoreFocus(ok ? null : back);
    })();
  };
  const closeShare = () => {
    setShare(null);
    const back = opener.current;
    opener.current = null;
    restoreFocus(back);
  };
  const download = () => {
    const id = store.state.doc?.projectId;
    closeShare();
    if (id) void downloadProject(store, id);
  };

  return (
    <>
      {ask && <AskDialog ask={ask} onClose={closeAsk} />}
      {share && <ShareDialog share={share} onClose={closeShare} onDownload={download} t={t} />}
    </>
  );
}

function AskDialog({ ask, onClose }: { ask: Ask; onClose: (accepted: boolean) => void }) {
  const t = useT();
  const { locale } = useAppState();
  const dialog = useRef<HTMLDialogElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    primary.current?.focus();
    return () => d?.close();
  }, []);
  const project = ask.kind === 'project';
  const name = isolateUserText(displayName(project ? ask.doc.name : ask.title));
  return (
    <dialog
      ref={dialog}
      class="dialog link-dialog"
      dir={locale.dir}
      data-testid="link-confirm"
      aria-labelledby="link-confirm-title"
      aria-describedby="link-confirm-body"
      onKeyDown={(e) => {
        e.stopPropagation(); // app shortcuts stay behind the modal
        trapTab(e);
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose(false);
      }}
    >
      <h2 id="link-confirm-title">
        {t(project ? 'link.confirm.projectTitle' : 'link.confirm.exampleTitle', { name })}
      </h2>
      <p id="link-confirm-body">
        {project
          ? t('link.confirm.projectBody', { count: ask.doc.components.length })
          : t('link.confirm.exampleBody')}
      </p>
      <div class="dialog-actions">
        <button
          type="button"
          class="button"
          data-testid="link-confirm-cancel"
          onClick={() => onClose(false)}
        >
          {t('link.confirm.cancel')}
        </button>
        <button
          ref={primary}
          type="button"
          class="button button-primary"
          data-testid="link-confirm-open"
          onClick={() => onClose(true)}
        >
          {t('link.confirm.open')}
        </button>
      </div>
    </dialog>
  );
}

function ShareDialog({
  share,
  onClose,
  onDownload,
  t,
}: {
  share: Share;
  onClose: () => void;
  onDownload: () => void;
  t: (key: MessageKey) => string;
}) {
  const { locale } = useAppState();
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    if (share.kind === 'field') {
      field.current?.focus();
      field.current?.select();
    } else close.current?.focus();
    return () => d?.close();
  }, []);
  const message: MessageKey =
    share.kind === 'field'
      ? 'link.copy.fieldBody'
      : share.kind === 'tooLong'
        ? 'link.copy.tooLong'
        : 'link.copy.failed';
  return (
    <dialog
      ref={dialog}
      class="dialog link-dialog"
      dir={locale.dir}
      data-testid="link-share"
      aria-labelledby="link-share-title"
      aria-describedby="link-share-body"
      onKeyDown={(e) => {
        e.stopPropagation(); // app shortcuts stay behind the modal
        trapTab(e);
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2 id="link-share-title">{t('link.copy.title')}</h2>
      <p id="link-share-body" data-testid="link-share-body">
        {t(message)}
      </p>
      {share.kind === 'field' && (
        <input
          ref={field}
          type="text"
          readOnly
          dir="ltr"
          class="link-field"
          data-testid="link-field"
          aria-label={t('link.copy.fieldLabel')}
          value={share.url}
          onFocus={(e) => (e.currentTarget as HTMLInputElement).select()}
        />
      )}
      <div class="dialog-actions">
        {share.kind !== 'field' && (
          <button
            type="button"
            class="button"
            data-testid="link-share-download"
            onClick={onDownload}
          >
            {t('link.copy.download')}
          </button>
        )}
        <button
          ref={close}
          type="button"
          class="button button-primary"
          data-testid="link-share-close"
          onClick={onClose}
        >
          {t('link.copy.close')}
        </button>
      </div>
    </dialog>
  );
}

import { useLayoutEffect } from 'preact/hooks';
import { translate } from '../i18n/i18n.js';
import { useAppState, useStore } from './context.js';
import { connectionMessage } from './connectionChange.js';
import { useAnnounce } from './useAnnounce.js';

/**
 * BETA-G3 (A11Y-028, WCAG 4.1.3): the ONE polite announcement of connection changes. It listens to
 * the store, so a wire made or removed by any path is said once; controls that cause such a change
 * say nothing of their own. Opening or switching a project is not a change and stays silent.
 */
export function ConnectionAnnouncer() {
  const { locale } = useAppState();
  const store = useStore();
  const [message, announce, clear] = useAnnounce();
  // A layout effect: listening as soon as the editor shows, so an immediate edit is not missed.
  useLayoutEffect(() => {
    let last = store.state.doc;
    let opened = store.openCount;
    return store.subscribe(() => {
      const { doc, locale } = store.state;
      const before = last;
      last = doc;
      if (doc === before) return;
      // A stored project read again (another tab may have changed it) is loading, not an edit.
      const loaded = opened !== store.openCount;
      opened = store.openCount;
      if (loaded || !before || !doc || before.projectId !== doc.projectId) return clear();
      const said = connectionMessage(
        before,
        doc,
        locale,
        (key, params) => translate(locale, key, params),
        store.movedWire,
      );
      if (said) announce(said);
    });
  }, [store]);
  // An announcement is not repeated in another language.
  useLayoutEffect(() => clear(), [locale.code]);
  return (
    <div class="visually-hidden" role="status" data-testid="connection-status" dir={locale.dir}>
      {message}
    </div>
  );
}

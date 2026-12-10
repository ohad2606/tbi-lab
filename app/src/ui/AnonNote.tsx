import { useEffect, useRef, useState } from 'preact/hooks';
import {
  ANON_ID_PREFIX,
  anonParams,
  anonReasons,
  isAnonymousBuild,
  onAnonAnnounce,
} from '../anon.js';
import type { MessageKey } from '../i18n/messages.en.js';
import { useAppState, useT } from './context.js';

/**
 * Phase 8 S2: the free version says what it is, and what needs sign-in, in plain words.
 *
 * - A static labelled note (role="note"): no announcement when it appears, no alert.
 * - Under it, only the reasons that apply to the open project (Run of an ESP32 project, Build of
 *   your own code). They are always visible text; the blocked controls point to them with
 *   aria-describedby (the ids below), so the reason is not only a tooltip.
 * Rendered inside the banners row (NoticeBar): a separate grid child would take a row of the app grid.
 */
export function AnonNote() {
  const { doc, screen } = useAppState();
  const t = useT();
  if (!isAnonymousBuild()) return null;
  const reasons = screen === 'editor' ? anonReasons(doc) : [];
  return (
    <div
      class="banner banner-info anon-note"
      role="note"
      aria-label={t('anon.note.label')}
      data-testid="anon-note"
    >
      <p class="anon-note-text">{t('anon.note')}</p>
      {reasons.length > 0 && (
        <ul class="anon-reasons" aria-label={t('anon.reasonsLabel')}>
          {reasons.map((k) => (
            <li key={k} id={ANON_ID_PREFIX + k} data-testid={`anon-reason-${k}`}>
              {t(k, anonParams())}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The one polite live region for the blocked controls. Always mounted (a region that appears with
 * its text is often not announced); the text is cleared, then set again, so the same reason is
 * announced again when the same control is activated twice. Visually hidden: the reason is already
 * visible in the note.
 */
export function AnonStatus() {
  const t = useT();
  const [text, setText] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>();
  // `t` changes identity on every render; the subscription must not: a re-subscription would cancel
  // the pending announcement that the clear below just caused.
  const tRef = useRef(t);
  tRef.current = t;
  useEffect(() => {
    if (!isAnonymousBuild()) return;
    const off = onAnonAnnounce((key: MessageKey) => {
      setText('');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setText(tRef.current(key, anonParams())), 60);
    });
    return () => {
      off();
      clearTimeout(timer.current);
    };
  }, []);
  if (!isAnonymousBuild()) return null;
  return (
    <div class="visually-hidden" role="status" aria-live="polite" data-testid="anon-status">
      {text}
    </div>
  );
}

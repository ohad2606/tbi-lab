import { useState } from 'preact/hooks';
import { catalogText, isolateLtr } from '../i18n/i18n.js';
import { useAppState, useStore, useT } from './context.js';
import { checkChoice, connectOptions, connectPoints, type PointChoice } from './connectForm.js';
import { useAnnounce } from './useAnnounce.js';

const NONE: Partial<PointChoice> = {};

/**
 * G3 / DEC-49 (WCAG 2.5.8): connect two terminals without dragging between the small dots.
 * Native selects (part, then pin) for each end and a button; it makes the same edit as the pointer
 * (`connectPoints` -> `addWire`). A made wire is announced once by `ConnectionAnnouncer`, and a
 * refusal is the store's notice; this form only says what is still missing.
 */
export function ConnectForm() {
  const { doc, locale, readOnly } = useAppState();
  const store = useStore();
  const t = useT();
  const [a, setA] = useState<Partial<PointChoice>>(NONE);
  const [b, setB] = useState<Partial<PointChoice>>(NONE);
  const [missing, say, clearMissing] = useAnnounce();
  if (!doc) return null;
  const parts = connectOptions(doc);
  // A part deleted since it was chosen is no longer a choice.
  const valid = (p: Partial<PointChoice>): Partial<PointChoice> => {
    const part = parts.find((x) => x.id === p.component);
    if (!part) return NONE;
    return part.terminals.some((x) => x.id === p.terminal) ? p : { component: p.component };
  };
  const va = valid(a);
  const vb = valid(b);
  const end = (
    which: 'a' | 'b',
    value: Partial<PointChoice>,
    setRaw: (p: Partial<PointChoice>) => void,
  ) => {
    // Any change of choice makes the earlier "choose ..." text stale.
    const set = (p: Partial<PointChoice>) => {
      clearMissing();
      setRaw(p);
    };
    const part = parts.find((x) => x.id === value.component);
    const label = t(which === 'a' ? 'connections.connect.first' : 'connections.connect.second');
    return (
      <fieldset class="connect-end" disabled={!!readOnly}>
        <legend>{label}</legend>
        <label>
          {t('connections.connect.part')}
          <select
            data-testid={`connect-${which}-part`}
            value={value.component ?? ''}
            onChange={(e) => set({ component: (e.target as HTMLSelectElement).value || undefined })}
          >
            <option value="">{t('connections.connect.choose')}</option>
            {parts.map((p) => (
              <option key={p.id} value={p.id}>
                {isolateLtr(p.id)} {catalogText(locale, p.typeNameKey)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('connections.connect.pin')}
          <select
            data-testid={`connect-${which}-pin`}
            value={value.terminal ?? ''}
            disabled={!part}
            onChange={(e) =>
              set({
                component: value.component,
                terminal: (e.target as HTMLSelectElement).value || undefined,
              })
            }
          >
            <option value="">{t('connections.connect.choose')}</option>
            {part?.terminals.map((x) => (
              <option key={x.id} value={x.id}>
                {catalogText(locale, x.labelKey)}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
    );
  };
  const connect = () => {
    const check = checkChoice(va, vb);
    if (check !== 'ok') {
      say(
        t(
          check === 'missingFirst'
            ? 'connections.connect.needFirst'
            : 'connections.connect.needSecond',
        ),
      );
      return;
    }
    // Success: the connection announcer speaks. Refusal: the store's notice. Focus stays here.
    const r = connectPoints(doc, va as PointChoice, vb as PointChoice);
    clearMissing();
    if (r) store.apply(r);
  };
  return (
    <form
      class="connect-form"
      data-testid="connect-form"
      aria-labelledby="connect-form-title"
      onSubmit={(e) => {
        e.preventDefault();
        connect();
      }}
    >
      <h3 id="connect-form-title">{t('connections.connect.title')}</h3>
      <p class="connect-hint">{t('connections.connect.hint')}</p>
      {end('a', va, setA)}
      {end('b', vb, setB)}
      <button
        type="submit"
        class="connect-submit"
        data-testid="connect-submit"
        disabled={!!readOnly}
      >
        {t('connections.connect.button')}
      </button>
      {/* Visible (3.3.1) and the one live region (4.1.3), so it is spoken once. */}
      <p class="connect-missing" role="status" data-testid="connect-status" dir={locale.dir}>
        {missing}
      </p>
    </form>
  );
}

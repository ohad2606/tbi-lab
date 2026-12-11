/**
 * `UnoLcd`: a 16x2 character display drawn from the worker's `UnoI2cDisplayState` (PLAN-UNO Phase 7,
 * EX-10). Same two-line spoken form as the ESP32 canvas LCD, but with this view's own keys
 * (`uno.lcd.spoken`/`uno.lcd.blank`) so the live text and the hidden list use one term ("LCD" /
 * "צג LCD"); its yellow-green glass look.
 *
 * Accessibility: the grid is a picture (aria-hidden); its text alternative is a visually hidden list
 * "LCD, line 1/2: <text>" with the text isolated LTR. A visible caption says why the glass shows
 * nothing (no power / display off / backlight off), so state is never colour alone. Changes of text or
 * of that notice are spoken through this view's polite live region (kept apart from the bench's: a
 * shared one would drop a bench message landing in the same frame), at most once per 2 s (the
 * ESP32 canvas has no live updates; a sketch can rewrite the glass many times a second, so every
 * write must not be spoken). Forced colours: Canvas/CanvasText, placeholders keep a dashed outline.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Ref, VNode } from 'preact';
import type { UnoI2cDisplayState } from '@tbi-lab/mcu';
import type { MessageKey } from '../i18n/messages.en.js';
import { isolateLtr } from '../i18n/i18n.js';
import { useT } from '../ui/context.js';
import { useAnnounce } from '../ui/useAnnounce.js';
import { LcdAnnouncer, LCD_ROWS, lcdGrid, lcdIsBlank, lcdLineText } from './lcdModel.js';

type T = (key: MessageKey, params?: Record<string, string | number>) => string;

/** The spoken form: the same sentence the ESP32 canvas uses for the part. */
export function lcdScreenText(t: T, state: UnoI2cDisplayState): string {
  const notice = lcdGrid(state).notice;
  const screen = lcdIsBlank(state)
    ? t('uno.lcd.blank')
    : t('uno.lcd.spoken', {
        line1: isolateLtr(lcdLineText(state, 0)),
        line2: isolateLtr(lcdLineText(state, 1)),
      });
  return notice
    ? `${t(`uno.lcd.notice.${notice}` as 'uno.lcd.notice.unpowered')} ${screen}`
    : screen;
}

/** The picture and its text alternative; no hooks, so tests can walk the returned tree. */
export function UnoLcdView({
  state,
  t,
  scroll,
}: {
  state: UnoI2cDisplayState;
  t: T;
  /** Set by `UnoLcd`: the scroll box's ref, and whether it overflows (then it is a focusable region). */
  scroll?: { ref: Ref<HTMLDivElement>; focusable: boolean; figure?: Ref<HTMLElement> };
}): VNode {
  const grid = lcdGrid(state);
  return (
    <figure
      ref={scroll?.figure}
      tabIndex={-1}
      class="uno-lcd"
      data-testid="uno-lcd"
      data-lit={grid.lit ? '1' : '0'}
      data-notice={grid.notice ?? ''}
      aria-label={t('uno.lcd.name')}
    >
      <div
        class="uno-lcd-scroll"
        ref={scroll?.ref}
        {...(scroll?.focusable
          ? { tabIndex: 0, role: 'region', 'aria-label': t('uno.lcd.scroll') }
          : {})}
      >
        <div
          dir="ltr"
          class={grid.lit ? 'uno-lcd-glass uno-lcd-lit' : 'uno-lcd-glass'}
          aria-hidden="true"
        >
          {grid.rows.map((row, r) => (
            <div class="uno-lcd-row" key={r} data-testid={`uno-lcd-row-${r + 1}`}>
              {row.map((cell, c) => (
                <span class={`uno-lcd-cell uno-lcd-${cell.kind}`} key={c} data-kind={cell.kind}>
                  {cell.ch}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
      <ul class="visually-hidden" data-testid="uno-lcd-text">
        {Array.from({ length: LCD_ROWS }, (_, r) => (
          <li key={r}>
            {t(r === 0 ? 'uno.lcd.line1' : 'uno.lcd.line2', {
              text: isolateLtr(lcdLineText(state, r)),
            })}
          </li>
        ))}
      </ul>
      {grid.notice && (
        <figcaption class="uno-lcd-notice" data-testid="uno-lcd-notice">
          {t(`uno.lcd.notice.${grid.notice}` as 'uno.lcd.notice.unpowered')}
        </figcaption>
      )}
      {grid.hasUndefined && (
        <figcaption class="uno-lcd-notice" data-testid="uno-lcd-undefined">
          {t('uno.lcd.undefined')}
        </figcaption>
      )}
    </figure>
  );
}

/**
 * Does the scroll box overflow now? When it stops overflowing while it holds focus, it stops being a
 * tab stop (its tabindex goes away), so focus is moved to the figure first (tabindex -1) instead of
 * being dropped to the page body (2.4.3; found in review of the LCD view).
 */
export function measureOverflow(
  box: Pick<HTMLElement, 'scrollWidth' | 'clientWidth'>,
  figure: { focus: () => void } | null,
  doc: { activeElement: unknown } | null,
): boolean {
  const overflow = box.scrollWidth > box.clientWidth + 1;
  if (!overflow && figure && doc && doc.activeElement === box) figure.focus();
  return overflow;
}

export function UnoLcd({ state }: { state: UnoI2cDisplayState }) {
  const t = useT() as T;
  const [message, announce] = useAnnounce();
  const tRef = useRef(t);
  tRef.current = t;
  const announcer = useRef<LcdAnnouncer | null>(null);
  if (!announcer.current) {
    announcer.current = new LcdAnnouncer({
      speak: (s) => announce(lcdScreenText(tRef.current, s)),
      now: () => Date.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    });
  }
  useEffect(() => {
    announcer.current?.push(state);
  }, [state]);
  useEffect(() => () => announcer.current?.dispose(), []);
  // The glass keeps a readable minimum size, so at narrow widths or large text it scrolls sideways
  // (1.4.4); the box is a keyboard stop only while it actually overflows.
  const box = useRef<HTMLDivElement>(null);
  const figure = useRef<HTMLElement>(null);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () =>
      setOverflow(
        measureOverflow(el, figure.current, typeof document === 'undefined' ? null : document),
      );
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <>
      <UnoLcdView state={state} t={t} scroll={{ ref: box, focusable: overflow, figure }} />
      <div class="visually-hidden" role="status" aria-live="polite" data-testid="uno-lcd-announce">
        {message}
      </div>
    </>
  );
}

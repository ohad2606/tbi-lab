/**
 * `UnoLcd`: a 16x2 character display drawn from the worker's `UnoI2cDisplayState` (PLAN-UNO Phase 7,
 * EX-10). Reuses the ESP32 canvas LCD's texts (`lcd.screen`, `lcd.blank`: two lines, verbatim in an
 * LTR run) and its yellow-green glass look.
 *
 * Accessibility: the grid is a picture (aria-hidden); its text alternative is a visually hidden list
 * "LCD, line 1/2: <text>" with the text isolated LTR. A visible caption says why the glass shows
 * nothing (no power / display off / backlight off), so state is never colour alone. Changes are
 * spoken through ONE polite live region, at most once per 2 s and only when the text changed (the
 * ESP32 canvas has no live updates; a sketch can rewrite the glass many times a second, so every
 * write must not be spoken). Forced colours: Canvas/CanvasText, placeholders keep a dashed outline.
 */
import { useEffect, useRef } from 'preact/hooks';
import type { VNode } from 'preact';
import type { UnoI2cDisplayState } from '@tbi-lab/mcu';
import type { MessageKey } from '../i18n/messages.en.js';
import { isolateLtr } from '../i18n/i18n.js';
import { useT } from '../ui/context.js';
import { useAnnounce } from '../ui/useAnnounce.js';
import { LcdAnnouncer, LCD_ROWS, lcdGrid, lcdIsBlank, lcdLineText } from './lcdModel.js';

type T = (key: MessageKey, params?: Record<string, string | number>) => string;

/** The spoken form: the same sentence the ESP32 canvas uses for the part. */
export function lcdScreenText(t: T, state: UnoI2cDisplayState): string {
  return lcdIsBlank(state)
    ? t('lcd.blank')
    : t('lcd.screen', {
        line1: isolateLtr(lcdLineText(state, 0)),
        line2: isolateLtr(lcdLineText(state, 1)),
      });
}

/** The picture and its text alternative; no hooks, so tests can walk the returned tree. */
export function UnoLcdView({ state, t }: { state: UnoI2cDisplayState; t: T }): VNode {
  const grid = lcdGrid(state);
  return (
    <figure
      class="uno-lcd"
      data-testid="uno-lcd"
      data-lit={grid.lit ? '1' : '0'}
      data-notice={grid.notice ?? ''}
      aria-label={t('uno.lcd.name')}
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
  return (
    <>
      <UnoLcdView state={state} t={t} />
      <div class="visually-hidden" role="status" aria-live="polite" data-testid="uno-lcd-announce">
        {message}
      </div>
    </>
  );
}

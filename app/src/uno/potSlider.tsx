/**
 * The potentiometer slider of the dev bench (PLAN-UNO P7 S3 part 2), shown when the chosen program
 * reads an analog pin. A native `<input type="range">`: arrows, Page Up/Down, Home and End work with no
 * code, and the browser draws the focus ring (we add a visible one, also in forced colors).
 *
 * Accessibility: the label is a real `<label>`; `aria-valuetext` says the volts in the current language
 * ("2.5 volts"); the visible readout is plain text; the slider is described by the hint and only the "about N of 1023" part
 * (its volts are already in aria-valuetext).
 * The value is NEVER in a live region: dragging or holding an arrow must not flood a screen reader.
 * The track is a number line: `dir="ltr"` keeps 0 V on the left in Hebrew too (values are technical),
 * while the label and sentences stay right-to-left.
 */
import type { MessageKey } from '../i18n/messages.en.js';
import { isolateLtr } from '../i18n/i18n.js';
import { POT_MAX_TENTHS, clampTenths, expectedCount, voltsText } from './potCircuit.js';

type T = (key: MessageKey, params?: Record<string, string | number>) => string;

const PIN = 'A0';

export interface PotViewProps {
  t: T;
  tenths: number;
  onChange: (tenths: number) => void;
}

export function UnoPotView({ t, tenths, onChange }: PotViewProps) {
  const volts = voltsText(tenths);
  /** A number with its unit word (V / וולט); only the number is isolated, the word follows the language. */
  const unit = (v: string) => t('uno.pot.end', { value: isolateLtr(v) });
  return (
    <div class="uno-pot" data-testid="uno-pot-box">
      <label for="uno-pot" class="uno-pot-label">
        {t('uno.pot.label', { pin: isolateLtr(PIN) })}
      </label>
      <div class="uno-pot-row" dir="ltr">
        <span class="uno-pot-end" aria-hidden="true">
          {t('uno.pot.end', { value: '0' })}
        </span>
        <input
          id="uno-pot"
          class="uno-pot-input"
          type="range"
          min={0}
          max={POT_MAX_TENTHS}
          step={1}
          value={tenths}
          dir="ltr"
          data-testid="uno-pot"
          aria-valuetext={t('uno.pot.valuetext', { volts })}
          aria-describedby="uno-pot-count uno-pot-hint"
          onInput={(e) =>
            onChange(clampTenths(Number((e.currentTarget as HTMLInputElement).value)))
          }
        />
        <span class="uno-pot-end" aria-hidden="true">
          {t('uno.pot.end', { value: '5' })}
        </span>
      </div>
      <p id="uno-pot-readout" class="uno-pot-readout" data-testid="uno-pot-readout">
        {t('uno.pot.readout', {
          pin: isolateLtr(PIN),
          volts: unit(volts),
        })}{' '}
        <span id="uno-pot-count">
          {t('uno.pot.count', { count: isolateLtr(String(expectedCount(tenths))) })}
        </span>
      </p>
      <p id="uno-pot-hint" class="muted small" data-testid="uno-pot-hint">
        {t('uno.pot.hint', {
          small: unit('0.1'),
          large: unit('0.5'),
          pageUp: isolateLtr('Page Up'),
          pageDown: isolateLtr('Page Down'),
          pin: isolateLtr('A3'),
          count: isolateLtr('1023'),
        })}
      </p>
    </div>
  );
}

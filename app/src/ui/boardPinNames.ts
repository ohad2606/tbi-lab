/**
 * PLAN-UNO Phase 7 S2 part 1: the accessible names of the Uno board's pins (UNO-ARTWORK-SPEC §2),
 * from translation keys only. Pin tokens (D13, A0, SDA) stay LTR inside Hebrew sentences.
 * Lives in app/src/ui (not app/src/uno): the canvas part ships in every build, and R1/R13 forbid app/src/uno
 * sources in a production bundle (scripts/tests/uno-dev-guards.test.mjs).
 */
import { UNO_HEADER_PADS } from '@tbi-lab/domain';
import { isolateLtr, translate, type LocaleInfo } from '../i18n/i18n.js';
import type { MessageKey } from '../i18n/messages.en.js';

/** The name of a pad (`UnoHeaderPad.id`): what it is, and for pads the engine does not model, that. */
export function unoPinName(locale: LocaleInfo, padId: string): string {
  const pad = UNO_HEADER_PADS.find((p) => p.id === padId);
  const tr = (key: string, params?: Record<string, string | number>) =>
    translate(locale, key as MessageKey, params);
  if (!pad) return padId;
  const name = isolateLtr(padId.toUpperCase());
  if (!pad.terminal) return tr('unoboard.pin.unavailable', { name: isolateLtr(pad.label) });
  if (padId === 'gnd') return tr('unoboard.pin.gnd');
  if (padId.startsWith('a')) {
    return padId === 'a4' || padId === 'a5'
      ? tr(`unoboard.pin.${padId}`)
      : tr('unoboard.pin.analog', { name });
  }
  if (padId === 'd13' || padId === 'd0' || padId === 'd1') return tr(`unoboard.pin.${padId}`);
  return tr('unoboard.pin.digital', {
    n: padId.slice(1),
    name,
    pwm: tr(pad.pwm ? 'unoboard.pin.pwmYes' : 'unoboard.pin.pwmNo'),
  });
}

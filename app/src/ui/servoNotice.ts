/**
 * The Uno run's notice for a servo whose signal wire carries no valid level (UNO-FU3, day 1730): the
 * servo is wired and powered but the sketch never drives its pin (for example `Servo.attach` is
 * missing), so the wire floats. The ESP32 shows `mcu.warning.servo_signal_undefined` in its panel;
 * on the Uno the same fact comes from the servo's own state (`signal: 'undefined'`, servoBridge).
 * A notice, never a failure: the run goes on. Pure.
 */
import { isolateLtr, type MessageKey, type Params } from '../i18n/i18n.js';

interface Part {
  readonly id: string;
  readonly type: string;
}
type Results = Readonly<
  Record<string, { readonly state?: Readonly<Record<string, unknown>> } | undefined>
>;

/** The ids (sorted) of powered SG90 servos whose signal wire has no valid logic level. */
export function servoSilentIds(parts: readonly Part[], components: Results): string[] {
  return parts
    .filter((p) => {
      if (p.type !== 'component.servo_sg90') return false;
      const s = components[p.id]?.state;
      return !!s && s.signal === 'undefined' && s.powered === true;
    })
    .map((p) => p.id)
    .sort();
}

export function servoSilentText(
  t: (key: MessageKey, params?: Params) => string,
  ids: readonly string[],
): string {
  return t('uno.warning.servo_signal', {
    components: isolateLtr(ids.join(', ')),
    call: isolateLtr('Servo.attach'),
  });
}

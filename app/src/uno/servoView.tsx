/**
 * The servo of the dev bench (PLAN-UNO P7 S3 part 3): a small 2D horn that turns to the current angle
 * and the text "Servo: N degrees", which is the accessible form of the drawing (the SVG is decorative).
 *
 * The text is always visible and is NOT a live region: the bench speaks it through its one polite
 * region at most once a second (see AngleThrottle). The drawing is a number line in space, so it stays
 * left-to-right in Hebrew too (0 degrees on the left). Motion: the arm turns with a short CSS
 * transition, switched off under prefers-reduced-motion (the angle text still updates). Forced colours:
 * the arm and hub take system colours (styles.css).
 */
import type { MessageKey } from '../i18n/messages.en.js';
import { isolateLtr } from '../i18n/i18n.js';
import { hornRotation } from './servoModel.js';

type T = (key: MessageKey, params?: Record<string, string | number>) => string;

/** The sentence for the angle, or the "not running" / "waiting" state (null angle). */
export function servoText(t: T, deg: number | null, running: boolean): string {
  if (deg === null) return t(running ? 'uno.servo.waiting' : 'uno.servo.idle');
  return t('uno.servo.angle', { deg: isolateLtr(String(deg)) });
}

export function UnoServoView({ t, deg, running }: { t: T; deg: number | null; running: boolean }) {
  const shown = deg ?? 0;
  return (
    <div class="uno-servo" data-testid="uno-servo-box">
      <svg
        dir="ltr"
        viewBox="0 0 120 70"
        width="120"
        height="70"
        aria-hidden="true"
        focusable="false"
        class="uno-servo-svg"
      >
        <path d="M 10 60 A 50 50 0 0 1 110 60" class="uno-servo-arc" />
        <g
          class="uno-servo-arm-group"
          data-testid="uno-servo-horn"
          data-deg={deg === null ? '' : String(deg)}
          style={{ transform: `rotate(${hornRotation(shown)}deg)` }}
        >
          <line x1="60" y1="60" x2="106" y2="60" class="uno-servo-arm" />
        </g>
        <circle cx="60" cy="60" r="6" class="uno-servo-hub" />
      </svg>
      <p class="uno-servo-text" data-testid="uno-servo-text">
        {servoText(t, deg, running)}
      </p>
    </div>
  );
}

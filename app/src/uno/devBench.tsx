/**
 * The dev-only Uno bench (S1): Run / Stop / Reset for the blink program and the on-board L LED
 * drawn on a generic board box. Loaded only through flag.ts. No picker, artwork, circuit, servo, pot
 * or Serial here (S2/S3).
 *
 * Keyboard and announcements: Run, Stop and Reset are buttons in that order; an unavailable one is
 * aria-disabled (it stays focusable, so focus is never lost when a press makes it unavailable) and
 * ignores activation. The status line shows the state; ONE visually hidden polite live region speaks
 * each state change once (never per LED edge). The LED state is text ("L: on"), not colour alone.
 * A run-stopping fault is NOT polite: it is an assertive role="alert" element that appears when the
 * run fails (the polite region stays silent for it, so nothing is spoken twice). Reset speaks only its
 * own message, not also the "Stopped" it causes.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useAppState, useT } from '../ui/context.js';
import { useAnnounce } from '../ui/useAnnounce.js';
import { isolateLtr } from '../i18n/i18n.js';
import { faultText } from './faults.js';
import { loadBlinkHex } from './devHex.js';
import { UnoLcd } from './lcd.js';
import { UnoSimulation, type UnoView } from './unoSimulation.js';
import { createUnoWorker } from './unoWorkerClient.js';

/** The board name inside the heading, isolated so the comma after it keeps its place in Hebrew. */
const BOARD_NAME = 'Uno (ATmega328P)';

/** The silkscreen name of the on-board LED (pin 13): a board marking, not a sentence. */
const LED_PIN_LABEL = 'L';

export function UnoDevBench({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { doc } = useAppState();
  const sim = useMemo(
    () => new UnoSimulation({ createWorker: createUnoWorker, loadHex: loadBlinkHex }),
    [],
  );
  const [view, setView] = useState<UnoView>(sim.view);
  const [message, announce] = useAnnounce();
  const last = useRef<string>('stopped:');
  useEffect(() => {
    const off = sim.subscribe(() => setView(sim.view));
    // A closing page or a closed bench releases the Worker (R10).
    const onHide = () => sim.dispose();
    addEventListener('pagehide', onHide);
    return () => {
      off();
      removeEventListener('pagehide', onHide);
      sim.dispose();
    };
  }, [sim]);

  const fault = view.fault;
  const failed = view.status === 'failed';
  const statusText = failed
    ? faultText(t, fault ?? '')
    : t(`uno.status.${view.status}` as 'uno.status.stopped');
  // One announcement per state (or fault) change; the LED never announces.
  useEffect(() => {
    const key = `${view.status}:${fault ?? ''}`;
    if (key === last.current) return;
    last.current = key;
    // A fault is spoken by its own role="alert" element, not twice.
    if (!failed) announce(statusText);
  }, [view.status, fault]);

  const active = view.status === 'starting' || view.status === 'running';
  const press = (disabled: boolean, fn: () => void) => () => {
    if (!disabled) fn();
  };
  return (
    <section class="uno-dev" aria-labelledby="uno-dev-h" data-testid="uno-dev">
      <h2 id="uno-dev-h" tabIndex={-1} data-testid="uno-dev-heading">
        {t('uno.dev.heading', { board: isolateLtr(BOARD_NAME) })}
      </h2>
      <p class="muted small">{t('uno.dev.note')}</p>
      <div class="sim-controls uno-controls" role="group" aria-label={t('uno.controls')}>
        <button
          type="button"
          class="button uno-btn"
          data-testid="uno-run"
          aria-disabled={active ? 'true' : undefined}
          onClick={press(active, () => void sim.run(doc ?? undefined))}
        >
          {t('sim.run')}
        </button>
        <button
          type="button"
          class="button uno-btn"
          data-testid="uno-stop"
          aria-disabled={active ? undefined : 'true'}
          onClick={press(!active, () => sim.stop())}
        >
          {t('sim.stop')}
        </button>
        <button
          type="button"
          class="button uno-btn"
          data-testid="uno-reset"
          onClick={() => {
            sim.reset();
            // The state change Reset causes is covered by the Reset message: no second announcement.
            last.current = 'stopped:';
            announce(t('uno.announce.reset'));
          }}
        >
          {t('uno.reset')}
        </button>
        <button type="button" class="button uno-btn" data-testid="uno-close" onClick={onClose}>
          {t('uno.dev.close')}
        </button>
      </div>
      {failed ? (
        <div
          class="uno-status uno-fault"
          role="alert"
          data-testid="uno-status"
          data-status="failed"
        >
          {statusText}
          {fault && (
            <>
              {' '}
              <bdi dir="ltr" class="mono">
                ({fault})
              </bdi>
            </>
          )}
        </div>
      ) : (
        <p class="uno-status" data-testid="uno-status" data-status={view.status}>
          {statusText}
        </p>
      )}
      <div class="visually-hidden" role="status" aria-live="polite" data-testid="uno-announce">
        {message}
      </div>
      {view.displays.map((d) => (
        <UnoLcd key={d.id} state={d} />
      ))}
      <div dir="ltr" class="uno-board">
        <svg viewBox="0 0 240 120" width="240" height="120" aria-hidden="true" focusable="false">
          <rect x="4" y="4" width="232" height="112" rx="8" class="uno-board-box" />
          <circle
            cx="60"
            cy="60"
            r="14"
            class={view.ledOn ? 'uno-led uno-led-on' : 'uno-led'}
            data-testid="uno-led"
            data-on={view.ledOn ? '1' : '0'}
          />
          <text x="60" y="96" text-anchor="middle" class="uno-board-text">
            {LED_PIN_LABEL}
          </text>
        </svg>
        <p class="uno-led-text" data-testid="uno-led-text">
          <bdi>{LED_PIN_LABEL}</bdi>: {t(view.ledOn ? 'uno.led.on' : 'uno.led.off')}
        </p>
      </div>
    </section>
  );
}

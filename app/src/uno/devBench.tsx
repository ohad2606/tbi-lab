/**
 * The dev-only Uno bench (S1): Run / Stop / Reset for the blink program and the on-board L LED
 * drawn on a generic board box. Loaded only through flag.ts. No picker, artwork, circuit, servo, pot
 * or servo here. S3 part 1 adds a program chooser (blink, Hello Serial) and the serial monitor.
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
import { useAppState, useStore, useT } from '../ui/context.js';
import { useAnnounce } from '../ui/useAnnounce.js';
import { ButtonSpeech } from './buttonSpeech.js';
import { isolateLtr } from '../i18n/i18n.js';
import { faultText } from './faults.js';
import {
  UNO_PROGRAMS,
  fixtureHexSource,
  isProgramId,
  usesAnalog,
  usesServo,
  type UnoProgramId,
} from './devHex.js';
import { hexSources, hexTextOrReject } from './hexSource.js';
import { hasUnoBoard } from './toUnoCircuit.js';
import { UnoSerialMonitor } from './serialMonitor.js';
import { UnoLcd } from './lcd.js';
import { buildPotCircuit } from './potCircuit.js';
import { UnoPotView } from './potSlider.js';
import { AngleThrottle, buildServoCircuit } from './servoModel.js';
import { UnoServoView, servoText } from './servoView.js';
import { UnoSimulation, type UnoView } from './unoSimulation.js';
import { UnoSimHost } from './unoSimHost.js';
import { createUnoWorker } from './unoWorkerClient.js';

/** The one live source of programs in this slice (S4); example and build answer "not available". */
const HEX_SOURCES = hexSources([fixtureHexSource]);

const NO_HELD: readonly string[] = [];

/** The board name inside the heading, isolated so the comma after it keeps its place in Hebrew. */
const BOARD_NAME = 'Uno (ATmega328P)';

/** The silkscreen name of the on-board LED (pin 13): a board marking, not a sentence. */
const LED_PIN_LABEL = 'L';

/** Below this many virtual seconds per wall second the "slower than real time" notice shows. */
const SLOW_BELOW = 0.9;

/** Choosing another program: a run in progress is stopped, and the message says so (DEC-65(4)). */
export function chooseProgram(
  sim: Pick<UnoSimulation, 'active' | 'stop' | 'clearSerial'>,
  t: (key: 'uno.program.changedStopped' | 'uno.program.changed', p: { name: string }) => string,
  name: string,
): string {
  const wasActive = sim.active;
  if (wasActive) sim.stop();
  sim.clearSerial();
  return t(wasActive ? 'uno.program.changedStopped' : 'uno.program.changed', { name });
}

export function UnoDevBench({ onClose }: { onClose: () => void }) {
  const t = useT();
  const appState = useAppState();
  const { doc } = appState;
  // The student's circuit on the canvas has a board: every program then runs on THAT circuit (the
  // lesson run), and the bench's own pot slider / servo circuit are only for a canvas with no Uno.
  const canvasRun = !!doc && hasUnoBoard(doc);
  const [program, setProgram] = useState<UnoProgramId>('blink');
  const programRef = useRef(program);
  programRef.current = program;
  // The bench potentiometer (analog programs): 25 tenths = 2.5 V, the middle of the track.
  const [pot, setPot] = useState(25);
  const sim = useMemo(
    () =>
      new UnoSimulation({
        createWorker: createUnoWorker,
        loadHex: () => hexTextOrReject(HEX_SOURCES, { kind: 'fixture', id: programRef.current }),
      }),
    [],
  );
  // The same run, seen by the canvas: the host translates the Worker's solves into the store's sim state.
  const store = useStore();
  const host = useMemo(() => new UnoSimHost(sim), [sim]);
  const [view, setView] = useState<UnoView>(sim.view);
  const [message, announce] = useAnnounce();
  const last = useRef<string>('stopped:');
  useEffect(() => {
    const off = sim.subscribe(() => setView(sim.view));
    store.attachUno(host);
    // A closing page or a closed bench releases the Worker (R10).
    const onHide = () => sim.dispose();
    addEventListener('pagehide', onHide);
    return () => {
      off();
      store.attachUno(null);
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

  // The board running slower than real time: said once when it starts, shown as text while it lasts.
  const slow = view.status === 'running' && view.speed !== null && view.speed < SLOW_BELOW;
  const wasSlow = useRef(false);
  useEffect(() => {
    if (slow && !wasSlow.current) announce(t('uno.speed.announce'));
    wasSlow.current = slow;
  }, [slow]);

  // A push button of the canvas circuit goes down or up: one polite sentence per change of the held
  // set (not per pad edge, and not for the LED it lights). A run that ends releases silently.
  const heldNow = appState.sim.status === 'running' ? appState.sim.pressed : NO_HELD;
  // Fast repeated presses are coalesced (ButtonSpeech): one press and its release are each still said.
  const speech = useRef(new ButtonSpeech());
  const speechTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (speechTimer.current !== null) clearTimeout(speechTimer.current);
    speechTimer.current = null;
    if (view.status !== 'running') {
      speech.current.reset();
      return;
    }
    const step = () => {
      if (sim.view.status !== 'running') return;
      const r = speech.current.offer(heldNow, performance.now());
      for (const b of r.say)
        announce(
          t(b.held ? 'uno.button.pressed' : 'uno.button.released', { ref: isolateLtr(b.id) }),
        );
      if (r.waitMs !== null) speechTimer.current = setTimeout(step, r.waitMs);
    };
    step();
    return () => {
      if (speechTimer.current !== null) clearTimeout(speechTimer.current);
      speechTimer.current = null;
    };
  }, [heldNow.join('\n'), view.status]);

  // The servo angle is spoken at most once a second and only when it changed (AngleThrottle); the
  // visible text follows every whole degree. A pending trailing announcement waits on a timer.
  const throttle = useRef(new AngleThrottle());
  const servoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const servoRunning = view.status === 'running' && usesServo(program);
  useEffect(() => {
    const clearTimer = () => {
      if (servoTimer.current !== null) clearTimeout(servoTimer.current);
      servoTimer.current = null;
    };
    clearTimer();
    const deg = view.servoDeg;
    if (!servoRunning || deg === null) {
      throttle.current.reset();
      return;
    }
    const step = () => {
      // The trailing timer can fire after the sim stopped but before this component re-rendered
      // (clearTimer runs on the commit). A late servo sentence would cancel the pending "Stopped"
      // (useAnnounce keeps one pending message): a stopped sim says nothing about the servo.
      if (sim.view.status !== 'running') return;
      const r = throttle.current.offer(deg, performance.now());
      if (r.say !== null) announce(servoText(t, r.say, true));
      if (r.waitMs !== null) servoTimer.current = setTimeout(step, r.waitMs);
    };
    step();
    return clearTimer;
  }, [servoRunning, view.servoDeg]);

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
      <fieldset class="uno-programs" data-testid="uno-programs">
        <legend>{t('uno.program.legend')}</legend>
        {UNO_PROGRAMS.map((id) => (
          <label key={id} class="uno-program">
            <input
              type="radio"
              name="uno-program"
              value={id}
              checked={program === id}
              data-testid={`uno-program-${id}`}
              onChange={(e) => {
                const v = (e.currentTarget as HTMLInputElement).value;
                if (!isProgramId(v) || v === program) return;
                last.current = 'stopped:'; // the change message covers the Stopped it causes
                announce(
                  chooseProgram(
                    sim,
                    (k, p) => t(k, p),
                    t(`uno.program.name.${v}` as 'uno.program.name.blink'),
                  ),
                );
                programRef.current = v;
                setProgram(v);
              }}
            />{' '}
            {t(`uno.program.${id}` as 'uno.program.blink')}
          </label>
        ))}
      </fieldset>
      {usesAnalog(program) && !canvasRun && (
        <UnoPotView
          t={t}
          tenths={pot}
          onChange={(v) => {
            setPot(v);
            sim.setPot(v);
          }}
        />
      )}
      {usesServo(program) && (
        <UnoServoView t={t} deg={view.servoDeg} running={view.status === 'running'} />
      )}
      <div class="sim-controls uno-controls" role="group" aria-label={t('uno.controls')}>
        <button
          type="button"
          class="button uno-btn"
          data-testid="uno-run"
          aria-disabled={active ? 'true' : undefined}
          onClick={press(
            active,
            () =>
              void (canvasRun
                ? host.run(doc)
                : usesAnalog(program)
                  ? sim.run(undefined, buildPotCircuit(pot))
                  : usesServo(program)
                    ? sim.run(undefined, buildServoCircuit())
                    : sim.run()),
          )}
        >
          {t('sim.run')}
        </button>
        <button
          type="button"
          class="button uno-btn"
          data-testid="uno-stop"
          aria-disabled={active ? undefined : 'true'}
          onClick={press(!active, () => host.stop())}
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
      <p class="uno-status" data-testid="uno-status" data-status={view.status}>
        {failed ? t('uno.status.failed') : statusText}
      </p>
      {/* ONE persistent alert container: it is never re-mounted, so each fault is spoken once. */}
      <div role="alert" class={failed ? 'uno-status uno-fault' : undefined} data-testid="uno-fault">
        {failed && (
          <>
            {statusText}
            {fault && (
              <>
                {' '}
                <bdi dir="ltr" class="mono">
                  ({fault})
                </bdi>
              </>
            )}
          </>
        )}
      </div>
      <div class="visually-hidden" role="status" aria-live="polite" data-testid="uno-announce">
        {message}
      </div>
      {slow && (
        <p class="uno-status uno-speed" data-testid="uno-speed">
          {t('uno.speed.slow', { speed: isolateLtr(`${Math.round((view.speed ?? 0) * 100)} %`) })}
        </p>
      )}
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
      <UnoSerialMonitor
        serial={view.serial}
        baud={view.baud}
        inputDropped={view.inputDropped}
        running={view.status === 'running'}
        onSend={(text) => sim.sendSerial(text)}
        onClear={() => sim.clearSerial()}
      />
    </section>
  );
}

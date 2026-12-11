/**
 * The Uno serial monitor (PLAN-UNO Phase 7 S3, dev bench): what the sketch prints on USART0, the
 * baud text, a line to send to the sketch's `Serial.read()`, and Clear. The ESP32 `McuTerminal` is
 * tied to the ESP32 session store, so this is a thin view over the same look (`mcu-terminal-output`).
 *
 * Accessibility (DEC-65): the log is a focusable, named `role="log"` with `aria-live="off"`: a
 * screen-reader user reads it by moving into it. Reading new text aloud is OFF by default and is
 * a toggle button (`aria-pressed`); when on, its own polite region (apart from the Sent/Cleared one) speaks the newest lines at
 * most once a second (never one announcement per line). Sending speaks "Sent: ..." once; a refused
 * send (not running) is said in text and in the same region. Serial text is technical: LTR, and
 * isolated (`<bdi>`) inside the Hebrew sentences. Focus never moves by itself: Send and Clear
 * leave focus where it is (Send keeps it in the field to type the next line).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { VNode } from 'preact';
import type { MessageKey } from '../i18n/messages.en.js';
import { isolateLtr } from '../i18n/i18n.js';
import { useT } from '../ui/context.js';
import { useAnnounce } from '../ui/useAnnounce.js';
import { AnnounceThrottle, droppedSentences, type InputDropped } from './serialDropped.js';
import { newLinesToSpeak, type SerialSnapshot } from './serialBuffer.js';

type T = (key: MessageKey, params?: Record<string, string | number>) => string;

/** The most the live region speaks per window, and the window (ms). */
export const SPEAK_INTERVAL_MS = 1000;
export const SPEAK_MAX_LINES = 3;

/** The sentence for the live region from `newLinesToSpeak`'s result (pure; tested). */
export function spokenText(t: T, r: { text: readonly string[]; skipped: number }): string | null {
  if (r.text.length === 0) return null;
  const text = isolateLtr(r.text.join(' / '));
  return r.skipped > 0
    ? t('uno.serial.spokenMore', { count: r.skipped, text })
    : t('uno.serial.spoken', { text });
}

export interface SerialViewProps {
  t: T;
  serial: SerialSnapshot;
  baud: string | null;
  running: boolean;
  inputDropped: InputDropped;
  speak: boolean;
  input: string;
  logRef?: { current: HTMLPreElement | null };
  onToggleSpeak: () => void;
  onInput: (value: string) => void;
  onSend: () => void;
  onClear: () => void;
  onScroll?: (e: Event) => void;
}

/** The markup; no hooks, so tests can walk the returned tree. */
export function UnoSerialMonitorView(p: SerialViewProps): VNode {
  const { t, serial } = p;
  const first = serial.completed - serial.lines.length;
  const notDelivered = droppedSentences(t, p.inputDropped);
  const empty = serial.lines.length === 0 && serial.partial === '' && serial.dropped === 0;
  return (
    <section class="uno-serial" aria-labelledby="uno-serial-h" data-testid="uno-serial">
      <h3 id="uno-serial-h">{t('uno.serial.heading')}</h3>
      <p class="muted small" data-testid="uno-serial-baud">
        {p.baud ? t('uno.serial.baud', { baud: isolateLtr(p.baud) }) : t('uno.serial.baudNone')}
      </p>
      <div class="uno-serial-speak">
        <button
          type="button"
          class="button uno-btn"
          data-testid="uno-serial-speak"
          aria-pressed={p.speak ? 'true' : 'false'}
          aria-describedby="uno-serial-speak-hint"
          onClick={p.onToggleSpeak}
        >
          {t('uno.serial.speak')}
        </button>
        <span id="uno-serial-speak-hint" class="muted small">
          {t('uno.serial.speakHint')}
        </span>
      </div>
      {serial.dropped > 0 && (
        <p class="muted small" data-testid="uno-serial-dropped">
          {t('uno.serial.dropped', { count: isolateLtr(String(serial.dropped)) })}
        </p>
      )}
      <pre
        ref={p.logRef}
        class="mcu-terminal-output uno-serial-log"
        dir="ltr"
        role="log"
        aria-live="off"
        tabIndex={0}
        aria-label={t('uno.serial.log')}
        data-testid="uno-serial-log"
        onScroll={p.onScroll}
      >
        {empty ? (
          <span class="mcu-terminal-empty">{t('uno.serial.empty')}</span>
        ) : (
          <>
            {serial.lines.map((line, i) => (
              <div key={first + i} data-testid="uno-serial-line">
                {line === '' ? '​' : line}
              </div>
            ))}
            {serial.partial !== '' && <div data-testid="uno-serial-partial">{serial.partial}</div>}
          </>
        )}
      </pre>
      <form
        class="uno-serial-send"
        onSubmit={(e) => {
          e.preventDefault();
          p.onSend();
        }}
      >
        <label for="uno-serial-input">{t('uno.serial.input')}</label>
        <input
          id="uno-serial-input"
          type="text"
          dir="ltr"
          autocomplete="off"
          spellcheck={false}
          maxLength={80}
          value={p.input}
          aria-describedby={
            notDelivered.length > 0
              ? 'uno-serial-send-hint uno-serial-notdelivered'
              : 'uno-serial-send-hint'
          }
          data-testid="uno-serial-input"
          onInput={(e) => p.onInput((e.currentTarget as HTMLInputElement).value)}
        />
        <button type="submit" class="button uno-btn" data-testid="uno-serial-send">
          {t('uno.serial.send')}
        </button>
        <button
          type="button"
          class="button uno-btn"
          data-testid="uno-serial-clear"
          onClick={p.onClear}
        >
          {t('uno.serial.clear')}
        </button>
      </form>
      <p id="uno-serial-send-hint" class="muted small">
        {t('uno.serial.sendHint')}
      </p>
      {notDelivered.length > 0 && (
        <div id="uno-serial-notdelivered" class="small" data-testid="uno-serial-notdelivered">
          {notDelivered.map((s) => (
            <p key={s}>{s}</p>
          ))}
        </div>
      )}
    </section>
  );
}

export function UnoSerialMonitor({
  serial,
  baud,
  running,
  inputDropped,
  onSend,
  onClear,
}: {
  serial: SerialSnapshot;
  baud: string | null;
  running: boolean;
  inputDropped: InputDropped;
  onSend: (text: string) => boolean;
  onClear: () => void;
}) {
  const t = useT() as T;
  const [message, announce] = useAnnounce();
  // Read-aloud has its own polite region so an echo can never overwrite "Sent: ..." unread.
  const [speech, announceSpeech] = useAnnounce();
  // The "not delivered" notice has its own region too: announce() cancels a pending frame, so a shared
  // region would let one message overwrite the other.
  const [dropMsg, announceDrop] = useAnnounce();
  const [speak, setSpeak] = useState(false);
  const [input, setInput] = useState('');
  const log = useRef<HTMLPreElement>(null);
  const atEnd = useRef(true);
  const snap = useRef(serial);
  snap.current = serial;
  const tRef = useRef(t);
  tRef.current = t;
  const spoken = useRef(serial.completed);

  // Follow new output unless the reader scrolled back.
  useLayoutEffect(() => {
    const el = log.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [serial]);

  // Reading aloud: only new lines after it was switched on, newest few, at most once a second.
  useEffect(() => {
    if (!speak) return;
    spoken.current = snap.current.completed;
    const id = setInterval(() => {
      const s = snap.current;
      if (s.completed < spoken.current) spoken.current = 0; // the monitor was cleared or a new run began
      const r = newLinesToSpeak(s, spoken.current, SPEAK_MAX_LINES);
      spoken.current = r.next;
      const text = spokenText(tRef.current, r);
      if (text) announceSpeech(text);
    }, SPEAK_INTERVAL_MS);
    return () => clearInterval(id);
  }, [speak]);

  // Not delivered (board not running / buffer full): the sentence is always visible; it is spoken once
  // per change, at most once a second with the latest totals, in its own polite region.
  const dropSay = useRef<AnnounceThrottle | null>(null);
  dropSay.current ??= new AnnounceThrottle((text) => announceDrop(text));
  useEffect(() => {
    const say = dropSay.current;
    const sentences = droppedSentences(tRef.current, inputDropped);
    if (sentences.length === 0) say?.reset();
    else say?.push(sentences.join(' '));
  }, [inputDropped.stopped, inputDropped.overflow]);
  useEffect(() => () => dropSay.current?.cancel(), []);

  const send = () => {
    const text = input;
    if (!running) {
      announce(t('uno.serial.notRunning'));
      return;
    }
    if (text === '') {
      announce(t('uno.serial.nothingToSend'));
      return;
    }
    if (onSend(text)) {
      announce(t('uno.serial.sent', { text: isolateLtr(text) }));
      setInput(''); // focus stays in the field
    }
  };
  return (
    <>
      <UnoSerialMonitorView
        t={t}
        serial={serial}
        baud={baud}
        running={running}
        inputDropped={inputDropped}
        speak={speak}
        input={input}
        logRef={log}
        onToggleSpeak={() => setSpeak(!speak)}
        onInput={setInput}
        onSend={send}
        onClear={() => {
          atEnd.current = true;
          onClear();
          announce(t('uno.serial.cleared'));
        }}
        onScroll={(e) => {
          const el = e.currentTarget as HTMLElement;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
        }}
      />
      <div
        class="visually-hidden"
        role="status"
        aria-live="polite"
        data-testid="uno-serial-announce"
      >
        {message}
      </div>
      <div class="visually-hidden" role="status" aria-live="polite" data-testid="uno-serial-speech">
        {speech}
      </div>
      <div
        class="visually-hidden"
        role="status"
        aria-live="polite"
        data-testid="uno-serial-drop-announce"
      >
        {dropMsg}
      </div>
    </>
  );
}

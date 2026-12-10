/**
 * Phase 8 S2: what the free version (no sign-in, accessMode.ts) cannot do, and how it says so.
 *
 * The rules are pure functions (tests/anon.test.ts). The blocked controls (Run of an ESP32 project,
 * Build of edited code) stay focusable and aria-disabled; activating one makes ONE polite
 * announcement of the reason through `announceAnon` (the AnonStatus live region). The reason is
 * plain text, no sign-in link (PHASE8 Q4: sign-in work is stopped).
 */
import type { ProjectDocument } from '@tbi-lab/domain';
import type { MessageKey } from './i18n/messages.en.js';
import { isolateLtr } from './i18n/i18n.js';
import { requiresMcuRuntime } from './runtime/snapshot.js';

/** Technical names stay LTR inside a Hebrew sentence (isolates, like every translated sentence). */
export const anonParams = (): { esp32: string; uno: string } => ({
  esp32: isolateLtr('ESP32'),
  uno: isolateLtr('Arduino Uno'),
});

/** The literal test, so the bundler folds it like every other use site (accessMode.ts). */
export function isAnonymousBuild(): boolean {
  return import.meta.env.VITE_ACCESS_MODE === 'anonymous';
}

export type AnonReasonKey = 'anon.esp32Blocked' | 'anon.buildBlocked' | 'anon.unoEdited';

export function isAnonReason(key: string): key is AnonReasonKey {
  return key === 'anon.esp32Blocked' || key === 'anon.buildBlocked' || key === 'anon.unoEdited';
}

/** The reasons that apply to the open project, in the order the note lists them (anonymous only). */
export function anonReasons(doc: ProjectDocument | null | undefined): AnonReasonKey[] {
  if (!doc) return [];
  const out: AnonReasonKey[] = [];
  if (requiresMcuRuntime(doc)) out.push('anon.esp32Blocked');
  if (Object.keys(doc.programs).some((id) => doc.components.some((c) => c.id === id)))
    out.push('anon.buildBlocked');
  return out;
}

/** Why Run is refused in the free version, or null. Only an ESP32 project needs our server to run. */
export function anonRunBlocker(doc: ProjectDocument | null | undefined): AnonReasonKey | null {
  return doc && requiresMcuRuntime(doc) ? 'anon.esp32Blocked' : null;
}

/**
 * The Uno rule (PHASE8 §2, Q5): the precompiled example hex is the only thing the free version can
 * run, so an Uno project whose source differs from the shipped example's is refused (edits stay
 * possible; "Restore example code" brings the shipped source back). Run never silently runs older
 * code than what is on screen. Line endings do not count as an edit. `shipped` is null when the
 * project is not a shipped example: nothing is precompiled for it, so it is also refused.
 *
 * Not wired to a control yet: the Uno board, its example catalogue and the run adapter (PLAN-UNO
 * Phases 4 and 7) are not in the app. The state and the texts are ready for that wiring.
 */
export function unoEditedBlocker(current: string, shipped: string | null): AnonReasonKey | null {
  const norm = (s: string) => s.replace(/\r\n?/g, '\n');
  return shipped !== null && norm(current) === norm(shipped) ? null : 'anon.unoEdited';
}

// ---- One polite announcement per activation of a blocked control.
type Listener = (key: MessageKey) => void;
const listeners = new Set<Listener>();

/** A blocked control was activated: announce its reason once (every listener is an AnonStatus). */
export function announceAnon(key: AnonReasonKey): void {
  for (const l of listeners) l(key);
}

/** AnonStatus subscribes; returns the unsubscribe function. */
export function onAnonAnnounce(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const ANON_ID_PREFIX = 'anon-reason-';

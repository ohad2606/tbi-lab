/**
 * PLAN-UNO Phase 7 S3 part 3: servo_sweep in the dev bench. The chooser entry, the angle text (EN and
 * HE), the announcement throttle, the reduced-motion and forced-colours CSS, and the whole wiring through
 * the in-process Uno Worker logic (servo_sweep hex, fake clock): the bench circuit's servo reports the
 * angles the sketch commands, and Stop clears the view.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { VNode } from 'preact';
import { UnoWorkerSession, type RunLoopClock, type UnoWorkerMessage } from '@tbi-lab/mcu';
import { en } from '../i18n/messages.en.js';
import { he } from '../i18n/messages.he.js';
import { UNO_PROGRAMS, isProgramId, usesAnalog, usesServo } from './devHex.js';
import {
  AngleThrottle,
  SERVO_ANNOUNCE_MS,
  buildServoCircuit,
  hornRotation,
  wholeDegrees,
} from './servoModel.js';
import { UnoServoView, servoText } from './servoView.js';
import { UnoSimulation, type UnoWorkerLike } from './unoSimulation.js';

type Lang = Record<keyof typeof en, string>;
const tOf = (lang: Lang) => (k: keyof typeof en, p?: Record<string, string | number>) =>
  lang[k].replace(/\{(\w+)\}/g, (_, n) => String(p?.[n] ?? ''));
const strip = (s: string) => s.replace(/[⁦-⁩‎‏]/g, '');

describe('chooser', () => {
  it('lists servo_sweep with HE and EN texts; only it uses the servo', () => {
    expect(UNO_PROGRAMS).toContain('servo_sweep');
    expect(isProgramId('servo_sweep')).toBe(true);
    expect(usesServo('servo_sweep')).toBe(true);
    for (const id of UNO_PROGRAMS) if (id !== 'servo_sweep') expect(usesServo(id)).toBe(false);
    expect(usesAnalog('servo_sweep')).toBe(false);
    for (const lang of [en, he] as Lang[]) {
      expect(lang['uno.program.servo_sweep']).toBeTruthy();
      expect(lang['uno.program.name.servo_sweep']).toBeTruthy();
    }
  });
});

describe('angle text', () => {
  it('says "Servo: N degrees" in English and Hebrew, number isolated', () => {
    expect(strip(servoText(tOf(en), 90, true))).toBe('Servo: 90 degrees');
    expect(strip(servoText(tOf(he), 90, true))).toBe('סרוו: 90 מעלות');
    expect(servoText(tOf(he), 90, true)).toMatch(/⁦?90⁩?/);
    expect(servoText(tOf(en), 0, true)).toContain('0'); // 0 is a real angle, not "no angle"
  });
  it('says "not running" when stopped and "waiting" before the first report', () => {
    expect(servoText(tOf(en), null, false)).toBe('Servo: not running');
    expect(servoText(tOf(he), null, false)).toBe('סרוו: לא פועל');
    expect(servoText(tOf(en), null, true)).toBe('Servo: waiting for the first signal');
  });
  it('maps degrees to a rotation: 0 left, 90 up, 180 right; clamps', () => {
    expect([0, 90, 180].map(hornRotation)).toEqual([-180, -90, 0]);
    expect(wholeDegrees(90.6)).toBe(91);
    expect(wholeDegrees(-5)).toBe(0);
    expect(wholeDegrees(400)).toBe(180);
    expect(wholeDegrees(NaN)).toBe(0);
  });
  it('the view is a decorative drawing plus visible text, and never a live region', () => {
    const v = UnoServoView({ t: tOf(en), deg: 45, running: true }) as VNode<
      Record<string, unknown>
    >;
    const json = JSON.stringify(v, (k, x) => (k === '__' || k.startsWith('_') ? undefined : x));
    expect(json).toContain('"aria-hidden":"true"');
    expect(json).toContain('rotate(-135deg)');
    expect(json).not.toContain('aria-live');
    expect(json).not.toContain('"role"');
  });
});

describe('announcement throttle', () => {
  it('the first angle starts the clock without speaking; speaks after one second', () => {
    const th = new AngleThrottle();
    expect(th.offer(0, 1000)).toEqual({ say: null, waitMs: SERVO_ANNOUNCE_MS });
    expect(th.offer(90, 1400)).toEqual({ say: null, waitMs: 600 });
    expect(th.offer(90, 2000)).toEqual({ say: 90, waitMs: null });
  });
  it('speaks at most once per second and not when unchanged', () => {
    const th = new AngleThrottle();
    const said: number[] = [];
    let angle = 0;
    // The angle changes every 100 ms for 10 s; offers happen on each change.
    for (let t = 0; t <= 10_000; t += 100) {
      angle = (angle + 7) % 181;
      const r = th.offer(angle, t);
      if (r.say !== null) said.push(r.say);
    }
    expect(said.length).toBeLessThanOrEqual(10);
    expect(said.length).toBeGreaterThanOrEqual(8);
    const still = new AngleThrottle();
    still.offer(5, 0);
    expect(still.offer(5, 1000).say).toBe(5);
    for (let t = 1100; t < 6000; t += 100) expect(still.offer(5, t).say).toBeNull();
    expect(still.offer(6, 6000).say).toBe(6);
    expect(still.offer(6, 6500).say).toBeNull(); // within the second
    expect(still.offer(5, 7000).say).toBe(5); // changed back: speaks
  });
  it('reset starts a new run silently', () => {
    const th = new AngleThrottle();
    th.offer(1, 0);
    expect(th.offer(1, 1000).say).toBe(1);
    th.reset();
    expect(th.offer(1, 1100).say).toBeNull();
  });
});

describe('styles', () => {
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  it('reduced motion turns the horn transition off', () => {
    const m =
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.uno-servo-arm-group \{\s*transition: none;/;
    expect(css).toMatch(m);
  });
  it('forced colours give the arm, arc and hub system colours', () => {
    const at = css.indexOf('.uno-servo-arc {\n    stroke: CanvasText;');
    expect(at).toBeGreaterThan(
      css.indexOf('@media (forced-colors: active) {\n  /* Author colours and the --accent'),
    );
    expect(css).toContain('stroke: Highlight;');
  });
});

describe('servo_sweep on the bench circuit', () => {
  const hex = readFileSync(
    new URL('../../../packages/mcu/tests/fixtures/servo_sweep/servo_sweep.hex', import.meta.url),
    'utf8',
  );
  class Clock implements RunLoopClock {
    t = 0;
    private q: { at: number; fn: () => void }[] = [];
    now() {
      const t = this.t;
      this.t += 0.05;
      return t;
    }
    defer(fn: () => void, ms: number) {
      this.q.push({ at: this.t + ms, fn });
    }
    runUntil(ms: number) {
      while (this.q.length > 0 && this.t < ms) {
        this.q.sort((a, b) => a.at - b.at);
        const n = this.q.shift()!;
        this.t = Math.max(this.t, n.at);
        n.fn();
      }
    }
  }
  function rig() {
    const clock = new Clock();
    const faults: string[] = [];
    const worker: UnoWorkerLike = {
      onmessage: null,
      onerror: null,
      terminate() {},
      postMessage(m) {
        session.handle(m);
      },
    };
    const session = new UnoWorkerSession((m: UnoWorkerMessage) => {
      if (m.type === 'fault') faults.push(m.code);
      worker.onmessage?.({ data: m });
    }, clock);
    const sim = new UnoSimulation({ createWorker: () => worker, loadHex: async () => hex });
    const seen: (number | null)[] = [];
    sim.subscribe(() => {
      if (seen.at(-1) !== sim.view.servoDeg) seen.push(sim.view.servoDeg);
    });
    return { clock, sim, faults, seen };
  }
  it('the horn reaches 0, 90 and 180 degrees, then about 93 (1500 us), with no fault', async () => {
    const { clock, sim, faults, seen } = rig();
    await sim.run(undefined, buildServoCircuit());
    clock.runUntil(2000);
    expect(faults).toEqual([]);
    const degs = seen.filter((d): d is number => d !== null);
    expect(degs.length).toBeGreaterThanOrEqual(3);
    expect(Math.min(...degs)).toBeLessThanOrEqual(5);
    expect(degs.some((d) => Math.abs(d - 90) <= 3)).toBe(true);
    expect(Math.max(...degs)).toBeGreaterThanOrEqual(175);
    // 1500 us on the 544-2400 us library range: (1500 - 544) / 1856 * 180 = 92.7 degrees
    expect(Math.abs(sim.view.servoDeg! - 92.7)).toBeLessThanOrEqual(3);
  });
  it('Stop and Reset clear the angle', async () => {
    const { clock, sim } = rig();
    await sim.run(undefined, buildServoCircuit());
    clock.runUntil(2000);
    expect(sim.view.servoDeg).not.toBeNull();
    sim.reset();
    expect(sim.view.servoDeg).toBeNull();
    clock.runUntil(clock.t + 2000);
    sim.stop();
    expect(sim.view.servoDeg).toBeNull();
    expect(sim.view.status).toBe('stopped');
  });
});

/**
 * PLAN-UNO Phase 6 S3 (servo half): SG90 servos of the student's circuit on the in-browser Uno.
 * The engine's `Servo` model (peripherals/servo.ts) measures pulse widths from time-stamped edges;
 * this bridge gives it those edges from the SOLVED circuit, at the exact virtual time of the pad
 * event that caused each solve (one CPU cycle = 62.5 ns), so nothing here is estimated:
 *
 *   - supply: the potential of VCC above the servo's own GND (`servoPowered`, 4.8-6.0 V). Outside
 *     that range the servo neither reads its signal nor moves (as in the ESP32 `ServoBank`);
 *   - signal: the potential of the signal wire above the servo's GND, classified with the part's
 *     thresholds (`servoSignalLevel`: 2.0 V / 0.8 V). Between them the level is undefined: the
 *     pulse in progress is discarded and the next valid pulse starts timing afresh.
 *
 * Edges, not `onPwm`: a 20 ms servo frame made by the Servo library's Timer1 ISR jitters by up to
 * +7.75 us (Timer0 ISR), and the host's waveform report (8-cycle allowance) is withdrawn and
 * re-reported every 1-7 frames. The bridge does not use it, so that churn never reaches the part;
 * the jitter itself is what the real servo sees too, and the model's 10 us deadband absorbs it.
 *
 * Pulse range: the Uno uses `SG90_SERVO_LIBRARY` (544-2400 us -> 0-180 deg, DEC-61(1)); the ESP32
 * runtime keeps the 1.0-2.0 ms `SG90` (see engine peripherals/servo.ts for why).
 */
import {
  SG90_SERVO_LIBRARY,
  Servo,
  servoPowered,
  servoSignalLevel,
  type ComponentResult,
} from '@tbi-lab/engine';
import type { SimulationSnapshot } from '@tbi-lab/domain';

/** What the signal wire carries, as in the ESP32 servo state. */
export type ServoSignal = 'none' | 'pulses' | 'static' | 'undefined';

export interface UnoServoState {
  readonly id: string;
  /** Supplied within the model's 4.8-6.0 V. */
  readonly powered: boolean;
  /** Horn position and the position it is slewing to, degrees (0-180). */
  readonly angleDeg: number;
  readonly commandedDeg: number;
  /** Width of the last accepted pulse, us; `null` before the first. */
  readonly pulseUs: number | null;
  /**
   * 'none': a LOW wire that never changed; 'pulses': the level changed within the last 50 ms (the
   * model's longest frame); 'static': a defined level that has not changed for longer;
   * 'undefined': between the thresholds (or the servo's GND is not defined).
   */
  readonly signal: ServoSignal;
}

/** The servo model restarts timing after a frame longer than this (peripherals/servo.ts). */
const FRAME_LIMIT_NS = 50_000_000n;

interface Tracked {
  readonly id: string;
  readonly model: Servo;
  powered: boolean;
  level: 0 | 1 | null;
  /** The model's own time (ns); it never goes backwards. */
  atNs: bigint;
  /** The last change of the wire's level, or null if it never changed. */
  changedNs: bigint | null;
}

/** Virtual time (ns, a multiple of 62.5) to the model's integer nanoseconds, never earlier. */
const toNs = (timeNs: number): bigint => BigInt(Math.ceil(timeNs));

export class UnoServoBridge {
  private readonly servos: Tracked[] = [];

  constructor(snapshot: SimulationSnapshot) {
    for (const c of snapshot.components)
      if (c.type === 'component.servo_sg90')
        this.servos.push({
          id: c.id,
          model: new Servo(SG90_SERVO_LIBRARY),
          powered: false,
          level: 0,
          atNs: 0n,
          changedNs: null,
        });
  }

  get empty(): boolean {
    return this.servos.length === 0;
  }

  /** Move every servo to `timeNs` (it slews between solves). Throws if time runs backwards. */
  advance(timeNs: number): void {
    const t = toNs(timeNs);
    for (const s of this.servos) this.move(s, t);
  }

  /** After a solve at `timeNs`: read each servo's supply and signal level from the operating point. */
  observe(timeNs: number, components: Readonly<Record<string, ComponentResult>>): void {
    const t = toNs(timeNs);
    for (const s of this.servos) {
      this.move(s, t);
      const terminals = components[s.id]?.terminals;
      const gnd = terminals?.gnd ?? null;
      const above = (v: number | null | undefined) => (v != null && gnd !== null ? v - gnd : null);
      const powered = servoPowered(above(terminals?.vcc));
      const level = servoSignalLevel(above(terminals?.signal));
      if (level !== s.level) s.changedNs = t;
      if (!powered) {
        // Unpowered: the signal is not read, so no pulse can be timed across this stretch.
        if (s.powered) s.model.discardPulse();
      } else if (level === null) {
        s.model.discardPulse();
      } else {
        // After an unpowered or undefined stretch the edge's true time is unknown: not timed.
        const restart = !s.powered || s.level === null;
        s.model.edge(t, level);
        if (restart) s.model.discardPulse();
      }
      s.powered = powered;
      s.level = level;
    }
  }

  /** Every servo's state at `timeNs` (moved there first). */
  states(timeNs: number): UnoServoState[] {
    const t = toNs(timeNs);
    return this.servos.map((s) => {
      this.move(s, t);
      return {
        id: s.id,
        powered: s.powered,
        angleDeg: s.model.angleDeg,
        commandedDeg: s.model.commandedDeg,
        pulseUs: s.model.acceptedPulseUs,
        signal:
          s.level === null
            ? 'undefined'
            : s.changedNs === null
              ? s.level === 0
                ? 'none'
                : 'static'
              : t - s.changedNs <= FRAME_LIMIT_NS
                ? 'pulses'
                : 'static',
      };
    });
  }

  /**
   * The engine reports a servo at rest (its position is not an electrical quantity): replace that
   * state with the pulse-driven one at `timeNs`, as the ESP32 Session Host does.
   */
  merge(
    timeNs: number,
    components: Readonly<Record<string, ComponentResult>>,
  ): Readonly<Record<string, ComponentResult>> {
    if (this.empty) return components;
    const merged = { ...components };
    for (const st of this.states(timeNs)) {
      const base = merged[st.id];
      if (!base) continue;
      const { pulseUs, id: _id, ...rest } = st;
      merged[st.id] = {
        ...base,
        state: { ...base.state, ...rest, ...(pulseUs !== null ? { pulseUs } : {}) },
      };
    }
    return merged;
  }

  private move(s: Tracked, t: bigint): void {
    if (t < s.atNs) throw new Error('servo time must not go backwards');
    if (t === s.atNs) return;
    if (s.powered) s.model.advanceTo(t);
    else s.model.holdUntil(t);
    s.atNs = t;
  }
}

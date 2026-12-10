/**
 * PLAN-UNO stream B (prerequisite of Phase 6 S3 and Phase 7): the student's circuit, solved by the
 * product engine's `EngineSession` for the Arduino Uno, as the bench of the in-browser Uno.
 *
 * It replaces the fixed Phase-4 bench (`unoBench.ts`, kept for its own tests) with ONE code path:
 *   MCU -> circuit: every pad drive the AVR core reports becomes the session's pin mode
 *                   (`input-pullup` is the Uno pad model's 35 kohm pull-up, not a resistor added here);
 *   circuit -> MCU: the solved pad voltage, classified with the Uno's guaranteed thresholds
 *                   (V_IL 1.5 V, V_IH 3.0 V), is the level the input buffer sees ('undefined' between
 *                   them or on a floating net); on A0-A5 the solved node voltage and the small-signal
 *                   source resistance are what `analogRead` converts.
 * The pad electrical model, the ratings and the solve are the engine's (packages/engine padModel.ts,
 * ratings.ts, session.ts); nothing electrical is computed in this file.
 *
 * The circuit arrives the way the Session Host receives it for the ESP32: the board-less snapshot
 * plus the pad attachments (the Uno is not a catalog component yet, PLAN-UNO Phase 7). What this
 * bench cannot solve correctly it refuses with a stable code (`SessionBenchError`), never a guess:
 *   - time-dependent parts (capacitors): the Uno Worker has no time stepping yet;
 *   - an absolute maximum rating exceeded: the pad model is not valid there (the chip is damaged).
 */
import {
  EngineSession,
  classifyPadInput,
  padModelForBoard,
  ratingWarnings,
  type ComponentResult,
  type EngineError,
  type LiveControl,
  type McuOptions,
  type McuPinAttachment,
  type RatingWarning,
  type SolveSuccess,
} from '@tbi-lab/engine';
import { boardDef, boardPin, type BoardId, type SimulationSnapshot } from '@tbi-lab/domain';
import type { I2cAddressEvent, InputLevel, McuI2cTarget, PadDrive, PadId } from '../mcuHost.js';
import { UnoI2cLcdBridge, type UnoI2cDisplayState } from './i2cLcdBridge.js';
import { UnoServoBridge, type UnoServoState } from './servoBridge.js';
import { UnoPiezoBridge, type UnoPiezoState } from './piezoBridge.js';
import {
  UnoDistanceSensorBridge,
  type PadReading,
  type SessionScheduledInput,
  type UnoDistanceSensorState,
} from './distanceSensorBridge.js';

export const UNO_BOARD_ID: BoardId = 'board.arduino_uno_r3';

/** The student's circuit for an Uno run (structured-cloneable: it crosses `postMessage`). */
export interface UnoCircuit {
  /** Must be the Uno; any other board is refused (`circuit_board_unsupported`). */
  readonly board: string;
  /** The board-less simulation snapshot (domain `createSnapshot`, the Uno's own pins removed). */
  readonly snapshot: SimulationSnapshot;
  /** Each wired Uno pin: its Arduino pin number (A0 = 14) and a component terminal on its net. */
  readonly pins: readonly McuPinAttachment[];
}

export type SessionBenchErrorCode =
  /** The message is not a circuit this version understands (shape, duplicate or unknown pin). */
  | 'circuit_invalid'
  /** A board other than the Arduino Uno R3. */
  | 'circuit_board_unsupported'
  /** A part whose state depends on time (capacitor): no time stepping in the Uno Worker yet. */
  | 'circuit_time_dependent'
  /** The engine refused the circuit or an input to it; `engine` carries its stable error. */
  | 'circuit_refused'
  /** A pad's current is above the 40 mA absolute maximum (also the fixed bench's code). */
  | 'pad_current_over_abs_max'
  /** Another absolute maximum (pad voltage range, VCC/GND pin current): the model is not valid. */
  | 'board_abs_max_exceeded';

export class SessionBenchError extends Error {
  constructor(
    readonly code: SessionBenchErrorCode,
    readonly engine?: EngineError,
  ) {
    super(engine ? `${code}: ${engine.code}` : code);
    this.name = 'SessionBenchError';
  }
}

/** One attached pad after a solve. */
export interface SessionPad {
  readonly pad: PadId;
  readonly drive: PadDrive;
  /** Pad potential relative to GND, volts, and the current out of the pad into the circuit, A. */
  readonly volts: number;
  readonly currentA: number;
  /** What the pad's input buffer sees; 'undefined' = floating or between V_IL and V_IH. */
  readonly level: InputLevel;
}

/** What `analogRead` on an attached analog pad converts. `null` = no defined voltage (floating). */
export interface SessionAnalog {
  readonly pad: PadId;
  readonly reading: { readonly volts: number; readonly sourceOhm: number } | null;
}

export interface SessionSolution {
  readonly pads: readonly SessionPad[];
  readonly analog: readonly SessionAnalog[];
  /**
   * The engine's per-component results (LED current, potentiometer wiper voltage, ...). A servo's
   * `state` is its pulse-driven motion at the solve's time (`servoBridge.ts`), not the engine's
   * at-rest placeholder; a passive piezo's `state` is its measured drive (`piezoBridge.ts`), not
   * the engine's DC "silent".
   */
  readonly components: Readonly<Record<string, ComponentResult>>;
  /** Operating-condition rating rows (absolute ones end the run instead, see the file header). */
  readonly warnings: readonly RatingWarning[];
  /**
   * Later input levels the circuit will give without a pad event (an HC-SR04 echo,
   * `distanceSensorBridge.ts`), for `scheduleInput`; for one time, the last entry wins.
   */
  readonly scheduled: readonly SessionScheduledInput[];
}

const PIN_CURRENT_CODES: ReadonlySet<string> = new Set([
  'gpio_source_current',
  'gpio_sink_current',
  'gpio_short_ground',
  'gpio_short_supply',
  'gpio_contention',
]);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Shape check of a circuit that came through `postMessage`. Content is the engine's to judge. */
function checkedCircuit(input: unknown): UnoCircuit {
  if (!isObject(input) || !isObject(input.snapshot) || !Array.isArray(input.pins))
    throw new SessionBenchError('circuit_invalid');
  if (input.board !== UNO_BOARD_ID) throw new SessionBenchError('circuit_board_unsupported');
  const s = input.snapshot;
  if (
    s.format !== 'tbi-lab.snapshot' ||
    !Array.isArray(s.components) ||
    !Array.isArray(s.nets) ||
    !Array.isArray(s.connections) ||
    typeof s.snapshotId !== 'string' ||
    typeof s.projectRevision !== 'number'
  )
    throw new SessionBenchError('circuit_invalid');
  for (const p of input.pins as unknown[])
    if (
      !isObject(p) ||
      !Number.isInteger(p.gpio) ||
      typeof p.component !== 'string' ||
      typeof p.terminal !== 'string'
    )
      throw new SessionBenchError('circuit_invalid');
  return input as unknown as UnoCircuit;
}

export class SessionBench {
  private readonly session: EngineSession;
  private readonly snapshot: SimulationSnapshot;
  private readonly mcu: McuOptions;
  private readonly gpioOf = new Map<PadId, number>();
  private readonly padOf = new Map<number, PadId>();
  private readonly analogPads = new Set<PadId>();
  private readonly drives = new Map<PadId, PadDrive>();
  private readonly logic = padModelForBoard(UNO_BOARD_ID).logic;
  private readonly servos: UnoServoBridge;
  private readonly sonars: UnoDistanceSensorBridge;
  private readonly piezos: UnoPiezoBridge;
  private readonly displays: UnoI2cLcdBridge;

  constructor(input: unknown) {
    const circuit = checkedCircuit(input);
    const def = boardDef(UNO_BOARD_ID);
    for (const { gpio } of circuit.pins) {
      const pin = boardPin(def, gpio);
      // An unknown pin, or one pin attached twice (one pad cannot sit on two nets).
      if (!pin || this.padOf.has(gpio)) throw new SessionBenchError('circuit_invalid');
      this.padOf.set(gpio, pin.label);
      this.gpioOf.set(pin.label, gpio);
      this.drives.set(pin.label, 'input');
      if (pin.analogIn) this.analogPads.add(pin.label);
    }
    this.snapshot = circuit.snapshot;
    this.mcu = {
      pins: circuit.pins,
      board: UNO_BOARD_ID,
      analogPins: [...this.analogPads].map((pad) => this.gpioOf.get(pad)!),
    };
    this.session = new EngineSession(this.snapshot, this.mcu);
    if (this.session.timeDependent) throw new SessionBenchError('circuit_time_dependent');
    this.servos = new UnoServoBridge(this.snapshot);
    this.piezos = new UnoPiezoBridge(this.snapshot);
    this.sonars = new UnoDistanceSensorBridge(this.snapshot, {
      session: this.session,
      checked: (outcome) => this.checked(outcome).outcome,
      pads: (outcome) => this.readings(outcome),
      undefinedLevel: (component, pad, volts, atNs) => {
        throw new SessionBenchError('circuit_refused', {
          code: 'sensor_level_undefined',
          components: [component],
          param: pad,
          detail: {
            pad,
            gpio: this.gpioOf.get(pad),
            voltage: volts,
            vil: this.logic.vilV,
            vih: this.logic.vihV,
            atNs,
          },
        });
      },
    });
    this.displays = new UnoI2cLcdBridge(this.snapshot, circuit.pins, {
      refuse: (error) => {
        throw new SessionBenchError('circuit_refused', error);
      },
    });
  }

  /** Whether the circuit has I2C LCD modules (`i2cLcdBridge.ts`). */
  get hasI2cDisplays(): boolean {
    return !this.displays.empty;
  }

  /** Every I2C LCD's state (cell grid, backlight) as of now. */
  i2cDisplayStates(): UnoI2cDisplayState[] {
    return this.displays.states();
  }

  /** The module answering a START (McuHostEvents.i2cTarget), from the last solve; null = NACK. */
  i2cTarget(event: I2cAddressEvent): McuI2cTarget | null {
    return this.displays.target(event);
  }

  /** A write switched a module's backlight: its load changed, so the circuit must be solved. */
  get i2cLoadChanged(): boolean {
    return this.displays.loadChanged;
  }

  /** Whether the circuit has HC-SR04 modules. */
  get hasDistanceSensors(): boolean {
    return !this.sonars.empty;
  }

  /** Every HC-SR04's state as of the last solve. */
  distanceSensorStates(): UnoDistanceSensorState[] {
    return this.sonars.states();
  }

  /** Whether the circuit has passive piezo transducers. */
  get hasPiezos(): boolean {
    return !this.piezos.empty;
  }

  /** Every passive piezo's drive at virtual time `timeNs` (not earlier than the last solve). */
  piezoStates(timeNs: number): UnoPiezoState[] {
    return this.piezos.states(timeNs);
  }

  /** Whether the circuit has servos (their motion continues between solves). */
  get hasServos(): boolean {
    return !this.servos.empty;
  }

  /** Every servo's state at virtual time `timeNs` (not earlier than the last solve). */
  servoStates(timeNs: number): UnoServoState[] {
    return this.servos.states(timeNs);
  }

  /** Whether the circuit has this pad wired (other pads drive nothing). */
  has(pad: PadId): boolean {
    return this.gpioOf.has(pad);
  }

  setDrive(pad: PadId, drive: PadDrive): void {
    const gpio = this.gpioOf.get(pad);
    if (gpio === undefined) return;
    this.refuse(this.session.setPinMode(gpio, drive));
    this.drives.set(pad, drive);
  }

  /** Press or release a push button of the circuit (transient, like the real finger). */
  setMomentary(component: string, pressed: boolean): void {
    this.refuse(this.session.setMomentary(component, pressed));
  }

  /** A live control of the circuit (e.g. `{ params: { position: 0.25 } }` on a potentiometer). */
  applyControl(component: string, control: LiveControl, projectRevision: number): void {
    this.refuse(this.session.applyControl(component, control, projectRevision));
  }

  /**
   * Solve the operating point at virtual time `timeNs` (non-decreasing: servos time their pulses
   * from it). Throws `SessionBenchError` instead of a result it cannot stand behind.
   */
  solve(timeNs: number): SessionSolution {
    this.sonars.advance(timeNs);
    let { outcome, rows } = this.checked(this.session.solve());
    let readings = this.readings(outcome);
    if (!this.displays.empty) ({ outcome, rows, readings } = this.followDisplays(outcome, rows));
    const pads: SessionPad[] = [];
    const analog: SessionAnalog[] = [];
    for (const pin of outcome.pins ?? []) {
      const pad = this.padOf.get(pin.gpio)!;
      const defined = pin.levelUndefined === undefined;
      pads.push({
        pad,
        drive: this.drives.get(pad)!,
        volts: pin.voltage,
        currentA: pin.current,
        level: readings.get(pad)!.level,
      });
      if (this.analogPads.has(pad))
        analog.push({
          pad,
          reading:
            defined && pin.sourceOhm !== undefined
              ? { volts: pin.voltage, sourceOhm: pin.sourceOhm }
              : null,
        });
    }
    this.servos.observe(timeNs, outcome.components);
    this.piezos.observe(timeNs, outcome.components);
    const scheduled = this.sonars.observe(timeNs, outcome, readings);
    return {
      pads,
      analog,
      components: this.piezos.merge(timeNs, this.servos.merge(timeNs, outcome.components)),
      warnings: rows.filter((w) => w.kind !== 'absolute'),
      scheduled,
    };
  }

  /**
   * An I2C LCD's backlight is part of its load: give the engine each changed backlight and solve
   * once more (the ESP32 Session Host's rule). If that solve changes a backlight again (the
   * backlight's own load takes the module below its supply minimum) there is no steady state.
   */
  private followDisplays(
    outcome: SolveSuccess,
    rows: RatingWarning[],
  ): { outcome: SolveSuccess; rows: RatingWarning[]; readings: Map<PadId, PadReading> } {
    let readings = this.readings(outcome);
    this.displays.observe(outcome, readings);
    const changes = this.displays.backlightChanges();
    if (changes.length === 0) return { outcome, rows, readings };
    for (const c of changes)
      this.refuse(this.session.setPartRuntime(c.id, 'backlight', c.backlight));
    ({ outcome, rows } = this.checked(this.session.solve()));
    readings = this.readings(outcome);
    this.displays.observe(outcome, readings);
    const again = this.displays.backlightChanges();
    if (again.length)
      throw new SessionBenchError('circuit_refused', {
        code: 'no_steady_state',
        components: again.map((c) => c.id),
      });
    return { outcome, rows, readings };
  }

  /** A solve this bench can stand behind, with its rating rows; anything else throws. */
  private checked(outcome: ReturnType<EngineSession['solve']>): {
    outcome: SolveSuccess;
    rows: RatingWarning[];
  } {
    if (!outcome.ok) throw new SessionBenchError('circuit_refused', outcome.error);
    const rows = ratingWarnings(this.snapshot, outcome, this.mcu);
    const absolute = rows.filter((w) => w.kind === 'absolute');
    if (absolute.some((w) => w.gpio !== undefined && PIN_CURRENT_CODES.has(w.code)))
      throw new SessionBenchError('pad_current_over_abs_max');
    if (absolute.length) throw new SessionBenchError('board_abs_max_exceeded');
    return { outcome, rows };
  }

  /** Each attached pad's level (Uno thresholds; 'undefined' if floating) and voltage. */
  private readings(outcome: SolveSuccess): Map<PadId, PadReading> {
    const out = new Map<PadId, PadReading>();
    for (const pin of outcome.pins ?? [])
      out.set(this.padOf.get(pin.gpio)!, {
        volts: pin.voltage,
        level:
          pin.levelUndefined === undefined
            ? classifyPadInput(pin.voltage, this.logic)
            : 'undefined',
      });
    return out;
  }

  private refuse(error: EngineError | null): void {
    if (error) throw new SessionBenchError('circuit_refused', error);
  }
}

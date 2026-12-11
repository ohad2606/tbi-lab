/**
 * The Uno Worker's message protocol and its handler, free of any Worker global so it is unit
 * tested in Node. The AVR core and the solver live together here: a pad edge is solved by the
 * engine before the CPU continues. No network, no server session.
 *
 * Fault codes are stable identifiers, not user text; the UI maps them to HE + EN messages.
 */
import type { ComponentResult, EngineError, LiveControl, RatingWarning } from '@tbi-lab/engine';
import {
  McuHostError,
  type I2cAddressEvent,
  type InputLevel,
  type McuI2cTarget,
  type PadDrive,
  type PadEvent,
  type PadId,
} from '../mcuHost.js';
import { RunLoop, type RunLoopClock } from '../runLoop.js';
import { ATMEGA328P_FLASH_BYTES } from './avr8jsAdapter.js';
import { HexError, parseIntelHex } from './intelHex.js';
import { BUTTON_PAD, LED_PAD, UnoBench, type Bench } from './unoBench.js';
import { UnoHost } from './unoHost.js';
import {
  SessionBench,
  SessionBenchError,
  type SessionAnalog,
  type SessionPad,
  type UnoCircuit,
} from './sessionBench.js';
import type { UnoServoState } from './servoBridge.js';
import type { UnoPiezoState } from './piezoBridge.js';
import type { SessionScheduledInput, UnoDistanceSensorState } from './distanceSensorBridge.js';
import type { UnoI2cDisplayState } from './i2cLcdBridge.js';

export type UnoWorkerRequest =
  /**
   * Load and run a program. Without `circuit` the pads drive the fixed Phase-4 bench (D13 LED,
   * D2 button); with it, the student's circuit solved by the engine (`sessionBench.ts`).
   */
  | { readonly type: 'start'; readonly hex: string; readonly circuit?: UnoCircuit }
  | { readonly type: 'reset' }
  | { readonly type: 'stop' }
  /** Press or release the bench push button (D2 to GND). */
  | { readonly type: 'button'; readonly pressed: boolean }
  /** Circuit runs: press or release a push button of the circuit. */
  | { readonly type: 'momentary'; readonly component: string; readonly pressed: boolean }
  /** Circuit runs: a live control (potentiometer position, supply setpoint) changed. */
  | {
      readonly type: 'control';
      readonly component: string;
      readonly control: LiveControl;
      readonly projectRevision: number;
    }
  /** Bytes typed into the serial terminal, for the sketch's `Serial.read()`. */
  | { readonly type: 'serial'; readonly bytes: Uint8Array };

export type UnoWorkerMessage =
  | { readonly type: 'pad'; readonly pad: PadId; readonly drive: PadDrive; readonly timeNs: number }
  /**
   * The solved bench circuit after a change on a bench pad or the button. `buttonLevel` is what
   * the sketch's input sees; 'undefined' = floating or between the thresholds: `digitalRead`
   * then returns a value that means nothing, and the UI must say so.
   */
  | {
      readonly type: 'circuit';
      readonly timeNs: number;
      readonly padV: number;
      readonly ledA: number;
      readonly buttonV: number;
      readonly buttonLevel: InputLevel;
    }
  /**
   * Circuit runs: the student's circuit solved after a pad change or a user input. `level` of each
   * pad is what its input sees ('undefined': floating or between the thresholds; the UI must say
   * so). `warnings` are the operating-condition rating rows.
   */
  | {
      readonly type: 'solved';
      readonly timeNs: number;
      readonly pads: readonly SessionPad[];
      readonly analog: readonly SessionAnalog[];
      readonly components: Readonly<Record<string, ComponentResult>>;
      readonly warnings: readonly RatingWarning[];
    }
  /**
   * Circuit runs with servos: their state at the end of a run slice, posted only when it changed
   * since the previous one (a horn keeps slewing after the last solve, e.g. after `detach()`).
   */
  | { readonly type: 'servos'; readonly timeNs: number; readonly servos: readonly UnoServoState[] }
  /**
   * Circuit runs with passive piezos: their drive at the end of a run slice, posted only when it
   * changed since the previous one (a tone is withdrawn between solves, after noTone()).
   */
  | { readonly type: 'piezos'; readonly timeNs: number; readonly piezos: readonly UnoPiezoState[] }
  /**
   * Circuit runs with HC-SR04 modules: their state at the end of a run slice, posted only when it
   * changed since the previous one (the echo edges happen between solves).
   */
  | {
      readonly type: 'distanceSensors';
      readonly timeNs: number;
      readonly sensors: readonly UnoDistanceSensorState[];
    }
  /**
   * Circuit runs with I2C LCD modules: their cell grid and backlight at the end of a run slice,
   * posted only when changed since the previous one.
   */
  | {
      readonly type: 'i2cDisplays';
      readonly timeNs: number;
      readonly displays: readonly UnoI2cDisplayState[];
    }
  /**
   * Bytes the sketch sent since the previous message (at most one run slice). `timeNs` is the start
   * of the first byte's frame; `baud` is the real rate from the chip's registers (9600 -> 9615).
   */
  | {
      readonly type: 'serial';
      readonly bytes: Uint8Array;
      readonly timeNs: number;
      readonly baud: number;
    }
  | { readonly type: 'state'; readonly state: 'running' | 'stopped'; readonly timeNs: number }
  /**
   * Typed bytes that did not reach the board, cumulative; posted when the totals change.
   * `stopped`: the board was stopped / in reset. `overflow`: the input backlog was full.
   */
  | {
      readonly type: 'serialInputDropped';
      readonly stopped: number;
      readonly overflow: number;
      readonly timeNs: number;
    }
  /** Virtual seconds per wall second; below 1 the machine is slower than real time. */
  | { readonly type: 'speed'; readonly speed: number; readonly timeNs: number }
  /** `engine`: the engine's own stable error, with code `circuit_refused`. */
  | {
      readonly type: 'fault';
      readonly code: string;
      readonly timeNs: number;
      readonly engine?: EngineError;
    };

export { BUTTON_PAD, LED_PAD };

/** A message this version does not know, or one with the wrong fields: never guessed at. */
function isRequest(request: unknown): request is UnoWorkerRequest {
  if (typeof request !== 'object' || request === null) return false;
  const r = request as Record<string, unknown>;
  // The circuit's own content is checked by SessionBench (stable `circuit_*` codes).
  if (r.type === 'start') return typeof r.hex === 'string';
  if (r.type === 'button') return typeof r.pressed === 'boolean';
  if (r.type === 'momentary')
    return typeof r.component === 'string' && typeof r.pressed === 'boolean';
  if (r.type === 'control')
    return (
      typeof r.component === 'string' &&
      typeof r.control === 'object' &&
      r.control !== null &&
      typeof r.projectRevision === 'number'
    );
  if (r.type === 'serial') return r.bytes instanceof Uint8Array;
  return r.type === 'reset' || r.type === 'stop';
}

/** What one solve hands back to the MCU: the message to post, input levels, analog voltages. */
interface Solved {
  readonly message: UnoWorkerMessage;
  readonly inputs: readonly (readonly [PadId, InputLevel])[];
  readonly analog: readonly SessionAnalog[];
  /** Later inputs the circuit gives by itself (an HC-SR04 echo). */
  readonly scheduled: readonly SessionScheduledInput[];
}

/** The two benches behind one shape: the fixed Phase-4 bench and the student's circuit. */
interface BenchDriver {
  has(pad: PadId): boolean;
  setDrive(pad: PadId, drive: PadDrive): void;
  solve(timeNs: number): Solved;
}

function fixedDriver(bench: Bench): BenchDriver {
  return {
    has: (pad) => pad === LED_PAD || pad === BUTTON_PAD,
    setDrive: (pad, drive) => bench.setDrive(pad, drive),
    solve: (timeNs) => {
      const solution = bench.solve();
      return {
        message: { type: 'circuit', timeNs, ...solution },
        inputs: [[BUTTON_PAD, solution.buttonLevel]],
        analog: [],
        scheduled: [],
      };
    },
  };
}

function circuitDriver(bench: SessionBench): BenchDriver {
  return {
    has: (pad) => bench.has(pad),
    setDrive: (pad, drive) => bench.setDrive(pad, drive),
    solve: (timeNs) => {
      const { scheduled, ...s } = bench.solve(timeNs);
      return {
        message: { type: 'solved', timeNs, ...s },
        // Every wired pad: the AVR's PINx reads the pad through its input buffer in any mode.
        inputs: s.pads.map((p) => [p.pad, p.level] as const),
        analog: s.analog,
        scheduled,
      };
    },
  };
}

export class UnoWorkerSession {
  private readonly host: UnoHost;
  private readonly loop: RunLoop;
  private loaded = false;
  private serialOut: number[] = [];
  private postedDropped = { stopped: 0, overflow: 0 };
  private serialAtNs = 0;
  /** A fault was posted while handling the current request: do not start running after it. */
  private failed = false;
  private driver: BenchDriver;
  /** The student's circuit, while a circuit run is loaded. */
  private circuit: SessionBench | null = null;
  /** Analog pads whose last solve gave no defined voltage (the host would keep a stale one). */
  private readonly analogUndefined = new Set<PadId>();
  /** The servo states last posted (JSON), so an unchanged state is not posted again. */
  private servosPosted = '';
  /** The HC-SR04 states last posted (JSON). */
  private sensorsPosted = '';
  /** The piezo states last posted (JSON). */
  private piezosPosted = '';
  /** The I2C LCD states last posted (JSON). */
  private displaysPosted = '';

  constructor(
    private readonly post: (message: UnoWorkerMessage) => void,
    clock: RunLoopClock,
    private readonly bench: Bench = new UnoBench(),
  ) {
    this.driver = fixedDriver(bench);
    this.host = new UnoHost({
      onPad: (event) => this.onPad(event),
      onSerial: (bytes, timeNs) => {
        if (this.serialOut.length === 0) this.serialAtNs = timeNs;
        this.serialOut.push(...bytes);
      },
      i2cTarget: (event) => this.i2cTarget(event),
      // A conversion on a pad with no defined voltage (nothing wired, a floating net, or the fixed
      // bench, which has nothing on A0-A5) has no meaning: stop inside that instruction, so no
      // reading reaches the sketch.
      onAnalogRead: (event) => {
        if (event.volts === null || this.analogUndefined.has(event.pad))
          this.fault('mcu_unsupported_analog');
      },
    });
    this.loop = new RunLoop(this.host, clock, {
      onSpeed: (speed, timeNs) => this.post({ type: 'speed', speed, timeNs }),
      onYield: () => {
        this.flushSerial();
        this.postServos();
        this.postDistanceSensors();
        this.postPiezos();
        this.postI2cDisplays();
      },
      onError: (error) => this.fault(faultCode(error)),
    });
  }

  /** `request` comes from `postMessage`, so it is checked: anything unknown is an explicit fault. */
  handle(request: UnoWorkerRequest): void {
    this.failed = false;
    try {
      if (!isRequest(request)) {
        this.fault('unknown_request');
      } else if (request.type === 'start') {
        this.loop.pause();
        this.flushSerial();
        // Checked before anything is loaded: an invalid circuit never runs.
        const circuit = request.circuit === undefined ? null : new SessionBench(request.circuit);
        const image = parseIntelHex(request.hex, ATMEGA328P_FLASH_BYTES);
        this.host.load(image); // the old program's pads are released on the old bench
        this.loaded = true;
        this.circuit = circuit;
        this.driver = circuit ? circuitDriver(circuit) : fixedDriver(this.bench);
        this.analogUndefined.clear();
        this.servosPosted = '';
        this.sensorsPosted = '';
        this.piezosPosted = '';
        this.displaysPosted = '';
        this.solve(this.host.timeNs); // the bench before the sketch has touched a pad
        if (!this.failed) this.run();
      } else if (!this.loaded) {
        this.fault('mcu_not_loaded');
      } else if (request.type === 'reset') {
        this.loop.pause();
        this.flushSerial();
        this.host.reset();
        if (!this.failed) this.run();
      } else if (request.type === 'stop') {
        this.halt();
      } else if (request.type === 'button') {
        if (this.circuit)
          this.fault('unknown_request'); // a circuit run has no fixed button
        else {
          this.bench.setButton(request.pressed);
          this.solve(this.host.timeNs);
        }
      } else if (request.type === 'momentary' || request.type === 'control') {
        if (!this.circuit)
          this.fault('unknown_request'); // the fixed bench has no components
        else {
          if (request.type === 'momentary')
            this.circuit.setMomentary(request.component, request.pressed);
          else
            this.circuit.applyControl(request.component, request.control, request.projectRevision);
          this.solve(this.host.timeNs);
        }
      } else {
        this.host.writeSerial(request.bytes);
        const d = this.host.serialInputDropped;
        if (
          d.stopped !== this.postedDropped.stopped ||
          d.overflow !== this.postedDropped.overflow
        ) {
          this.postedDropped = d;
          this.post({ type: 'serialInputDropped', ...d, timeNs: this.host.timeNs });
        }
      }
    } catch (error) {
      this.fault(faultCode(error), engineErrorOf(error));
    }
  }

  private run(): void {
    this.post({ type: 'state', state: 'running', timeNs: this.host.timeNs });
    this.loop.start();
  }

  private halt(): void {
    this.loop.pause();
    this.flushSerial();
    this.host.stop();
    this.post({ type: 'state', state: 'stopped', timeNs: this.host.timeNs });
  }

  private postServos(): void {
    if (!this.circuit?.hasServos || this.failed) return;
    const timeNs = this.host.timeNs;
    try {
      const servos = this.circuit.servoStates(timeNs);
      const json = JSON.stringify(servos);
      if (json === this.servosPosted) return;
      this.servosPosted = json;
      this.post({ type: 'servos', timeNs, servos });
    } catch (error) {
      this.fault(faultCode(error));
    }
  }

  private postPiezos(): void {
    if (!this.circuit?.hasPiezos || this.failed) return;
    const timeNs = this.host.timeNs;
    try {
      const piezos = this.circuit.piezoStates(timeNs);
      const json = JSON.stringify(piezos);
      if (json === this.piezosPosted) return;
      this.piezosPosted = json;
      this.post({ type: 'piezos', timeNs, piezos });
    } catch (error) {
      this.fault(faultCode(error));
    }
  }

  private postDistanceSensors(): void {
    if (!this.circuit?.hasDistanceSensors || this.failed) return;
    const sensors = this.circuit.distanceSensorStates();
    const json = JSON.stringify(sensors);
    if (json === this.sensorsPosted) return;
    this.sensorsPosted = json;
    this.post({ type: 'distanceSensors', timeNs: this.host.timeNs, sensors });
  }

  private postI2cDisplays(): void {
    if (!this.circuit?.hasI2cDisplays || this.failed) return;
    const displays = this.circuit.i2cDisplayStates();
    const json = JSON.stringify(displays);
    if (json === this.displaysPosted) return;
    this.displaysPosted = json;
    this.post({ type: 'i2cDisplays', timeNs: this.host.timeNs, displays });
  }

  /**
   * A START on the Uno's TWI (inside `runUntil`): the circuit's module at that address, judged by
   * the last solve. A write that switches a backlight changes the circuit: it is solved at once.
   * A refusal (read, clock above the rating) ends the run inside that byte.
   */
  private i2cTarget(event: I2cAddressEvent): McuI2cTarget | null {
    const circuit = this.circuit;
    if (!circuit?.hasI2cDisplays || this.faulting) return null;
    let target: McuI2cTarget | null;
    try {
      target = circuit.i2cTarget(event);
    } catch (error) {
      this.failSolve(error);
      return null;
    }
    if (!target) return null;
    return {
      begin: (direction) => target.begin(direction),
      writeByte: (byte) => {
        const ack = target.writeByte(byte);
        if (circuit.i2cLoadChanged) this.solve(this.host.timeNs);
        return ack;
      },
      readByte: () => target.readByte(),
      end: () => target.end(),
    };
  }

  private flushSerial(): void {
    if (this.serialOut.length === 0) return;
    const bytes = Uint8Array.from(this.serialOut);
    this.serialOut = [];
    this.post({ type: 'serial', bytes, timeNs: this.serialAtNs, baud: this.host.serialBaud });
  }

  /** A fault ends the run: an explicit stop is better than a result we cannot stand behind. */
  private fault(code: string, engine?: EngineError): void {
    this.failed = true;
    this.post({ type: 'fault', code, timeNs: this.host.timeNs, ...(engine ? { engine } : {}) });
    if (this.loaded) this.halt();
  }

  private faulting = false;
  private onPad(event: PadEvent): void {
    this.post({ type: 'pad', ...event });
    if (!this.driver.has(event.pad)) return;
    try {
      this.driver.setDrive(event.pad, event.drive); // also while halting: the bench must know
    } catch (error) {
      if (!this.faulting) this.failSolve(error);
      return;
    }
    this.solve(event.timeNs);
  }

  /**
   * The closed loop: solve the bench, publish it, and hand every wired pad's logic level (and each
   * analog pad's voltage) to the MCU at the same virtual instant (the next instruction reads it).
   */
  private solve(timeNs: number): void {
    if (this.faulting) return;
    try {
      const solved = this.driver.solve(timeNs);
      this.post(solved.message);
      for (const [pad, level] of solved.inputs) this.host.scheduleInput(pad, level, timeNs);
      // After the present levels: for one cycle the host applies inputs in scheduling order.
      for (const x of solved.scheduled) this.host.scheduleInput(x.pad, x.level, x.atNs);
      for (const { pad, reading } of solved.analog) {
        if (reading) {
          this.host.setAnalog(pad, reading.volts, reading.sourceOhm);
          this.analogUndefined.delete(pad);
        } else this.analogUndefined.add(pad);
      }
    } catch (error) {
      this.failSolve(error);
    }
  }

  /** Runs inside host.runUntil: stop the CPU now. The pad releases while halting are not solved. */
  private failSolve(error: unknown): void {
    this.faulting = true;
    try {
      this.fault(faultCode(error, 'solve_failed'), engineErrorOf(error));
    } finally {
      this.faulting = false;
    }
  }
}

function engineErrorOf(error: unknown): EngineError | undefined {
  return error instanceof SessionBenchError ? error.engine : undefined;
}

function faultCode(error: unknown, fallback = 'internal_error'): string {
  if (error instanceof HexError || error instanceof McuHostError) return error.code;
  if (error instanceof SessionBenchError) return error.code;
  if (error instanceof Error && error.message === 'pad_current_over_abs_max') return error.message;
  return fallback;
}

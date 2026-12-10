/**
 * PLAN-UNO Phase 2 slice 2: the MCU pad electrical model, built from a board's datasheet facts
 * (packages/domain boards/boardDef.ts) by ONE code path for every board. Design:
 * docs/design/BOARD-ABSTRACTION.md.
 *
 * The derivations are the ones esp32Gpio.ts made for the classic ESP32 since Sprint 0, written once
 * in terms of the BoardDef (the ESP32 golden suite proves the ESP32 doubles unchanged):
 *   R_drive_high = (VDD - V_high) / I_high   chord from the rail to the characterised HIGH point
 *   R_drive_low  = V_low / I_low             chord from ground to the characterised LOW point
 *   G_leak       = I_leak / VDD              input leakage as a conductance to ground, so a floating
 *                                            input node keeps a DC path (non-singular matrix)
 * DOCUMENTED APPROXIMATION (both boards): the points are worst-case guarantees, so the modelled
 * driver is weaker (higher resistance) than a typical part; beyond the point the linear chord is an
 * extrapolation and the result is flagged outside the model range (`outsideCharacterizedRegion`).
 */
import { boardDef, type BoardDef, type BoardId, type LogicThresholds } from '@tbi-lab/domain';

export interface PadModel {
  readonly board: BoardId;
  readonly vddV: number;
  readonly logic: LogicThresholds;
  readonly rDriveHighOhm: number;
  readonly rDriveLowOhm: number;
  readonly rPullOhm: number;
  /** Whether the pad has an internal pull-down (ATmega328P: no). */
  readonly pullDown: boolean;
  readonly gLeakS: number;
  /** The characterised output points (the chords end there). */
  readonly vohCharV: number;
  readonly volCharV: number;
}

export function padModelFor(def: BoardDef): PadModel {
  return {
    board: def.id,
    vddV: def.vddV,
    logic: def.logic,
    rDriveHighOhm: (def.vddV - def.drive.highV) / def.drive.highA,
    rDriveLowOhm: def.drive.lowV / def.drive.lowA,
    rPullOhm: def.pull.modelOhm,
    pullDown: def.pins.some((p) => p.pull === 'up-down'),
    gLeakS: def.inputLeakageA / def.vddV,
    vohCharV: def.drive.highV,
    volCharV: def.drive.lowV,
  };
}

const CACHE = new Map<BoardId, PadModel>();
/** The pad model of a registered board (one shared instance per board). */
export function padModelForBoard(id: BoardId): PadModel {
  let m = CACHE.get(id);
  if (!m) CACHE.set(id, (m = padModelFor(boardDef(id))));
  return m;
}

/**
 * A node voltage read by a pad input: 0 at or below V_IL, 1 at or above V_IH, and 'undefined' in
 * between (the datasheet guarantees nothing there; a caller must refuse the read, never guess).
 */
export function classifyPadInput(voltageV: number, logic: LogicThresholds): 0 | 1 | 'undefined' {
  if (voltageV >= logic.vihV) return 1;
  if (voltageV <= logic.vilV) return 0;
  return 'undefined';
}

/**
 * PLAN-UNO Phase 2 slice 4: the level an MCU input reads in a solved outcome (`PinResult`), by the
 * board's guaranteed thresholds: 'undefined' for a pad whose net nothing drives or an undetermined
 * level reaches (`levelUndefined`), else `classifyPadInput`. A host must refuse an 'undefined'
 * read (the ESP32 Session Host: gpio_input_undefined), never guess a level.
 */
export function padInputLevel(
  pin: { voltage: number; levelUndefined?: string },
  pad: PadModel,
): 0 | 1 | 'undefined' {
  if (pin.levelUndefined) return 'undefined';
  return classifyPadInput(pin.voltage, pad.logic);
}

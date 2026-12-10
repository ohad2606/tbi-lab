/**
 * PLAN-UNO Phase 2 (board abstraction, slice 1): the electrical definition of a board, and the
 * registry of boards. Design: docs/design/BOARD-ABSTRACTION.md.
 *
 * A BoardDef holds the board's DATASHEET facts that the engine parameterises its pad model with
 * (supply voltage, guaranteed logic levels, the specified pad voltage range, the internal pull
 * resistance) and the pins the product offers, with what TBI Lab supports on each. It is pure,
 * language-neutral data: no text a user reads (that lives in the message catalogs), no model
 * derivations (the pad's Thevenin driver stays in packages/engine, derived from these facts).
 *
 * It lives in packages/domain because the domain already owns the board pin maps
 * (esp32DevkitcWroom32.ts), the engine already depends on the domain (never the reverse), and the
 * Session Host, the builder and the future AVR Worker all read the domain without the solver.
 */
import type { ComponentTypeId } from '../schema.js';
import { ESP32_DEVKITC_WROOM32 } from './esp32DevkitcWroom32.js';

/** A board is a component type in the `board.` namespace; the schema literal is the source. */
export type BoardId = Extract<ComponentTypeId, `board.${string}`>;

/**
 * Guaranteed logic levels at `vddV` (datasheet DC characteristics). Inputs: at or below `vilV` a
 * pin reads LOW, at or above `vihV` HIGH; in between nothing is guaranteed. Outputs: LOW is at most
 * `volV`, HIGH at least `vohV`, each at the datasheet's own test current.
 */
export interface LogicThresholds {
  vilV: number;
  vihV: number;
  volV: number;
  vohV: number;
}

/** Internal pull resistor, ohms: the value the pad model uses, and the published range if any. */
export interface PullResistance {
  modelOhm: number;
  minOhm?: number;
  maxOhm?: number;
}

/** Which internal pulls the pad has in hardware (whether the runtime applies them is separate). */
export type PinPull = 'up-down' | 'up' | 'none';

/** A pin TBI Lab offers on the board, and what the product supports on it. */
export interface BoardPinDef {
  /** The board component's terminal id (catalog), e.g. `gpio2`. */
  terminal: string;
  /** The MCU pin number the firmware and the runtime address (ESP32: the GPIO number). */
  mcuPin: number;
  /** Silkscreen label, language-neutral (e.g. `IO2`). */
  label: string;
  digitalIn: boolean;
  digitalOut: boolean;
  /** analogRead on this pin is supported by TBI Lab. */
  analogIn: boolean;
  /** A PWM output on this pin is supported by TBI Lab. */
  pwm: boolean;
  /** A fixed role on the board's default I2C bus, when the pin has one. */
  i2c?: 'sda' | 'scl';
  pull: PinPull;
}

export interface BoardDef {
  id: BoardId;
  /** The MCU family, a language-neutral token. */
  mcu: string;
  /** I/O supply voltage the pad model and the thresholds are specified at, volts. */
  vddV: number;
  logic: LogicThresholds;
  /** Specified pad voltage range (warnings only, never the solver), volts. */
  padRangeV: { min: number; max: number };
  pull: PullResistance;
  pins: readonly BoardPinDef[];
  /** Datasheet references for every number above. */
  sources: readonly string[];
}

/**
 * Classic ESP32 on the DevKitC V4 (ESP32-WROOM-32). Every value and every arithmetic expression is
 * the one packages/engine/src/esp32Gpio.ts used before this registry existed (ESP32 Series
 * Datasheet v5.3, Table 5-3 "DC Characteristics (3.3 V, 25 degC)"): the engine reads them from here
 * and the ESP32 golden suite proves the results bit-identical. Do not "simplify" 0.75 * 3.3 to a
 * literal: the double differs (2.4749999999999996).
 */
const ESP32_VDD_V = 3.3;

export const ESP32_DEVKITC_BOARD: BoardDef = {
  id: 'board.esp32_devkitc_wroom32',
  mcu: 'esp32',
  vddV: ESP32_VDD_V,
  logic: {
    vilV: 0.25 * ESP32_VDD_V,
    vihV: 0.75 * ESP32_VDD_V,
    volV: 0.1 * ESP32_VDD_V,
    vohV: 0.8 * ESP32_VDD_V,
  },
  // Table 5-3 p. 52: V_IL min -0.3 V, V_IH max VDD + 0.3 V (the pads are not 5 V tolerant).
  padRangeV: { min: -0.3, max: ESP32_VDD_V + 0.3 },
  // Table 5-3: R_PU / R_PD typ 45 kOhm; no min / max published.
  pull: { modelOhm: 45_000 },
  // Derived from the pin capability map, never listed twice. Offered: the pins the simulator
  // supports. PWM: every pad with an output driver (R4: LEDC, a `limited` facility). Analog: none
  // (ADC/DAC/touch are refused; the emulator's SAR ADC crashes the guest). I2C: no fixed pins in
  // the runtime model (devices are matched by net), so no pin carries a bus role.
  pins: ESP32_DEVKITC_WROOM32.pins
    .filter((p) => p.gpio !== null && p.simulatorSupport !== 'none')
    .map((p) => ({
      terminal: `gpio${p.gpio}`,
      mcuPin: p.gpio!,
      label: p.headerLabel,
      digitalIn: p.digitalInput,
      digitalOut: p.simulatorSupport === 'digital-io',
      analogIn: false,
      pwm: p.simulatorSupport === 'digital-io',
      pull: p.internalPull,
    })),
  sources: [
    'Espressif, ESP32 Series Datasheet v5.3 (sha256 a7917e6b47528c9dcab06837a49d452e582751335797db879f1cf2d17cd29adf), Table 5-3 DC Characteristics (3.3 V, 25 degC)',
    ...ESP32_DEVKITC_WROOM32.sources,
  ],
};

/** Every board TBI Lab defines, by id. */
export const BOARDS: Readonly<Record<BoardId, BoardDef>> = {
  'board.esp32_devkitc_wroom32': ESP32_DEVKITC_BOARD,
};

export function isBoardId(type: string): type is BoardId {
  return Object.hasOwn(BOARDS, type);
}

/** The definition of a board; throws for an id that is not a board (a programming error). */
export function boardDef(id: BoardId): BoardDef {
  const def = BOARDS[id];
  if (!def) throw new Error(`unknown board: ${String(id)}`);
  return def;
}

/** The pin with this MCU pin number, if the board offers it. */
export function boardPin(def: BoardDef, mcuPin: number): BoardPinDef | undefined {
  return def.pins.find((p) => p.mcuPin === mcuPin);
}

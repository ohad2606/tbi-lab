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

/** A board that is a component type in the `board.` namespace (the schema literal is the source). */
export type CatalogBoardId = Extract<ComponentTypeId, `board.${string}`>;

/**
 * Every board id. Slice 2 adds the Arduino Uno R3 as board data only: its schema literal and
 * catalog entry (palette, symbols, 3D) arrive with the Uno UI (PLAN-UNO Phase 7), so it is not a
 * ComponentTypeId yet and no project can contain it.
 */
export type BoardId = CatalogBoardId | 'board.arduino_uno_r3';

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

/**
 * PLAN-UNO Phase 2 slice 3: a datasheet limit on the SUM of the output currents of a group of pads
 * (ATmega328P Table 30-1 notes 3-4: "should not exceed", a steady-state operating condition, not an
 * absolute maximum). `pads` are MCU port bits (`BoardPinDef.mcuPad`).
 */
export interface PortGroupLimit {
  /** `source`: the sum of I_OH (output HIGH); `sink`: the sum of I_OL (output LOW). */
  direction: 'source' | 'sink';
  pads: readonly string[];
  maxA: number;
}

/** A pin TBI Lab offers on the board, and what the product supports on it. */
export interface BoardPinDef {
  /** The board component's terminal id (catalog), e.g. `gpio2`. */
  terminal: string;
  /** The MCU pin number the firmware and the runtime address (ESP32: the GPIO number; Uno: the Arduino pin number, A0 = 14). */
  mcuPin: number;
  /** The MCU port bit behind the pin, when the board's runtime addresses ports (AVR: `PB5`). */
  mcuPad?: string;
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
  /**
   * The characterised output points the linear pad driver is a chord to (datasheet DC table): HIGH
   * holds at least `highV` while sourcing `highA`; LOW at most `lowV` while sinking `lowA`.
   */
  drive: { highV: number; highA: number; lowV: number; lowA: number };
  /** Input leakage current bound, amperes (modelled as a conductance to ground). */
  inputLeakageA: number;
  /** Absolute maximum DC current per I/O pin, amperes, when the datasheet publishes one. */
  absMaxPinCurrentA?: number;
  /**
   * The current per pin the output levels are characterised at and the datasheet does not ensure
   * beyond (AVR: the V_OH / V_OL test condition), amperes, when the datasheet states that limit.
   */
  testConditionPinCurrentA?: number;
  /** Absolute maximum DC current through the supply (VCC) and ground (GND) pins, amperes. */
  absMaxSupplyPinCurrentA?: number;
  /** Port-group sum limits (operating conditions), when the datasheet publishes them. */
  portGroups?: readonly PortGroupLimit[];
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
  // Table 5-3, maximum drive strength: V_OH >= 2.64 V at I_OH 40 mA; V_OL 0.495 V at I_OL 28 mA.
  // The literals the engine used before (esp32Gpio.ts R_DRIVE_HIGH/LOW_OHM).
  drive: { highV: 2.64, highA: 0.04, lowV: 0.495, lowA: 0.028 },
  // Table 5-3: I_IH / I_IL max 50 nA. Table 5-1 publishes no per-pin absolute maximum.
  inputLeakageA: 50e-9,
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

/**
 * Arduino Uno R3 (ATmega328P at VCC = 5 V). Sources, read from the fetched PDFs / files (not from
 * memory):
 *  [DS] Microchip, ATmega48A/PA/88A/PA/168A/PA/328/P Data Sheet Complete DS40002061B (2020),
 *       sha256 b9b9d83c...9320e. §29.1 / §30.1 "Absolute Maximum Ratings" (pp. 308, 322) and
 *       Table 30-1 "Common DC characteristics" (pp. 322-323). Rev. B prints the common DC table only
 *       in §30 (TA -40..105 degC); its rows are split by temperature and the TA = 85 degC rows are
 *       used here (the Uno is specified to 85 degC, A000066 §2.1).
 *  [UNO] Arduino, UNO R3 product reference manual A000066 (modified 10/12/2026), sha256
 *       0d8b2034...95d95: §2 "Power" 2.7-5.5 V, §5.1/5.2 header pinout (A4 = SDA, A5 = SCL).
 *  [VAR] Arduino AVR core 1.8.8, variants/standard/pins_arduino.h (sha256 d313845f...41631):
 *       Arduino pin -> port bit (digital_pin_to_port/bit_mask_PGM), PIN_A0..A5 = 14..19,
 *       digitalPinHasPWM = 3, 5, 6, 9, 10, 11, PIN_WIRE_SDA/SCL = 18/19.
 */
const UNO_VCC_V = 5;
/** [VAR] digital pins 0-7 = PD0-PD7, 8-13 = PB0-PB5, 14-19 (A0-A5) = PC0-PC5. */
const unoPad = (pin: number) =>
  pin < 8 ? `PD${pin}` : pin < 14 ? `PB${pin - 8}` : `PC${pin - 14}`;
/** Port bits `P<letter><from>` ... `P<letter><to>`. */
const port = (letter: string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `P${letter}${from + i}`);
/** [VAR] digitalPinHasPWM(p) for the ATmega328P. */
const UNO_PWM_PINS: ReadonlySet<number> = new Set([3, 5, 6, 9, 10, 11]);

export const ARDUINO_UNO_R3_BOARD: BoardDef = {
  id: 'board.arduino_uno_r3',
  mcu: 'avr',
  // [UNO] the board's 5 V rail; [DS] Table 30-1 is specified for VCC 1.8-5.5 V.
  vddV: UNO_VCC_V,
  logic: {
    // [DS] Table 30-1, V_IL max 0.3 VCC (VCC = 2.4-5.5 V, except XTAL1 and RESET): 1.5 V.
    vilV: 0.3 * UNO_VCC_V,
    // [DS] Table 30-1, V_IH min 0.6 VCC (VCC = 2.4-5.5 V, except XTAL1 and RESET): 3.0 V.
    vihV: 0.6 * UNO_VCC_V,
    // [DS] Table 30-1, V_OL max 0.9 V at I_OL = 20 mA, VCC = 5 V, TA = 85 degC.
    volV: 0.9,
    // [DS] Table 30-1, V_OH min 4.2 V at I_OH = -20 mA, VCC = 5 V, TA = 85 degC.
    vohV: 4.2,
  },
  // [DS] §30.1: voltage on any pin except RESET -0.5 V to VCC + 0.5 V (also V_IL min / V_IH max).
  padRangeV: { min: -0.5, max: UNO_VCC_V + 0.5 },
  // [DS] Table 30-1: R_PU I/O pin pull-up 20 kOhm min, 50 kOhm max; no typical is published.
  // UNVERIFIED model choice: 35 kOhm = the midpoint of that range (Phase 5 INPUT_PULLUP decides).
  pull: { modelOhm: 35_000, minOhm: 20_000, maxOhm: 50_000 },
  // [DS] Table 30-1 notes 3 and 4: the V_OH / V_OL rows are the test conditions (20 mA at
  // VCC = 5 V), and "pins are not ensured to source [sink] current greater than the listed test
  // condition". The chords: (5 - 4.2) / 0.02 = 40 Ohm high, 0.9 / 0.02 = 45 Ohm low.
  drive: { highV: 4.2, highA: 0.02, lowV: 0.9, lowA: 0.02 },
  // [DS] Table 30-1: I_IL / I_IH input leakage max 1 uA (VCC = 5.5 V, absolute value).
  inputLeakageA: 1e-6,
  // [DS] §29.1 / §30.1 (p. 322): DC current per I/O pin 40.0 mA (absolute maximum).
  absMaxPinCurrentA: 0.04,
  // [DS] Table 30-1 notes 3 and 4 (p. 323): "Pins are not ensured to source [sink] current greater
  // than the listed test condition" (20 mA at VCC = 5 V).
  testConditionPinCurrentA: 0.02,
  // [DS] §30.1 (p. 322): DC current VCC and GND pins 200.0 mA (absolute maximum).
  absMaxSupplyPinCurrentA: 0.2,
  // [DS] Table 30-1 notes 3 and 4 (p. 323), ATmega328/P rows, restricted to the pads the Uno offers
  // (ADC6, ADC7, RESET, XTAL1/2 are not on the header): sum of I_OH 150 mA for C0-C5, D0-D4 and for
  // B0-B5, D5-D7; sum of I_OL 100 mA for C0-C5, for B0-B5, D5-D7, and for D0-D4.
  portGroups: [
    { direction: 'source', pads: [...port('C', 0, 5), ...port('D', 0, 4)], maxA: 0.15 },
    { direction: 'source', pads: [...port('B', 0, 5), ...port('D', 5, 7)], maxA: 0.15 },
    { direction: 'sink', pads: port('C', 0, 5), maxA: 0.1 },
    { direction: 'sink', pads: [...port('B', 0, 5), ...port('D', 5, 7)], maxA: 0.1 },
    { direction: 'sink', pads: port('D', 0, 4), maxA: 0.1 },
  ],
  // [UNO] §5.1/5.2: D0-D13 and A0-A5 (GPIO). D0/D1 are also the USART to the USB bridge.
  // Capabilities are the Uno runtime's targets (PLAN-UNO Phases 4-5); the Uno is not in the
  // catalog yet, so no user can place it, and the runtime refuses what it does not implement.
  pins: Array.from({ length: 20 }, (_, pin): BoardPinDef => {
    const analog = pin >= 14;
    return {
      terminal: analog ? `a${pin - 14}` : `d${pin}`,
      mcuPin: pin,
      mcuPad: unoPad(pin),
      label: analog ? `A${pin - 14}` : `D${pin}`,
      digitalIn: true,
      digitalOut: true,
      analogIn: analog,
      pwm: UNO_PWM_PINS.has(pin),
      ...(pin === 18 ? { i2c: 'sda' as const } : pin === 19 ? { i2c: 'scl' as const } : {}),
      // [DS] §14.1 p. 84: "All port pins have individually selectable pull-up resistors"; no pull-down.
      pull: 'up',
    };
  }),
  sources: [
    'Microchip, ATmega48A/PA/88A/PA/168A/PA/328/P Data Sheet Complete DS40002061B (sha256 b9b9d83cda56a95d999ea8d54fe5a540748ae9020e5e7ae19b913d384ba9320e), §29.1/§30.1 Absolute Maximum Ratings, Table 30-1 Common DC characteristics (TA = 85 degC rows)',
    'Arduino, UNO R3 product reference manual A000066 (sha256 0d8b20345f6d13ebe701dd5f5d453cb886eea8cc02454ed03823a02a82c95d95), §2, §5.1, §5.2',
    'Arduino AVR core 1.8.8, variants/standard/pins_arduino.h (sha256 d313845f9916c1f21c8ba9848d40806f5caab52529ad510e81b3f15318441631)',
  ],
};

/** Every board TBI Lab defines, by id. */
export const BOARDS: Readonly<Record<BoardId, BoardDef>> = {
  'board.esp32_devkitc_wroom32': ESP32_DEVKITC_BOARD,
  'board.arduino_uno_r3': ARDUINO_UNO_R3_BOARD,
};

/** Boards defined as data before their catalog entry exists (none since Phase 7 S2a: the Uno is a catalog type, only its palette entry waits). */
export const BOARDS_NOT_IN_CATALOG: readonly BoardId[] = [];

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

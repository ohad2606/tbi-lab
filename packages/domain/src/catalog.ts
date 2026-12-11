/**
 * Component type definitions for the types Sprint 2 ships.
 *
 * Data, not code paths. Display text is referenced by translation KEY only; the app resolves
 * keys through its locale bundles. New types follow the approved component families of the PM-6
 * revision (product scope §6.0, 2026-10-06), each with a datasheet-sourced model.
 */

import type { ComponentTypeId, ParamValue, Point, UnitId } from './schema.js';
import { ESP32_DEVKITC_WROOM32, type BoardPin } from './boards/esp32DevkitcWroom32.js';
import { isBoardId } from './boards/boardDef.js';
import { FIRMWARE_ARTIFACTS, PROGRAM_FIRMWARE } from './firmware.js';

export interface TerminalDef {
  /** Language-neutral terminal id, persisted in connections and wire endpoints. */
  id: string;
  /** Position relative to the component origin at rotation 0, in schematic units. */
  offset: Point;
  labelKey: string;
}

/** Bourns PTV09A standard resistance table (datasheet REV. 01/25 p.1), ohms. */
export const POT_STANDARD_OHMS: readonly number[] = [
  1e3, 2e3, 5e3, 10e3, 20e3, 50e3, 100e3, 200e3, 500e3, 1e6,
];

export type ParamDef =
  | {
      kind: 'quantity';
      key: string;
      unit: UnitId;
      min: number;
      max: number;
      default: number;
      labelKey: string;
      /** May change while a simulation runs (mirrored as a live control, not a restart). */
      live?: boolean;
      /**
       * Sprint 10: the value is the part's SIMULATED ENVIRONMENT (the light on a photoresistor),
       * not a property of the part. Always live; the inspector groups it as an environment
       * control. `scale` picks the control's scale (illuminance spans decades: logarithmic).
       */
      environment?: { scale: 'linear' | 'log' };
      /**
       * Sprint POT-UNITS: a PART property (not the environment) that the inspector also offers
       * as a slider, e.g. a potentiometer's wiper position. Only on a `live` parameter.
       */
      slider?: { scale: 'linear' };
      /**
       * Sprint POT-UNITS (review M2): the value's resolution. Stored values must be whole
       * multiples of it (a potentiometer's position: 0.01 %), so no segment becomes vanishingly
       * small; anything else is refused by name (`off_grid`).
       */
      step?: number;
      /**
       * Sprint 25: the only values the part is made in (a manufacturer's standard table, e.g. the
       * PTV09A's 1-2-5 resistances), ascending, all within [min, max]. The inspector offers them
       * as a list; any other value is refused by the editor (`not_standard`) and by the engine.
       * Documents holding another value still open (nothing is migrated).
       */
      values?: readonly number[];
    }
  | {
      kind: 'boolean';
      key: string;
      default: boolean;
      labelKey: string;
      live?: boolean;
      /** Sprint 10: a simulated environment state (motion in front of a PIR sensor). */
      environment?: { scale?: never };
    }
  | {
      kind: 'enum';
      key: string;
      /** Language-neutral tokens; each has its own translation key. */
      options: { value: string; labelKey: string }[];
      default: string;
      labelKey: string;
      live?: boolean;
      environment?: never;
      /**
       * Sprint 19B: absent from a stored component means `default`, and it is stored only when
       * set to another value (so documents written before it existed, and documents that never
       * change it, stay exactly as they were: no schema change, no rollback effect).
       */
      optional?: true;
    };

export interface ComponentTypeDef {
  type: ComponentTypeId;
  typeVersion: number;
  /** Reference designator prefix used for automatic references (`R` -> R1, R2...). */
  refPrefix: string;
  nameKey: string;
  /** Symbol id rendered by the app. */
  symbol: string;
  terminals: TerminalDef[];
  params: ParamDef[];
  /** The terminal ties its net to the circuit reference (net role `ground`). */
  groundTerminal?: string;
  /** Search metadata keys; the full multilingual search is a later sprint. */
  aliases: string[];
  /**
   * The component has a momentary actuator whose state is TRANSIENT RUNTIME input only: it is
   * never stored in the project, never advances the revision and resets on Stop/reopen.
   */
  momentary?: boolean;
  /**
   * Sprint 10: the boolean parameter the part's on-canvas actuator toggles (a toggle switch's
   * position, the motion in front of a PIR sensor). A persistent, live edit.
   */
  toggleParam?: string;
  /**
   * Terminals that are normally left unwired (no "partially wired" warning): `all` for a board's
   * or a matrix's pins, or the listed ones (an RGB LED's channels, a relay's NO/NC).
   */
  optionalTerminals?: 'all' | readonly string[];
  /**
   * Sprint 10: false when the deployed ESP32 runtime (Session Host) does not know this type yet.
   * A project with an ESP32 board and such a part is refused at Run with a specific reason,
   * before any session starts; local circuits simulate it normally. Absent means supported.
   */
  mcuRuntime?: false;
  /**
   * Sprint 11 (R1): why `mcuRuntime` is false, when the reason is known and permanent for the
   * current runtime: `time_dependent` — the part's behaviour is defined over simulated time,
   * which the ESP32 runtime does not step (a capacitor). The product names that reason.
   */
  mcuRuntimeReason?: 'time_dependent';
}

/**
 * Classic ESP32 DevKitC geometry (Sprint 6). Header J2 runs down the left side and J3 down the
 * right side, in the board's own pin order, one grid step per header position. Only pins the
 * runtime supports (R1 capability map: digital I/O and input-only pads) and one GND are
 * connectable terminals; 3V3, 5V, EN, the other GND pins, the flash pins and the UART0 console
 * are drawn but not connectable, so no unsupported capability can be wired.
 */
export const BOARD_PIN_PITCH = 20;
export const BOARD_HALF_WIDTH = 60;
export function boardPinPosition(pin: Pick<BoardPin, 'header' | 'position'>): Point {
  const x = pin.header === 'J2' ? -(BOARD_HALF_WIDTH + 20) : BOARD_HALF_WIDTH + 20;
  return { x, y: -200 + BOARD_PIN_PITCH * pin.position };
}
/** The terminal id of a connectable board pin, or undefined if it is not connectable. */
export function boardTerminalId(pin: BoardPin): string | undefined {
  if (pin.gpio !== null && pin.simulatorSupport !== 'none') return `gpio${pin.gpio}`;
  if (pin.role === 'ground' && pin.header === 'J3' && pin.position === 1) return 'gnd';
  return undefined;
}
const ESP32_TERMINALS: TerminalDef[] = ESP32_DEVKITC_WROOM32.pins.flatMap((pin) => {
  const id = boardTerminalId(pin);
  // Pin names are technical silkscreen tokens (IO32, GND): `pin.<terminal>` in every locale.
  return id ? [{ id, offset: boardPinPosition(pin), labelKey: `pin.${id}` }] : [];
});

/**
 * Arduino Uno R3 header layout (PLAN-UNO Phase 7 S2 part 1; our own drawing, header positions after
 * reference/uno-mechanical.md D0 v1, snapped to the 20-unit grid: 1 header pitch = 20 world units;
 * the real 0.16 in gap between D7 and D8 is drawn as 40 units, analog and power headers keep the
 * real 0.2 in gap). Origin = board centre, x right, y down; the canvas is never mirrored.
 *
 * Connectable terminals: the 20 BoardDef pins (`d0`-`d13`, `a0`-`a5`, same ids as
 * `BoardPinDef.terminal`) and ONE ground, the GND beside D13 (`gnd`, catalog `groundTerminal`).
 * Every other pad (5V, 3V3, VIN, RESET, AREF, IOREF, NC, the SDA/SCL copies, the two further GND
 * pads) is drawn but has no terminal: the engine does not model it yet, so it cannot be wired.
 */
export interface UnoHeaderPad {
  /** Stable id of the pad (also the key of its accessible name). */
  id: string;
  /** Silkscreen text, language-neutral. */
  label: string;
  x: number;
  y: number;
  /** The catalog terminal on this pad, absent for a pad that is drawn but not simulated. */
  terminal?: string;
  pwm?: boolean;
}
export const UNO_TOP_Y = -200;
export const UNO_BOTTOM_Y = 200;
const UNO_PWM = new Set([3, 5, 6, 9, 10, 11]);
export const UNO_HEADER_PADS: readonly UnoHeaderPad[] = [
  ...Array.from({ length: 14 }, (_, d): UnoHeaderPad => ({
    id: `d${d}`,
    label: UNO_PWM.has(d) ? `~${d}` : String(d),
    // Header B: D7..D0 (x 100..240); header A: D8..D13 (x 60..-40) after the 40-unit gap.
    x: d < 8 ? 240 - 20 * d : 60 - 20 * (d - 8),
    y: UNO_TOP_Y,
    terminal: `d${d}`,
    pwm: UNO_PWM.has(d),
  })),
  { id: 'gnd', label: 'GND', x: -60, y: UNO_TOP_Y, terminal: 'gnd' },
  { id: 'aref', label: 'AREF', x: -80, y: UNO_TOP_Y },
  { id: 'sda', label: 'SDA', x: -100, y: UNO_TOP_Y },
  { id: 'scl', label: 'SCL', x: -120, y: UNO_TOP_Y },
  ...Array.from({ length: 6 }, (_, n): UnoHeaderPad => ({
    id: `a${n}`,
    label: `A${n}`,
    x: 140 + 20 * n,
    y: UNO_BOTTOM_Y,
    terminal: `a${n}`,
  })),
  { id: 'vin', label: 'VIN', x: 100, y: UNO_BOTTOM_Y },
  { id: 'gnd2', label: 'GND', x: 80, y: UNO_BOTTOM_Y },
  { id: 'gnd3', label: 'GND', x: 60, y: UNO_BOTTOM_Y },
  { id: '5v', label: '5V', x: 40, y: UNO_BOTTOM_Y },
  { id: '3v3', label: '3V3', x: 20, y: UNO_BOTTOM_Y },
  { id: 'reset', label: 'RESET', x: 0, y: UNO_BOTTOM_Y },
  { id: 'ioref', label: 'IOREF', x: -20, y: UNO_BOTTOM_Y },
  { id: 'nc', label: 'NC', x: -40, y: UNO_BOTTOM_Y },
];

const UNO_TERMINALS: TerminalDef[] = UNO_HEADER_PADS.flatMap((p) =>
  p.terminal ? [{ id: p.terminal, offset: { x: p.x, y: p.y }, labelKey: `pin.${p.terminal}` }] : [],
);

/**
 * 1088AS 8x8 LED matrix pin map (Velleman VMP502 info sheet): pin n (1..16) -> the row (cathode) or
 * column (anode) line it carries. Columns 1-8 are pins 13, 3, 4, 10, 6, 11, 15, 16; rows 1-8 are pins
 * 9, 14, 8, 12, 1, 7, 2, 5.
 */
export const MATRIX_1088AS_PINS: readonly string[] = [
  'r5',
  'r7',
  'c2',
  'c3',
  'r8',
  'c5',
  'r6',
  'r3', // pins 1-8
  'r1',
  'c4',
  'c6',
  'r4',
  'c1',
  'r2',
  'c7',
  'c8', // pins 9-16
];

/** Sprint 10 (PM-6 revision, V1-PRODUCT-SCOPE.md §6.0): one datasheet-sourced part per type. */
const SPRINT10_TYPES = {
  'component.rgb_led': {
    type: 'component.rgb_led',
    typeVersion: 1,
    refPrefix: 'D',
    nameKey: 'component.component.rgb_led.name',
    symbol: 'symbol.rgb_led',
    // Common cathode (the declared package): one anode per channel, the shared cathode.
    terminals: [
      { id: 'red', offset: { x: -40, y: -20 }, labelKey: 'terminal.red' },
      { id: 'green', offset: { x: -40, y: 0 }, labelKey: 'terminal.green' },
      { id: 'blue', offset: { x: -40, y: 20 }, labelKey: 'terminal.blue' },
      { id: 'cathode', offset: { x: 40, y: 0 }, labelKey: 'terminal.commonCathode' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [
          {
            value: 'model.rgb_led.kingbright_wp154a4sureqbfzgc',
            labelKey: 'model.rgb_led.kingbright_wp154a4sureqbfzgc',
          },
        ],
        default: 'model.rgb_led.kingbright_wp154a4sureqbfzgc',
        labelKey: 'param.model',
      },
    ],
    aliases: ['rgb', 'rgb led', 'full colour led'],
    optionalTerminals: ['red', 'green', 'blue'],
  },
  'component.photoresistor': {
    type: 'component.photoresistor',
    typeVersion: 1,
    refPrefix: 'LDR',
    nameKey: 'component.component.photoresistor.name',
    symbol: 'symbol.photoresistor',
    terminals: [
      { id: 'a', offset: { x: -40, y: 0 }, labelKey: 'terminal.a' },
      { id: 'b', offset: { x: 40, y: 0 }, labelKey: 'terminal.b' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [{ value: 'model.ldr.senba_gl5528', labelKey: 'model.ldr.senba_gl5528' }],
        default: 'model.ldr.senba_gl5528',
        labelKey: 'param.model',
      },
      {
        // The light falling on the cell: the simulated environment, not a part property.
        kind: 'quantity',
        key: 'illuminance',
        unit: 'lux',
        min: 1,
        max: 10000,
        default: 100,
        labelKey: 'param.illuminance',
        live: true,
        environment: { scale: 'log' },
      },
    ],
    aliases: ['ldr', 'photoresistor', 'light sensor', 'cds', 'gl5528'],
  },
  'component.buzzer': {
    type: 'component.buzzer',
    typeVersion: 1,
    refPrefix: 'BZ',
    nameKey: 'component.component.buzzer.name',
    symbol: 'symbol.buzzer',
    terminals: [
      { id: 'positive', offset: { x: -40, y: 0 }, labelKey: 'terminal.positive' },
      { id: 'negative', offset: { x: 40, y: 0 }, labelKey: 'terminal.negative' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [
          { value: 'model.buzzer.cui_cem_1205_ic', labelKey: 'model.buzzer.cui_cem_1205_ic' },
        ],
        default: 'model.buzzer.cui_cem_1205_ic',
        labelKey: 'param.model',
      },
    ],
    aliases: ['buzzer', 'beeper', 'sounder', 'active buzzer'],
  },
  /**
   * PLAN-UNO Phase 6 S3 (lesson EX-05, DEC-60(3)): a passive, externally driven piezo transducer,
   * Same Sky CPT-3095C-300 (datasheet 09/11/2024: 30 nF typ., 30 Vp-p max; red and black leads).
   * Open at DC; it sounds at the frequency the circuit drives it with (engine parts/piezo.ts).
   * Deliberately absent from CATALOG_ORDER and the palette until the melody lesson's UI slice.
   */
  'component.piezo_passive': {
    type: 'component.piezo_passive',
    typeVersion: 1,
    refPrefix: 'BZ',
    nameKey: 'component.component.piezo_passive.name',
    symbol: 'symbol.piezo',
    terminals: [
      { id: 'positive', offset: { x: -40, y: 0 }, labelKey: 'terminal.positive' },
      { id: 'negative', offset: { x: 40, y: 0 }, labelKey: 'terminal.negative' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [
          {
            value: 'model.piezo.same_sky_cpt_3095c_300',
            labelKey: 'model.piezo.same_sky_cpt_3095c_300',
          },
        ],
        default: 'model.piezo.same_sky_cpt_3095c_300',
        labelKey: 'param.model',
      },
    ],
    aliases: ['piezo', 'passive buzzer', 'piezo buzzer', 'transducer'],
  },
  /**
   * Sprint POT-UNITS (v5): a three-terminal potentiometer, Bourns PTV09A, linear taper (datasheet
   * PTV09.pdf REV. 01/25 p.1: 1 kΩ … 1 MΩ, ±20 %, 0.05 W, 20 VDC; pins 1/3 track ends, 2 wiper).
   * `position` is the wiper's place along the resistive track, 0 % at end A … 100 % at end B
   * (the fraction of the track resistance between A and the wiper), not the shaft angle.
   */
  'component.potentiometer': {
    type: 'component.potentiometer',
    typeVersion: 1,
    refPrefix: 'RV',
    nameKey: 'component.component.potentiometer.name',
    symbol: 'symbol.potentiometer',
    terminals: [
      { id: 'a', offset: { x: -40, y: 0 }, labelKey: 'terminal.potEndA' },
      { id: 'wiper', offset: { x: 0, y: -40 }, labelKey: 'terminal.wiper' },
      { id: 'b', offset: { x: 40, y: 0 }, labelKey: 'terminal.potEndB' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [
          {
            value: 'model.potentiometer.bourns_ptv09a_linear',
            labelKey: 'model.potentiometer.bourns_ptv09a_linear',
          },
        ],
        default: 'model.potentiometer.bourns_ptv09a_linear',
        labelKey: 'param.model',
      },
      {
        kind: 'quantity',
        key: 'resistance',
        unit: 'ohm',
        min: 1000,
        max: 1e6,
        default: 10_000,
        labelKey: 'param.totalResistance',
        // Sprint 25: the PTV09A's standard resistance table (Bourns datasheet REV. 01/25 p.1;
        // docs/sprints/s10-evidence/datasheets/FACTS.md §12): the 1-2-5 decades, codes 102 … 105.
        values: POT_STANDARD_OHMS,
      },
      {
        kind: 'quantity',
        key: 'position',
        unit: 'percent',
        min: 0,
        max: 100,
        default: 50,
        labelKey: 'param.wiperPosition',
        live: true,
        slider: { scale: 'linear' },
        step: 0.01,
      },
    ],
    // The wiper may be left unwired: a two-terminal variable resistor between A and B is a fixed
    // resistor, and a rheostat uses A (or B) and the wiper only.
    optionalTerminals: ['a', 'wiper', 'b'],
    aliases: ['pot', 'potentiometer', 'trimmer', 'rheostat', 'variable resistor', 'ptv09'],
  },
  'component.bjt_npn': {
    type: 'component.bjt_npn',
    typeVersion: 1,
    refPrefix: 'Q',
    nameKey: 'component.component.bjt_npn.name',
    symbol: 'symbol.bjt_npn',
    terminals: [
      { id: 'collector', offset: { x: 20, y: -40 }, labelKey: 'terminal.collector' },
      { id: 'base', offset: { x: -40, y: 0 }, labelKey: 'terminal.base' },
      { id: 'emitter', offset: { x: 20, y: 40 }, labelKey: 'terminal.emitter' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [{ value: 'model.bjt.fairchild_2n3904', labelKey: 'model.bjt.fairchild_2n3904' }],
        default: 'model.bjt.fairchild_2n3904',
        labelKey: 'param.model',
      },
    ],
    aliases: ['transistor', 'npn', 'bjt', '2n3904', 'טרנזיסטור'],
  },
  'sensor.pir_hc_sr501': {
    type: 'sensor.pir_hc_sr501',
    typeVersion: 1,
    refPrefix: 'U',
    nameKey: 'component.sensor.pir_hc_sr501.name',
    symbol: 'symbol.pir',
    // The module's header, in its pin order (GND, OUT, +V).
    terminals: [
      { id: 'gnd', offset: { x: -60, y: -20 }, labelKey: 'terminal.moduleGnd' },
      { id: 'out', offset: { x: -60, y: 0 }, labelKey: 'terminal.out' },
      { id: 'vcc', offset: { x: -60, y: 20 }, labelKey: 'terminal.vcc' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [{ value: 'model.pir.hc_sr501', labelKey: 'model.pir.hc_sr501' }],
        default: 'model.pir.hc_sr501',
        labelKey: 'param.model',
      },
      {
        // What is in front of the sensor: the simulated environment, not a part property.
        kind: 'boolean',
        key: 'motion',
        default: false,
        labelKey: 'param.motion',
        live: true,
        environment: {},
      },
    ],
    toggleParam: 'motion',
    aliases: ['pir', 'motion sensor', 'hc-sr501', 'חיישן תנועה'],
  },
  'sensor.hc_sr04': {
    type: 'sensor.hc_sr04',
    typeVersion: 1,
    refPrefix: 'U',
    nameKey: 'component.sensor.hc_sr04.name',
    symbol: 'symbol.ultrasonic',
    // The module's header, in its pin order (Vcc, Trig, Echo, GND).
    terminals: [
      { id: 'vcc', offset: { x: -60, y: -40 }, labelKey: 'terminal.vcc' },
      { id: 'trig', offset: { x: -60, y: -20 }, labelKey: 'terminal.trig' },
      { id: 'echo', offset: { x: -60, y: 0 }, labelKey: 'terminal.echo' },
      { id: 'gnd', offset: { x: -60, y: 20 }, labelKey: 'terminal.moduleGnd' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [{ value: 'model.ultrasonic.hc_sr04', labelKey: 'model.ultrasonic.hc_sr04' }],
        default: 'model.ultrasonic.hc_sr04',
        labelKey: 'param.model',
      },
      {
        // The distance to a flat target: the simulated environment, not a part property. The
        // range goes past the module's 2 cm - 4 m so out-of-range targets can be tried (no echo).
        kind: 'quantity',
        key: 'distance',
        unit: 'metre',
        min: 0.01,
        max: 5,
        default: 0.5,
        labelKey: 'param.distance',
        live: true,
        environment: { scale: 'linear' },
      },
      {
        kind: 'quantity',
        key: 'airTemperature',
        unit: 'celsius',
        min: -20,
        max: 50,
        default: 20,
        labelKey: 'param.airTemperature',
        live: true,
        environment: { scale: 'linear' },
      },
    ],
    aliases: ['hc-sr04', 'ultrasonic', 'distance sensor', 'sonar', 'חיישן מרחק', 'אולטרסוני'],
  },
  'sensor.dht22': {
    type: 'sensor.dht22',
    typeVersion: 1,
    refPrefix: 'U',
    nameKey: 'component.sensor.dht22.name',
    symbol: 'symbol.dht22',
    // The sensor's four pins, front view, left to right (VDD, DATA, NC, GND).
    terminals: [
      { id: 'vdd', offset: { x: -60, y: -40 }, labelKey: 'terminal.vdd' },
      { id: 'data', offset: { x: -60, y: -20 }, labelKey: 'terminal.data' },
      { id: 'nc', offset: { x: -60, y: 0 }, labelKey: 'terminal.notConnected' },
      { id: 'gnd', offset: { x: -60, y: 20 }, labelKey: 'terminal.moduleGnd' },
    ],
    optionalTerminals: ['nc'],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [{ value: 'model.humidity.am2302', labelKey: 'model.humidity.am2302' }],
        default: 'model.humidity.am2302',
        labelKey: 'param.model',
      },
      {
        kind: 'quantity',
        key: 'temperature',
        unit: 'celsius',
        min: -40,
        max: 80,
        default: 21.5,
        labelKey: 'param.temperature',
        live: true,
        environment: { scale: 'linear' },
      },
      {
        kind: 'quantity',
        key: 'humidity',
        unit: 'percent_rh',
        min: 0,
        max: 100,
        default: 55,
        labelKey: 'param.humidity',
        live: true,
        environment: { scale: 'linear' },
      },
    ],
    aliases: ['dht22', 'am2302', 'humidity', 'temperature sensor', 'לחות', 'חיישן טמפרטורה'],
  },
  'display.lcd1602_i2c': {
    type: 'display.lcd1602_i2c',
    typeVersion: 1,
    refPrefix: 'DS',
    nameKey: 'component.display.lcd1602_i2c.name',
    symbol: 'symbol.lcd_i2c',
    // The PCF8574 backpack's header, in its pin order (GND, VCC, SDA, SCL).
    terminals: [
      { id: 'gnd', offset: { x: -80, y: -40 }, labelKey: 'terminal.moduleGnd' },
      { id: 'vcc', offset: { x: -80, y: -20 }, labelKey: 'terminal.vcc' },
      { id: 'sda', offset: { x: -80, y: 0 }, labelKey: 'terminal.sda' },
      { id: 'scl', offset: { x: -80, y: 20 }, labelKey: 'terminal.scl' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [{ value: 'model.lcd.lcd1602_pcf8574', labelKey: 'model.lcd.lcd1602_pcf8574' }],
        default: 'model.lcd.lcd1602_pcf8574',
        labelKey: 'param.model',
      },
      {
        // PCF8574 A2..A0 jumpers: 7-bit address 0x20-0x27 (NXP PCF8574 p.5). Technical tokens.
        kind: 'enum',
        key: 'address',
        options: [0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27].map((a) => ({
          value: `i2c.0x${a.toString(16)}`,
          labelKey: `i2c.0x${a.toString(16)}`,
        })),
        default: 'i2c.0x27',
        labelKey: 'param.i2cAddress',
      },
    ],
    aliases: ['lcd', 'lcd1602', '16x2', 'i2c lcd', 'pcf8574', 'hd44780', 'צג', 'מסך'],
  },
  'component.servo_sg90': {
    type: 'component.servo_sg90',
    typeVersion: 1,
    refPrefix: 'M',
    nameKey: 'component.component.servo_sg90.name',
    symbol: 'symbol.servo',
    // The servo's three-wire lead, in its connector order (brown GND, red +V, orange signal).
    terminals: [
      { id: 'gnd', offset: { x: -60, y: -20 }, labelKey: 'terminal.moduleGnd' },
      { id: 'vcc', offset: { x: -60, y: 0 }, labelKey: 'terminal.vcc' },
      { id: 'signal', offset: { x: -60, y: 20 }, labelKey: 'terminal.servoSignal' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [{ value: 'model.servo.sg90', labelKey: 'model.servo.sg90' }],
        default: 'model.servo.sg90',
        labelKey: 'param.model',
      },
    ],
    aliases: ['servo', 'sg90', 'micro servo', 'motor', 'סרוו', 'מנוע סרוו', 'מנוע'],
  },
  'display.led_matrix_8x8': {
    type: 'display.led_matrix_8x8',
    typeVersion: 1,
    refPrefix: 'DS',
    nameKey: 'component.display.led_matrix_8x8.name',
    symbol: 'symbol.led_matrix',
    // The package's 16 pins as on the part: 1-8 along the front edge (left to right), 9-16 back
    // along the rear edge (DIP numbering), each the row (dot cathodes) or column (dot anodes) line
    // the 1088AS pin map gives it. Terminal ids name the LINE (r1..r8, c1..c8).
    terminals: MATRIX_1088AS_PINS.map((line, k) => {
      const n = k + 1;
      const front = n <= 8;
      const col = front ? n - 1 : 16 - n;
      return {
        id: line,
        offset: { x: -80 + 20 * col, y: front ? 140 : -140 },
        labelKey: line.startsWith('r')
          ? `terminal.row${line.slice(1)}`
          : `terminal.col${line.slice(1)}`,
      };
    }),
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [
          { value: 'model.led_matrix.oasis_1088as', labelKey: 'model.led_matrix.oasis_1088as' },
        ],
        default: 'model.led_matrix.oasis_1088as',
        labelKey: 'param.model',
      },
    ],
    aliases: ['led matrix', 'matrix', 'dot matrix', '1088as', '8x8'],
    optionalTerminals: 'all',
    mcuRuntime: false,
  },
  'component.capacitor': {
    type: 'component.capacitor',
    typeVersion: 1,
    refPrefix: 'C',
    nameKey: 'component.component.capacitor.name',
    symbol: 'symbol.capacitor',
    terminals: [
      { id: 'a', offset: { x: -40, y: 0 }, labelKey: 'terminal.a' },
      { id: 'b', offset: { x: 40, y: 0 }, labelKey: 'terminal.b' },
    ],
    // An ideal, non-polarised capacitor (engine: Capacitor). Its circuit runs time-stepped.
    params: [
      {
        kind: 'quantity',
        key: 'capacitance',
        unit: 'farad',
        min: 1e-9,
        max: 0.01,
        default: 100e-6,
        labelKey: 'param.capacitance',
      },
      {
        // A design value like a resistance: exceeding it is a rating warning.
        kind: 'quantity',
        key: 'ratedVoltage',
        unit: 'volt',
        min: 1,
        max: 1000,
        default: 16,
        labelKey: 'param.ratedVoltage',
      },
    ],
    aliases: ['capacitor', 'cap', 'קבל'],
    mcuRuntime: false,
    mcuRuntimeReason: 'time_dependent',
  },
  'component.relay': {
    type: 'component.relay',
    typeVersion: 1,
    refPrefix: 'K',
    nameKey: 'component.component.relay.name',
    symbol: 'symbol.relay',
    // Coil side (left) and contact side (right) are separate circuits, as in the part.
    terminals: [
      { id: 'coil1', offset: { x: -60, y: -20 }, labelKey: 'terminal.coil1' },
      { id: 'coil2', offset: { x: -60, y: 20 }, labelKey: 'terminal.coil2' },
      { id: 'com', offset: { x: 20, y: 40 }, labelKey: 'terminal.com' },
      { id: 'no', offset: { x: 60, y: 0 }, labelKey: 'terminal.no' },
      { id: 'nc', offset: { x: 60, y: -20 }, labelKey: 'terminal.nc' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [
          {
            value: 'model.relay.songle_srd_05vdc_sl_c',
            labelKey: 'model.relay.songle_srd_05vdc_sl_c',
          },
        ],
        default: 'model.relay.songle_srd_05vdc_sl_c',
        labelKey: 'param.model',
      },
    ],
    aliases: ['relay', 'spdt relay', 'srd-05vdc', 'ממסר', 'ריליי'],
    optionalTerminals: ['no', 'nc'],
  },
} satisfies Partial<Record<ComponentTypeId, ComponentTypeDef>>;

/**
 * Sprint 19B (Exploration Foundation L1): single logic gates, TI SN74LVC1G series (SOT-23-5),
 * with real V_CC and GND pins. Every electrical figure is in the engine's device card
 * (packages/engine/src/logic/lvc1g.ts), cited to the datasheet revision.
 */
const LOGIC_TYPES = {
  'logic.gate_and': {
    type: 'logic.gate_and',
    typeVersion: 1,
    refPrefix: 'U',
    nameKey: 'component.logic.gate_and.name',
    symbol: 'symbol.gate_and',
    // Inputs left, output right, the part's own supply pins top (V_CC) and bottom (GND).
    terminals: [
      { id: 'a', offset: { x: -40, y: -20 }, labelKey: 'terminal.logic_a' },
      { id: 'b', offset: { x: -40, y: 20 }, labelKey: 'terminal.logic_b' },
      { id: 'y', offset: { x: 40, y: 0 }, labelKey: 'terminal.logic_y' },
      { id: 'vcc', offset: { x: 0, y: -40 }, labelKey: 'terminal.vcc' },
      { id: 'gnd', offset: { x: 0, y: 40 }, labelKey: 'terminal.logic_gnd' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [{ value: 'model.logic.sn74lvc1g08', labelKey: 'model.logic.sn74lvc1g08' }],
        default: 'model.logic.sn74lvc1g08',
        labelKey: 'param.model',
      },
    ],
    aliases: ['and gate', '2-input and', '74lvc1g08', 'שער and', 'שער וגם'],
  },
  'logic.gate_nand': {
    type: 'logic.gate_nand',
    typeVersion: 1,
    refPrefix: 'U',
    nameKey: 'component.logic.gate_nand.name',
    symbol: 'symbol.gate_nand',
    // Inputs left, output right, the part's own supply pins top (V_CC) and bottom (GND).
    terminals: [
      { id: 'a', offset: { x: -40, y: -20 }, labelKey: 'terminal.logic_a' },
      { id: 'b', offset: { x: -40, y: 20 }, labelKey: 'terminal.logic_b' },
      { id: 'y', offset: { x: 40, y: 0 }, labelKey: 'terminal.logic_y' },
      { id: 'vcc', offset: { x: 0, y: -40 }, labelKey: 'terminal.vcc' },
      { id: 'gnd', offset: { x: 0, y: 40 }, labelKey: 'terminal.logic_gnd' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [{ value: 'model.logic.sn74lvc1g00', labelKey: 'model.logic.sn74lvc1g00' }],
        default: 'model.logic.sn74lvc1g00',
        labelKey: 'param.model',
      },
    ],
    aliases: ['nand gate', '74lvc1g00', 'שער nand'],
  },
  'logic.gate_or': {
    type: 'logic.gate_or',
    typeVersion: 1,
    refPrefix: 'U',
    nameKey: 'component.logic.gate_or.name',
    symbol: 'symbol.gate_or',
    // Inputs left, output right, the part's own supply pins top (V_CC) and bottom (GND).
    terminals: [
      { id: 'a', offset: { x: -40, y: -20 }, labelKey: 'terminal.logic_a' },
      { id: 'b', offset: { x: -40, y: 20 }, labelKey: 'terminal.logic_b' },
      { id: 'y', offset: { x: 40, y: 0 }, labelKey: 'terminal.logic_y' },
      { id: 'vcc', offset: { x: 0, y: -40 }, labelKey: 'terminal.vcc' },
      { id: 'gnd', offset: { x: 0, y: 40 }, labelKey: 'terminal.logic_gnd' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [{ value: 'model.logic.sn74lvc1g32', labelKey: 'model.logic.sn74lvc1g32' }],
        default: 'model.logic.sn74lvc1g32',
        labelKey: 'param.model',
      },
    ],
    aliases: ['or gate', '74lvc1g32', 'שער or', 'שער או'],
  },
  'logic.gate_nor': {
    type: 'logic.gate_nor',
    typeVersion: 1,
    refPrefix: 'U',
    nameKey: 'component.logic.gate_nor.name',
    symbol: 'symbol.gate_nor',
    // Inputs left, output right, the part's own supply pins top (V_CC) and bottom (GND).
    terminals: [
      { id: 'a', offset: { x: -40, y: -20 }, labelKey: 'terminal.logic_a' },
      { id: 'b', offset: { x: -40, y: 20 }, labelKey: 'terminal.logic_b' },
      { id: 'y', offset: { x: 40, y: 0 }, labelKey: 'terminal.logic_y' },
      { id: 'vcc', offset: { x: 0, y: -40 }, labelKey: 'terminal.vcc' },
      { id: 'gnd', offset: { x: 0, y: 40 }, labelKey: 'terminal.logic_gnd' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [{ value: 'model.logic.sn74lvc1g02', labelKey: 'model.logic.sn74lvc1g02' }],
        default: 'model.logic.sn74lvc1g02',
        labelKey: 'param.model',
      },
    ],
    aliases: ['nor gate', '74lvc1g02', 'שער nor', 'שער לא-או'],
  },
  'logic.gate_xor': {
    type: 'logic.gate_xor',
    typeVersion: 1,
    refPrefix: 'U',
    nameKey: 'component.logic.gate_xor.name',
    symbol: 'symbol.gate_xor',
    // Inputs left, output right, the part's own supply pins top (V_CC) and bottom (GND).
    terminals: [
      { id: 'a', offset: { x: -40, y: -20 }, labelKey: 'terminal.logic_a' },
      { id: 'b', offset: { x: -40, y: 20 }, labelKey: 'terminal.logic_b' },
      { id: 'y', offset: { x: 40, y: 0 }, labelKey: 'terminal.logic_y' },
      { id: 'vcc', offset: { x: 0, y: -40 }, labelKey: 'terminal.vcc' },
      { id: 'gnd', offset: { x: 0, y: 40 }, labelKey: 'terminal.logic_gnd' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [{ value: 'model.logic.sn74lvc1g86', labelKey: 'model.logic.sn74lvc1g86' }],
        default: 'model.logic.sn74lvc1g86',
        labelKey: 'param.model',
      },
    ],
    aliases: ['xor gate', 'exclusive or', '74lvc1g86', 'שער xor', 'שער או בלעדי'],
  },
  'logic.gate_not': {
    type: 'logic.gate_not',
    typeVersion: 1,
    refPrefix: 'U',
    nameKey: 'component.logic.gate_not.name',
    symbol: 'symbol.gate_not',
    // Inputs left, output right, the part's own supply pins top (V_CC) and bottom (GND).
    terminals: [
      { id: 'a', offset: { x: -40, y: 0 }, labelKey: 'terminal.logic_a' },
      { id: 'y', offset: { x: 40, y: 0 }, labelKey: 'terminal.logic_y' },
      { id: 'vcc', offset: { x: 0, y: -40 }, labelKey: 'terminal.vcc' },
      { id: 'gnd', offset: { x: 0, y: 40 }, labelKey: 'terminal.logic_gnd' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [{ value: 'model.logic.sn74lvc1g04', labelKey: 'model.logic.sn74lvc1g04' }],
        default: 'model.logic.sn74lvc1g04',
        labelKey: 'param.model',
      },
    ],
    aliases: ['not gate', 'inverter', '74lvc1g04', 'מהפך', 'שער not'],
  },
  /**
   * Exploration Foundation L3: TI SN74LVC08A, four 2-input AND gates sharing one supply. The
   * terminals follow the datasheet pin map (SCAS283W Table 4-1, 14-pin D/PW): pins 1–7 down the
   * left side, 8–14 up the right side (the package's top view), V_CC pin 14, GND pin 7.
   */
  'logic.quad_and': {
    type: 'logic.quad_and',
    typeVersion: 1,
    refPrefix: 'U',
    nameKey: 'component.logic.quad_and.name',
    symbol: 'symbol.quad_and',
    // An unused gate's OUTPUT may be left open; its inputs may not (the engine refuses them).
    optionalTerminals: ['y1', 'y2', 'y3', 'y4'],
    terminals: [
      { id: 'a1', offset: { x: -60, y: -60 }, labelKey: 'terminal.logic_a1' },
      { id: 'b1', offset: { x: -60, y: -40 }, labelKey: 'terminal.logic_b1' },
      { id: 'y1', offset: { x: -60, y: -20 }, labelKey: 'terminal.logic_y1' },
      { id: 'a2', offset: { x: -60, y: 0 }, labelKey: 'terminal.logic_a2' },
      { id: 'b2', offset: { x: -60, y: 20 }, labelKey: 'terminal.logic_b2' },
      { id: 'y2', offset: { x: -60, y: 40 }, labelKey: 'terminal.logic_y2' },
      { id: 'gnd', offset: { x: -60, y: 60 }, labelKey: 'terminal.logic_gnd' },
      { id: 'y3', offset: { x: 60, y: 60 }, labelKey: 'terminal.logic_y3' },
      { id: 'a3', offset: { x: 60, y: 40 }, labelKey: 'terminal.logic_a3' },
      { id: 'b3', offset: { x: 60, y: 20 }, labelKey: 'terminal.logic_b3' },
      { id: 'y4', offset: { x: 60, y: 0 }, labelKey: 'terminal.logic_y4' },
      { id: 'a4', offset: { x: 60, y: -20 }, labelKey: 'terminal.logic_a4' },
      { id: 'b4', offset: { x: 60, y: -40 }, labelKey: 'terminal.logic_b4' },
      { id: 'vcc', offset: { x: 60, y: -60 }, labelKey: 'terminal.vcc' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        options: [{ value: 'model.logic.sn74lvc08a', labelKey: 'model.logic.sn74lvc08a' }],
        default: 'model.logic.sn74lvc08a',
        labelKey: 'param.model',
      },
    ],
    aliases: ['quad and', '74lvc08', '74lvc08a', 'and ic', 'שער and', 'רכיב לוגי'],
  },
} satisfies Partial<Record<ComponentTypeId, ComponentTypeDef>>;

export const CATALOG: Record<ComponentTypeId, ComponentTypeDef> = {
  ...LOGIC_TYPES,
  ...SPRINT10_TYPES,
  'instrument.lab_psu': {
    type: 'instrument.lab_psu',
    typeVersion: 1,
    refPrefix: 'PSU',
    nameKey: 'component.instrument.lab_psu.name',
    symbol: 'symbol.lab_psu',
    terminals: [
      { id: 'positive', offset: { x: 40, y: -20 }, labelKey: 'terminal.positive' },
      { id: 'negative', offset: { x: 40, y: 20 }, labelKey: 'terminal.negative' },
    ],
    params: [
      {
        kind: 'quantity',
        key: 'setpointVoltage',
        unit: 'volt',
        min: 0,
        max: 30,
        default: 5,
        labelKey: 'param.setpointVoltage',
        live: true,
      },
      {
        kind: 'quantity',
        key: 'currentLimit',
        unit: 'ampere',
        min: 0.001,
        max: 5,
        default: 0.1,
        labelKey: 'param.currentLimit',
        live: true,
      },
      {
        kind: 'boolean',
        key: 'outputEnabled',
        // A newly created supply is ready to power the circuit (Product Alpha maintenance).
        // Stored projects keep their own value: defaults apply only to new components.
        default: true,
        labelKey: 'param.outputEnabled',
        live: true,
      },
    ],
    aliases: ['psu', 'power supply'],
  },
  'component.ground': {
    type: 'component.ground',
    typeVersion: 1,
    refPrefix: 'GND',
    nameKey: 'component.component.ground.name',
    symbol: 'symbol.ground',
    terminals: [{ id: 'ref', offset: { x: 0, y: -20 }, labelKey: 'terminal.ref' }],
    params: [],
    groundTerminal: 'ref',
    aliases: ['gnd', '0V'],
  },
  'component.resistor': {
    type: 'component.resistor',
    typeVersion: 1,
    refPrefix: 'R',
    nameKey: 'component.component.resistor.name',
    symbol: 'symbol.resistor',
    terminals: [
      { id: 'a', offset: { x: -40, y: 0 }, labelKey: 'terminal.a' },
      { id: 'b', offset: { x: 40, y: 0 }, labelKey: 'terminal.b' },
    ],
    params: [
      {
        kind: 'quantity',
        key: 'resistance',
        unit: 'ohm',
        min: 0.001,
        max: 1e9,
        default: 1000,
        labelKey: 'param.resistance',
      },
      // Sprint 19B (F2): the power rating, from a verified datasheet series (engine
      // resistorRating.ts); ¼ W by default. Optional: absent = the default.
      {
        kind: 'enum',
        key: 'powerRating',
        options: [
          { value: 'model.resistor.koa_cf_1_4', labelKey: 'model.resistor.koa_cf_1_4' },
          { value: 'model.resistor.koa_cfs_1_2', labelKey: 'model.resistor.koa_cfs_1_2' },
        ],
        default: 'model.resistor.koa_cf_1_4',
        labelKey: 'param.powerRating',
        optional: true,
      },
    ],
    aliases: ['res'],
  },
  'component.led': {
    type: 'component.led',
    typeVersion: 1,
    refPrefix: 'D',
    nameKey: 'component.component.led.name',
    symbol: 'symbol.led',
    terminals: [
      { id: 'anode', offset: { x: -40, y: 0 }, labelKey: 'terminal.anode' },
      { id: 'cathode', offset: { x: 40, y: 0 }, labelKey: 'terminal.cathode' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        // The curated list holds only datasheet-sourced model cards (product scope §6.1).
        options: [
          { value: 'model.led.vishay_tlhr5400', labelKey: 'model.led.vishay_tlhr5400' },
          // Sprint 10: the approved additional colour cards (§6.1 LED row), datasheet-sourced.
          { value: 'model.led.vishay_tlhy5400', labelKey: 'model.led.vishay_tlhy5400' },
          { value: 'model.led.vishay_tlhg4900', labelKey: 'model.led.vishay_tlhg4900' },
        ],
        default: 'model.led.vishay_tlhr5400',
        labelKey: 'param.model',
      },
    ],
    aliases: ['led', 'light'],
  },
  'component.diode': {
    type: 'component.diode',
    typeVersion: 1,
    refPrefix: 'D',
    nameKey: 'component.component.diode.name',
    symbol: 'symbol.diode',
    terminals: [
      { id: 'anode', offset: { x: -40, y: 0 }, labelKey: 'terminal.anode' },
      { id: 'cathode', offset: { x: 40, y: 0 }, labelKey: 'terminal.cathode' },
    ],
    params: [
      {
        kind: 'enum',
        key: 'model',
        // Datasheet-sourced card only (packages/engine/PROVENANCE.md).
        options: [{ value: 'model.diode.vishay_1n4148', labelKey: 'model.diode.vishay_1n4148' }],
        default: 'model.diode.vishay_1n4148',
        labelKey: 'param.model',
      },
    ],
    aliases: ['diode', '1n4148'],
  },
  'component.push_button': {
    type: 'component.push_button',
    typeVersion: 1,
    refPrefix: 'SW',
    nameKey: 'component.component.push_button.name',
    symbol: 'symbol.push_button',
    terminals: [
      { id: 'a', offset: { x: -40, y: 0 }, labelKey: 'terminal.a' },
      { id: 'b', offset: { x: 40, y: 0 }, labelKey: 'terminal.b' },
    ],
    // Normally open, momentary SPST. Its pressed state is runtime input, not a parameter.
    params: [],
    momentary: true,
    aliases: ['button', 'push button', 'momentary'],
  },
  'component.toggle_switch': {
    type: 'component.toggle_switch',
    typeVersion: 1,
    refPrefix: 'SW',
    nameKey: 'component.component.toggle_switch.name',
    symbol: 'symbol.toggle_switch',
    terminals: [
      { id: 'a', offset: { x: -40, y: 0 }, labelKey: 'terminal.a' },
      { id: 'b', offset: { x: 40, y: 0 }, labelKey: 'terminal.b' },
    ],
    // SPST. Its position is persistent project state and a live control while running.
    params: [
      { kind: 'boolean', key: 'closed', default: false, labelKey: 'param.closed', live: true },
    ],
    toggleParam: 'closed',
    aliases: ['switch', 'toggle', 'spst'],
  },
  'board.esp32_devkitc_wroom32': {
    type: 'board.esp32_devkitc_wroom32',
    typeVersion: 1,
    refPrefix: 'U',
    nameKey: 'component.board.esp32_devkitc_wroom32.name',
    symbol: 'symbol.esp32_devkitc',
    terminals: ESP32_TERMINALS,
    params: [
      {
        // What the board runs: its authored program (`program`, Sprint 7: the current build of
        // `programs[boardId]`), or a pinned reference image by content identity (sha256; examples,
        // tests and engineering). Not live: changing it while running is structural (Stop first).
        kind: 'enum',
        key: 'firmware',
        options: [
          { value: PROGRAM_FIRMWARE, labelKey: 'firmware.program' },
          ...FIRMWARE_ARTIFACTS.map((f) => ({ value: f.sha256, labelKey: f.nameKey })),
        ],
        default: PROGRAM_FIRMWARE,
        labelKey: 'param.firmware',
      },
    ],
    // The board GND is the circuit reference the runtime drives its pads against.
    groundTerminal: 'gnd',
    aliases: ['esp32', 'devkit', 'mcu', 'wroom'],
    optionalTerminals: 'all',
  },
  'board.arduino_uno_r3': {
    type: 'board.arduino_uno_r3',
    typeVersion: 1,
    refPrefix: 'U',
    nameKey: 'component.board.arduino_uno_r3.name',
    symbol: 'symbol.arduino_uno',
    terminals: UNO_TERMINALS,
    // The program is the student's (S2b); no firmware choice. GND is the circuit reference.
    params: [],
    groundTerminal: 'gnd',
    aliases: ['uno', 'arduino'],
    optionalTerminals: 'all',
  },
};

/** Palette order. The Uno is not listed: the app adds it to the palette only under the Uno dev flag (DEC-66). */
export const CATALOG_ORDER: readonly ComponentTypeId[] = [
  'instrument.lab_psu',
  'component.ground',
  'component.resistor',
  'component.led',
  'component.diode',
  'component.push_button',
  'component.toggle_switch',
  'component.rgb_led',
  'component.photoresistor',
  'component.buzzer',
  'component.relay',
  'component.bjt_npn',
  'sensor.pir_hc_sr501',
  'display.led_matrix_8x8',
  'component.capacitor',
  'sensor.hc_sr04',
  'sensor.dht22',
  'display.lcd1602_i2c',
  'component.servo_sg90',
  'logic.gate_and',
  'logic.gate_nand',
  'logic.gate_or',
  'logic.gate_nor',
  'logic.gate_xor',
  'logic.gate_not',
  'logic.quad_and',
  'component.potentiometer',
  'board.esp32_devkitc_wroom32',
];

/** The value on a quantity's grid nearest to `v` (itself when the parameter has no step). */
export function snapToStep(def: { step?: number }, v: number): number {
  if (!def.step) return v;
  const decimals = Math.max(0, Math.round(-Math.log10(def.step)));
  return Number((Math.round(v / def.step) * def.step).toFixed(decimals));
}

/** Whether `v` is exactly on the quantity's grid (always true without a step). */
export function onStep(def: { step?: number }, v: number): boolean {
  return !def.step || snapToStep(def, v) === v;
}

export function isComponentType(type: string): type is ComponentTypeId {
  return Object.prototype.hasOwnProperty.call(CATALOG, type);
}

export function getTypeDef(type: string): ComponentTypeDef | undefined {
  return isComponentType(type) ? CATALOG[type] : undefined;
}

export function defaultParams(def: ComponentTypeDef): Record<string, ParamValue> {
  const params: Record<string, ParamValue> = {};
  for (const p of def.params) {
    if (p.kind === 'enum' && p.optional) continue; // absent = default (Sprint 19B)
    params[p.key] = p.kind === 'quantity' ? { value: p.default, unit: p.unit } : p.default;
  }
  return params;
}

/**
 * Sprint 10 product rule: a part is offered for a board project only when the board's runtime can
 * simulate it honestly. Why `type` cannot be placed in `doc` right now, or null:
 * - `part_needs_runtime`: the project has a Classic ESP32 and the part is not supported by the
 *   ESP32 runtime yet (catalog `mcuRuntime: false`);
 * - `board_needs_runtime`: `type` is the ESP32 board and the project already holds such parts.
 * Sprint 11: when the reason is the part's time-dependent behaviour (`mcuRuntimeReason`), the
 * block says so (`part_time_dependent`, `board_time_dependent`).
 * Local circuits (no board) can use every part.
 */
export type PlacementBlock =
  'part_needs_runtime' | 'board_needs_runtime' | 'part_time_dependent' | 'board_time_dependent';

export function placementBlock(
  doc: { components: readonly { type: ComponentTypeId }[] },
  type: ComponentTypeId,
): PlacementBlock | null {
  const isBoard = (t: ComponentTypeId) => isBoardId(t);
  const timed = (t: ComponentTypeId) => CATALOG[t].mcuRuntimeReason === 'time_dependent';
  if (CATALOG[type].mcuRuntime === false && doc.components.some((c) => isBoard(c.type)))
    return timed(type) ? 'part_time_dependent' : 'part_needs_runtime';
  if (isBoard(type)) {
    const held = doc.components.filter((c) => CATALOG[c.type].mcuRuntime === false);
    if (held.length)
      return held.every((c) => timed(c.type)) ? 'board_time_dependent' : 'board_needs_runtime';
  }
  return null;
}

/** Sprint 19B: a parameter's effective value (an optional parameter absent = its default). */
export function paramValue(
  params: Readonly<Record<string, ParamValue>>,
  def: ParamDef,
): ParamValue {
  const v = params[def.key];
  return v === undefined && def.kind === 'enum' && def.optional ? def.default : v!;
}

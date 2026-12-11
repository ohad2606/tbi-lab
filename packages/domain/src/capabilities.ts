/**
 * What runs on the Classic ESP32 in TBI Lab V1 (Sprint 13 H1): one registry the product's
 * "supported / unsupported" panel is generated from, so the panel cannot drift from what the
 * product actually does.
 *
 * - Firmware facilities: every facility the build service can name in a feature report
 *   (`runtime/builder/features.ts`; a runtime test keeps the two in sync), plus the facilities
 *   that run. A facility gated by a runtime capability (I2C) is supported only on a runtime that
 *   announces it (Runtime v2).
 * - Parts: derived from the catalog (`mcuRuntime`, `mcuRuntimeReason`), never listed by hand.
 * - Timing: the V1 timing contract (docs/runtime/RUNTIME-V2-LIMITATIONS.md), in product words.
 * - Session limits: the runtime refusal codes a user can meet while the product works as designed.
 *
 * Identifiers only; all text is in the message catalogs (`capabilities.*`, `build.feature.*`).
 */
import { CATALOG, CATALOG_ORDER } from './catalog.js';
import type { ComponentTypeId } from './schema.js';

export type CapabilityStatus = 'supported' | 'limited' | 'unsupported';

export interface FirmwareFacility {
  /** The id; for refused facilities, the build service's feature code (`build.feature.<id>`). */
  id: string;
  status: CapabilityStatus;
  /** The build service refuses a Run with this facility (it appears in feature reports). */
  refusedByBuild: boolean;
  /** Supported only on a runtime announcing this bridge capability. */
  requiresRuntime?: string;
}

/** In panel order: what runs first, then limits, then what is refused. */
export const FIRMWARE_FACILITIES: readonly FirmwareFacility[] = [
  { id: 'digital_io', status: 'supported', refusedByBuild: false },
  { id: 'serial', status: 'supported', refusedByBuild: false },
  { id: 'preferences', status: 'supported', refusedByBuild: false },
  { id: 'i2c', status: 'supported', refusedByBuild: false, requiresRuntime: 'i2c' },
  { id: 'timing', status: 'limited', refusedByBuild: false },
  { id: 'dual_core', status: 'limited', refusedByBuild: false },
  // R4: LEDC PWM on Runtime v3 (capability `pwm`); limited: duty 0 driving a load, loads that do not
  // settle instantly and LEDC modes the runtime cannot represent are refused at Run time.
  { id: 'pwm', status: 'limited', refusedByBuild: false, requiresRuntime: 'pwm' },
  // Sprint 25: edge interrupts on Runtime v5 (capability `gpio-irq`); limited: level, NMI, SDIO
  // and wake-up interrupts are refused at Run time. Without `gpio-irq` every interrupt is refused.
  { id: 'interrupt', status: 'limited', refusedByBuild: false, requiresRuntime: 'gpio-irq' },
  { id: 'internal_pull', status: 'unsupported', refusedByBuild: true },
  { id: 'adc', status: 'unsupported', refusedByBuild: true },
  { id: 'dac', status: 'unsupported', refusedByBuild: true },
  { id: 'touch', status: 'unsupported', refusedByBuild: true },
  { id: 'spi', status: 'unsupported', refusedByBuild: true },
  { id: 'wifi', status: 'unsupported', refusedByBuild: true },
  { id: 'bluetooth', status: 'unsupported', refusedByBuild: true },
  { id: 'sleep', status: 'unsupported', refusedByBuild: true },
  { id: 'drive_strength', status: 'unsupported', refusedByBuild: true },
  { id: 'pwm_advanced', status: 'unsupported', refusedByBuild: true },
  { id: 'restart', status: 'unsupported', refusedByBuild: true },
  // Sprint 18 (F-17C-1): CPU clock changes stall the emulator; refused at Build.
  { id: 'cpu_frequency', status: 'unsupported', refusedByBuild: true },
  { id: 'library', status: 'unsupported', refusedByBuild: true },
];

/**
 * PLAN-UNO stream C (Phase 3 slice 3): what the in-browser Uno runtime (stream A, packages/mcu)
 * can run, as bridge-capability names. The ONE place this list lives: stream A updates it when the
 * runtime gains a facility, and raises `version` so every Uno build is analysed again (the build
 * service folds it into the Uno profile hash). Today (v3: + I2C as bus controller): digital GPIO in/out with
 * INPUT_PULLUP, millis/micros/delay, USART0 Serial, analogRead A0–A5 at the default 5 V reference,
 * analogWrite PWM (D3/5/6/9/10/11; on any other pin the core itself writes HIGH/LOW), tone/noTone
 * (the core's Timer2 handler), pulseIn/pulseInLong, the 1024-byte data EEPROM (EEPROM library and
 * avr-libc `eeprom_*`), and the external (INT0/INT1, attachInterrupt) and pin-change (PCINT0-2)
 * interrupts, and Wire as I2C controller at 100 kHz (v3). Not yet: analogReference other than DEFAULT, any other interrupt handler (timers,
 * USART, SPI, ADC, analog comparator, EE_READY, SPM_READY, watchdog), direct timer
 * programming, Wire as I2C target, SPI/SoftwareSerial/Servo/LiquidCrystal, sleep, watchdog.
 */
export const UNO_RUNTIME_CAPABILITIES: {
  readonly version: number;
  readonly capabilities: readonly string[];
} = {
  version: 3,
  capabilities: ['input-pullup', 'adc', 'pwm', 'tone', 'pulse-in', 'eeprom', 'interrupt', 'i2c'],
};

/**
 * PLAN-UNO stream C (Phase 3 slice 3): the Uno's firmware facilities (codes of
 * `runtime/builder/avrFeatures.ts`; a test keeps the two in sync). A facility with
 * `requiresRuntime` runs only when `UNO_RUNTIME_CAPABILITIES` names it; every other facility the
 * analysis can report is refused at Build (text: `build.feature.uno.<id>`).
 */
export const UNO_FIRMWARE_FACILITIES: readonly FirmwareFacility[] = [
  { id: 'digital_io', status: 'supported', refusedByBuild: false },
  { id: 'serial', status: 'supported', refusedByBuild: false },
  { id: 'timing', status: 'supported', refusedByBuild: false },
  {
    id: 'internal_pull',
    status: 'supported',
    refusedByBuild: false,
    requiresRuntime: 'input-pullup',
  },
  { id: 'adc', status: 'supported', refusedByBuild: false, requiresRuntime: 'adc' },
  { id: 'pwm', status: 'supported', refusedByBuild: false, requiresRuntime: 'pwm' },
  // Slice 4 (runtime v2): tone() on the core's Timer2 handler; pulseIn; the data EEPROM (limited:
  // an erase-and-write takes 3.6 ms, the chip 3.4 ms); INT0/INT1 and PCINT0-2 only (limited:
  // every other vector is refused as its peripheral, or as `interrupt_peripheral`).
  { id: 'tone', status: 'supported', refusedByBuild: false, requiresRuntime: 'tone' },
  { id: 'pulse_in', status: 'supported', refusedByBuild: false, requiresRuntime: 'pulse-in' },
  { id: 'eeprom', status: 'limited', refusedByBuild: false, requiresRuntime: 'eeprom' },
  { id: 'interrupt', status: 'limited', refusedByBuild: false, requiresRuntime: 'interrupt' },
  { id: 'adc_advanced', status: 'unsupported', refusedByBuild: true },
  { id: 'interrupt_peripheral', status: 'unsupported', refusedByBuild: true },
  { id: 'timer', status: 'unsupported', refusedByBuild: true },
  // Slice 5b (runtime v3): the TWI bridge (#261) and the I2C LCD (#283). Limited: the Uno is the bus
  // controller only (Wire.begin() with no address; Wire.begin(address) and onReceive/onRequest stop
  // the run as `twi_peripheral_role`), SCL 100 kHz (the core's default; a faster addressed START ends
  // the run), the only modelled target is the write-only I2C LCD (no read-back), and START/STOP and
  // the SDA/SCL edges take no bus time. Wire's own TWI handler is the facility itself (gated, not
  // `interrupt_peripheral`).
  { id: 'i2c', status: 'limited', refusedByBuild: false, requiresRuntime: 'i2c' },
  { id: 'spi', status: 'unsupported', refusedByBuild: true },
  { id: 'software_serial', status: 'unsupported', refusedByBuild: true },
  { id: 'watchdog', status: 'unsupported', refusedByBuild: true },
  { id: 'sleep', status: 'unsupported', refusedByBuild: true },
  { id: 'cpu_frequency', status: 'unsupported', refusedByBuild: true },
  { id: 'hid', status: 'unsupported', refusedByBuild: true },
  { id: 'library', status: 'unsupported', refusedByBuild: true },
];

/** Firmware facilities per board type; a board not listed has none (nothing runs). */
export const FIRMWARE_FACILITIES_BY_BOARD: Readonly<Record<string, readonly FirmwareFacility[]>> = {
  'board.esp32_devkitc_wroom32': FIRMWARE_FACILITIES,
  'board.arduino_uno_r3': UNO_FIRMWARE_FACILITIES,
};

/** The V1 timing contract, item by item (accepted 2026-10-11). */
export const TIMING_CONTRACT: readonly string[] = [
  'electrical_exact',
  'polling',
  'outputs_longer',
  'busy_core0',
  'delay_phase',
  'pulsein',
  'no_us_claim',
];

/** Runtime refusals that are limits of the service, not faults (`sim.error.runtime.<code>`). */
export const SESSION_LIMITS: readonly string[] = [
  'runtime_busy',
  'session_quota',
  'rate_limited',
  'session_expired',
  'commands_rate_limited',
];

export interface PartCapability {
  type: ComponentTypeId;
  status: CapabilityStatus;
  /** Why a part is refused next to an ESP32 (the palette's own reason codes). */
  reason?: 'part_time_dependent' | 'part_needs_runtime';
}

/** Every catalog part, as it behaves in a project with a Classic ESP32 (catalog order). */
export function partCapabilities(): PartCapability[] {
  return CATALOG_ORDER.filter((t) => t !== 'board.esp32_devkitc_wroom32').map((type) => {
    const def = CATALOG[type];
    if (def.mcuRuntime !== false) return { type, status: 'supported' };
    return {
      type,
      status: 'unsupported',
      reason:
        def.mcuRuntimeReason === 'time_dependent' ? 'part_time_dependent' : 'part_needs_runtime',
    };
  });
}

/**
 * The panel entry a build feature code belongs to (`library:Name` → `library`), on `board`
 * (default: the Classic ESP32, as before PLAN-UNO).
 */
export function facilityForFeature(
  code: string,
  board = 'board.esp32_devkitc_wroom32',
): FirmwareFacility | undefined {
  const id = code.startsWith('library:') ? 'library' : code;
  return FIRMWARE_FACILITIES_BY_BOARD[board]?.find((f) => f.id === id);
}

/**
 * Sprint 13 H2: each part's documented model limitations (what the simulation does not model, or
 * models under a stated assumption), from the part models' own documentation. Text:
 * `limitation.<id>` in the message catalogs. Every catalog part except the ground symbol has
 * entries (a test checks it).
 */
/** Sprint 19B: what the single-gate model does not do (each shown in EN/HE). */
const LOGIC_LIMITATIONS = (part: '1g08' | '1g00' | '1g32' | '1g02' | '1g86' | '1g04') => [
  // Sprint 20 (review #3): each device's own t_pd figure and table, not a shared range.
  `logic_${part}_no_delay`,
  'logic_guaranteed_output',
  'logic_supply_rows',
  'logic_unknown',
  'logic_guarantee_bounds',
  'logic_power',
  'logic_breakout',
];

export const MODEL_LIMITATIONS: Readonly<Partial<Record<ComponentTypeId, readonly string[]>>> = {
  'instrument.lab_psu': ['psu_ideal'],
  'component.resistor': ['resistor_ideal', 'resistor_rating'],
  'component.led': ['dc_25c', 'led_card_range', 'no_breakdown', 'pwm_average'],
  'component.diode': ['dc_25c', 'no_breakdown'],
  'component.push_button': ['switch_ideal'],
  'component.toggle_switch': ['switch_ideal'],
  'component.rgb_led': ['dc_25c', 'led_card_range', 'no_breakdown', 'pwm_average'],
  'component.photoresistor': [
    'ldr_typical',
    'ldr_extrapolated',
    'ldr_digital_esp32',
    'ldr_no_dynamics',
  ],
  'component.buzzer': ['buzzer_curve', 'buzzer_dc'],
  // PLAN-UNO Phase 6 S3: the passive piezo (open at DC; pitch from the drive, not loudness).
  'component.piezo_passive': ['piezo_dc_open', 'piezo_pitch_only'],
  'component.relay': ['relay_thresholds', 'relay_no_inductance', 'relay_ideal_contacts'],
  'component.bjt_npn': ['bjt_dc', 'bjt_no_breakdown'],
  'sensor.pir_hc_sr501': ['pir_static'],
  'display.led_matrix_8x8': ['matrix_window', 'matrix_no_esp32'],
  'component.capacitor': ['capacitor_ideal', 'capacitor_no_esp32'],
  // Sprint POT-UNITS: the Bourns PTV09A linear potentiometer (two ideal track segments).
  'component.potentiometer': [
    'potentiometer_linear',
    'potentiometer_end_resistance',
    'potentiometer_tolerance',
    'potentiometer_power',
    'potentiometer_wiper_current',
    'potentiometer_no_adc',
    'potentiometer_position_grid',
  ],
  'sensor.hc_sr04': ['hcsr04_target', 'hcsr04_output', 'hcsr04_retrigger', 'supply_below_min'],
  'sensor.dht22': ['dht22_tgo', 'dht22_current', 'dht22_output', 'supply_below_min'],
  'display.lcd1602_i2c': [
    'lcd_backlight',
    'lcd_bus_timing',
    'lcd_pullups',
    'lcd_input_clamp',
    'supply_below_min',
  ],
  // Sprint 19B (logic L1): the SN74LVC1G gates.
  'logic.gate_and': LOGIC_LIMITATIONS('1g08'),
  'logic.gate_nand': LOGIC_LIMITATIONS('1g00'),
  'logic.gate_or': LOGIC_LIMITATIONS('1g32'),
  'logic.gate_nor': LOGIC_LIMITATIONS('1g02'),
  'logic.gate_xor': LOGIC_LIMITATIONS('1g86'),
  'logic.gate_not': LOGIC_LIMITATIONS('1g04'),
  // L3: the SN74LVC08A package (its own supply rows, no class bound, no power-off spec).
  'logic.quad_and': [
    'logic_package_dc_no_delay',
    'logic_guaranteed_output',
    'logic_package_supply_rows',
    'logic_package_input_band',
    'logic_package_guarantee_bounds',
    'logic_package_unused_inputs',
    'logic_package_unpowered',
    'logic_package_breakout',
  ],
  'component.servo_sg90': [
    'servo_supply_current',
    'servo_thresholds',
    'servo_supply_range',
    'servo_mapping',
    'servo_frames',
  ],
  'board.esp32_devkitc_wroom32': [
    'esp32_timing',
    'esp32_pulls',
    'esp32_drive',
    'esp32_input_clamp',
    'esp32_pwm',
  ],
};

/**
 * PLAN-UNO Phase 2 slice 3: the 5 V audit of every component type (human-readable copy:
 * docs/design/FIVE-VOLT-AUDIT.md). The question per type: on an Arduino Uno (5 V rail, 5 V logic
 * pads), is the part's model valid, and where it is not, does the engine say so instead of
 * returning a silently wrong result?
 *
 * No number is typed here: every supply range is READ from the part model's own constant, whose
 * datasheet citation lives next to it (the file named in `model`). A rating the model does not
 * have from a datasheet is marked `unverified`, never filled in.
 *
 * Status:
 * - `valid-5v`: the part's datasheet operating supply includes 5 V and the model covers it.
 * - `refused-5v`: the datasheet does not cover a 5 V supply; the engine refuses it by name.
 * - `passive`: no supply pin; its own ratings (current, voltage, power) are checked at any voltage.
 * - `not-a-part`: the bench (supply, ground) or a board (its pads: BoardDef + ratings.ts).
 * `unverified` lists what the model has no datasheet for (it is not checked, so not claimed).
 */
import type { ComponentTypeId } from '@tbi-lab/domain';
import { LVC1G_CARDS } from './logic/lvc1g.js';
import { LVC08A_CARD } from './logic/lvc08a.js';
import { CEM_1205_IC } from './parts/buzzer.js';
import { DHT22_DC } from './parts/dht22.js';
import { PIEZO_CPT_3095C_300 } from './parts/piezo.js';
import { LCD1602_DC } from './parts/lcd.js';
import { HC_SR501 } from './parts/pir.js';
import { SRD_05VDC_SL_C } from './parts/relay.js';
import { SG90_ELECTRICAL } from './parts/servo.js';
import { HC_SR04_DC } from './parts/ultrasonic.js';

export type FiveVoltStatus = 'valid-5v' | 'refused-5v' | 'passive' | 'not-a-part';

export interface FiveVoltAuditRow {
  status: FiveVoltStatus;
  /** The datasheet operating supply range the model uses, volts (supplied parts only). */
  supplyV?: readonly [number, number];
  /** The model file whose header cites the datasheet. */
  model: string;
  /** What is checked at 5 V and how a violation shows (technical note, not user text). */
  check: string;
  /** What the model has no datasheet number for (not checked, never invented). */
  unverified?: string;
}

const gate = (fn: string): FiveVoltAuditRow => ({
  status: 'valid-5v',
  supplyV: LVC1G_CARDS[`model.logic.sn74lvc1g${fn}`]!.vccOperating,
  model: 'logic/lvc1g.ts',
  check:
    `SN74LVC1G${fn}: V_CC 4.5-5.5 V row (V_IH 0.7 V_CC = 3.5 V); outside its rows ` +
    'logic_supply_uncharacterized. An Uno pad on its pins is bounded with the ATmega328P levels ' +
    '(logic/bounds.ts padBoundsFor: V_OH >= 4.2 V, V_OL <= 0.9 V, V_IH 3.0 V, V_IL 1.5 V).',
});

export const FIVE_VOLT_AUDIT: Readonly<Record<ComponentTypeId, FiveVoltAuditRow>> = {
  'instrument.lab_psu': {
    status: 'not-a-part',
    model: 'devices.ts LabPsu',
    check: 'ideal CV/CC bench supply (limitation psu_ideal); any setpoint.',
  },
  'component.ground': { status: 'not-a-part', model: 'session.ts', check: 'the reference node.' },
  'board.esp32_devkitc_wroom32': {
    status: 'not-a-part',
    model: 'domain boards/boardDef.ts',
    check:
      'pads 3.3 V, range -0.3 ... 3.6 V (not 5 V tolerant): gpio_input_overvoltage / ' +
      'gpio_output_overvoltage (ratings.ts), unchanged.',
  },
  'board.arduino_uno_r3': {
    status: 'not-a-part',
    model: 'domain boards/boardDef.ts',
    check:
      'pads 5 V, range -0.5 ... 5.5 V (VCC + 0.5 V): the Uno session bench takes the board out ' +
      'of the snapshot; its pad limits are the BoardDef (ratings.ts), not a part model.',
  },
  'component.resistor': {
    status: 'passive',
    model: 'resistorRating.ts',
    check: 'power vs the series rating (unrated) and max working voltage (absolute).',
  },
  'component.led': {
    status: 'passive',
    model: 'ratings.ts MODEL_RATINGS',
    check: 'I_F, V_R, P per Vishay card (forward_current etc.); a 5 V pad needs a series resistor.',
  },
  'component.diode': {
    status: 'passive',
    model: 'ratings.ts MODEL_RATINGS',
    check: '1N4148 I_F 300 mA, V_R 75 V, P 500 mW.',
  },
  'component.push_button': {
    status: 'passive',
    model: 'session.ts (ideal contact)',
    check: 'ideal contact (limitation switch_ideal).',
    unverified: 'contact current / voltage rating: no datasheet in the model, not checked.',
  },
  'component.toggle_switch': {
    status: 'passive',
    model: 'session.ts (ideal contact)',
    check: 'ideal contact (limitation switch_ideal).',
    unverified: 'contact current / voltage rating: no datasheet in the model, not checked.',
  },
  'component.rgb_led': {
    status: 'passive',
    model: 'parts/rgbLed.ts',
    check: 'per die I_F, V_R 5 V, P (RGB_RATINGS): a die reversed by more than 5 V is flagged.',
  },
  'component.photoresistor': {
    status: 'passive',
    model: 'parts/photoresistor.ts',
    check: 'GL5528 max voltage and power.',
  },
  'component.buzzer': {
    status: 'valid-5v',
    supplyV: CEM_1205_IC.operatingV,
    model: 'parts/buzzer.ts',
    check:
      'CEM-1205-IC sounds at 3-6 V; its 5 V curve point (27.6 mA, graph reading) is above the ' +
      'Uno pad 20 mA test condition: driven from a pin it is flagged gpio_source_current.',
  },
  'component.piezo_passive': {
    status: 'passive',
    model: 'parts/piezo.ts',
    check:
      `CPT-3095C-300: open at DC (a ${PIEZO_CPT_3095C_300.capacitanceF[1] * 1e9} nF ` +
      `capacitance); a pad's 0-5 V square wave is 5 Vp-p, below its ` +
      `${PIEZO_CPT_3095C_300.maxVpp} Vp-p operating maximum (voltage row, unrated beyond).`,
    unverified:
      'the edge charge current C dV/dt (not in the DC solve); loudness at 5 Vp-p (SPL given ' +
      'only for 10 Vp-p at 2.5 kHz); no DC or absolute voltage limit is published.',
  },
  'component.relay': {
    status: 'valid-5v',
    supplyV: [SRD_05VDC_SL_C.pullInV, SRD_05VDC_SL_C.maxCoilV],
    model: 'parts/relay.ts',
    check:
      'SRD-05VDC coil 5 V nominal (70 ohm, about 71 mA): above the Uno 40 mA pin absolute ' +
      'maximum when driven from a pin (gpio_source_current, absolute); needs a transistor.',
  },
  'component.bjt_npn': {
    status: 'passive',
    model: 'parts/bjtNpn.ts',
    check: '2N3904 V_CEO 40 V, V_CBO 60 V, V_EBO 6 V rating rows.',
  },
  'sensor.pir_hc_sr501': {
    status: 'valid-5v',
    supplyV: [HC_SR501.minSupplyV, HC_SR501.maxSupplyV],
    model: 'parts/pir.ts',
    check: `output HIGH ${HC_SR501.outHighV} V (regulated): above the Uno V_IH 3.0 V, a guaranteed HIGH.`,
  },
  'display.led_matrix_8x8': {
    status: 'passive',
    model: 'parts/ledMatrix.ts',
    check: 'dot currents outside the 1-20 mA card range are flagged outside the model.',
    unverified: 'absolute maximum ratings: none published for the 1088AS, none checked.',
  },
  'component.capacitor': {
    status: 'passive',
    model: 'parts/capacitor.ts',
    check: 'the user-set rated voltage (voltage row).',
  },
  'sensor.hc_sr04': {
    status: 'valid-5v',
    supplyV: [HC_SR04_DC.minSupplyV, HC_SR04_DC.maxSupplyV],
    model: 'parts/ultrasonic.ts',
    check: 'ECHO pushes to V_CC: within the Uno pad range; over range on the ESP32 (existing).',
  },
  'sensor.dht22': {
    status: 'valid-5v',
    supplyV: [DHT22_DC.minSupplyV, DHT22_DC.maxSupplyV],
    model: 'parts/dht22.ts',
    check: 'supply 3.3-6 V.',
  },
  'display.lcd1602_i2c': {
    status: 'valid-5v',
    supplyV: [LCD1602_DC.minSupplyV, LCD1602_DC.maxSupplyV],
    model: 'parts/lcd.ts',
    check:
      'supply 4.5-5.5 V; PCF8574 V_IH 0.7 V_DD. On the Uno session the idle SDA/SCL levels are also checked against the Uno V_IH.',
  },
  'component.servo_sg90': {
    status: 'valid-5v',
    supplyV: [SG90_ELECTRICAL.minSupplyV, SG90_ELECTRICAL.maxSupplyV],
    model: 'parts/servo.ts',
    check: 'supply 4.8-6.0 V (holds outside it, flagged outside the model).',
    unverified:
      'signal thresholds 2.0 V / 0.8 V (model ASSUMPTION, no manufacturer figure); supply ' +
      'current not modelled (reported unknown).',
  },
  'logic.gate_and': gate('08'),
  'logic.gate_nand': gate('00'),
  'logic.gate_or': gate('32'),
  'logic.gate_nor': gate('02'),
  'logic.gate_xor': gate('86'),
  'logic.gate_not': gate('04'),
  'logic.quad_and': {
    status: 'refused-5v',
    supplyV: LVC08A_CARD.vccOperating,
    model: 'logic/lvc08a.ts',
    check:
      'SN74LVC08A operates at 1.65-3.6 V only: a 5 V supply is refused ' +
      '(logic_supply_uncharacterized), never solved with another row.',
  },
  'component.potentiometer': {
    status: 'passive',
    model: 'parts/potentiometer.ts',
    check: 'PTV09A 20 VDC max operating, 0.05 W, track current rows.',
  },
};

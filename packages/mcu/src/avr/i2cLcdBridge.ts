/**
 * PLAN-UNO Phase 6 S5a (design/PHASE6-LIBRARIES.md §2.5): the student's I2C LCD (catalog
 * `display.lcd1602_i2c`, a PCF8574 backpack + HD44780) on the in-browser Uno, answering the Uno
 * host's byte-level Wire events (McuHost rule 8). The device logic is the engine's (`I2cLcd`,
 * packages/engine peripherals/hd44780.ts); this file only decides, from the solved circuit, whether
 * a module can answer at all, and the rules are the ESP32 Session Host's (runtime/host/i2cDevices.ts):
 *
 *   - address: the part's `address` parameter (`i2c.0x20`-`i2c.0x27`, default 0x27); any other
 *     address finds no module and is not acknowledged (Wire's endTransmission() then returns 2);
 *   - wiring: the module's SDA is on A4's net and its SCL on A5's (PIN_WIRE_SDA/SCL = 18/19, Arduino
 *     AVR core variants/standard/pins_arduino.h); otherwise it never sees the bus;
 *   - supply: the engine part's own `powered` state (VCC above its GND >= 4.5 V, engine
 *     parts/lcd.ts), as the HC-SR04 bridge reads it. A supply that is switched off is whatever the
 *     engine solves for it (the PSU-off rule of the engine session, #271, is not repeated here).
 *     A module that loses power loses its state: on power-up it starts from reset again;
 *   - levels: both idle lines, from the last solve, at or above the PCF8574's V_IH (0.7 VDD, NXP
 *     p.16) at the module and at the Uno's V_IH (3.0 V) at the pads. `Wire.begin()` switches on the
 *     A4/A5 pull-ups (Wire utility/twi.c:88-89); the Uno pad model's pull-up is a real resistor of
 *     the solve, so it counts like any other (unlike the ESP32 host, whose pads carry no modelled
 *     pull-up). Only the DC level is checked: rise time against bus capacitance is not modelled;
 *   - clock: an addressed START faster than the part's rated SCL (100 kHz) ends the run
 *     (`i2c_clock_exceeded`), as on the ESP32 host;
 *   - read: a read of an answering module ends the run (`i2c_read_unsupported`): the PCF8574 returns
 *     its port pin levels, which the unmodelled HD44780 pins and backpack decide. No byte is given.
 * Not modelled (documented limits of the engine model): the busy flag and instruction time, reading
 * the controller, the contrast potentiometer.
 *
 * The backlight is the module's load (20 mA, engine parts/lcd.ts runtime input `backlight`): every
 * change of the backpack's P3 or of the supply is handed to the bench, which re-solves the circuit.
 */
import {
  I2C_PART_MAX_SCL_HZ,
  I2cLcd,
  PCF8574_VIH_FRACTION,
  PCF8574_VIL_FRACTION,
  type EngineError,
  type McuPinAttachment,
  type SolveSuccess,
} from '@tbi-lab/engine';
import type { SimulationSnapshot } from '@tbi-lab/domain';
import type { I2cAddressEvent, McuI2cTarget, PadId } from '../mcuHost.js';
import type { PadReading } from './distanceSensorBridge.js';

export const LCD_TYPE = 'display.lcd1602_i2c';
/** Arduino pins of the Uno's TWI lines (pins_arduino.h PIN_WIRE_SDA / PIN_WIRE_SCL). */
const SDA_GPIO = 18;
const SCL_GPIO = 19;
const SDA_PAD: PadId = 'A4';
const SCL_PAD: PadId = 'A5';

/** Why the last START addressing a module was not acknowledged; 'ack' when it was. */
export type I2cAddressOutcome = 'ack' | 'not_powered' | 'wiring' | 'no_pullup' | 'logic_level';

export interface UnoI2cDisplayState {
  readonly id: string;
  readonly address: number;
  readonly powered: boolean;
  /** The backpack's P3 while powered (at power-on the port is all ones: lit). */
  readonly backlight: boolean;
  readonly displayOn: boolean;
  /** HD44780 character codes per row, display shift applied (engine `Hd44780.cells`). */
  readonly cells: readonly (readonly number[])[];
  /** The same rows as text (character ROM A00; codes with no text form as U+FFFD). */
  readonly text: readonly string[];
  /** The last START at this module's address; null before the first. */
  readonly lastAddress: I2cAddressOutcome | null;
  /** Virtual time of the last transfer that changed what the module shows; null before. */
  readonly updatedNs: number | null;
}

/** What the bench does for the bridge. */
export interface I2cBridgeBench {
  /** End the run with the engine's stable error (throws). */
  refuse(error: EngineError): never;
}

interface Lcd {
  readonly id: string;
  readonly address: number;
  lcd: I2cLcd;
  powered: boolean;
  readonly sdaNet: string;
  readonly sclNet: string;
  /** The backlight token last given to the engine. */
  applied: 'on' | 'off';
  lastAddress: I2cAddressOutcome | null;
  updatedNs: number | null;
}

const addressOf = (v: unknown): number | null => {
  const m = typeof v === 'string' ? /^i2c\.0x([0-7][0-9a-f])$/.exec(v) : null;
  return m ? Number.parseInt(m[1]!, 16) : null;
};

export class UnoI2cLcdBridge {
  private readonly lcds: Lcd[] = [];
  private readonly padNet = new Map<number, string>();
  private latest: { outcome: SolveSuccess; pads: ReadonlyMap<PadId, PadReading> } | null = null;
  private lastNs = -1;

  constructor(
    snapshot: SimulationSnapshot,
    pins: readonly McuPinAttachment[],
    private readonly bench: I2cBridgeBench,
  ) {
    // A terminal's net; a terminal no wire reaches is its own node (an attachment may name it).
    const netOf = (component: string, terminal: string) =>
      snapshot.connections.find((x) => x.component === component && x.terminal === terminal)?.net ??
      `terminal:${component}.${terminal}`;
    for (const p of pins) this.padNet.set(p.gpio, netOf(p.component, p.terminal));
    for (const c of snapshot.components) {
      if (c.type !== LCD_TYPE) continue;
      const address = addressOf(c.params.address) ?? 0x27;
      this.lcds.push({
        id: c.id,
        address,
        lcd: new I2cLcd(address),
        powered: false,
        sdaNet: netOf(c.id, 'sda'),
        sclNet: netOf(c.id, 'scl'),
        applied: 'off',
        lastAddress: null,
        updatedNs: null,
      });
    }
  }

  get empty(): boolean {
    return this.lcds.length === 0;
  }

  /**
   * After every solve: follow each module's supply (a module that comes up starts from reset) and
   * keep the operating point the next START is judged by.
   */
  observe(outcome: SolveSuccess, pads: ReadonlyMap<PadId, PadReading>): void {
    this.latest = { outcome, pads };
    for (const t of this.lcds) {
      const on = outcome.components[t.id]?.state?.powered === true;
      if (on && !t.powered) t.lcd = new I2cLcd(t.address);
      t.powered = on;
    }
  }

  /** Whether a backlight differs from what the engine has (the bench must solve again). */
  get loadChanged(): boolean {
    return this.lcds.some((t) => (this.lit(t) ? 'on' : 'off') !== t.applied);
  }

  /** Backlight tokens that differ from what the engine has; marks them applied. */
  backlightChanges(): { id: string; backlight: 'on' | 'off' }[] {
    const out: { id: string; backlight: 'on' | 'off' }[] = [];
    for (const t of this.lcds) {
      const token = this.lit(t) ? 'on' : 'off';
      if (token === t.applied) continue;
      t.applied = token;
      out.push({ id: t.id, backlight: token });
    }
    return out;
  }

  /** The device at the address of a START (McuHostEvents.i2cTarget), or null (NACK). */
  target(event: I2cAddressEvent): McuI2cTarget | null {
    if (event.timeNs < this.lastNs) throw new Error('i2c event before the previous one');
    this.lastNs = event.timeNs;
    const t = this.lcds.find((x) => x.address === event.address);
    if (!t || event.bus !== 0) return null;
    const max = I2C_PART_MAX_SCL_HZ[LCD_TYPE]!;
    if (event.sclHz > max)
      this.bench.refuse({
        code: 'i2c_clock_exceeded',
        components: [t.id],
        detail: { hz: event.sclHz, max, address: t.address, atNs: event.timeNs },
      });
    t.lastAddress = this.present(t);
    if (t.lastAddress !== 'ack') return null;
    if (event.direction === 'read')
      this.bench.refuse({
        code: 'i2c_read_unsupported',
        components: [t.id],
        detail: { address: t.address, atNs: event.timeNs },
      });
    const at = event.timeNs;
    return {
      begin: () => true,
      writeByte: (byte) => {
        // Supply lost between solves within this transfer: the module no longer answers.
        if (!t.powered) return false;
        const before = this.view(t);
        t.lcd.expander.writeByte(byte);
        if (this.view(t) !== before) t.updatedNs = at;
        return true;
      },
      // Not reached: a read is refused at its address byte.
      readByte: () =>
        this.bench.refuse({ code: 'i2c_read_unsupported', components: [t.id], detail: {} }),
      end: () => {},
    };
  }

  states(): UnoI2cDisplayState[] {
    return this.lcds.map((t) => ({
      id: t.id,
      address: t.address,
      powered: t.powered,
      backlight: this.lit(t),
      displayOn: t.powered && t.lcd.controller.displayOn,
      cells: t.powered
        ? t.lcd.controller.cells(t.lcd.cols, t.lcd.rows)
        : Array.from({ length: t.lcd.rows }, () => new Array<number>(t.lcd.cols).fill(0x20)),
      text: t.powered
        ? t.lcd.text()
        : Array.from({ length: t.lcd.rows }, () => ''.padEnd(t.lcd.cols)),
      lastAddress: t.lastAddress,
      updatedNs: t.updatedNs,
    }));
  }

  private present(t: Lcd): I2cAddressOutcome {
    if (this.padNet.get(SDA_GPIO) !== t.sdaNet || this.padNet.get(SCL_GPIO) !== t.sclNet)
      return 'wiring';
    const r = this.latest?.outcome.components[t.id];
    if (!t.powered || r?.state?.powered !== true) return 'not_powered';
    const gnd = r.terminals.gnd ?? 0;
    const vcc = (r.terminals.vcc ?? 0) - gnd;
    let noPullUp = true;
    let ok = true;
    for (const [line, pad] of [
      ['sda', SDA_PAD],
      ['scl', SCL_PAD],
    ] as const) {
      const v = r.terminals[line] == null ? 0 : r.terminals[line]! - gnd;
      const atPad = this.latest!.pads.get(pad)?.level;
      if (v >= PCF8574_VIH_FRACTION * vcc && atPad === 1) continue;
      ok = false;
      if (v > PCF8574_VIL_FRACTION * vcc) noPullUp = false;
    }
    return ok ? 'ack' : noPullUp ? 'no_pullup' : 'logic_level';
  }

  /** P3 drives the backlight; at power-on the port is all ones (NXP p.6: weak high). */
  private lit(t: Lcd): boolean {
    return t.powered && ((t.lcd.expander.latch >> 3) & 1) === 1;
  }

  private view(t: Lcd): string {
    return `${this.lit(t)}|${t.lcd.controller.displayOn}|${t.lcd.text().join('|')}`;
  }
}

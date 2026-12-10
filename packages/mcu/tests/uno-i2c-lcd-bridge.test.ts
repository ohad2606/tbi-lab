/**
 * PLAN-UNO Phase 6 S5a (design/PHASE6-LIBRARIES.md §2.5, lesson EX-10 "distance + display"): the
 * student's I2C LCD (`display.lcd1602_i2c`, engine `I2cLcd`) answering the Uno's byte-level Wire
 * events on the session bench.
 *
 * DEC-64: no new Uno hex. The library's traffic is SYNTHETIC: `Lcd` below transcribes what
 * LiquidCrystal_PCF8574 2.2.0 (BSD-3-Clause, runtime/libraries/arduino.liquidcrystal-pcf8574/2.2.0/
 * src/LiquidCrystal_PCF8574.cpp, "LC" below) hands to Wire, transaction by transaction. Each
 * transaction is what one beginTransmission .. endTransmission sends; the host's I2C events
 * (McuHost rule 8: address, then each byte, then end) are made from it as UnoHost makes them.
 * Times follow the library's delays (LC:80, 88, 90, 92, 108) plus one 90 us byte at 100 kHz each;
 * only their order matters to the module (no busy flag is modelled).
 * The end-to-end run uses the committed twi_target hex (Wire to 0x27; no LCD library in it).
 */
import { describe, expect, it } from 'vitest';
import {
  addComponent,
  addWire,
  createProject,
  createSnapshot,
  setParam,
  type ComponentTypeId,
  type ParamValue,
  type ProjectDocument,
} from '@tbi-lab/domain';
import type { McuPinAttachment } from '@tbi-lab/engine';
import {
  SessionBench,
  SessionBenchError,
  UNO_BOARD_ID,
  UnoWorkerSession,
  type UnoCircuit,
  type UnoI2cDisplayState,
  type UnoWorkerMessage,
} from '../src/index.js';
import { FakeClock, fixtureHexText } from './helpers.js';

const US = 1e3;
const BYTE_NS = 90 * US;

// ---- LiquidCrystal_PCF8574 2.2.0, transcribed (default constructor LC:13-17: rs 0, rw 1,
// enable 2, d4-d7 = 4-7, backlight 3; the masks LC:41-55). ----
const RS = 0x01;
const EN = 0x04;
const BL = 0x08;

class Lcd {
  private backlight = 0; // LC:36
  private readonly entrymode = 0x02; // LC:38, 84 (leftToRight sets it again, LC:205)
  private displaycontrol = 0x04; // LC:39, 83
  readonly tx: { bytes: number[]; delayUs: number }[] = [];

  /** LC:339-352: one transaction of one byte. */
  private write2Wire(data: number, isData: boolean, enable: boolean, delayUs = 0): void {
    if (isData) data |= RS;
    if (enable) data |= EN;
    if (this.backlight > 0) data |= BL;
    this.tx.push({ bytes: [data], delayUs });
  }

  /** LC:300-326: E high, then E low, with the nibble on D4-D7 (and RS, backlight). */
  private writeNibble(half: number, isData: boolean): number[] {
    let data = isData ? RS : 0;
    if (this.backlight > 0) data |= BL;
    data |= (half & 0x0f) << 4;
    return [data | EN, data];
  }

  /** LC:330-335. */
  private sendNibble(half: number, delayUs: number): void {
    this.tx.push({ bytes: this.writeNibble(half, false), delayUs });
  }

  /** LC:285-296: one transaction, high nibble then low nibble. */
  private send(value: number, isData = false, delayUs = 0): void {
    const bytes = [...this.writeNibble(value >> 4, isData), ...this.writeNibble(value, isData)];
    this.tx.push({ bytes, delayUs });
  }

  /** LC:59-101 (Wire.begin() LC:78 is the pads' pull-ups, set by the test bench). */
  begin(cols: number, lines: number): this {
    void cols;
    this.write2Wire(0x00, false, false, 50_000); // LC:79-80
    this.sendNibble(0x03, 4500); // LC:87-88
    this.sendNibble(0x03, 200); // LC:89-90
    this.sendNibble(0x03, 200); // LC:91-92
    this.sendNibble(0x02, 0); // LC:93
    this.send(0x20 | (lines > 1 ? 0x08 : 0)); // LC:73-75, 96
    this.displaycontrol |= 0x04; // display(), LC:140-145
    this.send(0x08 | this.displaycontrol);
    this.send(0x01, false, 1600); // clear(), LC:104-109
    this.send(0x04 | this.entrymode); // leftToRight(), LC:202-207
    return this;
  }

  /** LC:240-245: RS set (isData true), E low: the port changes, nothing is latched. */
  setBacklight(brightness: number): this {
    this.backlight = brightness;
    this.write2Wire(0x00, true, false);
    return this;
  }

  /** LC:121-128 with _row_offsets 0x00 / 0x40 (LC:68-69). */
  setCursor(col: number, row: number): this {
    this.send(0x80 | ((row ? 0x40 : 0) + col));
    return this;
  }

  /** Print::write per character -> write(ch) LC:277-281. */
  print(text: string): this {
    for (const ch of text) this.send(ch.charCodeAt(0), true);
    return this;
  }
}

// ---- The circuit and the Wire events ----

interface Options {
  supplyV?: number;
  address?: number;
  /** External 4.7 kohm pull-ups from SDA/SCL to the supply (default: only the Uno's own). */
  pullups?: boolean;
  /** Swap SDA and SCL on the Uno side. */
  swapped?: boolean;
}

/** PSU1 -> LCD VCC, LCD GND on GND1; Uno A4 (18) -> SDA, A5 (19) -> SCL. */
function lcdCircuit(o: Options = {}): { circuit: UnoCircuit; lcd: string } {
  let doc: ProjectDocument = createProject({
    projectId: 'prj_lcd',
    deviceId: 'd',
    name: 'LCD',
    appVersion: '0',
  });
  const set = (id: string, key: string, value: ParamValue) => {
    const r = setParam(doc, id, key, value);
    if (!r.ok) throw new Error(`${id}.${key}: ${r.error}`);
    doc = r.doc;
  };
  const wire = (a: string, b: string) => {
    const [ac, at] = a.split('.') as [string, string];
    const [bc, bt] = b.split('.') as [string, string];
    const r = addWire(
      doc,
      { kind: 'terminal', component: ac, terminal: at },
      { kind: 'terminal', component: bc, terminal: bt },
    );
    if (!r.ok) throw new Error(`${a}->${b}: ${r.error}`);
    doc = r.doc;
  };
  let x = 0;
  const add = (type: ComponentTypeId): string => {
    const r = addComponent(doc, type, { x: (x += 200), y: 400 });
    if (!r.ok) throw new Error(r.error);
    doc = r.doc;
    return r.id;
  };
  wire('PSU1.negative', 'GND1.ref');
  set('PSU1', 'setpointVoltage', { value: o.supplyV ?? 5, unit: 'volt' });
  set('PSU1', 'currentLimit', { value: 1, unit: 'ampere' });
  set('PSU1', 'outputEnabled', true);
  const lcd = add('display.lcd1602_i2c');
  if (o.address !== undefined) set(lcd, 'address', `i2c.0x${o.address.toString(16)}`);
  wire(`${lcd}.vcc`, 'PSU1.positive');
  wire(`${lcd}.gnd`, 'GND1.ref');
  if (o.pullups)
    for (const line of ['sda', 'scl']) {
      const r = add('component.resistor');
      set(r, 'resistance', { value: 4700, unit: 'ohm' });
      wire(`${r}.a`, 'PSU1.positive');
      wire(`${r}.b`, `${lcd}.${line}`);
    }
  const [sda, scl] = o.swapped ? [19, 18] : [18, 19];
  const pins: McuPinAttachment[] = [
    { gpio: sda, component: lcd, terminal: 'sda' },
    { gpio: scl, component: lcd, terminal: 'scl' },
  ];
  return { circuit: { board: UNO_BOARD_ID, snapshot: createSnapshot(doc), pins }, lcd };
}

/** The bench after `Wire.begin()` (twi.c:88-89: A4/A5 pull-ups on), solved at t = 0. */
function bench(o: Options = {}, wireBegin = true): { b: SessionBench; lcd: string } {
  const { circuit, lcd } = lcdCircuit(o);
  const b = new SessionBench(circuit);
  for (const pad of ['A4', 'A5']) b.setDrive(pad, wireBegin ? 'input-pullup' : 'input');
  b.solve(0);
  return { b, lcd };
}

/**
 * One transaction as UnoHost delivers it (McuHost rule 8) and what Wire's endTransmission()
 * returns for it (Wire utility/twi.c twi_writeTo: 0 ok, 2 address NACK, 3 data NACK). After a byte
 * that changes the circuit's load the bench is solved, as UnoWorkerSession does.
 */
function transmit(b: SessionBench, address: number, bytes: number[], atNs: number): number {
  const target = b.i2cTarget({ bus: 0, address, direction: 'write', sclHz: 100_000, timeNs: atNs });
  if (!target?.begin('write')) return 2;
  let result = 0;
  bytes.forEach((byte, i) => {
    if (result) return;
    if (!target.writeByte(byte)) result = 3;
    else if (b.i2cLoadChanged) b.solve(atNs + (i + 1) * BYTE_NS);
  });
  target.end();
  return result;
}

/** Every transaction of `lcd` in order from `fromNs`; returns endTransmission() results and the end time. */
function play(b: SessionBench, lcd: Lcd, address = 0x27, fromNs = 1000 * US) {
  let t = fromNs;
  const results: number[] = [];
  for (const tx of lcd.tx.splice(0)) {
    results.push(transmit(b, address, tx.bytes, t));
    t += (tx.bytes.length + 1) * BYTE_NS + tx.delayUs * US;
  }
  return { results, endNs: t };
}

const display = (b: SessionBench): UnoI2cDisplayState => b.i2cDisplayStates()[0]!;
const blank = ' '.repeat(16);

describe('LiquidCrystal_PCF8574 2.2.0 traffic, as transcribed (LC file:line in the class)', () => {
  it('begin(16, 2), setBacklight(255) and print("S") are these Wire transactions', () => {
    const lcd = new Lcd().begin(16, 2);
    expect(lcd.tx.map((t) => t.bytes)).toEqual([
      [0x00],
      [0x34, 0x30],
      [0x34, 0x30],
      [0x34, 0x30],
      [0x24, 0x20],
      [0x24, 0x20, 0x84, 0x80], // function set 0x28
      [0x04, 0x00, 0xc4, 0xc0], // display on 0x0C
      [0x04, 0x00, 0x14, 0x10], // clear 0x01
      [0x04, 0x00, 0x64, 0x60], // entry mode 0x06
    ]);
    lcd.tx.length = 0;
    lcd.setBacklight(255).print('S');
    expect(lcd.tx.map((t) => t.bytes)).toEqual([[0x09], [0x5d, 0x59, 0x3d, 0x39]]);
  });
});

describe('I2C LCD on the Uno session bench', () => {
  it('lcd.begin(16,2); lcd.setBacklight(255); lcd.print("Shalom") -> row 0 "Shalom", backlight on', () => {
    const { b, lcd } = bench();
    // Power-on: the PCF8574 port is all ones (weak high), so P3 lights the backlight before any write.
    expect(display(b)).toMatchObject({ powered: true, backlight: true, displayOn: false });
    expect(b.solve(500 * US).components[lcd]!.state).toMatchObject({ backlight: true });

    const { results, endNs } = play(b, new Lcd().begin(16, 2).setBacklight(255).print('Shalom'));
    expect(results.every((r) => r === 0)).toBe(true);
    const s = display(b);
    expect(s).toMatchObject({
      powered: true,
      backlight: true,
      displayOn: true,
      lastAddress: 'ack',
    });
    expect(s.text).toEqual(['Shalom' + ' '.repeat(10), blank]);
    expect(s.cells[0]!.slice(0, 7)).toEqual([0x53, 0x68, 0x61, 0x6c, 0x6f, 0x6d, 0x20]);
    expect(s.cells[1]).toEqual(new Array(16).fill(0x20));
    // The engine carries the backlight's 20 mA load (parts/lcd.ts) once the circuit is solved again.
    expect(b.solve(endNs).components[lcd]!.state).toMatchObject({ powered: true, backlight: true });
  });

  it('begin() alone switches the backlight off (its first write is 0x00) and the engine follows', () => {
    const { b, lcd } = bench();
    const { endNs } = play(b, new Lcd().begin(16, 2));
    expect(display(b)).toMatchObject({ backlight: false, displayOn: true });
    expect(b.solve(endNs).components[lcd]!.state).toMatchObject({ backlight: false });
    expect(b.solve(endNs).components[lcd]!.currents).toMatchObject({ supply: 0.35e-3 + 40e-6 });
  });

  it('a wrong address is not acknowledged (endTransmission() = 2) and the grid does not change', () => {
    const { b } = bench();
    play(b, new Lcd().begin(16, 2).print('A'));
    const before = JSON.stringify(display(b));
    const { results } = play(b, new Lcd().setCursor(0, 0).print('Z'), 0x26, 200_000 * US);
    expect(results).toEqual([2, 2]);
    expect(JSON.stringify(display(b))).toBe(before);
  });

  it("the part's address parameter decides: at 0x23, 0x27 is NACKed and 0x23 works", () => {
    const { b } = bench({ address: 0x23 });
    expect(play(b, new Lcd().begin(16, 2)).results.every((r) => r === 2)).toBe(true);
    expect(display(b)).toMatchObject({ address: 0x23, lastAddress: null, displayOn: false });
    const { results } = play(b, new Lcd().begin(16, 2).print('Hi'), 0x23, 200_000 * US);
    expect(results.every((r) => r === 0)).toBe(true);
    expect(display(b).text[0]).toBe('Hi' + ' '.repeat(14));
  });

  it('an unpowered module (4.0 V, below its 4.5 V minimum) does not answer', () => {
    // External pull-ups to the same 4.0 V rail keep the lines within V_DD + 0.5 V (NXP Table 7).
    // The Uno's own pull-ups stay off: through 4.7 kohm they would push current into the 4.0 V
    // supply, which a bench supply cannot sink (the engine refuses it: psu_sinking).
    const { b } = bench({ supplyV: 4, pullups: true }, false);
    const { results } = play(b, new Lcd().begin(16, 2).setBacklight(255).print('Shalom'));
    expect(results.every((r) => r === 2)).toBe(true);
    expect(display(b)).toMatchObject({
      powered: false,
      backlight: false,
      displayOn: false,
      lastAddress: 'not_powered',
      text: [blank, blank],
    });
  });

  it('without any pull-up (Wire.begin() not called, no resistors) nothing answers: no_pullup', () => {
    const { b } = bench({}, false);
    expect(play(b, new Lcd().begin(16, 2)).results.every((r) => r === 2)).toBe(true);
    expect(display(b)).toMatchObject({ powered: true, lastAddress: 'no_pullup' });
  });

  it('with external 4.7 kohm pull-ups the module answers as well', () => {
    const { b } = bench({ pullups: true });
    play(b, new Lcd().begin(16, 2).print('Shalom'));
    expect(display(b).text[0]).toBe('Shalom' + ' '.repeat(10));
  });

  it('SDA and SCL swapped at the Uno: wiring, NACK', () => {
    const { b } = bench({ swapped: true });
    expect(play(b, new Lcd().begin(16, 2)).results.every((r) => r === 2)).toBe(true);
    expect(display(b)).toMatchObject({ lastAddress: 'wiring', displayOn: false });
  });

  it('two writes are applied in time order; the later one is what the grid shows', () => {
    const { b } = bench();
    const first = play(b, new Lcd().begin(16, 2).print('A'));
    const t2 = first.endNs + 1000 * US;
    const second = play(b, new Lcd().setCursor(0, 0).print('B'), 0x27, t2);
    expect(second.results).toEqual([0, 0]);
    expect(display(b).text[0]).toBe('B' + ' '.repeat(15));
    // The last change came from the 'B' transaction, which starts after setCursor's address + 4 bytes
    // (setCursor alone changes nothing visible).
    expect(display(b).updatedNs).toBe(t2 + 5 * BYTE_NS);
    // An address event earlier than the previous one cannot be ordered: refused, not applied.
    expect(() => transmit(b, 0x27, [0x00], t2)).toThrow(/before the previous/);
    expect(display(b).text[0]).toBe('B' + ' '.repeat(15));
  });

  it('a read of the module is refused (i2c_read_unsupported), never answered with a guess', () => {
    const { b, lcd } = bench();
    let error: unknown;
    try {
      b.i2cTarget({ bus: 0, address: 0x27, direction: 'read', sclHz: 100_000, timeNs: 1 });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(SessionBenchError);
    expect((error as SessionBenchError).code).toBe('circuit_refused');
    expect((error as SessionBenchError).engine).toMatchObject({
      code: 'i2c_read_unsupported',
      components: [lcd],
    });
    // A read at an address nobody answers is an ordinary NACK.
    expect(
      b.i2cTarget({ bus: 0, address: 0x26, direction: 'read', sclHz: 100_000, timeNs: 2 }),
    ).toBeNull();
  });

  it('a START above the PCF8574 rated 100 kHz is refused (i2c_clock_exceeded)', () => {
    const { b } = bench();
    expect(() =>
      b.i2cTarget({ bus: 0, address: 0x27, direction: 'write', sclHz: 400_000, timeNs: 1 }),
    ).toThrow(/i2c_clock_exceeded/);
  });
});

describe('I2C LCD through the Uno Worker session (committed twi_target hex)', () => {
  it('the scanner finds the module at 0x27, the 4-byte write returns 0, the read ends the run', () => {
    const clock = new FakeClock(0.05);
    const out: UnoWorkerMessage[] = [];
    const session = new UnoWorkerSession((m) => out.push(m), clock);
    const { circuit, lcd } = lcdCircuit();
    session.handle({ type: 'start', hex: fixtureHexText('twi_target'), circuit });
    clock.runUntil(2000);
    const text = out
      .filter((m): m is Extract<UnoWorkerMessage, { type: 'serial' }> => m.type === 'serial')
      .map((m) => String.fromCharCode(...m.bytes))
      .join('');
    const lines = text.split('\r\n').slice(0, -1);
    // Wire.requestFrom(0x27, 2) addresses the module for a read: the run ends there.
    // Serial is buffered: what the sketch printed after '0' (the micros() figure, '2' for 0x28)
    // may still sit in the 115200-baud transmit buffer when the refusal halts the CPU.
    expect(lines.slice(0, 3)).toEqual(['found 0x27', 'scan done', '0']);
    expect(lines.length).toBeLessThanOrEqual(5);
    const faults = out.filter((m) => m.type === 'fault');
    expect(faults).toEqual([
      expect.objectContaining({
        code: 'circuit_refused',
        engine: expect.objectContaining({ code: 'i2c_read_unsupported', components: [lcd] }),
      }),
    ]);
    // The last byte 0x44 left P3 (backlight) low; the posted state says so.
    const posted = out.filter(
      (m): m is Extract<UnoWorkerMessage, { type: 'i2cDisplays' }> => m.type === 'i2cDisplays',
    );
    expect(posted.length).toBeGreaterThan(0);
    expect(posted.at(-1)!.displays[0]).toMatchObject({
      id: lcd,
      powered: true,
      backlight: false,
      lastAddress: 'ack',
    });
  });
});

// TODO(after DEC-64): end-to-end worker test with a LiquidCrystal_PCF8574 sketch hex
// (`lcd.begin(16, 2); lcd.setBacklight(255); lcd.print("Shalom");` -> row 0 "Shalom"), once the
// owner allows new Uno hex fixtures and stream C adds the Uno build profile of the library.

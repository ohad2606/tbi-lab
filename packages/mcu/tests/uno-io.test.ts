/**
 * PLAN-UNO Phase 4 slice 2 on the host: digital inputs scheduled at virtual time, USART0 both
 * ways at 9600 and 115200 baud, and `millis()` / `micros()` against the simulated CPU cycles.
 * Every assertion is on virtual time (1 CPU cycle = 62.5 ns). Fixture: fixtures/button_serial.
 */
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  McuHostError,
  SERIAL_RX_BACKLOG_MAX,
  UnoHost,
  parseIntelHex,
  unoPadOf,
  unoPinOf,
  type PadEvent,
} from '../src/index.js';
import { MS, asm, buttonSerialHexText, program } from './helpers.js';

const CYCLE_NS = 62.5;
const UCSR0A = 0xc0, UCSR0B = 0xc1, UBRR0L = 0xc4, UDR0 = 0xc6; // prettier-ignore
const text = (bytes: { byte: number }[]): string =>
  bytes.map((b) => String.fromCharCode(b.byte)).join('');

interface Rig {
  host: UnoHost;
  pads: PadEvent[];
  serial: { byte: number; timeNs: number }[];
}
/** `onPad` lets a test play the circuit: it runs inside `runUntil`, at the event's instant. */
function rig(image: Uint8Array, onPad?: (e: PadEvent, host: UnoHost) => void): Rig {
  const pads: PadEvent[] = [];
  const serial: Rig['serial'] = [];
  const host: UnoHost = new UnoHost({
    onPad: (e) => {
      pads.push(e);
      onPad?.(e, host);
    },
    onSerial: (bytes, timeNs) => serial.push({ byte: bytes[0]!, timeNs }),
  });
  host.load(image);
  return { host, pads, serial };
}
const sketch = (): Uint8Array => parseIntelHex(buttonSerialHexText(), 0x8000);
/** What an idle pull-up circuit does: the pad reads HIGH from the moment the pull-up is on. */
const pullUpIdleHigh = (e: PadEvent, host: UnoHost): void => {
  if (e.pad === 'D2' && e.drive === 'input-pullup') host.scheduleInput('D2', 1, e.timeNs);
};
const d13 = (r: Rig): PadEvent[] => r.pads.filter((p) => p.pad === 'D13');

describe('Uno digital inputs (scheduleInput -> PINx -> digitalRead)', () => {
  it('the fixture is the documented build', () => {
    const sha = createHash('sha256').update(buttonSerialHexText()).digest('hex');
    expect(sha).toBe('beb1f8b344374ba0bae5861b1a41deae0e2ac4d315ced610845452afee8249f8');
  });

  it('pinMode(INPUT_PULLUP) is reported as a pull-up drive (PORT bit set while DDR bit is 0)', () => {
    const r = rig(sketch(), pullUpIdleHigh);
    r.host.runUntil(5 * MS);
    expect(r.pads.find((p) => p.pad === 'D2')).toMatchObject({ drive: 'input-pullup' });
    // Idle HIGH: the sketch sees no press, the LED stays off.
    expect(d13(r).map((p) => p.drive)).toEqual(['output-low']);
  });

  it('a press and a release scheduled ahead reach digitalRead at their virtual time', () => {
    const r = rig(sketch(), pullUpIdleHigh);
    r.host.scheduleInput('D2', 0, 10 * MS);
    r.host.scheduleInput('D2', 1, 20 * MS);
    r.host.runUntil(40 * MS); // one call: runUntil never runs past a scheduled input
    const [, on, off] = d13(r);
    expect([on!.drive, off!.drive]).toEqual(['output-high', 'output-low']);
    // The sketch polls: its loop (digitalRead, millis, Serial.available) takes well under 100 us.
    for (const [edge, at] of [
      [on!, 10 * MS],
      [off!, 20 * MS],
    ] as const) {
      expect(edge.timeNs).toBeGreaterThanOrEqual(at);
      expect(edge.timeNs - at).toBeLessThan(0.1 * MS);
    }
    expect(d13(r).length).toBe(3);
    expect(text(r.serial)).toBe('ready\r\npressed\r\nreleased\r\n');
  });

  it("the circuit's level outlives reset; 'undefined' keeps the last defined level", () => {
    const r = rig(sketch(), pullUpIdleHigh);
    r.host.runUntil(5 * MS);
    r.host.scheduleInput('D2', 0, r.host.timeNs); // "now" applies at once
    r.host.runUntil(10 * MS);
    expect(d13(r).at(-1)!.drive).toBe('output-high');
    r.host.scheduleInput('D2', 'undefined', r.host.timeNs);
    r.host.runUntil(15 * MS);
    expect(d13(r).at(-1)!.drive).toBe('output-high'); // nothing changed for the sketch
    // Reset with the button still held (the test circuit here keeps D2 low, pull-up or not).
    const before = r.pads.length;
    r.host.reset();
    r.host.scheduleInput('D2', 0, r.host.timeNs + 0.2 * MS); // after pullUpIdleHigh's HIGH
    r.host.runUntil(r.host.timeNs + 5 * MS);
    const after = r.pads.slice(before).filter((p) => p.pad === 'D13');
    expect(after.map((p) => p.drive)).toEqual(['input', 'output-low', 'output-high']);
  });

  it('refuses a pad that does not exist and a time in the past', () => {
    const r = rig(sketch());
    r.host.runUntil(1 * MS);
    for (const pad of ['D14', 'A6', 'GPIO2', 'D', ''])
      expect(() => r.host.scheduleInput(pad, 1, 2 * MS)).toThrow(/mcu_unknown_pad/);
    expect(() => r.host.scheduleInput('D2', 1, 0.5 * MS)).toThrow(
      new McuHostError('mcu_time_in_past'),
    );
    for (const pad of ['D0', 'D7', 'D8', 'D13', 'A0', 'A5']) {
      const pin = unoPinOf(pad)!;
      expect(unoPadOf(pin.port, pin.bit)).toBe(pad);
    }
  });
});

describe('Uno USART0', () => {
  /** U2X0 = 1, UBRR0 = `ubrr`, transmitter on; then sends 'A', 'B', ... back to back. */
  const sender = (ubrr: number): Uint8Array =>
    program(
      asm.ldi(16, 0x02), asm.sts(UCSR0A, 16),
      asm.ldi(16, ubrr), asm.sts(UBRR0L, 16),
      asm.ldi(16, 0x08), asm.sts(UCSR0B, 16),
      asm.ldi(17, 65),
      asm.lds(18, UCSR0A), // word 10: wait for "data register empty" (bit 5)
      asm.sbrs(18, 5), asm.rjmp(13, 10),
      asm.sts(UDR0, 17), asm.inc(17), asm.rjmp(17, 10),
    ); // prettier-ignore

  // The Arduino core's own settings (U2X): 16 MHz / (8 * (UBRR + 1)). The real rates are not the
  // nominal ones: 9615 (+0.16 %) and 117647 (+2.1 %), as on the real board.
  it.each([
    { nominal: 9600, ubrr: 207, baud: 9615, frameCycles: 16640 },
    { nominal: 115200, ubrr: 16, baud: 117647, frameCycles: 1360 },
  ])(
    '$nominal baud: one 8N1 frame takes $frameCycles CPU cycles',
    ({ ubrr, baud, frameCycles }) => {
      const r = rig(sender(ubrr));
      r.host.runUntil(25.5 * frameCycles * CYCLE_NS); // byte 27 would start at 26 frames
      expect(r.host.serialBaud).toBe(baud);
      expect(text(r.serial)).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
      for (let i = 1; i < r.serial.length; i++) {
        const cycles = (r.serial[i]!.timeNs - r.serial[i - 1]!.timeNs) / CYCLE_NS;
        // The next byte starts when the frame ends, plus at most one turn of the 5-cycle wait loop.
        expect(cycles).toBeGreaterThanOrEqual(frameCycles);
        expect(cycles).toBeLessThanOrEqual(frameCycles + 8);
      }
    },
  );

  it('receive: bytes arrive one frame after another; a byte sent to a disabled receiver is lost', () => {
    const echo = program(
      asm.ldi(16, 0x02), asm.sts(UCSR0A, 16),
      asm.ldi(16, 16), asm.sts(UBRR0L, 16),
      asm.ldi(16, 0x18), asm.sts(UCSR0B, 16), // receiver and transmitter on
      asm.lds(18, UCSR0A), // word 9: wait for "receive complete" (bit 7)
      asm.sbrs(18, 7), asm.rjmp(12, 9),
      asm.lds(17, UDR0), asm.sts(UDR0, 17), asm.rjmp(17, 9),
    ); // prettier-ignore
    const r = rig(echo);
    r.host.writeSerial(Uint8Array.of(0x3f)); // before the sketch enabled the receiver: lost
    r.host.runUntil(1 * MS);
    const sentAt = r.host.timeNs;
    r.host.writeSerial(new TextEncoder().encode('Hi!'));
    r.host.runUntil(sentAt + 1 * MS);
    expect(text(r.serial)).toBe('Hi!');
    r.serial.forEach((b, i) => {
      const cycles = (b.timeNs - sentAt) / CYCLE_NS; // echoed when frame i + 1 is complete
      expect(cycles).toBeGreaterThanOrEqual((i + 1) * 1360);
      expect(cycles).toBeLessThanOrEqual((i + 1) * 1360 + 12);
    });
    r.host.stop();
    r.host.writeSerial(Uint8Array.of(65)); // held in reset: lost, and nothing is left queued
    r.host.reset();
    r.host.runUntil(r.host.timeNs + 1 * MS);
    expect(text(r.serial)).toBe('Hi!');
  });
});

describe('Arduino core on the Uno: Serial and time (5.1 s of virtual time)', () => {
  let r: Rig;
  let marks: PadEvent[];
  let lines: string[];
  beforeAll(() => {
    r = rig(sketch(), pullUpIdleHigh);
    r.host.runUntil(100 * MS);
    r.host.writeSerial(new TextEncoder().encode('ok'));
    r.host.runUntil(5100 * MS);
    marks = r.pads.filter((p) => p.pad === 'D8').slice(1); // [0] is pinMode(8, OUTPUT)
    lines = text(r.serial).split('\r\n');
  }, 60_000);

  it('Serial.println at 9600 and Serial.read: the text arrives complete and in order', () => {
    expect(r.host.serialBaud).toBe(9615);
    expect(lines.slice(0, 3)).toEqual(['ready', 'got o', 'got k']);
    expect(lines.slice(3).map((l) => l.split(' ')[0])).toEqual(['t', 't', 't', 't', 't', '']);
    // Frame spacing inside "ready\r\n": 16640 cycles plus the core's interrupt latency.
    // KNOWN LIMIT (avr8js 0.21.1): UDR0 has no second buffer level, so back-to-back bytes are
    // about 66 cycles (4 us) apart more than on the real chip: 0.4 % slower at 9600 baud.
    for (let i = 1; i < 7; i++) {
      const cycles = (r.serial[i]!.timeNs - r.serial[i - 1]!.timeNs) / CYCLE_NS;
      expect(cycles).toBeGreaterThanOrEqual(16640);
      expect(cycles).toBeLessThan(16640 + 80);
    }
  });

  it('millis(): 1000 ms is 16 000 000 CPU cycles, +0 .. +40 000 (0.25 %), and it does not add up', () => {
    expect(marks.length).toBe(5);
    marks.forEach((mark, i) => {
      const cycles = mark.timeNs / CYCLE_NS;
      const expected = (i + 1) * 16_000_000;
      // Timer0 overflows every 1.024 ms and millis() corrects by a whole ms now and then, so the
      // sketch sees a full second up to 2.05 ms late, plus one loop turn. Never early.
      expect(cycles).toBeGreaterThanOrEqual(expected);
      expect(cycles - expected).toBeLessThan(40_000);
      expect(Number(lines[3 + i]!.split(' ')[1])).toBeGreaterThanOrEqual((i + 1) * 1000);
      expect(Number(lines[3 + i]!.split(' ')[1])).toBeLessThanOrEqual((i + 1) * 1000 + 2);
    });
    // After 5 s the error is still under 2.5 ms: 0.05 %, against the plan's 1 % limit.
    expect(marks[4]!.timeNs / MS - 5000).toBeLessThan(2.5);
  });

  it('micros(): follows the cycle count within 10 us over 4 s', () => {
    const micros = marks.map((_, i) => Number(lines[3 + i]!.split(' ')[2]));
    marks.forEach((mark, i) => {
      // micros() counts from init(), about 0.1 ms after reset, and is read a few us before the edge.
      const lagUs = mark.timeNs / 1000 - micros[i]!;
      expect(lagUs).toBeGreaterThan(0);
      expect(lagUs).toBeLessThan(150);
      // Between two marks the sketch's clock and the simulated cycles agree: 4 us resolution
      // plus the jitter of an interrupt between micros() and the pad write.
      const simulatedUs = (mark.timeNs - marks[0]!.timeNs) / 1000;
      expect(Math.abs(simulatedUs - (micros[i]! - micros[0]!))).toBeLessThan(10);
    });
  });
});

describe('Serial input guards: huge pastes and a stopped board', () => {
  const echo = () =>
    rig(
      program(
        asm.ldi(16, 0x02), asm.sts(UCSR0A, 16),
        asm.ldi(16, 16), asm.sts(UBRR0L, 16),
        asm.ldi(16, 0x18), asm.sts(UCSR0B, 16),
        asm.lds(18, UCSR0A),
        asm.sbrs(18, 7), asm.rjmp(12, 9),
        asm.lds(17, UDR0), asm.sts(UDR0, 17), asm.rjmp(17, 9),
      ),
    ); // prettier-ignore

  it('a 1 MiB paste does not throw; the backlog is capped and the overflow is counted', () => {
    const r = echo();
    r.host.runUntil(1 * MS);
    const big = new Uint8Array(1024 * 1024).fill(0x41);
    expect(() => r.host.writeSerial(big)).not.toThrow();
    // The first SERIAL_RX_BACKLOG_MAX bytes of one paste are kept; the rest is counted.
    const d = r.host.serialInputDropped;
    expect(d.stopped).toBe(0);
    expect(d.overflow).toBe(big.length - SERIAL_RX_BACKLOG_MAX);
  });

  it('bytes that arrive while stopped are counted, not delivered later', () => {
    const r = echo();
    r.host.runUntil(1 * MS);
    r.host.stop();
    r.host.writeSerial(new Uint8Array(7));
    r.host.writeSerial(new Uint8Array(3));
    expect(r.host.serialInputDropped).toEqual({ stopped: 10, overflow: 0 });
    r.host.reset();
    r.host.runUntil(r.host.timeNs + 2 * MS);
    expect(text(r.serial)).toBe('');
  });

  it('a normal input is delivered complete and in order, even in two writes', () => {
    const r = echo();
    r.host.runUntil(1 * MS);
    r.host.writeSerial(new TextEncoder().encode('Hel'));
    r.host.writeSerial(new TextEncoder().encode('lo, world'));
    r.host.runUntil(r.host.timeNs + 20 * MS);
    expect(text(r.serial)).toBe('Hello, world');
    expect(r.host.serialInputDropped).toEqual({ stopped: 0, overflow: 0 });
  });
});

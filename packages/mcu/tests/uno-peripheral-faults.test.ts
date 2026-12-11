/**
 * PLAN-UNO Phase 6 slice S1, "no silent hangs" (design/PHASE6-LIBRARIES.md §3, DEC-61 item 2):
 * every ATmega328P peripheral a sketch can reach is either modelled or stops the run with a stable
 * code. Real Arduino-core hex files (fixtures/twi_nack, fixtures/unsupported); virtual time only.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { McuHostError, UnoHost, parseIntelHex, type McuHostErrorCode } from '../src/index.js';
import { MS, asm, fixtureHexText, program } from './helpers.js';

const sha = (name: string): string =>
  createHash('sha256').update(fixtureHexText(name)).digest('hex');

function rig(name: string): { host: UnoHost; lines(): string[] } {
  let text = '';
  const host = new UnoHost({
    onPad: () => {},
    onSerial: (bytes) => (text += String.fromCharCode(bytes[0]!)),
  });
  host.load(parseIntelHex(fixtureHexText(name), 0x8000));
  return { host, lines: () => text.split('\r\n').slice(0, -1) };
}
function errorOf(fn: () => void): McuHostError {
  try {
    fn();
  } catch (error) {
    if (error instanceof McuHostError) return error;
    throw error;
  }
  throw new Error('expected an McuHostError');
}

describe('Uno peripherals: modelled or an explicit stop', () => {
  it('the fixtures are the documented builds', () => {
    expect(sha('twi_nack')).toBe(
      'ad915cc83563942063f7ab79204627667303db0c761925c3c992cb81a0c26978',
    );
    expect(sha('unsupported')).toBe(
      '72eb292c461106872e135ffeaef44136824d10475215f92917a850f874a44d21',
    );
  });

  it('Wire with no device: endTransmission returns 2 (address NACK), requestFrom 0, no hang', () => {
    const r = rig('twi_nack');
    r.host.runUntil(50 * MS);
    expect(r.lines()).toEqual(['2', '0', 'done']);
  });

  const cases: [string, 0 | 1, 0 | 1, McuHostErrorCode, string][] = [
    ['SPI.transfer with no device', 0, 0, 'mcu_unsupported_spi', 'spi_no_device'],
    ['Timer 1 input capture', 1, 0, 'mcu_unsupported_input_capture', 'timer1_input_capture'],
    [
      'Wire.begin(address): the TWI peripheral role',
      0,
      1,
      'mcu_unsupported_twi_peripheral',
      'twi_peripheral_role',
    ],
  ];
  for (const [what, d2, d3, code, reason] of cases) {
    it(`${what}: the run stops with ${code}, never a made-up value`, () => {
      const r = rig('unsupported');
      r.host.scheduleInput('D2', d2, 0);
      r.host.scheduleInput('D3', d3, 0);
      const error = errorOf(() => r.host.runUntil(50 * MS));
      expect(error.code).toBe(code);
      expect(error.message).toContain(reason);
      expect(r.host.timeNs).toBeLessThan(5 * MS); // stopped where it happened, not at the end
      expect(r.lines()).not.toContain('after');
      // Held in reset until the user starts again.
      expect(errorOf(() => r.host.runUntil(60 * MS)).code).toBe('mcu_stopped');
    });
  }

  it('the same sketch runs on when it touches none of them', () => {
    const r = rig('unsupported');
    r.host.scheduleInput('D2', 1, 0);
    r.host.scheduleInput('D3', 1, 0);
    r.host.runUntil(50 * MS);
    expect(r.lines()).toEqual(['after']);
  });

  describe('register-level cases (hand-assembled)', () => {
    const runAsm = (...parts: number[][]): McuHostError | null => {
      const host = new UnoHost({ onPad: () => {} });
      const words = parts.flat().length;
      host.load(program(...parts, asm.rjmp(words, words)));
      try {
        host.runUntil(1 * MS);
        return null;
      } catch (error) {
        if (error instanceof McuHostError) return error;
        throw error;
      }
    };
    it('SPI enabled as a peripheral (SPE without MSTR) stops the run', () => {
      const error = runAsm(asm.ldi(16, 0x40), asm.sts(0x4c, 16));
      expect(error?.code).toBe('mcu_unsupported_spi');
      expect(error?.message).toContain('spi_peripheral_role');
    });
    it('reading ICR1 in normal mode stops the run (it would hold a capture time)', () => {
      const error = runAsm(asm.lds(16, 0x86));
      expect(error?.code).toBe('mcu_unsupported_input_capture');
    });
    it('reading ICR1 while it is the TOP of fast PWM mode 14 (as written) runs on', () => {
      // TCCR1A = WGM11, TCCR1B = WGM13 | WGM12 | CS10; ICR1L = 0x34 (high byte through TEMP: 0).
      const error = runAsm(
        asm.ldi(16, 0x02),
        asm.sts(0x80, 16),
        asm.ldi(16, 0x19),
        asm.sts(0x81, 16),
        asm.ldi(16, 0x00),
        asm.sts(0x87, 16),
        asm.ldi(16, 0x34),
        asm.sts(0x86, 16),
        asm.lds(17, 0x86),
      );
      expect(error).toBeNull();
    });

    // WDTCSR (data 0x60): WDIE 0x40, WDCE 0x10, WDE 0x08. avr-libc's macros load both values
    // first, then write them back to back (the timed sequence needs <= 4 cycles between them).
    it('wdt_enable (WDCE|WDE, then WDE with a prescaler) stops the run', () => {
      const error = runAsm(
        asm.ldi(16, 0x18),
        asm.ldi(17, 0x08),
        asm.sts(0x60, 16),
        asm.sts(0x60, 17),
      );
      expect(error?.code).toBe('mcu_unsupported_watchdog');
      expect(error?.message).toContain('watchdog');
    });
    it('the watchdog interrupt alone (WDIE) stops the run', () => {
      const error = runAsm(asm.ldi(16, 0x40), asm.sts(0x60, 16));
      expect(error?.code).toBe('mcu_unsupported_watchdog');
    });
    it('WDCE|WDE with no second write leaves the watchdog on: the run stops', () => {
      const error = runAsm(asm.ldi(16, 0x18), asm.sts(0x60, 16));
      expect(error?.code).toBe('mcu_unsupported_watchdog');
    });
    it('wdt_disable (WDCE|WDE, then 0 within 4 cycles) runs on', () => {
      const error = runAsm(
        asm.ldi(16, 0x18),
        asm.ldi(17, 0x00),
        asm.sts(0x60, 16),
        asm.sts(0x60, 17),
      );
      expect(error).toBeNull();
    });
    it('a disable write later than 4 cycles after WDCE|WDE is too late: the run stops', () => {
      const nop = [0x0000];
      const error = runAsm(
        asm.ldi(16, 0x18),
        asm.ldi(17, 0x00),
        asm.sts(0x60, 16),
        nop,
        nop,
        nop,
        asm.sts(0x60, 17),
      );
      expect(error?.code).toBe('mcu_unsupported_watchdog');
    });
    it('wdt_reset (WDR) with the watchdog off runs on', () => {
      expect(runAsm([0x95a8])).toBeNull();
    });

    // ACSR (data 0x50): ACD 0x80, ACIE 0x08, ACIC 0x04. ADCSRB (0x7b) ACME 0x40. DIDR1 (0x7f).
    it('the comparator interrupt (ACIE with ACD clear) stops the run', () => {
      const error = runAsm(asm.ldi(16, 0x08), asm.sts(0x50, 16));
      expect(error?.code).toBe('mcu_unsupported_analog_comparator');
      expect(error?.message).toContain('analog_comparator');
    });
    it('the comparator as the Timer 1 capture source (ACIC) stops the run', () => {
      const error = runAsm(asm.ldi(16, 0x04), asm.sts(0x50, 16));
      expect(error?.code).toBe('mcu_unsupported_analog_comparator');
    });
    it('reading ACSR (the comparator output ACO) stops the run', () => {
      const error = runAsm(asm.lds(16, 0x50));
      expect(error?.code).toBe('mcu_unsupported_analog_comparator');
    });
    it('disabling the digital inputs of AIN0/AIN1 (DIDR1) stops the run', () => {
      const error = runAsm(asm.ldi(16, 0x03), asm.sts(0x7f, 16));
      expect(error?.code).toBe('mcu_unsupported_analog_comparator');
    });
    it('switching the comparator off (ACSR = ACD) or setting ACME alone runs on', () => {
      const error = runAsm(
        asm.ldi(16, 0x80),
        asm.sts(0x50, 16),
        asm.ldi(16, 0x88), // ACIE while the comparator is off: no interrupt can come
        asm.sts(0x50, 16),
        asm.ldi(16, 0x40),
        asm.sts(0x7b, 16),
      );
      expect(error).toBeNull();
    });
    // `ACSR |= _BV(ACD)` (avr-gcc: in r24,0x30; ori r24,0x80; out 0x30,r24) only switches the
    // comparator off: the value read goes straight back into ACSR, nothing else sees ACO.
    it('ACSR |= _BV(ACD) (read-modify-write that switches the comparator off) runs on', () => {
      expect(runAsm(asm.in(24, 0x30), asm.ori(24, 0x80), asm.out(0x30, 24))).toBeNull();
    });
    it('ACSR &= ~_BV(ACIE) (read-modify-write that only clears bits) runs on', () => {
      expect(runAsm(asm.in(24, 0x30), asm.andi(24, 0xf7), asm.out(0x30, 24))).toBeNull();
    });
    it('ACSR |= _BV(ACIE) with the comparator on still stops the run', () => {
      const error = runAsm(asm.in(24, 0x30), asm.ori(24, 0x08), asm.out(0x30, 24));
      expect(error?.code).toBe('mcu_unsupported_analog_comparator');
    });
    it('testing ACO (in, then sbrs on bit 5) stops the run', () => {
      const error = runAsm(asm.in(24, 0x30), asm.sbrs(24, 5), asm.inc(16));
      expect(error?.code).toBe('mcu_unsupported_analog_comparator');
    });

    // TIFR1 (I/O 0x16, data 0x36): ICF1 is bit 5. avr8js never sets it (no ICP1 edges, and not
    // at TOP in the ICR1 modes), so polling it is input capture without the interrupt.
    it('polling ICF1 (sbis TIFR1, 5) stops the run', () => {
      const error = runAsm(asm.sbis(0x16, 5), asm.inc(16));
      expect(error?.code).toBe('mcu_unsupported_input_capture');
      expect(error?.message).toContain('timer1_input_capture');
    });
    it('polling ICF1 (sbic TIFR1, 5) stops the run', () => {
      expect(runAsm(asm.sbic(0x16, 5), asm.inc(16))?.code).toBe('mcu_unsupported_input_capture');
    });
    it('testing ICF1 after in (sbrc / andi) stops the run', () => {
      expect(runAsm(asm.in(24, 0x16), asm.sbrc(24, 5), asm.inc(16))?.code).toBe(
        'mcu_unsupported_input_capture',
      );
      expect(runAsm(asm.lds(24, 0x36), asm.andi(24, 0x20), asm.inc(16))?.code).toBe(
        'mcu_unsupported_input_capture',
      );
    });
    it('reading all of TIFR1 into a variable stops the run (ICF1 would be in it)', () => {
      expect(runAsm(asm.in(24, 0x16), asm.sts(0x100, 24))?.code).toBe(
        'mcu_unsupported_input_capture',
      );
    });
    it('ICF1 tested from the reused loaded byte stops the run', () => {
      // in r24,TIFR1; sbrs r24,0; inc; sbrs r24,5 (the byte is reused, ICF1 tested later)
      const error = runAsm(
        asm.in(24, 0x16),
        asm.sbrs(24, 0),
        asm.inc(16),
        asm.sbrs(24, 5),
        asm.inc(16),
      );
      expect(error?.code).toBe('mcu_unsupported_input_capture');
      // ... and after an ORI that keeps bit 5
      expect(
        runAsm(asm.in(24, 0x16), asm.sbrc(24, 1), asm.ori(24, 0x01), asm.sbrc(24, 5))?.code,
      ).toBe('mcu_unsupported_input_capture');
    });
    it('reused TIFR1 byte tested only on OCF1A / TOV1, then overwritten, runs on', () => {
      expect(
        runAsm(
          asm.in(24, 0x16),
          asm.sbrs(24, 0),
          asm.inc(16),
          asm.sbrs(24, 1),
          asm.inc(16),
          asm.andi(24, 0x03),
          asm.in(24, 0x16), // overwritten: this read is a new load
          asm.sbrs(24, 0),
          asm.inc(16),
        ),
      ).toBeNull();
    });
    it('polling TOV1 / OCF1A in TIFR1 (other bits) runs on', () => {
      const error = runAsm(
        asm.sbis(0x16, 0),
        asm.inc(16),
        asm.sbic(0x16, 1),
        asm.inc(16),
        asm.in(24, 0x16),
        asm.sbrs(24, 2),
        asm.inc(16),
        asm.in(24, 0x16),
        asm.andi(24, 0x01),
        asm.in(24, 0x16), // TIFR1 |= _BV(TOV1): the value read only goes back into TIFR1
        asm.ori(24, 0x01),
        asm.out(0x16, 24),
        [0x9a00 | (0x16 << 3) | 1], // sbi TIFR1, OCF1A (the Servo library's TIFR1 |= _BV(OCF1A))
      );
      expect(error).toBeNull();
    });
  });
});

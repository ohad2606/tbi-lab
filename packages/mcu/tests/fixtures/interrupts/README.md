# interrupts fixture

- Source: `interrupts.ino` (ours): `attachInterrupt` on INT0 (D2, FALLING) and INT1 (D3,
  RISING), pin-change interrupts on D8 (PCINT0) and A0 (PCINT8) through the registers; the INT0
  handler toggles D13 through PINB; the four counters printed at 115200 baud every 5 ms.
- Built by hand with arduino-cli 1.6.0, core `arduino:avr@1.8.8` (avr-gcc from that core):
  `arduino-cli compile -b arduino:avr:uno --output-dir <tmp> packages/mcu/tests/fixtures/interrupts`,
  then `<tmp>/interrupts.ino.hex` copied to `interrupts.hex`. 2438 bytes of flash. Rebuilt on 2026-12-10 with
  the same result.
- sha256 of `interrupts.hex`: `186c02742305aabeb86cf54afbeb789d2be25c95fc5862086ae323315eef747f`
  (`tests/uno-interrupts.test.ts` checks the hash). No toolchain runs in CI.
- The hex contains Arduino AVR core code (LGPL-2.1) and avr-libc start-up code linked into the
  sketch. It is a test fixture only; shipping example hex files to users waits for the licence
  check in PLAN-UNO risk 1.

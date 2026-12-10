# port_regs fixture

- Source: `port_regs.ino` (ours): D4-D7 written together through PORTD with
  `delayMicroseconds(100)` between writes, D13 toggled through PINB, A0-A3 read together through
  PINC and printed at 115200 baud when the value changes.
- Built by hand with arduino-cli 1.6.0, core `arduino:avr@1.8.8` (avr-gcc from that core):
  `arduino-cli compile -b arduino:avr:uno --output-dir <tmp> packages/mcu/tests/fixtures/port_regs`,
  then `<tmp>/port_regs.ino.hex` copied to `port_regs.hex`. 1714 bytes of flash. Rebuilt on 2026-12-10 with
  the same result.
- sha256 of `port_regs.hex`: `c8e374da8d3ad2b83b64bacc06234aa7fd77b28a2bd168b94eb6a9a0fd4f3a26`
  (`tests/uno-interrupts.test.ts` checks the hash). No toolchain runs in CI.
- The hex contains Arduino AVR core code (LGPL-2.1) and avr-libc start-up code linked into the
  sketch. It is a test fixture only; shipping example hex files to users waits for the licence
  check in PLAN-UNO risk 1.

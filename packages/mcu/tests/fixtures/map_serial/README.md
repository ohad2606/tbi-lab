# map_serial fixture

- Source: `map_serial.ino` (ours): fixed `map()` cases (volatile, computed at run
  time) printed at 115200 baud, then `map(analogRead(A0), 0, 1023, 0, 180)` every 10 ms.
- Built by hand with arduino-cli 1.6.0, core `arduino:avr@1.8.8` (avr-gcc from that core):
  `arduino-cli compile -b arduino:avr:uno --output-dir <tmp> packages/mcu/tests/fixtures/map_serial`,
  then `<tmp>/map_serial.ino.hex` copied to `map_serial.hex`. 2556 bytes of flash. Rebuilt on 2026-12-10 with
  the same result.
- sha256 of `map_serial.hex`: `b85c700e52fee6ad2db7d9dcdd3ade492fc6309f2c7bfcf35c259aeb5b751ef0`
  (`tests/uno-interrupts.test.ts` checks the hash). No toolchain runs in CI.
- The hex contains Arduino AVR core code (LGPL-2.1) and avr-libc start-up code linked into the
  sketch. It is a test fixture only; shipping example hex files to users waits for the licence
  check in PLAN-UNO risk 1.

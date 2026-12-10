# twi_nack fixture

- Source: `twi_nack.ino` (ours): `Wire` as controller with no device on the bus: prints the result of
  `endTransmission()` to address 0x27, of `requestFrom(0x27, 2)`, then `done` (115200 baud).
- Built by hand with arduino-cli 1.6.0, core `arduino:avr@1.8.8` (avr-gcc from that core), under
  the pipeline lock:
  `ARDUINO_DIRECTORIES_DATA=~/tools/arduino-cli/data arduino-cli compile -b arduino:avr:uno --output-dir <tmp> packages/mcu/tests/fixtures/twi_nack`,
  then `<tmp>/twi_nack.ino.hex` copied to `twi_nack.hex`. 4088 bytes of flash.
- sha256 of `twi_nack.hex`: `ad915cc83563942063f7ab79204627667303db0c761925c3c992cb81a0c26978`
  (`tests/uno-peripheral-faults.test.ts` checks the hash). No toolchain runs in CI.
- The hex contains Arduino AVR core code (LGPL-2.1) and avr-libc start-up code linked into the
  sketch. It is a test fixture only; shipping example hex files to users waits for the licence
  check in PLAN-UNO risk 1.

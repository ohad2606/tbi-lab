# twi_target fixture

- Source: `twi_target.ino` (ours): `Wire` as controller against the devices the test attaches through
  `McuHostEvents.i2cTarget`: an I2C scanner over 0x01-0x7E, a 4-byte write to 0x27 (result and its
  `micros()` duration), a 1-byte write to 0x28, `requestFrom(0x27, 2)` and the bytes, then `done`
  (115200 baud).
- Built by hand with arduino-cli 1.6.0, core `arduino:avr@1.8.8` (avr-gcc from that core), under
  the pipeline lock:
  `ARDUINO_DIRECTORIES_DATA=~/tools/arduino-cli/data arduino-cli compile -b arduino:avr:uno --output-dir <tmp> packages/mcu/tests/fixtures/twi_target`,
  then `<tmp>/twi_target.ino.hex` copied to `twi_target.hex`. 4426 bytes of flash.
- sha256 of `twi_target.hex`: `871bd09a2f653671e22a16c2e6d0dbc02e0c61e90e56e5ffd0fd348d1c23ee5a`
  (`tests/uno-twi.test.ts` checks the hash). No toolchain runs in CI.
- The hex contains Arduino AVR core code (LGPL-2.1) and avr-libc start-up code linked into the
  sketch. It is a test fixture only; shipping example hex files to users waits for the licence
  check in PLAN-UNO risk 1.

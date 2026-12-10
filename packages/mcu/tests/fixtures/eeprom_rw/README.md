# eeprom_rw fixture

- Source: `eeprom_rw.ino` (ours): the `EEPROM` library. Prints cell 0, writes 42 to it, prints it again,
  then prints cell 1023, on `Serial` at 115200 baud.
- Built by hand with arduino-cli 1.6.0, core `arduino:avr@1.8.8` (avr-gcc from that core), under
  the pipeline lock:
  `ARDUINO_DIRECTORIES_DATA=~/tools/arduino-cli/data arduino-cli compile -b arduino:avr:uno --output-dir <tmp> packages/mcu/tests/fixtures/eeprom_rw`,
  then `<tmp>/eeprom_rw.ino.hex` copied to `eeprom_rw.hex`. 1774 bytes of flash.
- sha256 of `eeprom_rw.hex`: `2d72683e575043e181228047270c934310d1b5b1e1452df08b1d7932577f3185`
  (`tests/uno-eeprom.test.ts` checks the hash). No toolchain runs in CI.
- The hex contains Arduino AVR core code (LGPL-2.1) and avr-libc start-up code linked into the
  sketch. It is a test fixture only; shipping example hex files to users waits for the licence
  check in PLAN-UNO risk 1.

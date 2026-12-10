# button_serial fixture

- Source: `button_serial.ino` (ours): button on D2 with `INPUT_PULLUP` drives the LED on D13,
  `Serial` at 9600 baud both ways, and a pad edge on D8 every 1000 ms of `millis()`.
- Built by hand with arduino-cli 1.6.0, core `arduino:avr@1.8.8` (avr-gcc from that core):
  `arduino-cli compile -b arduino:avr:uno --output-dir <tmp> packages/mcu/tests/fixtures/button_serial`
  then `<tmp>/button_serial.ino.hex` copied to `button_serial.hex`. 2538 bytes of flash.
- sha256 of `button_serial.hex`: `beb1f8b344374ba0bae5861b1a41deae0e2ac4d315ced610845452afee8249f8`
  (`tests/uno-io.test.ts` checks the hash). No toolchain runs in CI.
- The hex contains Arduino AVR core code (LGPL-2.1) and avr-libc start-up code linked into the
  sketch. It is a test fixture only; shipping example hex files to users waits for the licence
  check in PLAN-UNO risk 1.

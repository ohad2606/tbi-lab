# pulse_in fixture

- Source: `pulse_in.ino` (ours): the HC-SR04 pattern. A 10 us trigger pulse on D8, then
  `pulseIn(7, HIGH)` with the default 1 s timeout; the result in microseconds on `Serial` at 115200
  baud (0 = timeout), then 20 ms pause.
- Built by hand with arduino-cli 1.6.0, core `arduino:avr@1.8.8` (avr-gcc from that core), under
  the pipeline lock:
  `ARDUINO_DIRECTORIES_DATA=~/tools/arduino-cli/data arduino-cli compile -b arduino:avr:uno --output-dir <tmp> packages/mcu/tests/fixtures/pulse_in`,
  then `<tmp>/pulse_in.ino.hex` copied to
  `pulse_in.hex`. 2356 bytes of flash.
- sha256 of `pulse_in.hex`: `e184c148ed4a8648e24ceafc102fa865b6f91fc8139bb68111bf9d39c29e7577`
  (`tests/uno-pulse-in.test.ts` checks the hash). No toolchain runs in CI.
- The hex contains Arduino AVR core code (LGPL-2.1) and avr-libc start-up code linked into the
  sketch. It is a test fixture only; shipping example hex files to users waits for the licence
  check in PLAN-UNO risk 1.

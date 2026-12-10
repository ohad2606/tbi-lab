# analog_serial fixture

- Source: `analog_serial.ino` (ours): `analogRead(A0)` and `analogRead(A3)` printed over `Serial`
  at 115200 baud with the time one `analogRead` took (`micros()`), every 2 ms.
- Built by hand with arduino-cli 1.6.0, core `arduino:avr@1.8.8` (avr-gcc from that core), under
  the pipeline lock: `arduino-cli compile -b arduino:avr:uno --output-dir <tmp>
packages/mcu/tests/fixtures/analog_serial`, then `<tmp>/analog_serial.ino.hex` copied to
  `analog_serial.hex`. 2054 bytes of flash.
- sha256 of `analog_serial.hex`: `7be3cd4c52927f385ec3fcc5a90e913623b3e4a1623070c1d79704d086030547`
  (`tests/uno-analog.test.ts` checks the hash). No toolchain runs in CI.
- The hex contains Arduino AVR core code (LGPL-2.1) and avr-libc start-up code linked into the
  sketch. It is a test fixture only; shipping example hex files to users waits for the licence
  check in PLAN-UNO risk 1.

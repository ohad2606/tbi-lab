# servo_sweep fixture

- Source: `servo_sweep.ino` (ours): `Servo` on D9: `write(0)`, `write(90)`, `write(180)`,
  `writeMicroseconds(1500)` 200 ms each, then `detach()`.
- Built by hand with arduino-cli 1.6.0, core `arduino:avr@1.8.8` (avr-gcc from that core):
  `arduino-cli compile -b arduino:avr:uno --output-dir <tmp> packages/mcu/tests/fixtures/servo_sweep`,
  then `<tmp>/servo_sweep.ino.hex` copied to `servo_sweep.hex`. 2012 bytes of flash. Rebuilt on 2026-12-10 with
  the same result.
- Servo library 1.3.0 (arduino-libraries, LGPL-2.1-or-later in `src/avr/Servo.cpp`; licence table
  row "Servo"), installed for this build with `arduino-cli lib install Servo@1.3.0` (checksum from
  the signed library index) into a separate user directory (`ARDUINO_DIRECTORIES_USER`); it is
  not part of the core.
- sha256 of `servo_sweep.hex`: `5cfb9f5ce0e2828c497c7e705e360967db90464a989c7777fbd7fc09477d1312`
  (`tests/uno-servo.test.ts` checks the hash). No toolchain runs in CI.
- The hex contains Arduino AVR core code (LGPL-2.1) and avr-libc start-up code linked into the
  sketch and the Servo library (LGPL-2.1-or-later). It is a test fixture only; shipping example hex files to users waits for the licence
  check in PLAN-UNO risk 1.

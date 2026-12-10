# tone_out fixture

- Source: `tone_out.ino` (ours): `tone(8, 440)` for 300 ms, then `noTone(8)`; 100 ms later
  `tone(9, 1000, 100)`, which stops by itself.
- Built by hand with arduino-cli 1.6.0, core `arduino:avr@1.8.8` (avr-gcc from that core), under
  the pipeline lock:
  `ARDUINO_DIRECTORIES_DATA=~/tools/arduino-cli/data arduino-cli compile -b arduino:avr:uno --output-dir <tmp> packages/mcu/tests/fixtures/tone_out`,
  then `<tmp>/tone_out.ino.hex` copied to `tone_out.hex`. 2290 bytes of flash.
- sha256 of `tone_out.hex`: `b388f6fffcc507a4cb012b9bd39c191f33fac4a09676849d41fcd6876213f820`
  (`tests/uno-tone.test.ts` checks the hash). No toolchain runs in CI.
- The hex contains Arduino AVR core code (LGPL-2.1) and avr-libc start-up code linked into the
  sketch. It is a test fixture only; shipping example hex files to users waits for the licence
  check in PLAN-UNO risk 1.

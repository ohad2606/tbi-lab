# unsupported fixture

- Source: `unsupported.ino` (ours): hardware the simulator does not model, chosen by the levels on D2 (bit 0)
  and D3 (bit 1) at start: 0 = `SPI.transfer` with no device, 1 = Timer 1 input capture,
  2 = `Wire.begin(8)` (TWI peripheral role), 3 = nothing. Prints `after` if it got past it.
- Built by hand with arduino-cli 1.6.0, core `arduino:avr@1.8.8` (avr-gcc from that core), under
  the pipeline lock:
  `ARDUINO_DIRECTORIES_DATA=~/tools/arduino-cli/data arduino-cli compile -b arduino:avr:uno --output-dir <tmp> packages/mcu/tests/fixtures/unsupported`,
  then `<tmp>/unsupported.ino.hex` copied to `unsupported.hex`. 3456 bytes of flash.
- sha256 of `unsupported.hex`: `72eb292c461106872e135ffeaef44136824d10475215f92917a850f874a44d21`
  (`tests/uno-peripheral-faults.test.ts` checks the hash). No toolchain runs in CI.
- The hex contains Arduino AVR core code (LGPL-2.1) and avr-libc start-up code linked into the
  sketch. It is a test fixture only; shipping example hex files to users waits for the licence
  check in PLAN-UNO risk 1.

# blink fixture

- Source: `blink.ino` (ours).
- Built by hand with arduino-cli 1.6.0, core `arduino:avr@1.8.8` (avr-gcc from that core):
  `arduino-cli compile -b arduino:avr:uno --output-dir <tmp> packages/mcu/tests/fixtures/blink`
  then `<tmp>/blink.ino.hex` copied to `blink.hex`. 924 bytes of flash.
- sha256 of `blink.hex`: `fca1d74f3e16ea45d3e7aaf7d3b89f0dabb462a645d241aa5cf74dce11fb84c3`
  (rebuilt on 2026-12-10 with the same result; `tests/uno-blink.test.ts` checks the hash).
- The hex contains Arduino AVR core code (LGPL-2.1) and avr-libc start-up code linked into the
  sketch. It is a test fixture only; shipping example hex files to users waits for the licence
  check in PLAN-UNO risk 1.

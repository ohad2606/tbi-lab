# pwm_out fixture

- Source: `pwm_out.ino` (ours): `analogWrite` on D3, D5, D6, D9, D10, D11; at 100 ms D9 changes
  from 191 to 32; at 200 ms D9 gets 0 and D11 gets 255 (the Arduino core then switches the timer
  output off and writes the pin).
- Built by hand with arduino-cli 1.6.0, core `arduino:avr@1.8.8` (avr-gcc from that core), under
  the pipeline lock: `arduino-cli compile -b arduino:avr:uno --output-dir <tmp>
packages/mcu/tests/fixtures/pwm_out`, then `<tmp>/pwm_out.ino.hex` copied to `pwm_out.hex`.
  1058 bytes of flash.
- sha256 of `pwm_out.hex`: `5967a7893d1db42d44edf2bb9917fe2e701fe98f0a42ebd8d4fa70ca2b623dde`
  (`tests/uno-analog.test.ts` checks the hash). No toolchain runs in CI.
- The hex contains Arduino AVR core code (LGPL-2.1) and avr-libc start-up code linked into the
  sketch. It is a test fixture only; shipping example hex files to users waits for the licence
  check in PLAN-UNO risk 1.

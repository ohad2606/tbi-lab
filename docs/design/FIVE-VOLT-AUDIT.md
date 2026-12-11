# 5 V audit of the part models (PLAN-UNO Phase 2, slice 3)

Code: `packages/engine/src/fiveVoltAudit.ts` (one row per catalog type, enforced by
`packages/engine/tests/five-volt-audit.test.ts`). Every supply range is read from the part model's own
constant; the datasheet citation sits in that model file. Nothing here is a new number.

Status: **valid-5v** = the datasheet operating supply includes 5 V; **refused-5v** = it does not, and the
engine refuses by name; **passive** = no supply pin, its own ratings apply at any voltage; **not-a-part** =
bench or board.

| Type | Status | Supply (model) | At 5 V / on an Uno pin | Source (model file) | Unverified |
|---|---|---|---|---|---|
| `instrument.lab_psu` | not-a-part | any | ideal supply (`psu_ideal`) | `devices.ts` | – |
| `component.ground` | not-a-part | – | reference node | `session.ts` | – |
| `board.esp32_devkitc_wroom32` | not-a-part | 3.3 V | pads −0.3…3.6 V, not 5 V tolerant: over-voltage rows (unchanged) | ESP32 datasheet v5.3 Table 5-3 (`boardDef.ts`) | – |
| `component.resistor` | passive | – | power (series rating), max working voltage | `resistorRating.ts` (KOA CF series) | – |
| `component.led` | passive | – | I_F 30 mA, V_R 6 V, P; a 5 V pad needs a series resistor | Vishay 83012 / 83009 (`ratings.ts`) | – |
| `component.diode` | passive | – | 1N4148 I_F 300 mA, V_R 75 V | Vishay 81857 (`ratings.ts`) | – |
| `component.push_button`, `component.toggle_switch` | passive | – | ideal contact (`switch_ideal`) | – | contact rating: no datasheet, not checked |
| `component.rgb_led` | passive | – | per die I_F, V_R 5 V, P | WP154A4SUREQBFZGC (`parts/rgbLed.ts`) | – |
| `component.photoresistor` | passive | – | GL5528 150 V, 100 mW | Senba GL55 manual (`parts/photoresistor.ts`) | – |
| `component.buzzer` | valid-5v | 3–6 V | 27.6 mA at 5 V (graph reading): above the Uno 20 mA test condition → `gpio_source_current` (operating) | CEM-1205-IC (`parts/buzzer.ts`) | – |
| `component.relay` | valid-5v | coil 3.75 (pull-in)–6 V | ≈71 mA coil: above the Uno 40 mA absolute maximum → `gpio_source_current` (absolute); needs a transistor | Songle SRD (`parts/relay.ts`) | – |
| `component.bjt_npn` | passive | – | 2N3904 V_CEO 40 V etc. | onsemi 2N3903/D (`parts/bjtNpn.ts`) | – |
| `sensor.pir_hc_sr501` | valid-5v | 4.5–20 V | output HIGH 3.3 V ≥ Uno V_IH 3.0 V | HC-SR501 sheets (`parts/pir.ts`) | – |
| `display.led_matrix_8x8` | passive | – | dots outside 1–20 mA flagged outside the model | Velleman VMP502 (`parts/ledMatrix.ts`, `models.ts`) | absolute maxima: none published, none checked |
| `component.capacitor` | passive | – | user-set rated voltage | `parts/capacitor.ts` | – |
| `sensor.hc_sr04` | valid-5v | 4.5–5.5 V | ECHO to V_CC: inside the Uno pad range | Cytron / Elecfreaks (`parts/ultrasonic.ts`) | – |
| `sensor.dht22` | valid-5v | 3.3–6 V | – | AM2302 / DHT22 sheets (`parts/dht22.ts`) | – |
| `display.lcd1602_i2c` | valid-5v | 4.5–5.5 V | PCF8574 V_IH 0.7 V_DD; on the Uno session the idle SDA/SCL levels are also checked against the Uno V_IH 3.0 V (`i2cLcdBridge.ts`, see "Uno I2C" below) | JHD659, NXP PCF8574 (`parts/lcd.ts`) | – |
| `component.servo_sg90` | valid-5v | 4.8–6.0 V | holds and is flagged outside the range | TowerPro SG90 (`parts/servo.ts`) | signal thresholds 2.0/0.8 V (assumption); supply current not modelled |
| `logic.gate_*` (AND, NAND, OR, NOR, XOR, NOT) | valid-5v | 1.65–5.5 V | V_CC 4.5–5.5 V row; an Uno pad on a gate is bounded with the ATmega328P levels (slice 4, `padBoundsFor`) | TI SN74LVC1G (`logic/lvc1g.ts`) | – |
| `logic.quad_and` | **refused-5v** | 1.65–3.6 V | a 5 V supply → `logic_supply_uncharacterized` | TI SN74LVC08A §5.4 (`logic/lvc08a.ts`) | – |
| `component.potentiometer` | passive | – | PTV09A 20 VDC, 0.05 W, track current | Bourns PTV09 (`parts/potentiometer.ts`) | – |

## Uno pad limits (ratings.ts, from the Uno BoardDef)
ATmega328P, Microchip DS40002061B (sha256 b9b9d83c…9320e), read from the PDF:
- §30.1 p. 322: DC current per I/O pin **40 mA** → `absolute`; DC current VCC and GND pins **200 mA** →
  `gpio_port_current` (`VCC` / `GND`, `absolute`; pin currents only, the MCU's own I_CC is not modelled);
  voltage on any pin −0.5 V … VCC + 0.5 V → over-voltage rows `absolute`.
- Table 30-1 notes 3–4 p. 323: V_OH / V_OL test condition **20 mA** at 5 V, "pins are not ensured to source
  [sink] current greater than the listed test condition" → `operating`; port-group sums ΣI_OH 150 mA
  (C0–C5 + D0–D4; B0–B5 + D5–D7) and ΣI_OL 100 mA (C0–C5; B0–B5 + D5–D7; D0–D4) → `gpio_port_current` (`operating`).

## Uno I2C (PCF8574 LCD) and pull-ups
The Uno session drives the PCF8574/HD44780 module from the sketch's Wire events (`packages/mcu/src/avr/i2cLcdBridge.ts`).
SDA must be on A4's net and SCL on A5's; the module must be powered; both idle lines must reach the PCF8574 V_IH
(0.7 V_DD) and the Uno V_IH (3.0 V). Only the DC level is checked, not rise time against bus capacitance.
- **Uno: no external resistors needed.** `Wire.begin()` switches on the A4/A5 internal pull-ups (Wire `utility/twi.c:88-89`,
  as on real hardware). The Uno pad model's pull-up is a real resistor (35 kΩ, `unoPad.ts`) in the solve, so it counts as the
  bus pull-up. With the pull-ups off (or the wires missing) the address is not acknowledged (`no_pullup`).
- **ESP32: external pull-ups needed.** The ESP32 runtime does not model pad pull-ups; the module is modelled without
  on-board pull-ups and the bus works only through pull-ups present in the circuit (`packages/engine/src/parts/lcd.ts:17-19`).
  Add real pull-up resistors from SDA and SCL to the supply.

## Open (slice 4 / Phase 7)
- Guarantee bounds (`logic/bounds.ts`) with an Uno pad model; until then Uno pad + logic part is refused.
- Row texts: the existing pad row keys say "typical drive" / "IO<n>" (ESP32 wording); the Uno UI (Phase 7)
  needs board-aware row texts and D/A pin labels.

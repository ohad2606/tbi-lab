# Board abstraction and 5 V logic (PLAN-UNO Phase 2, stream B)

Status: slices 1–4 implemented (golden suite; `BoardDef` + registry; Uno BoardDef; pad-model factory; session board
selection, per-board pad ratings, 5 V audit; guarantee bounds with the board's pad). Host side planned below.

Slice 4 as built:
- `logic/bounds.ts` reads every pad figure from `PadBounds` (`padBoundsFor(boardId)`, from the BoardDef): output bands
  HIGH [V_OH min, VDD] / LOW [0, V_OL max], input thresholds V_IH / V_IL (`padInput`), input leakage (`padleak`,
  `padLoad`). The ESP32 values are the same doubles as before (Object.is test; golden suite byte-identical). The
  session passes its board's bounds; the slice-3 refusal `board_not_bounded` is gone (its i18n keys stay, unused).
- Uno: V_OH 4.2 V, V_OL 0.9 V (both at the 20 mA test point), V_IH 3.0 V, V_IL 1.5 V, I_IL/I_IH 1 µA (DS40002061B
  Table 30-1). Light-load envelope 100 µA reused from S30-L1 for every board (an assumption; the 20 mA test condition
  would be the datasheet's own point — a decision, not made). Cause tokens of a non-ESP32 band: `mcu_voh` / `mcu_vol`
  (app texts for them are Phase 7).
- `EngineSession.padModel` and `padInputLevel(pinResult, pad)` (0 / 1 / 'undefined'): the board's thresholds for a
  host reading an input. The R1 harness and the ESP32 Session Host keep their ESP32 constants (ESP32-only code).
- Findings: a 3.3 V CMOS HIGH is guaranteed HIGH on the Uno (V_IH = 0.6 × 5 V = 3.0 V); 2.5–2.99 V is undefined on the
  Uno and HIGH on the ESP32. An Uno LOW (guaranteed only ≤ 0.9 V) does not meet a 3.3 V LVC gate's V_IL 0.8 V: refused.
  An Uno pad on a gate input is off the I_CC / ΔI_CC test voltages, so a bench supply's current limit is refused by
  name (the existing S22-Q1 / S29-D1 rule).

Slice 3 as built:
- `EngineSession(snapshot, { pins, board? })`: board = the caller's, else the snapshot's board component, else the
  ESP32 (`DEFAULT_BOARD`, `sessionBoard`). The ESP32 keeps the `ESP32_PAD` instance and its GPIO 0–39 check; other
  boards accept only their BoardDef pins. A board component of another type is refused (`invalid_attachment`).
- An Uno pad next to a logic part is refused (`logic_bound_not_established`, reason `board_not_bounded`): the bounds
  are ESP32-only until slice 4.
- `ratingWarnings(snapshot, outcome, mcu?)`: with `mcu`, pad nets come from the attachments (projections work);
  non-ESP32 boards use their BoardDef limits (`testConditionPinCurrentA`, `absMaxPinCurrentA`, `portGroups`,
  `absMaxSupplyPinCurrentA`, new code `gpio_port_current`). The ESP32 path is unchanged.
- 5 V audit: `docs/design/FIVE-VOLT-AUDIT.md`.

Slice 2 as built (differs from the plan below where noted):
- Uno values read from Microchip DS40002061B (Table 30-1, TA = 85 °C rows; §30.1 absolute maxima), the Arduino
  UNO R3 manual A000066 and the AVR core 1.8.8 `pins_arduino.h`; hashes and sections in `boardDef.ts`. The chords
  are 40 Ω high / 45 Ω low (V_OH 4.2 V and V_OL 0.9 V at 20 mA). UNVERIFIED: pull-up model value 35 kΩ (midpoint of
  the published 20–50 kΩ; no typical is published).
- `BoardId` = catalog boards + `board.arduino_uno_r3`. The schema literal waits for the Uno UI (it would need catalog,
  palette, schematic and 3D entries); `BOARDS_NOT_IN_CATALOG` lists it and the registry test enforces that.
- `padModelFor(def)` / `padModelForBoard(id)` in `packages/engine/src/padModel.ts`; `GpioPin(id, node, mode, pad = ESP32_PAD)`;
  a pull the board lacks (Uno pull-down) throws. `classifyPadInput(v, logic)` returns 0 / 1 / 'undefined'.
- Not done yet (moved to slice 3/4): `McuPinAttachment.board` in `session.ts`, per-board ratings in `ratings.ts`.
Owner: stream B. Plan: PLAN-UNO (internal plan of record) §2 row 2, "Where the bridge lives today", §5 risk 4.

## Goal and rule
The engine's MCU pad model is hard-wired to the classic ESP32 (3.3 V). An Arduino Uno (ATmega328P,
5 V) needs the same pad model parameterised by board. **Every slice keeps the ESP32 bit-identical**:
`packages/engine/tests/golden/esp32-engine.golden.json` and `runtime/host/tests/golden/esp32-pwm.golden.json`
must not change. A changed golden file is a finding for the PM, never a quiet regeneration
(`TBI_GOLDEN_WRITE=1` rewrites and then fails on purpose; the files are excluded from prettier).

## BoardDef (packages/domain/src/boards/boardDef.ts)
```ts
type BoardId = Extract<ComponentTypeId, `board.${string}`>;  // follows the schema literal
interface BoardDef {
  id: BoardId; mcu: string;            // 'esp32' | later 'avr'
  vddV: number;                        // I/O supply the thresholds are specified at
  logic: { vilV; vihV; volV; vohV };   // datasheet guaranteed levels at vddV
  padRangeV: { min; max };             // specified pad range (warnings only)
  pull: { modelOhm; minOhm?; maxOhm? };// internal pull resistor (ATmega: 20–50 kΩ range)
  pins: BoardPinDef[];                 // offered pins only
  sources: string[];                   // datasheet references
}
interface BoardPinDef { terminal; mcuPin; label; digitalIn; digitalOut; analogIn; pwm; i2c?: 'sda'|'scl'; pull: 'up-down'|'up'|'none' }
```
- Pin capabilities say what **TBI Lab supports** on the pin (the existing capability-map rule: expose only
  what is guaranteed). Hardware-only facts stay in the per-board pin map (`esp32DevkitcWroom32.ts`).
- Registry: `BOARDS`, `boardDef(id)`, `isBoardId(type)`, `boardPin(def, mcuPin)`. A test requires every
  `board.*` catalog type to have a BoardDef, so adding the Uno component without its BoardDef fails CI.
- **Why domain, not engine:** the domain already owns the board pin maps; the engine depends on the domain
  (never the reverse); the Session Host, builder and the AVR Worker read board facts without the solver.
- The ESP32 BoardDef keeps the original *expressions* (`0.75 * 3.3`, not `2.475`: different doubles).
- Model derivations (Thevenin driver resistances, leakage conductance) stay in the engine; slice 2 moves
  them behind a per-board pad-model factory, derived from BoardDef facts plus the drive points.

## Engine parameterisation
- Slice 1 (done): `esp32Gpio.ts` reads `VDD_V`, `V_IH_V`, `V_IL_V`, `V_PIN_MAX_V/MIN_V`, `V_OH_CHAR_V`,
  `R_PULL_OHM` from `boardDef('board.esp32_devkitc_wroom32')`; `bounds.ts` reads `ESP32_V_OL_MAX_V` from it.
  Exported names unchanged, so no consumer changes.
- Slice 2: `GpioPin` takes a `PadModel` (`vdd`, `rDriveHigh/Low`, `rPull`, `gLeak`, characterised points),
  built by `padModelFor(board)`; the ESP32 instance is the current constants. `McuPinAttachment`
  (`session.ts:57`) gains an optional `board?: BoardId` (default ESP32, so existing requests are unchanged);
  the session builds each pad from its board's model. `RuntimePinMode` stays as is (`input-pullup` is Phase 5).
  `interpretDigitalInput(v, prev, logic = ESP32.logic)` gains an optional thresholds argument.

## The 9 consumers of the 3.3 V constants (plan in slice 2 unless noted)
| File | Uses | Planned change |
|---|---|---|
| `packages/engine/src/session.ts` | `GpioPin`, `outsideCharacterizedRegion`, `V_OH_CHAR_V` (`padVoh`) | build pads via `padModelFor(attachment.board)`; `padVoh` from that model |
| `packages/engine/src/ratings.ts` | `V_PIN_MAX/MIN_V`, `I_OL_A`, `typicalSourceA` | look up the pad's board (from the snapshot's board component) for range and drive limits |
| `packages/engine/src/logic/bounds.ts` | `VDD_V`, `V_IH_V`, `V_IL_V`, `V_OH_CHAR_V`, `ESP32_V_OL_MAX_V` | per-pad board logic levels in the guarantee checks |
| `runtime/host/session.ts` | `V_IL_V`, `V_IH_V`, `interpretDigitalInput` | ESP32-only host: pass `ESP32` explicitly; no value change |
| `runtime/host/pwmElectrical.ts` | `V_IL_V`, `V_IH_V`, `interpretDigitalInput` | take thresholds as a parameter (the AVR Worker reuses `combinePwm`) |
| `runtime/host/devices.ts` | `V_IL_V`, `V_IH_V`, `interpretDigitalInput` | ESP32 host: explicit ESP32 logic |
| `runtime/host/i2cDevices.ts` | `V_IH_V` | explicit ESP32 logic (slice 4 decides Uno I2C) |
| `runtime/harness/closedLoop.ts` | `GpioPin`, `interpretDigitalInput` | R1 harness, ESP32 only: unchanged |
| `runtime/harness/circuitSession.ts` | `GpioPin`, `interpretDigitalInput` | R1 harness, ESP32 only: unchanged |

`logic/provenance.ts` names `VDD_V`, `I_OH_A`, `I_OL_A`, `R_PULL_OHM` as strings (provenance records); it gets
ATmega rows in slice 3. `index.ts` only re-exports.

## The schema literal board type (`packages/domain/src/schema.ts:73`)
`ComponentTypeId` stays a closed literal union; the Uno is an **additive** member `board.arduino_uno_r3`
with its catalog entry (terminals `d0`…`d13`, `a0`…`a5`, `5v`, `3v3`, `gnd`, `vin`). `BoardId` follows
automatically. No migration: existing projects never contain the new type. Host literals
(`runtime/host/session.ts:850,1320,1801`) stay ESP32-only because the Session Host is ESP32-only; the AVR Worker
reads `isBoardId` / `boardDef`.

## Slice plan
1. **(done)** Golden suite (engine + host PWM); `BoardDef` + registry; ESP32 from the existing constants.
2. **Uno BoardDef + pad-model factory.** Uno pure data: D0–D13, A0–A5 (`analogIn` Phase 5), PWM 3, 5, 6, 9, 10, 11,
   I2C A4 = SDA / A5 = SCL, D0/D1 = USART, pull `up` 20–50 kΩ, vdd 5.0, thresholds from the ATmega328P
   datasheet DC characteristics (V_IL 0.3·VCC, V_IH 0.6·VCC, V_OL/V_OH at their test currents) **read from a
   fetched PDF with page cited** (slice 1 had no PDF text tool, so no Uno values were entered). Pad model
   factory; `McuPinAttachment.board`. Exit: an Uno pin sources 5 V into LED + 220 Ω with the hand-calculated
   current; ESP32 goldens unchanged.
3. **5 V audit of every part.** For each catalog part: supply range, input thresholds and absolute maxima at
   5 V (LCD, HC-SR04, DHT22, PIR, servo, relay, buzzer, logic gates, LED cards), each with a test at 5 V
   and a "not 5 V tolerant" warning where the datasheet says so. Unknown → `unsupported`, never guessed.
4. **Host side.** Thresholds and pad models as parameters in `pwmElectrical.ts`, `devices.ts`, `i2cDevices.ts`;
   the engine half of the host-neutral MCU interface (pad events, scheduled input edges, I2C transactions,
   ADR-011 model) agreed with `tbi-avr-dev`.

## Risks
- `session.ts` (1,700 lines) is the regression risk (plan §5 risk 4); the goldens gate every slice.
- Goldens are bit-exact; a V8 change in `Math.exp`/`Math.log` could move a last bit. That would be a finding to
  investigate, not to regenerate.

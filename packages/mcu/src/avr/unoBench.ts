/**
 * The fixed bench circuit of Phase 4, solved by the product engine (`Circuit`: Newton with
 * exact-residual verification):
 *   D13 -> 220 ohm -> red LED (TLHR5400 card) -> GND
 *   D2  -> push button -> GND
 * The student's circuit through `EngineSession` is `sessionBench.ts` (a `start` with `circuit`);
 * this fixed bench stays the default of a `start` without one, for the Phase-4/5 tests.
 */
import { Circuit, Diode, LED_TLHR5400, Resistor, VoltageSource } from '@tbi-lab/engine';
import type { InputLevel, PadDrive, PadId } from '../mcuHost.js';
import { UNO_PIN_ABS_MAX_A, unoInputLevel, unoPadThevenin } from './unoPad.js';

export const LED_PAD: PadId = 'D13';
export const BUTTON_PAD: PadId = 'D2';

/**
 * A high-impedance pad or an open button stays in the netlist as this resistance (to 0 V), so
 * the node count never changes. It carries picoamperes at most, far below the 1 uA pad leakage
 * that is not modelled either.
 */
const OPEN_OHM = 1e12;
/** Closed contact of a small tactile switch: 100 mohm, the usual datasheet maximum [estimate]. */
const BUTTON_CLOSED_OHM = 0.1;

export interface BenchSolution {
  /** LED pad voltage and LED current. */
  readonly padV: number;
  readonly ledA: number;
  /** Button pad voltage, and the logic level the MCU input sees there. */
  readonly buttonV: number;
  readonly buttonLevel: InputLevel;
}

/** What the Worker session needs from a bench (tests inject one whose solver fails). */
export interface Bench {
  setDrive(pad: PadId, drive: PadDrive): void;
  setButton(pressed: boolean): void;
  /** Solve the operating point. Throws when the solver refuses or a pad is over its limit. */
  solve(): BenchSolution;
}

class BenchPad {
  private readonly source: VoltageSource;
  private readonly driver: Resistor;
  drive: PadDrive = 'input';

  constructor(
    circuit: Circuit,
    private readonly node: string,
  ) {
    this.source = circuit.add(new VoltageSource(`${node}-src`, `${node}-int`, '0', 0));
    this.driver = circuit.add(new Resistor(`${node}-drv`, `${node}-int`, node, OPEN_OHM));
  }

  apply(): void {
    const pad = unoPadThevenin(this.drive);
    this.source.voltageV = pad ? pad.voltageV : 0;
    this.driver.resistanceOhm = pad ? pad.resistanceOhm : OPEN_OHM;
  }

  /** Current out of the pad into the circuit, from the solved pad voltage (Ohm's law on the driver). */
  currentA(padV: number): number {
    return (this.source.voltageV - padV) / this.driver.resistanceOhm;
  }

  get nodeName(): string {
    return this.node;
  }
}

export class UnoBench implements Bench {
  private readonly circuit = new Circuit();
  private readonly led = new BenchPad(this.circuit, 'pad');
  private readonly button = new BenchPad(this.circuit, 'btn');
  private readonly contact = this.circuit.add(new Resistor('SW1', 'btn', '0', OPEN_OHM));
  private pressed = false;

  constructor(seriesOhm = 220) {
    this.circuit.add(new Resistor('R1', 'pad', 'led-a', seriesOhm));
    this.circuit.add(new Diode('D1', 'led-a', '0', LED_TLHR5400));
  }

  setDrive(pad: PadId, drive: PadDrive): void {
    if (pad === LED_PAD) this.led.drive = drive;
    else if (pad === BUTTON_PAD) this.button.drive = drive;
  }

  setButton(pressed: boolean): void {
    this.pressed = pressed;
  }

  solve(): BenchSolution {
    this.led.apply();
    this.button.apply();
    this.contact.resistanceOhm = this.pressed ? BUTTON_CLOSED_OHM : OPEN_OHM;
    const result = this.circuit.solve();
    const padV = result.nodeVoltages.get(this.led.nodeName);
    const buttonV = result.nodeVoltages.get(this.button.nodeName);
    const ledA = result.deviceCurrents.get('D1');
    if (padV === undefined || buttonV === undefined || ledA === undefined)
      throw new Error('solve_incomplete');
    for (const pad of [this.led, this.button])
      if (Math.abs(pad.currentA(pad === this.led ? padV : buttonV)) > UNO_PIN_ABS_MAX_A)
        throw new Error('pad_current_over_abs_max');
    // A high-impedance pad on an open button has no DC path: the node floats and no voltage the
    // solver prints for it means anything.
    const floating = this.button.drive === 'input' && !this.pressed;
    return { padV, ledA, buttonV, buttonLevel: floating ? 'undefined' : unoInputLevel(buttonV) };
  }
}

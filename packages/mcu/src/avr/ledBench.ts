/**
 * Slice-1 circuit, fixed: Uno pad -> 220 ohm -> red LED (TLHR5400 card) -> GND, solved by the
 * product engine (`Circuit`: Newton with exact-residual verification). Slice 2+ replaces this with
 * the user's circuit through `EngineSession` once the Uno board definition (stream B) lands.
 */
import { Circuit, Diode, LED_TLHR5400, Resistor, VoltageSource } from '@tbi-lab/engine';
import type { PadDrive } from '../mcuHost.js';
import { unoPadThevenin } from './unoPad.js';

/**
 * A high-impedance pad stays in the netlist as 0 V behind this resistance, so the node count never
 * changes. With 0 V the branch current is exactly zero, as for an open pad.
 */
const OPEN_PAD_OHM = 1e12;

export interface LedBenchSolution {
  readonly padV: number;
  readonly ledA: number;
}

export class LedBench {
  private readonly circuit = new Circuit();
  private readonly source = this.circuit.add(new VoltageSource('pad-src', 'pad-int', '0', 0));
  private readonly drive = this.circuit.add(
    new Resistor('pad-drv', 'pad-int', 'pad', OPEN_PAD_OHM),
  );

  constructor(seriesOhm = 220) {
    this.circuit.add(new Resistor('R1', 'pad', 'led-a', seriesOhm));
    this.circuit.add(new Diode('D1', 'led-a', '0', LED_TLHR5400));
  }

  /** Solve the operating point for a pad drive. Throws when the solver refuses; never a guess. */
  solve(drive: PadDrive): LedBenchSolution {
    const pad = unoPadThevenin(drive);
    this.source.voltageV = pad ? pad.voltageV : 0;
    this.drive.resistanceOhm = pad ? pad.resistanceOhm : OPEN_PAD_OHM;
    const result = this.circuit.solve();
    const padV = result.nodeVoltages.get('pad');
    const ledA = result.deviceCurrents.get('D1');
    if (padV === undefined || ledA === undefined) throw new Error('solve_incomplete');
    return { padV, ledA };
  }
}

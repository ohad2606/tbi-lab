/**
 * The avr8js adapter (DEC-40). THE ONLY FILE THAT IMPORTS avr8js; `tests/boundary.test.ts` enforces
 * it. Everything else sees `AvrCore`, so the emulator can be replaced by our own later.
 *
 * avr8js 0.21.1, UNMODIFIED (0 changed lines), MIT, Copyright (c) 2019-2025 Uri Shaked; the
 * licence text is in `packages/mcu/THIRD-PARTY-NOTICES.md`. Only its public API is used.
 */
import {
  AVRIOPort,
  AVRTimer,
  CPU,
  PinState,
  avrInstruction,
  portBConfig,
  portCConfig,
  portDConfig,
  timer0Config,
  timer1Config,
  timer2Config,
} from 'avr8js';

export const ATMEGA328P_FLASH_BYTES = 0x8000;

export type AvrPortName = 'B' | 'C' | 'D';
export type AvrPinState = 'low' | 'high' | 'input' | 'input-pullup';
export interface AvrPinChange {
  readonly port: AvrPortName;
  readonly bit: number;
  readonly state: AvrPinState;
  /** CPU cycle count (monotonic across resets) at the start of the instruction that wrote the port. */
  readonly cycle: number;
}

/** The emulator-neutral surface of an ATmega328P core. */
export interface AvrCore {
  /** CPU cycles executed since construction. Monotonic: a reset does not rewind it. */
  readonly cycles: number;
  /** Execute instructions until `cycles >= target` (overshoots by at most one instruction). */
  runUntilCycle(target: number): void;
  /** Make a running `runUntilCycle` return after the current instruction. */
  halt(): void;
  /** Power-on state: registers, RAM and peripherals cleared; every pin an input; PC = 0. */
  reset(): void;
}

const STATE: Record<PinState, AvrPinState> = {
  [PinState.Low]: 'low',
  [PinState.High]: 'high',
  [PinState.Input]: 'input',
  [PinState.InputPullUp]: 'input-pullup',
};
const PORTS = [
  { name: 'B', config: portBConfig },
  { name: 'C', config: portCConfig },
  { name: 'D', config: portDConfig },
] as const;

/**
 * ATmega328P: CPU, GPIO ports B/C/D and timers 0/1/2 (`millis`, `delay`). USART and ADC are not
 * instantiated yet (Phase 4 slice 2 / Phase 5): a sketch that uses them runs, but its serial bytes
 * go nowhere and `analogRead` never completes a conversion.
 */
export class Avr8jsCore implements AvrCore {
  private cpu!: CPU;
  private cycleBase = 0;
  private limit = 0;
  private readonly states = new Map<string, AvrPinState>();

  constructor(
    private readonly flash: Uint8Array,
    private readonly onPinChange: (change: AvrPinChange) => void,
  ) {
    if (flash.length !== ATMEGA328P_FLASH_BYTES) throw new Error('avr_flash_size');
    this.build();
  }

  get cycles(): number {
    return this.cycleBase + this.cpu.cycles;
  }

  runUntilCycle(target: number): void {
    const cpu = this.cpu;
    this.limit = target - this.cycleBase;
    // `cpu` is captured: a reset from inside a callback ends this loop through `limit`.
    while (cpu.cycles < this.limit && cpu === this.cpu) {
      avrInstruction(cpu);
      cpu.tick();
    }
  }

  halt(): void {
    this.limit = 0;
  }

  reset(): void {
    this.cycleBase += this.cpu.cycles;
    this.limit = 0;
    this.build();
    // Pins the old program left driven are inputs again: report each one.
    for (const [key, state] of this.states) {
      if (state === 'input') continue;
      this.states.set(key, 'input');
      const port = key[0] as AvrPortName;
      this.onPinChange({ port, bit: Number(key.slice(1)), state: 'input', cycle: this.cycles });
    }
  }

  /** A fresh CPU with fresh peripherals: avr8js `CPU.reset()` alone keeps RAM and timer state. */
  private build(): void {
    // avr8js takes the program as 16-bit little-endian words; copy so a run cannot alter `flash`.
    const cpu = new CPU(new Uint16Array(this.flash.slice().buffer));
    for (const { name, config } of PORTS) {
      const port = new AVRIOPort(cpu, config);
      port.addListener(() => {
        if (cpu !== this.cpu) return;
        for (let bit = 0; bit < 8; bit++) {
          const state = STATE[port.pinState(bit)];
          const key = `${name}${bit}`;
          if ((this.states.get(key) ?? 'input') === state) continue;
          this.states.set(key, state);
          this.onPinChange({ port: name, bit, state, cycle: this.cycles });
        }
      });
    }
    new AVRTimer(cpu, timer0Config);
    new AVRTimer(cpu, timer1Config);
    new AVRTimer(cpu, timer2Config);
    this.cpu = cpu;
  }
}

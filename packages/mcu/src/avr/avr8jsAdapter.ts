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
  AVRUSART,
  CPU,
  PinState,
  avrInstruction,
  portBConfig,
  portCConfig,
  portDConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  usart0Config,
} from 'avr8js';

export const ATMEGA328P_FLASH_BYTES = 0x8000;
/** The Uno's 16 MHz resonator. */
export const ATMEGA328P_CLOCK_HZ = 16_000_000;

export type AvrPortName = 'B' | 'C' | 'D';
export type AvrPinState = 'low' | 'high' | 'input' | 'input-pullup';
export interface AvrPinChange {
  readonly port: AvrPortName;
  readonly bit: number;
  readonly state: AvrPinState;
  /** CPU cycle count (monotonic across resets) at the start of the instruction that wrote the port. */
  readonly cycle: number;
}

/** Callbacks from a core. They run synchronously inside `runUntilCycle` / `reset`. */
export interface AvrCoreEvents {
  onPinChange(change: AvrPinChange): void;
  /**
   * USART0 started to send a byte: `cycle` is the instruction that wrote UDR0, i.e. the START of
   * the frame on the wire; the frame ends `10 * 16e6 / baud` cycles later (8N1).
   */
  onSerialByte?(byte: number, cycle: number): void;
  /** The byte accepted by `serialReceive` is now in UDR0 (the receiver is free for the next one). */
  onSerialReceived?(): void;
}

/** `disabled` = the sketch has not enabled the receiver: on real hardware that byte is lost. */
export type AvrSerialReceive = 'accepted' | 'busy' | 'disabled';

/** The emulator-neutral surface of an ATmega328P core. */
export interface AvrCore {
  /** CPU cycles executed since construction. Monotonic: a reset does not rewind it. */
  readonly cycles: number;
  /** Execute instructions until `cycles >= target` (overshoots by at most one instruction). */
  runUntilCycle(target: number): void;
  /** Make a running `runUntilCycle` return after the current instruction. */
  halt(): void;
  /**
   * Power-on state: registers, RAM and peripherals cleared; every pin an input; PC = 0. The
   * external levels set with `setInput` are forgotten too: the caller applies them again.
   */
  reset(): void;
  /** The logic level the outside world puts on a pin (what PINx reads while the pin is an input). */
  setInput(port: AvrPortName, bit: number, high: boolean): void;
  /** Start shifting one byte into USART0 at the baud rate the sketch configured. */
  serialReceive(byte: number): AvrSerialReceive;
  /** The real USART0 baud rate from UBRR0 / U2X0 (9600 is really 9615, 115200 really 117647). */
  readonly serialBaud: number;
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
 * ATmega328P: CPU, GPIO ports B/C/D, timers 0/1/2 (`millis`, `delay`) and USART0. The ADC is not
 * instantiated yet (Phase 5): a sketch that calls `analogRead` never completes the conversion.
 *
 * Known limits of avr8js 0.21.1 that this adapter does not hide:
 *  - USART0 does not take over the D0/D1 pads, so no pad event shows the serial line itself.
 *  - The receiver has no second buffer level and no overrun flag: a sketch that keeps interrupts
 *    off for longer than one frame loses the older byte silently (the Arduino core reads in time).
 *  - `serialReceive` assumes the sender uses the frame format the sketch configured.
 */
export class Avr8jsCore implements AvrCore {
  private cpu!: CPU;
  private cycleBase = 0;
  private limit = 0;
  private readonly states = new Map<string, AvrPinState>();
  private ports!: Record<AvrPortName, AVRIOPort>;
  private usart!: AVRUSART;

  constructor(
    private readonly flash: Uint8Array,
    private readonly events: AvrCoreEvents,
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
      this.events.onPinChange({
        port,
        bit: Number(key.slice(1)),
        state: 'input',
        cycle: this.cycles,
      });
    }
  }

  setInput(port: AvrPortName, bit: number, high: boolean): void {
    this.ports[port].setPin(bit, high);
  }

  serialReceive(byte: number): AvrSerialReceive {
    if (!this.usart.rxEnable) return 'disabled';
    if (this.usart.rxBusy) return 'busy';
    this.usart.writeByte(byte);
    return 'accepted';
  }

  get serialBaud(): number {
    return this.usart.baudRate;
  }

  /** A fresh CPU with fresh peripherals: avr8js `CPU.reset()` alone keeps RAM and timer state. */
  private build(): void {
    // avr8js takes the program as 16-bit little-endian words; copy so a run cannot alter `flash`.
    const cpu = new CPU(new Uint16Array(this.flash.slice().buffer));
    const ports = {} as Record<AvrPortName, AVRIOPort>;
    for (const { name, config } of PORTS) {
      const port = new AVRIOPort(cpu, config);
      ports[name] = port;
      port.addListener(() => {
        if (cpu !== this.cpu) return;
        for (let bit = 0; bit < 8; bit++) {
          const state = STATE[port.pinState(bit)];
          const key = `${name}${bit}`;
          if ((this.states.get(key) ?? 'input') === state) continue;
          this.states.set(key, state);
          this.events.onPinChange({ port: name, bit, state, cycle: this.cycles });
        }
      });
    }
    new AVRTimer(cpu, timer0Config);
    new AVRTimer(cpu, timer1Config);
    new AVRTimer(cpu, timer2Config);
    const usart = new AVRUSART(cpu, usart0Config, ATMEGA328P_CLOCK_HZ);
    usart.onByteTransmit = (byte) => {
      if (cpu === this.cpu) this.events.onSerialByte?.(byte, this.cycles);
    };
    usart.onRxComplete = () => {
      if (cpu === this.cpu) this.events.onSerialReceived?.();
    };
    this.ports = ports;
    this.usart = usart;
    this.cpu = cpu;
  }
}

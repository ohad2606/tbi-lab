/**
 * Uno R3 board layout for the 3D view (PLAN-UNO Phase 7, D5): where each visible part sits on the
 * PCB, in the board frame (mm). One table drives the geometry (unoR3.author.ts) and the surface
 * texture (unoTextures.ts), and gives the wires their anchors, so a part, its footprint and its pin
 * can never drift apart.
 *
 * Frame: the 2D symbol's frame (ui/symbols.tsx unoBoard): origin = board centre, +X right (the USB
 * end is at -X), +Z DOWN the 2D drawing (the digital header is at -Z, the power/analog header at
 * +Z), +Y up. Row = 2D `y`, column = 2D `x`, only scaled (physical.ts MM_PER_LAYOUT_UNIT).
 *
 * Sources (numbers only; no outline, footprint or artwork was copied):
 *   [D0]  reference/uno-mechanical.md "D0 v1": coordinates read from the public reference design
 *         (header pins, holes, USB-B, DC jack, reset, MCU, LEDs, ICSP). Given there in the SVG frame
 *         (origin top-left, y down); `fromSvg` moves them to the board centre.
 *   [PKG] package classes for the heights (USB-B, 2.1 mm barrel jack, 1x N 2.54 mm female header
 *         8.5 mm, 6 x 6 mm tact switch, DIP-28 socket, 0805 chip LED, HC49/S crystal, QFN-32,
 *         SOT-223, radial can).
 * UNVERIFIED (ours, drawn plausibly, positions NOT read from the design): the crystal, the USB
 * bridge chip, the regulator, the two electrolytic cans; every height; the metal shell outline of
 * the USB-B and the jack (only silkscreen extents were read); ICSP pin-1 side; the DIP notch side.
 */
export const UNO_PCB = {
  /** 2.70 x 2.10 in. */
  width: 68.58,
  depth: 53.34,
  thickness: 1.6,
  /** The board stands on four spacer feet at the mounting holes (a bench stand-in). */
  bottom: 3.0,
  /** Our own single clipped corner (bottom right), as in the 2D drawing; the others are rounded. */
  clip: 3.05,
  cornerRadius: 0.8,
} as const;
export const UNO_PCB_TOP = UNO_PCB.bottom + UNO_PCB.thickness;

/** Board-centre offset of the SVG frame of [D0]. */
const SVG_X = UNO_PCB.width / 2;
const SVG_Z = UNO_PCB.depth / 2;
export const fromSvg = (x: number, y: number) => ({
  x: +(x - SVG_X).toFixed(4),
  z: +(y - SVG_Z).toFixed(4),
});

/** Female header: 2.54 mm pitch, 8.5 mm tall plastic body [PKG]. */
export const UNO_HEADER = { pitch: 2.54, width: 2.54, height: 8.5, socket: 1.0 } as const;
export const UNO_HEADER_TOP = UNO_PCB_TOP + UNO_HEADER.height;
/** Where a wire meets a header pin: a hair above the socket mouth. */
export const UNO_ATTACH_HEIGHT = UNO_HEADER_TOP + 0.4;

export type UnoHeaderId = 'A' | 'B' | 'power' | 'analog';
export interface UnoPin {
  /** Same ids as the 2D pads (domain UNO_HEADER_PADS). */
  id: string;
  /** Silkscreen text. */
  label: string;
  header: UnoHeaderId;
  x: number;
  z: number;
  /** The catalog terminal on this pin (`d0`-`d13`, `a0`-`a5`, `gnd`); absent: drawn, not simulated. */
  terminal?: string;
}

/** [D0] header rows (SVG frame y): 2.54 mm from the top / bottom edge. */
const ROW_TOP = 2.54;
const ROW_BOTTOM = 50.8;
const run = (ids: string[], labels: string[], x0: number, y: number, header: UnoHeaderId) =>
  ids.map((id, i): UnoPin => {
    const p = fromSvg(x0 + i * UNO_HEADER.pitch, y);
    const terminal = /^(d\d+|a\d)$/.test(id) ? id : id === 'gnd' ? 'gnd' : undefined;
    return { id, label: labels[i]!, header, ...p, ...(terminal ? { terminal } : {}) };
  });
const PWM = new Set([3, 5, 6, 9, 10, 11]);
const dl = (d: number) => (PWM.has(d) ? `~${d}` : String(d));

/** The 32 header pins, in the order of the 2D drawing's pads (domain UNO_HEADER_PADS). */
export const UNO_PINS: readonly UnoPin[] = [
  // Header A, 10 pins at 18.796 + 2.54 i: SCL SDA AREF GND D13 .. D8 (left to right).
  ...run(
    ['scl', 'sda', 'aref', 'gnd', 'd13', 'd12', 'd11', 'd10', 'd9', 'd8'],
    ['SCL', 'SDA', 'AREF', 'GND', '13', '12', '~11', '~10', '~9', '8'],
    18.796,
    ROW_TOP,
    'A',
  ),
  // Header B, 8 pins from 45.72: D7 .. D0. The D7 - D8 gap is 4.064 mm (160 mil), not 2.54.
  ...run(
    ['d7', 'd6', 'd5', 'd4', 'd3', 'd2', 'd1', 'd0'],
    [7, 6, 5, 4, 3, 2, 1, 0].map(dl),
    45.72,
    ROW_TOP,
    'B',
  ),
  ...run(
    ['nc', 'ioref', 'reset', '3v3', '5v', 'gnd3', 'gnd2', 'vin'],
    ['NC', 'IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'],
    27.94,
    ROW_BOTTOM,
    'power',
  ),
  ...run(
    ['a0', 'a1', 'a2', 'a3', 'a4', 'a5'],
    ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'],
    50.8,
    ROW_BOTTOM,
    'analog',
  ),
];
/**
 * The 2D drawing's pitch is 20 world units; its grid step is 3.175 mm, so the 2D board is drawn 1.25x
 * larger than life and its pads are snapped to the grid (domain catalog.ts). Read at the real board's
 * scale (20 units = 2.54 mm) a 2D pad is within one grid half-step of the real pin.
 */
export const UNO_2D_MM_PER_UNIT = 0.127;
export const pinInUnits = (p: UnoPin) => ({
  x: p.x / UNO_2D_MM_PER_UNIT,
  y: p.z / UNO_2D_MM_PER_UNIT,
});

/** Wire anchor of a catalog terminal, board frame (mm). */
export function unoAnchor(terminal: string): { x: number; y: number; z: number } {
  const p = UNO_PINS.find((q) => q.terminal === terminal);
  if (!p) throw new Error(`no Uno pin for terminal ${terminal}`);
  return { x: p.x, y: UNO_ATTACH_HEIGHT, z: p.z };
}

/** Mounting holes, Ø3.2 [D0]. */
export const UNO_HOLES = [
  fromSvg(13.97, 50.8),
  fromSvg(15.24, 2.54),
  fromSvg(66.04, 45.72),
  fromSvg(66.04, 17.78),
];
export const UNO_HOLE_DIAMETER = 3.2;

/** Connectors and big parts; `x0..x1` / `z0..z1` are the footprint (the connectors overhang the edge). */
export const UNO_PARTS = {
  /** USB-B receptacle, shell 10.9 mm tall; extents incl. the 6.34 mm overhang [D0]. */
  usb: {
    x0: fromSvg(-6.34, 0).x,
    x1: fromSvg(9.41, 0).x,
    z: fromSvg(0, 15.24).z,
    width: 12.0,
    height: 10.9,
  },
  /** 2.1 mm barrel jack, overhang 1.80 [D0]. */
  jack: {
    x0: fromSvg(-1.8, 0).x,
    x1: fromSvg(11.68, 0).x,
    z: fromSvg(0, 45.545).z,
    width: 9.0,
    height: 10.9,
  },
  /** Reset tact switch, 6 x 6 [D0 centre]. */
  reset: { ...fromSvg(6.35, 3.94), size: 6.0, bodyH: 3.4, capD: 3.5, capH: 1.6 },
  /** DIP-28 socket and the ATmega328P in it; pin 1 / notch at +X (D0: ours). */
  mcu: {
    ...fromSvg(46.355, 36.96),
    socketLength: 36.0,
    socketWidth: 9.0,
    socketH: 4.0,
    bodyLength: 34.7,
    bodyWidth: 7.0,
    bodyH: 3.6,
  },
  /** ICSP 2 x 3 male header [D0]: pads x 63.63 / 66.17, rows 22.86 / 25.40 / 27.94. */
  icsp: { ...fromSvg(64.9, 25.4), width: 5.08, length: 7.62, bodyH: 2.5, pinH: 5.5 },
  /** UNVERIFIED, ours: 16 MHz crystal (HC49/S), USB bridge (QFN-32), regulator (SOT-223), two cans. */
  crystal: { ...fromSvg(25.5, 29.5), length: 11.0, width: 4.65, height: 3.5 },
  bridge: { ...fromSvg(17.5, 16.5), size: 5.0, height: 0.9 },
  regulator: { ...fromSvg(14.0, 36.0), sizeX: 3.5, sizeZ: 6.5, height: 1.6 },
  cans: [
    { ...fromSvg(22.0, 46.0), diameter: 6.3, height: 5.5 },
    { ...fromSvg(22.0, 39.0), diameter: 6.3, height: 5.5 },
  ],
} as const;

/** The four chip LEDs [D0 centres]: 0805, long axis along Z. */
export const UNO_LEDS = [
  { id: 'l', label: 'L', ...fromSvg(27.94, 11.18) },
  { id: 'tx', label: 'TX', ...fromSvg(27.94, 16.76) },
  { id: 'rx', label: 'RX', ...fromSvg(27.94, 19.05) },
  { id: 'on', label: 'ON', ...fromSvg(58.42, 16.76) },
] as const;
export const UNO_LED_CHIP = { length: 2.0, width: 1.25, bodyH: 0.7, lensH: 0.45 } as const;

/** Silkscreen text printed on the board. */
export const UNO_MARKINGS = {
  /** Text printed by the maker of THIS board: no vendor name (DEC-56 / DEC-63 pending). */
  line1: 'UNO-COMPATIBLE',
  line2: 'ATMEGA328P',
} as const;

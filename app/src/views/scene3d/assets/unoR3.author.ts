/**
 * Authoring source of the Uno R3 board's 3D visual (PLAN-UNO Phase 7, D5): pure three.js geometry
 * and materials, no DOM, built procedurally at runtime (no .glb is committed: the board is small
 * enough that building it costs a few milliseconds, and nothing needs a binary to stay in sync).
 *
 * OWN ARTWORK: dimensions and part positions from unoLayout.ts; no vendor mesh, texture or logo,
 * and no vendor name anywhere on it. Frame as every 3D model (physical.ts): mm, origin = board
 * centre, +X right (USB end at -X), +Z towards the power/analog header, +Y up.
 *
 * Budget (UNO-ARTWORK-SPEC section 3): <= 20 000 triangles, <= 12 materials, one mesh per material.
 * Named meshes the runtime finishes (unoR3.ts): `pcb_top` (the surface texture, UV across the PCB).
 * The `L` LED lens is its own node (`led_l`) so the live glow hook can drive its material.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  UNO_HEADER,
  UNO_HEADER_TOP,
  UNO_HOLES,
  UNO_LEDS,
  UNO_LED_CHIP,
  UNO_PARTS as P,
  UNO_PCB,
  UNO_PCB_TOP,
  UNO_PINS,
} from './unoLayout.js';

/** Material names (tests count them). */
export const UNO_MATERIALS = [
  'pcb_edge',
  'pcb_top',
  'header_pbt',
  'socket_dark',
  'steel',
  'gold',
  'ic_mould',
  'led_body',
  'led_l_lens',
  'led_amber',
  'led_green',
] as const;
export type UnoMaterial = (typeof UNO_MATERIALS)[number];

function materials(): Record<UnoMaterial, THREE.MeshPhysicalMaterial> {
  const phys = (p: THREE.MeshPhysicalMaterialParameters, name: string) => {
    const m = new THREE.MeshPhysicalMaterial(p);
    m.name = name;
    return m;
  };
  return {
    // Deep navy solder mask (from the brand navy, lifted so it is not black on screen).
    pcb_edge: phys({ color: '#0e2447', roughness: 0.6 }, 'pcb_edge'),
    pcb_top: phys(
      { color: '#ffffff', roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.5 },
      'pcb_top',
    ),
    header_pbt: phys({ color: '#141416', roughness: 0.55 }, 'header_pbt'),
    socket_dark: phys({ color: '#050506', roughness: 0.9, side: THREE.DoubleSide }, 'socket_dark'),
    steel: phys({ color: '#cdd1d5', metalness: 1, roughness: 0.3 }, 'steel'),
    gold: phys({ color: '#e0b860', metalness: 1, roughness: 0.25 }, 'gold'),
    ic_mould: phys({ color: '#1f2023', roughness: 0.65 }, 'ic_mould'),
    led_body: phys({ color: '#ece7d6', roughness: 0.5 }, 'led_body'),
    led_l_lens: phys(
      { color: '#ffb84d', roughness: 0.25, emissive: '#ff9a1f', emissiveIntensity: 0 },
      'led_l_lens',
    ),
    led_amber: phys({ color: '#d9992e', roughness: 0.3 }, 'led_amber'),
    led_green: phys({ color: '#33b865', roughness: 0.3 }, 'led_green'),
  };
}

type Parts = Record<UnoMaterial, THREE.BufferGeometry[]>;

/** Merge-ready geometry: non-indexed with position, normal and uv. */
const prep = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes))
    if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
  return n;
};

/** A box with its base on `y0`, centred on (x, z). */
const bx = (w: number, h: number, d: number, x: number, y0: number, z: number) =>
  prep(new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z));
/** A cylinder along Y with its base on `y0`. */
const cy = (r: number, h: number, x: number, y0: number, z: number, seg = 20) =>
  prep(new THREE.CylinderGeometry(r, r, h, seg).translate(x, y0 + h / 2, z));

/** The PCB outline (x, z): rounded corners, the bottom-right corner clipped. */
export function unoOutline(): THREE.Shape {
  const W = UNO_PCB.width / 2;
  const D = UNO_PCB.depth / 2;
  const r = UNO_PCB.cornerRadius;
  const c = UNO_PCB.clip;
  // Shape y = -z (the geometry is turned so that shape y points to -Z).
  const s = new THREE.Shape();
  s.moveTo(-W + r, D);
  s.lineTo(W - c, D); // bottom edge (z = +D) up to the clip
  s.lineTo(W, D - c);
  s.lineTo(W, -D + r);
  s.quadraticCurveTo(W, -D, W - r, -D);
  s.lineTo(-W + r, -D);
  s.quadraticCurveTo(-W, -D, -W, -D + r);
  s.lineTo(-W, D - r);
  s.quadraticCurveTo(-W, D, -W + r, D);
  // Flip: shape y = -z.
  const flipped = new THREE.Shape(s.getPoints(4).map((p) => new THREE.Vector2(p.x, -p.y)));
  for (const h of UNO_HOLES) {
    const hole = new THREE.Path();
    hole.absarc(h.x, -h.z, 1.6, 0, Math.PI * 2, true);
    flipped.holes.push(hole);
  }
  return flipped;
}

/** The board's slab (edge material) and its top skin (UV across the board, for the texture). */
function pcb(): { body: THREE.BufferGeometry; skin: THREE.BufferGeometry } {
  const shape = unoOutline();
  const body = new THREE.ExtrudeGeometry(shape, {
    depth: UNO_PCB.thickness,
    bevelEnabled: false,
    curveSegments: 4,
  });
  body.rotateX(-Math.PI / 2); // shape y -> -Z, extrusion -> +Y
  body.translate(0, UNO_PCB.bottom, 0);
  const skin = new THREE.ShapeGeometry(shape, 4);
  skin.rotateX(-Math.PI / 2);
  skin.translate(0, UNO_PCB_TOP + 0.01, 0);
  const pos = skin.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) + UNO_PCB.width / 2) / UNO_PCB.width;
    uv[i * 2 + 1] = 1 - (pos.getZ(i) + UNO_PCB.depth / 2) / UNO_PCB.depth;
  }
  skin.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return { body: prep(body), skin: prep(skin) };
}

function build(): { parts: Parts; lens: THREE.BufferGeometry } {
  const parts = Object.fromEntries(
    UNO_MATERIALS.map((m) => [m, [] as THREE.BufferGeometry[]]),
  ) as Parts;
  const add = (m: UnoMaterial, ...g: THREE.BufferGeometry[]) => parts[m].push(...g);
  const T = UNO_PCB_TOP;

  const { body, skin } = pcb();
  add('pcb_edge', body);
  add('pcb_top', skin);
  // Spacer feet under the mounting holes.
  for (const h of UNO_HOLES) add('header_pbt', cy(2.3, UNO_PCB.bottom, h.x, 0, h.z, 16));

  // Female headers: one black block per header (A and B are separate blocks: the D7 - D8 gap), and a
  // dark socket square on each pin.
  for (const header of ['A', 'B', 'power', 'analog'] as const) {
    const pins = UNO_PINS.filter((p) => p.header === header);
    const x0 = Math.min(...pins.map((p) => p.x)) - UNO_HEADER.pitch / 2;
    const x1 = Math.max(...pins.map((p) => p.x)) + UNO_HEADER.pitch / 2;
    add(
      'header_pbt',
      bx(x1 - x0, UNO_HEADER.height, UNO_HEADER.width, (x0 + x1) / 2, T, pins[0]!.z),
    );
    for (const p of pins)
      add('socket_dark', bx(UNO_HEADER.socket, 0.06, UNO_HEADER.socket, p.x, UNO_HEADER_TOP, p.z));
  }

  // USB-B: steel shell, dark mouth with the plastic tongue.
  {
    const u = P.usb;
    const len = u.x1 - u.x0;
    add('steel', bx(len, u.height, u.width, (u.x0 + u.x1) / 2, T, u.z));
    add('socket_dark', bx(0.1, 4.6, 8.4, u.x0 - 0.04, T + 3.1, u.z));
    add('header_pbt', bx(0.1, 1.3, 6.6, u.x0 - 0.06, T + 4.75, u.z));
  }
  // DC jack: black housing, round dark socket on its face with the centre pin.
  {
    const j = P.jack;
    const len = j.x1 - j.x0;
    add('header_pbt', bx(len, j.height, j.width, (j.x0 + j.x1) / 2, T, j.z));
    const face = prep(
      new THREE.CylinderGeometry(3.15, 3.15, 0.1, 20)
        .rotateZ(Math.PI / 2)
        .translate(j.x0 - 0.04, T + 5.5, j.z),
    );
    add('socket_dark', face);
    add(
      'steel',
      prep(
        new THREE.CylinderGeometry(1.0, 1.0, 5.0, 12)
          .rotateZ(Math.PI / 2)
          .translate(j.x0 + 2.4, T + 5.5, j.z),
      ),
    );
  }
  // Reset tact switch: black base, steel cap.
  add('header_pbt', bx(P.reset.size, P.reset.bodyH, P.reset.size, P.reset.x, T, P.reset.z));
  add('steel', cy(P.reset.capD / 2, P.reset.capH, P.reset.x, T + P.reset.bodyH, P.reset.z, 16));

  // ATmega328P (DIP-28) in its socket: socket block, chip body, pin-1 notch (dark, at +X).
  {
    const m = P.mcu;
    add('header_pbt', bx(m.socketLength, m.socketH, m.socketWidth, m.x, T, m.z));
    add('ic_mould', bx(m.bodyLength, m.bodyH, m.bodyWidth, m.x, T + m.socketH, m.z));
    add(
      'socket_dark',
      cy(1.0, 0.05, m.x + m.bodyLength / 2 - 1.8, T + m.socketH + m.bodyH, m.z, 12),
    );
  }
  // ICSP 2 x 3 male header: black block, six gold pins.
  {
    const i = P.icsp;
    add('header_pbt', bx(i.width, i.bodyH, i.length, i.x, T, i.z));
    for (const dx of [-1.27, 1.27])
      for (const dz of [-2.54, 0, 2.54])
        add('gold', bx(0.64, i.pinH, 0.64, i.x + dx, T + i.bodyH, i.z + dz));
  }
  // Crystal (HC49/S can), USB bridge, regulator, two electrolytic cans: ours, approximate.
  add(
    'steel',
    bx(P.crystal.length, P.crystal.height, P.crystal.width, P.crystal.x, T, P.crystal.z),
  );
  add('ic_mould', bx(P.bridge.size, P.bridge.height, P.bridge.size, P.bridge.x, T, P.bridge.z));
  add(
    'ic_mould',
    bx(P.regulator.sizeX, P.regulator.height, P.regulator.sizeZ, P.regulator.x, T, P.regulator.z),
  );
  for (const c of P.cans) {
    add('ic_mould', cy(c.diameter / 2, c.height, c.x, T, c.z, 20));
    add('steel', cy(c.diameter / 2 - 0.4, 0.05, c.x, T + c.height, c.z, 20));
  }

  // Chip LEDs: body + lens; the L lens is separate (live glow), the others static.
  const lens: THREE.BufferGeometry[] = [];
  for (const l of UNO_LEDS) {
    add('led_body', bx(UNO_LED_CHIP.width, UNO_LED_CHIP.bodyH, UNO_LED_CHIP.length, l.x, T, l.z));
    const g = bx(
      UNO_LED_CHIP.width - 0.3,
      UNO_LED_CHIP.lensH,
      UNO_LED_CHIP.length - 0.9,
      l.x,
      T + UNO_LED_CHIP.bodyH,
      l.z,
    );
    if (l.id === 'l') lens.push(g);
    else add(l.id === 'on' ? 'led_green' : 'led_amber', g);
  }
  return { parts, lens: lens[0]! };
}

/**
 * The board: one mesh per material (named after it), the `L` LED lens as the node `led_l` (a child
 * group at the LED, carrying the live-glow userData the renderer reads).
 */
export function authorUnoR3(): THREE.Group {
  const mats = materials();
  const { parts, lens } = build();
  const root = new THREE.Group();
  root.name = 'uno_r3';
  for (const name of UNO_MATERIALS) {
    if (name === 'led_l_lens' || !parts[name].length) continue;
    const m = new THREE.Mesh(mergeGeometries(parts[name], false), mats[name]);
    m.name = name;
    root.add(m);
  }
  const led = new THREE.Group();
  led.name = 'led_l';
  led.add(Object.assign(new THREE.Mesh(lens, mats.led_l_lens), { name: 'led_l_lens' }));
  root.add(led);
  return root;
}

/** Triangle count of an authored board (tests: the budget). */
export function triangleCount(root: THREE.Object3D): number {
  let n = 0;
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (g) n += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  return n;
}

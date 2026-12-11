/**
 * Uno R3 in the 3D view (PLAN-UNO Phase 7, D5): the layout table agrees with the 2D part and the
 * mechanical numbers, the procedural board stays inside its budget, the manifest names it with
 * provenance, and a wire ends on the real header socket of the right pin.
 */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CATALOG, UNO_HEADER_PADS, type ProjectDocument } from '@tbi-lab/domain';
import { place, wire } from '../../packages/domain/tests/circuits.js';
import { newDoc } from '../../packages/domain/tests/helpers.js';
import {
  UNO_ATTACH_HEIGHT,
  UNO_HEADER,
  UNO_HEADER_TOP,
  UNO_HOLES,
  UNO_LEDS,
  UNO_PARTS as P,
  UNO_PCB,
  UNO_PINS,
  pinInUnits,
  unoAnchor,
} from '../src/views/scene3d/assets/unoLayout.js';
import {
  UNO_MATERIALS,
  authorUnoR3,
  triangleCount,
  unoOutline,
} from '../src/views/scene3d/assets/unoR3.author.js';
import { silkWidthMm } from '../src/views/scene3d/assets/unoTextures.js';
import { UNO_MARKINGS } from '../src/views/scene3d/assets/unoLayout.js';
import { ASSETS } from '../src/views/scene3d/assets/manifest.js';
import { FOOTPRINT, MODEL_FOR, deriveScene } from '../src/views/scene3d/scene.js';

const UNO = 'board.arduino_uno_r3' as const;
const near = (a: number, b: number, tol: number) =>
  expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);

describe('Uno layout table', () => {
  it('has the 32 header pins, in the 2D pad order and with the 2D ids', () => {
    expect(UNO_PINS).toHaveLength(32);
    expect(UNO_PINS.map((p) => p.id).sort()).toEqual(UNO_HEADER_PADS.map((p) => p.id).sort());
    for (const p of UNO_PINS) {
      const pad = UNO_HEADER_PADS.find((q) => q.id === p.id)!;
      expect(p.terminal, p.id).toBe(pad.terminal);
      // Same header side, same order along it, and within one grid half-step of the 2D pad.
      const u = pinInUnits(p);
      expect(Math.sign(u.y), p.id).toBe(Math.sign(pad.y));
      near(u.x, pad.x, 11);
      near(u.y, pad.y, 11);
    }
    for (const header of ['A', 'B', 'power', 'analog'] as const) {
      const real = UNO_PINS.filter((p) => p.header === header).sort((a, b) => a.x - b.x);
      const flat = UNO_HEADER_PADS.filter((p) => real.some((r) => r.id === p.id)).sort(
        (a, b) => a.x - b.x,
      );
      expect(
        real.map((p) => p.id),
        header,
      ).toEqual(flat.map((p) => p.id));
    }
  });

  it('every catalog terminal has a pin (20 GPIO + one GND)', () => {
    const terminals = CATALOG['board.arduino_uno_r3'].terminals.map((t) => t.id).sort();
    expect(terminals).toHaveLength(21);
    expect(UNO_PINS.flatMap((p) => (p.terminal ? [p.terminal] : [])).sort()).toEqual(terminals);
  });

  it('pitch 2.54 mm inside each header; the D7 - D8 gap is 4.064 mm (160 mil)', () => {
    for (const header of ['A', 'B', 'power', 'analog'] as const) {
      const row = UNO_PINS.filter((p) => p.header === header).sort((a, b) => a.x - b.x);
      for (let i = 1; i < row.length; i++) near(row[i]!.x - row[i - 1]!.x, 2.54, 1e-3);
      expect(new Set(row.map((p) => p.z)).size).toBe(1);
    }
    const x = (id: string) => UNO_PINS.find((p) => p.id === id)!.x;
    near(x('d7') - x('d8'), 4.064, 1e-3);
    // D13 beside GND, D0 at the far right; A0 under the analog header's left end.
    near(x('d13') - x('gnd'), 2.54, 1e-3);
    expect(UNO_PINS.find((p) => p.id === 'd0')!.x).toBeGreaterThan(x('d1'));
    expect(UNO_PINS.find((p) => p.id === 'a0')!.z).toBeGreaterThan(0);
    expect(UNO_PINS.find((p) => p.id === 'd0')!.z).toBeLessThan(0);
  });

  it('all parts lie inside the PCB outline (the connectors overhang their edge by the stated amount)', () => {
    const W = UNO_PCB.width / 2;
    const D = UNO_PCB.depth / 2;
    const inside = (x0: number, x1: number, z0: number, z1: number, what: string) => {
      expect(x0, what).toBeGreaterThanOrEqual(-W);
      expect(x1, what).toBeLessThanOrEqual(W);
      expect(z0, what).toBeGreaterThanOrEqual(-D);
      expect(z1, what).toBeLessThanOrEqual(D);
    };
    for (const p of UNO_PINS) inside(p.x - 1.27, p.x + 1.27, p.z - 1.27, p.z + 1.27, p.id);
    for (const h of UNO_HOLES) inside(h.x - 1.6, h.x + 1.6, h.z - 1.6, h.z + 1.6, 'hole');
    const box = (o: { x: number; z: number }, w: number, d: number, what: string) =>
      inside(o.x - w / 2, o.x + w / 2, o.z - d / 2, o.z + d / 2, what);
    box(P.reset, P.reset.size, P.reset.size, 'reset');
    box(P.mcu, P.mcu.socketLength, P.mcu.socketWidth, 'mcu');
    box(P.icsp, P.icsp.width, P.icsp.length, 'icsp');
    box(P.crystal, P.crystal.length, P.crystal.width, 'crystal');
    box(P.bridge, P.bridge.size, P.bridge.size, 'bridge');
    box(P.regulator, P.regulator.sizeX, P.regulator.sizeZ, 'regulator');
    for (const c of P.cans) box(c, c.diameter, c.diameter, 'can');
    for (const l of UNO_LEDS) box(l, 1.25, 2.0, l.id);
    // The USB-B overhangs by 6.34 mm, the jack by 1.80 mm (D0 v1), and stay inside along z.
    near(-W - P.usb.x0, 6.34, 0.01);
    near(-W - P.jack.x0, 1.8, 0.01);
    expect(P.usb.z - P.usb.width / 2).toBeGreaterThan(-D);
    expect(P.jack.z + P.jack.width / 2).toBeLessThan(D);
    // No part sits on another: the MCU socket clears the headers, the crystal and the cans.
    const gap = (
      a: { x: number; z: number },
      aw: number,
      ad: number,
      b: { x: number; z: number },
      bw: number,
      bd: number,
    ) => Math.abs(a.x - b.x) >= (aw + bw) / 2 || Math.abs(a.z - b.z) >= (ad + bd) / 2;
    expect(
      gap(
        P.mcu,
        P.mcu.socketLength,
        P.mcu.socketWidth,
        P.crystal,
        P.crystal.length,
        P.crystal.width,
      ),
    ).toBe(true);
    for (const c of P.cans) {
      expect(gap(c, c.diameter, c.diameter, P.mcu, P.mcu.socketLength, P.mcu.socketWidth)).toBe(
        true,
      );
      expect(gap(c, c.diameter, c.diameter, P.crystal, P.crystal.length, P.crystal.width)).toBe(
        true,
      );
    }
    expect(P.mcu.z - P.mcu.socketWidth / 2).toBeGreaterThan(UNO_LEDS[0].z);
  });

  it('the board text fits the free area of the board and names no vendor', () => {
    expect(silkWidthMm(UNO_MARKINGS.line1)).toBeLessThan(21);
    expect(silkWidthMm(UNO_MARKINGS.line2)).toBeLessThan(21);
    const all = JSON.stringify([UNO_MARKINGS, UNO_PINS, UNO_LEDS]);
    expect(all).not.toMatch(/arduino/i);
    expect(UNO_MARKINGS.line1).toBe('UNO-COMPATIBLE');
    expect(UNO_MARKINGS.line2).toBe('ATMEGA328P');
  });
});

describe('procedural Uno geometry', () => {
  const root = authorUnoR3();
  it('stays inside the budget: <= 20 000 triangles, <= 12 materials, one mesh per material', () => {
    expect(triangleCount(root)).toBeLessThanOrEqual(20_000);
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh));
    const mats = new Set(meshes.map((m) => (m.material as THREE.Material).name));
    expect(mats.size).toBeLessThanOrEqual(12);
    expect(mats.size).toBe(meshes.length);
    expect([...mats].sort()).toEqual([...UNO_MATERIALS].sort());
  });

  it('its envelope is the PCB plus the USB overhang, stands 3 mm up, tallest at the USB-B', () => {
    const box = new THREE.Box3().setFromObject(root);
    near(box.min.x, P.usb.x0, 0.15); // the dark mouth and tongue stand 0.1 mm proud of the shell
    near(box.max.x, UNO_PCB.width / 2, 0.01);
    near(box.max.z - box.min.z, UNO_PCB.depth, 0.01);
    near(box.min.y, 0, 1e-6);
    near(box.max.y, UNO_PCB.bottom + UNO_PCB.thickness + P.usb.height, 0.01);
  });

  it('the headers are 8.5 mm over the PCB; the outline is clipped at one corner only', () => {
    expect(UNO_HEADER_TOP).toBeCloseTo(UNO_PCB.bottom + UNO_PCB.thickness + UNO_HEADER.height, 9);
    const pts = unoOutline().getPoints(4);
    const hasCorner = (sx: number, sy: number) =>
      pts.some((p) => Math.abs(p.x - sx * 34.29) < 0.1 && Math.abs(p.y - sy * 26.67) < 0.1);
    expect(hasCorner(1, 1)).toBe(false); // clipped (shape y = -z: bottom right is y = -26.67)
    expect(hasCorner(1, -1)).toBe(false);
    expect(hasCorner(-1, 1)).toBe(false); // rounded
  });

  it('the L LED lens is its own node with the live-LED material', () => {
    const led = root.getObjectByName('led_l')!;
    expect(led).toBeTruthy();
    expect(((led.children[0] as THREE.Mesh).material as THREE.Material).name).toBe('led_l_lens');
  });
});

describe('manifest and scene', () => {
  beforeAll(() => {
    (globalThis as { document?: unknown }).document ??= {
      createElement: () => ({
        getContext: () => new Proxy({}, { get: () => () => undefined, set: () => true }),
      }),
    };
  });
  it('the manifest names the Uno with provenance, anchors and its live hook', () => {
    const r = ASSETS[UNO];
    expect(r.source).toBe('procedural');
    expect(r.file).toBeUndefined(); // procedural: no .glb is committed
    expect(r.provenance).toMatch(/reference design/);
    expect(r.provenance).not.toMatch(/arduino/i);
    expect(r.anchors.length).toBeGreaterThan(10);
    expect(r.live).toEqual(['ledGlow']);
    expect(r.license).toMatch(/original/);
    expect(MODEL_FOR['board.arduino_uno_r3']).toBe(UNO);
    expect(FOOTPRINT[UNO][0]).toBeCloseTo(P.usb.x0, 6);
  });

  it('a wire ends on the real header socket of the right pin', () => {
    let doc: ProjectDocument = place(newDoc(), 'board.arduino_uno_r3', 300, 300).doc; // U1
    doc = place(doc, 'component.resistor', 700, 100).doc; // R1
    doc = wire(doc, ['U1', 'd13'], ['R1', 'a']);
    doc = wire(doc, ['R1', 'b'], ['U1', 'gnd']);
    const s = deriveScene(doc);
    const u = s.components.find((c) => c.id === 'U1')!;
    expect(u.model).toBe(UNO);
    for (const t of ['d13', 'gnd', 'a0', 'd0']) {
      const at = u.terminals.find((q) => q.id === t)!;
      const want = unoAnchor(t);
      near(at.x - u.x, want.x, 1e-6);
      near(at.z - u.z, want.z, 1e-6);
      near(at.y, UNO_ATTACH_HEIGHT, 1e-6);
    }
    expect(s.wires).toHaveLength(2);
    expect(s.routeLimits ?? []).toEqual([]);
  });
});

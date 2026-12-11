/**
 * Uno R3 board at runtime (PLAN-UNO Phase 7, D5): the procedurally authored geometry
 * (unoR3.author.ts, built once per page, shared by every Uno) finished with the per-viewer surface
 * texture (unoTextures.ts), and wired to the existing live-LED mechanism for the `L` LED: the lens
 * node carries the same userData an LED does (`lensMaterial`, `ledTop`, `ledColor`), so
 * `setLive({ [unoId]: level })` lights it (renderer.ts applyLive). Nothing here is product logic and
 * no network is touched. Returns the board; materials are cloned once per viewer.
 */
import * as THREE from 'three';
import type { OwnedResources } from '../kit.js';
import { authorUnoR3 } from './unoR3.author.js';
import { unoTextures } from './unoTextures.js';
import { UNO_LED_CHIP, UNO_LEDS, UNO_PCB_TOP } from './unoLayout.js';

let template: THREE.Group | null = null;

function finish(own: OwnedResources, original: THREE.Material): THREE.Material {
  return own.lastingMat(`uno:${original.name}`, () => {
    const m = original.clone() as THREE.MeshPhysicalMaterial;
    if (original.name === 'pcb_top') {
      m.map = unoTextures(own).top;
      // Coplanar-adjacent to the slab's top face: always win the depth test.
      m.polygonOffset = true;
      m.polygonOffsetFactor = -1;
      m.polygonOffsetUnits = -2;
    }
    m.needsUpdate = true;
    return m;
  });
}

export function buildUnoAsset(own: OwnedResources, id: string): THREE.Object3D {
  template ??= authorUnoR3();
  const root = template.clone(true);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = finish(own, mesh.material as THREE.Material);
    const skin = o.name === 'pcb_top';
    mesh.castShadow = !skin;
    mesh.receiveShadow = true;
  });
  // The L LED: the existing live-glow hook (a numeric level 0..1 per component id).
  const led = root.getObjectByName('led_l');
  const l = UNO_LEDS.find((q) => q.id === 'l')!;
  if (led) {
    const lens = (led.children[0] as THREE.Mesh).material as THREE.Material;
    // The group sits at the LED on the bench plane: the halo and the light read its top.
    led.position.set(l.x, 0, l.z);
    (led.children[0] as THREE.Mesh).position.set(-l.x, 0, -l.z);
    led.userData.component = id;
    led.userData.lensMaterial = lens;
    led.userData.ledTop = UNO_PCB_TOP + UNO_LED_CHIP.bodyH + UNO_LED_CHIP.lensH + 2;
    led.userData.ledColor = '#ffb84d';
    led.userData.ledGain = 2.2;
  }
  root.userData.asset = 'uno-r3 (procedural)';
  return root;
}

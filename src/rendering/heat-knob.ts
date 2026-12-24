import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** Angle of the knob at either end of its range, in radians. */
export const KNOB_RANGE_RADIANS = 2.2;
const TICK_INTERVALS = 10;

/** The knob and the parts that the game turns or tests for hits. */
export interface HeatKnob {
  group: THREE.Group;
  /** The part that turns. */
  dial: THREE.Group;
  /** Invisible sphere that makes the knob easier to grab. */
  hitArea: THREE.Mesh;
}

/** Porcelain burner knob with a scale around it. */
export function createHeatKnob(): HeatKnob {
  const steel = new THREE.MeshStandardMaterial({
    color: 0xb9bcb8,
    roughness: 0.32,
    metalness: 1,
  });
  const porcelain = new THREE.MeshPhysicalMaterial({
    color: 0xefece4,
    roughness: 0.22,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.05, 64), steel);
  base.position.y = 0.025;

  const capProfile = [
    new THREE.Vector2(0.3, 0.05),
    new THREE.Vector2(0.29, 0.1),
    new THREE.Vector2(0.275, 0.24),
    new THREE.Vector2(0.255, 0.285),
    new THREE.Vector2(0.2, 0.3),
    new THREE.Vector2(0, 0.3),
  ];
  const cap = new THREE.Mesh(new THREE.LatheGeometry(capProfile, 64), porcelain);
  const grip = new THREE.Mesh(new RoundedBoxGeometry(0.105, 0.15, 0.5, 4, 0.04), porcelain);
  grip.position.y = 0.345;
  const pointer = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, 0.01, 0.17),
    new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.5 }),
  );
  pointer.position.set(0, 0.421, -0.145);
  const dial = new THREE.Group();
  dial.add(cap, grip, pointer);

  const group = new THREE.Group();
  group.add(base, dial, ...createTicks());
  group.traverse((object) => {
    object.castShadow = true;
    object.receiveShadow = true;
  });

  const hitArea = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 12, 8),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitArea.position.y = 0.15;
  group.add(hitArea);
  return { group, dial, hitArea };
}

/** Marks around the knob that grow with the heat. */
function createTicks(): THREE.Mesh[] {
  const material = new THREE.MeshStandardMaterial({ color: 0xf0ede4, roughness: 0.6 });
  return Array.from({ length: TICK_INTERVALS + 1 }, (_, i) => {
    const turn = -KNOB_RANGE_RADIANS + (2 * KNOB_RANGE_RADIANS * i) / TICK_INTERVALS;
    const angle = -turn - Math.PI / 2;
    const length = 0.035 + (0.06 * i) / TICK_INTERVALS;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(length, 0.012, 0.02), material);
    const distance = 0.47 + length / 2;
    tick.position.set(Math.cos(angle) * distance, 0.008, Math.sin(angle) * distance);
    tick.rotation.y = -angle;
    return tick;
  });
}

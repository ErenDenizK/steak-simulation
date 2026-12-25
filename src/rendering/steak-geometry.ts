import * as THREE from 'three';
import {
  contactRelief,
  edgeDistance,
  type Face,
  fatFraction,
  outlineRadius,
  visualRelief,
} from '../simulation/steak-shape.ts';
import { SCENE_UNITS_PER_METER } from './layout.ts';

const TEXTURE_WIDTH = 512;
const TEXTURE_HEIGHT = 300;

function relief(x: number, y: number, face: Face): number {
  return contactRelief(x, y, face) * 0.75 + visualRelief(x, y, face);
}

/** Relief of the top and bottom face, distance to the edge (scene units), and fat fraction. */
export function createShapeTexture(lengthMeters: number, widthMeters: number): THREE.DataTexture {
  const data = new Uint16Array(TEXTURE_WIDTH * TEXTURE_HEIGHT * 4);
  const toHalf = (value: number): number => THREE.DataUtils.toHalfFloat(value);
  for (let j = 0; j < TEXTURE_HEIGHT; j++) {
    for (let i = 0; i < TEXTURE_WIDTH; i++) {
      const x = ((i + 0.5) / TEXTURE_WIDTH - 0.5) * lengthMeters;
      const y = ((j + 0.5) / TEXTURE_HEIGHT - 0.5) * widthMeters;
      const offset = (j * TEXTURE_WIDTH + i) * 4;
      data[offset] = toHalf(relief(x, y, 1) * SCENE_UNITS_PER_METER);
      data[offset + 1] = toHalf(relief(x, y, 0) * SCENE_UNITS_PER_METER);
      data[offset + 2] = toHalf(edgeDistance(x, y) * SCENE_UNITS_PER_METER);
      data[offset + 3] = toHalf(fatFraction(x, y));
    }
  }
  const texture = new THREE.DataTexture(
    data,
    TEXTURE_WIDTH,
    TEXTURE_HEIGHT,
    THREE.RGBAFormat,
    THREE.HalfFloatType,
  );
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Closed surface in the outline of the steak, made of rings: top face, side, bottom face. The y
 * coordinate only names the part (1, 0, or -1); the vertex shader sets the real height from
 * `aRelief`, so one geometry serves every thickness.
 */
export function createSteakGeometry(): THREE.BufferGeometry {
  const segments = 360;
  const faceRings = 96;
  const sideRings = 18;
  const positions: number[] = [];
  const normals: number[] = [];
  /** Relief of the top and bottom, distance to the edge, and height from -1 to 1. */
  const reliefs: number[] = [];
  const addRing = (scale: number, part: number, height: number): void => {
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const radius = outlineRadius(angle);
      const x = radius * scale * Math.cos(angle);
      const y = radius * scale * Math.sin(angle);
      positions.push(x * SCENE_UNITS_PER_METER, part, -y * SCENE_UNITS_PER_METER);
      normals.push(0, 1, 0);
      reliefs.push(
        relief(x, y, 1) * SCENE_UNITS_PER_METER,
        relief(x, y, 0) * SCENE_UNITS_PER_METER,
        edgeDistance(x, y) * SCENE_UNITS_PER_METER,
        height,
      );
    }
  };
  // Rings crowd together toward the edge, where the surface curves most.
  const ringScale = (ring: number): number => 1 - Math.pow(1 - ring / faceRings, 1.9);
  for (let ring = 0; ring <= faceRings; ring++) addRing(ringScale(ring), 1, 1);
  for (let ring = 1; ring < sideRings; ring++) addRing(1, 0, 1 - (2 * ring) / sideRings);
  for (let ring = faceRings; ring >= 0; ring--) addRing(ringScale(ring), -1, -1);

  const indices: number[] = [];
  const ringCount = positions.length / 3 / segments;
  for (let ring = 0; ring < ringCount - 1; ring++) {
    for (let i = 0; i < segments; i++) {
      const a = ring * segments + i;
      const b = ring * segments + ((i + 1) % segments);
      const c = a + segments;
      const d = b + segments;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('aRelief', new THREE.Float32BufferAttribute(reliefs, 4));
  geometry.setIndex(indices);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.3);
  return geometry;
}

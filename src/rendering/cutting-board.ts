import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BOARD_HEIGHT, BOARD_POSITION } from './layout.ts';
import { patchSurface, shiftWorldNormal } from './shaders/patch.ts';

const DECLARATIONS = /* glsl */ `
vec3 boardRings(vec3 p) {
  float s = floor(p.z / 0.47 + 0.5);
  vec2 m = vec2(-0.9 - 1.5 * h21(vec2(s, 1.0)), (h21(vec2(s, 4.0)) - 0.5) * 1.6);
  vec3 q = p;
  q.z -= s * 0.47;
  float r = length(q.yz - m) + 0.05 * n3(vec3(p.x * 0.7 + s * 5.0, q.y * 2.0, q.z * 2.0)) +
    0.012 * n3(vec3(p.x * 2.5, q.y * 14.0, q.z * 14.0));
  return vec3(s, r, abs(p.z / 0.47 + 0.5 - floor(p.z / 0.47 + 0.5) - 0.5));
}
`;

const COLOR = /* glsl */ `
vec3 w = boardRings(vObject);
float phase = fract(w.y * 17.0);
float ring = smoothstep(0.1, 0.85, phase) * (1.0 - smoothstep(0.90, 1.0, phase));
float fiber = n3(vec3(vObject.x * 7.0 + w.x * 8.0, vObject.y * 85.0, vObject.z * 85.0));
vec3 a = mix(srgb(150.0, 98.0, 56.0), srgb(116.0, 69.0, 36.0), ring * 0.55);
a *= mix(0.84, 1.10, h21(vec2(w.x, 2.0))) * (0.88 + 0.20 * fiber) *
  (0.92 + 0.14 * n3(vObject * vec3(1.2, 3.0, 3.0)));
a *= 1.0 - 0.35 * smoothstep(0.488, 0.498, w.z);
diffuseColor.rgb = a;
`;

const ROUGHNESS = /* glsl */ `
roughnessFactor = 0.50 + 0.2 * fiber;
`;

const NORMAL = /* glsl */ `
vec3 q = vec3(vObject.x * 7.0, vObject.y * 85.0, vObject.z * 85.0);
float n0 = n3(q);
vec3 g = vec3(0.0, n0 - n3(q + vec3(0.0, 0.3, 0.0)), n0 - n3(q + vec3(0.0, 0.0, 0.3)));
${shiftWorldNormal('g * 0.10')}
`;

/** Wooden cutting board, glued up from staves with visible growth rings. */
export function createCuttingBoard(): THREE.Mesh {
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 0.55,
    clearcoat: 0.12,
    clearcoatRoughness: 0.5,
  });
  const board = new THREE.Mesh(
    new RoundedBoxGeometry(3.3, BOARD_HEIGHT, 2.35, 6, 0.07),
    patchSurface(material, {
      declarations: DECLARATIONS,
      color: COLOR,
      roughness: ROUGHNESS,
      normal: NORMAL,
    }),
  );
  board.position.copy(BOARD_POSITION).setY(BOARD_HEIGHT / 2);
  board.castShadow = true;
  board.receiveShadow = true;
  return board;
}

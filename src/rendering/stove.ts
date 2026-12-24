import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PAN_HEIGHT } from './layout.ts';

const FLAME_COUNT = 30;

const FLAME_VERTEX = /* glsl */ `
uniform float uTime, uStrength;
varying float vHeight;
varying float vFacing;

void main() {
  vHeight = position.y;
  float id = float(gl_InstanceID);
  float f = 0.86 + 0.14 * sin(uTime * 13.0 + id * 2.4) * sin(uTime * 7.3 + id * 1.7);
  vec3 p = position;
  p.y *= uStrength * f;
  p.x += vHeight * vHeight * uStrength * 0.16;
  p.xz *= (1.0 - 0.25 * vHeight);
  vec4 v = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vFacing = abs(normalize(normalMatrix * mat3(instanceMatrix) * normal).z);
  gl_Position = projectionMatrix * v;
}
`;

const FLAME_FRAGMENT = /* glsl */ `
varying float vHeight, vFacing;

void main() {
  vec3 c = mix(vec3(0.05, 0.16, 0.62), vec3(0.20, 0.42, 0.80), vHeight);
  float a =
    (1.0 - vHeight) * smoothstep(0.02, 0.34, vHeight) * (0.35 + 0.9 * (1.0 - vFacing));
  gl_FragColor = vec4(c * a * 1.1, a);
#include <colorspace_fragment>
}
`;

/** The stove and the parts of it that change. */
export interface Stove {
  group: THREE.Group;
  flames: THREE.InstancedMesh;
  /** Time in seconds and flame strength from 0 to 1. */
  flameUniforms: { uTime: THREE.IUniform<number>; uStrength: THREE.IUniform<number> };
}

/** Gas burner with four pan supports and a ring of flames. */
export function createStove(): Stove {
  const group = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({
    color: 0x1b1c1c,
    roughness: 0.55,
    metalness: 0.5,
  });
  const enamel = new THREE.MeshPhysicalMaterial({
    color: 0x141817,
    roughness: 0.3,
    clearcoat: 0.8,
    clearcoatRoughness: 0.15,
  });
  const add = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position: [number, number, number],
    rotationY = 0,
  ): void => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.rotation.y = rotationY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  add(new THREE.CylinderGeometry(1.24, 1.29, 0.045, 96), enamel, [0, 0.022, 0]);
  add(new THREE.CylinderGeometry(0.5, 0.56, 0.16, 48), iron, [0, 0.12, 0]);
  add(new THREE.CylinderGeometry(0.4, 0.47, 0.05, 48), iron, [0, 0.225, 0]);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const arm = new RoundedBoxGeometry(0.56, 0.07, 0.08, 3, 0.025);
    const leg = new RoundedBoxGeometry(0.08, 0.42, 0.08, 3, 0.025);
    add(arm, iron, [x * 0.92, PAN_HEIGHT - 0.1, z * 0.92], -angle);
    add(leg, iron, [x * 1.16, 0.235, z * 1.16], -angle);
  }

  const flameUniforms = { uTime: { value: 0 }, uStrength: { value: 0.5 } };
  const flames = createFlames(flameUniforms);
  group.add(flames);
  return { group, flames, flameUniforms };
}

function createFlames(uniforms: Stove['flameUniforms']): THREE.InstancedMesh {
  const flames = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.045, 1, 14, 8, true).translate(0, 0.5, 0),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: FLAME_VERTEX,
      fragmentShader: FLAME_FRAGMENT,
    }),
    FLAME_COUNT,
  );
  const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.42);
  const scale = new THREE.Vector3(0.8, 0.26, 0.8);
  for (let i = 0; i < FLAME_COUNT; i++) {
    const angle = (i / FLAME_COUNT) * Math.PI * 2;
    const position = new THREE.Vector3(Math.cos(angle) * 0.455, 0.235, Math.sin(angle) * 0.455);
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -angle, 0));
    flames.setMatrixAt(i, new THREE.Matrix4().compose(position, rotation.multiply(lean), scale));
  }
  flames.frustumCulled = false;
  return flames;
}

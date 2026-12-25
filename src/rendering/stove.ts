import * as THREE from 'three';

const FLAME_COUNT = 36;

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

/** The flames and the uniforms that drive them. */
export interface Flames {
  mesh: THREE.InstancedMesh;
  /** Time in seconds and flame strength from 0 to 1. */
  uniforms: { uTime: THREE.IUniform<number>; uStrength: THREE.IUniform<number> };
}

/** Ring of gas flames under the pan. */
export function createFlames(): Flames {
  const uniforms = { uTime: { value: 0 }, uStrength: { value: 0.5 } };
  const mesh = new THREE.InstancedMesh(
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
  const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.5);
  const scale = new THREE.Vector3(0.8, 0.26, 0.8);
  for (let i = 0; i < FLAME_COUNT; i++) {
    const angle = (i / FLAME_COUNT) * Math.PI * 2;
    const position = new THREE.Vector3(Math.cos(angle) * 0.53, 0.15, Math.sin(angle) * 0.53);
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -angle, 0));
    mesh.setMatrixAt(i, new THREE.Matrix4().compose(position, rotation.multiply(lean), scale));
  }
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

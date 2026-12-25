import * as THREE from 'three';
import { NOISE } from './shaders/noise.ts';

const PUFF_COUNT = 26;

const VERTEX = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime, uHeight;
uniform vec3 uOrigin;
varying vec2 vCorner;
varying float vAlpha, vSeed;

void main() {
  float rate = 0.16 + 0.10 * aSeed.w;
  float age = fract(aSeed.z + uTime * rate);
  vCorner = uv;
  vSeed = aSeed.w * 31.0;
  vAlpha = smoothstep(0.0, 0.18, age) * pow(1.0 - age, 1.7);
  vec3 c = uOrigin +
    vec3(aSeed.x * (1.0 - 0.25 * age), 0.05 + age * 1.7 * uHeight,
         aSeed.y * (1.0 - 0.25 * age));
  c.x += 0.16 * sin(age * 4.0 + aSeed.w * 20.0 + uTime * 0.35) + age * age * 0.22;
  vec4 v = viewMatrix * vec4(c, 1.0);
  float s = mix(0.32, 1.15, age);
  float a = aSeed.w * 6.0 + age * 1.2;
  vec2 q = position.xy;
  q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
  v.xy += q * s * vec2(0.8, 1.15);
  gl_Position = projectionMatrix * v;
}
`;

const FRAGMENT = /* glsl */ `
${NOISE}
uniform float uTime, uAmount;
varying vec2 vCorner;
varying float vAlpha, vSeed;

void main() {
  vec2 p = vCorner - 0.5;
  float d = length(p) * 2.0;
  float k = f3(vec3(p * 3.6 + vSeed, uTime * 0.22 + vSeed));
  float a = (1.0 - smoothstep(0.15, 1.0, d + (k - 0.5) * 0.9)) * smoothstep(0.34, 0.80, k) *
    vAlpha * uAmount;
  gl_FragColor = vec4(vec3(0.62, 0.58, 0.54), a * 0.34);
#include <tonemapping_fragment>

#include <colorspace_fragment>
}
`;

function createUniforms() {
  return {
    uTime: { value: 0 },
    uAmount: { value: 0 },
    uOrigin: { value: new THREE.Vector3() },
    uHeight: { value: 1 },
  };
}

/** The steam and the uniforms that drive it. */
export interface Steam {
  mesh: THREE.Mesh;
  uniforms: ReturnType<typeof createUniforms>;
}

/** Steam puffs that rise from the pan and always face the camera. */
export function createSteam(): Steam {
  const plane = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.getAttribute('position'));
  geometry.setAttribute('uv', plane.getAttribute('uv'));

  // Position on the pan, phase, and variation. Irrational steps spread the puffs evenly.
  const seeds = new Float32Array(PUFF_COUNT * 4);
  for (let i = 0; i < PUFF_COUNT; i++) {
    const angle = i * 2.399963;
    const radius = 0.35 + 0.5 * ((i * 0.618) % 1);
    seeds.set(
      [
        Math.cos(angle) * radius * 1.15,
        Math.sin(angle) * radius * 0.8,
        (i * 0.754877) % 1,
        (i * 0.569841) % 1,
      ],
      i * 4,
    );
  }
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = PUFF_COUNT;

  const uniforms = createUniforms();
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return { mesh, uniforms };
}

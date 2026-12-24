import * as THREE from 'three';

const DROP_COUNT = 46;

const VERTEX = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime, uAmount, uPixelRatio;
varying float vVisible;

float random(float x) {
  return fract(sin(x * 91.7) * 4375.5);
}

void main() {
  float period = 0.45 + 0.5 * aSeed.w;
  float time = uTime / period + aSeed.x;
  float cycle = floor(time), age = fract(time);
  float angle = random(cycle + aSeed.y * 50.0) * 6.283;
  vec2 start = vec2(cos(angle) * 0.92, sin(angle) * 0.60);
  float speed = 0.25 + 0.7 * random(cycle * 1.3 + aSeed.z * 20.0);
  vec3 p = vec3(
    start.x * (1.0 + 0.35 * age * speed), 0.03 + 4.0 * age * (1.0 - age) * 0.26 * speed,
    start.y * (1.0 + 0.35 * age * speed)
  );
  vVisible = step(random(cycle * 2.1 + aSeed.w * 9.0), uAmount);
  vec4 v = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * v;
  gl_PointSize = uPixelRatio * (2.2 + 2.0 * aSeed.z) * 8.0 / -v.z;
}
`;

const FRAGMENT = /* glsl */ `
varying float vVisible;

void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5 || vVisible < 0.5) {
    discard;
  }
  gl_FragColor = vec4(vec3(0.95, 0.80, 0.52) * (1.2 - d), 0.75);
#include <colorspace_fragment>
}
`;

function createUniforms() {
  return { uTime: { value: 0 }, uAmount: { value: 0 }, uPixelRatio: { value: 1 } };
}

/** The drops and the uniforms that drive them. */
export interface Spatter {
  points: THREE.Points;
  uniforms: ReturnType<typeof createUniforms>;
}

/** Fat drops that jump out from under the steak. */
export function createSpatter(): Spatter {
  const seeds = new Float32Array(DROP_COUNT * 4);
  for (let i = 0; i < DROP_COUNT; i++) {
    seeds.set([(i * 0.61803) % 1, (i * 0.75488) % 1, (i * 0.56984) % 1, (i * 0.3247) % 1], i * 4);
  }
  const geometry = new THREE.BufferGeometry();
  // The vertex shader computes the position. The attribute only sets the number of points.
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROP_COUNT * 3), 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

  const uniforms = createUniforms();
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  return { points, uniforms };
}

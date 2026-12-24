import * as THREE from 'three';
import { patchSurface, shiftWorldNormal } from './shaders/patch.ts';

const TILE_DECLARATIONS = /* glsl */ `
vec4 tile(vec2 p) {
  vec2 q = p / 0.86 + 0.31;
  vec2 i = floor(q), f = abs(fract(q) - 0.5);
  f += (n2(p * 3.0 + i * 5.0) - 0.5) * 0.012;
  float k = max(f.x, f.y);
  return vec4(i, k, smoothstep(0.478, 0.490, k));
}

float tileHeight(vec2 p) {
  vec4 k = tile(p);
  vec2 e = vec2(h21(k.xy), h21(k.xy + 4.0)) - 0.5;
  return -0.020 * smoothstep(0.44, 0.49, k.z) + n2(p * 1.7 + k.xy * 7.0) * 0.030 +
    dot(e, p) * 0.022;
}
`;

const TILE_COLOR = /* glsl */ `
vec4 k = tile(vWorld.xz);
float t = h21(k.xy + 3.0);
vec3 a = mix(srgb(13.0, 58.0, 47.0), srgb(25.0, 82.0, 64.0), t * t);
a *= 0.84 + 0.32 * f2(vWorld.xz * 2.2 + k.xy * 5.0);
a = mix(a, a * 1.35, smoothstep(0.41, 0.47, k.z) * 0.5);
diffuseColor.rgb =
  mix(a, srgb(96.0, 104.0, 92.0) * (0.7 + 0.3 * n2(vWorld.xz * 40.0)), k.w);
`;

const TILE_ROUGHNESS = /* glsl */ `
roughnessFactor = mix(0.16 + 0.10 * n2(vWorld.xz * 4.0), 0.9, k.w);
`;

const TILE_NORMAL = /* glsl */ `
float e = 0.008;
float y0 = tileHeight(vWorld.xz);
vec3 g = vec3(
           y0 - tileHeight(vWorld.xz + vec2(e, 0.0)), 0.0,
           y0 - tileHeight(vWorld.xz + vec2(0.0, e))
         ) /
  e;
${shiftWorldNormal('g * 0.8')}
`;

const WALL_COLOR = /* glsl */ `
float stain =
  f2(vWorld.xy * vec2(1.1, 1.6)) * 0.5 + n2(vWorld.xy * vec2(9.0, 14.0)) * 0.12;
diffuseColor.rgb = srgb(58.0, 92.0, 80.0) * (0.82 + 0.28 * stain);
`;

const WALL_NORMAL = /* glsl */ `
vec2 q = vWorld.xy * 5.0;
float e = 0.02;
vec3 g =
  vec3(f2(q) - f2(q + vec2(e * 5.0, 0.0)), f2(q) - f2(q + vec2(0.0, e * 5.0)), 0.0) / e;
${shiftWorldNormal('g * 0.02')}
`;

/** Plastered wall behind the counter. */
export function createWall(): THREE.Mesh {
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 14),
    patchSurface(new THREE.MeshStandardMaterial({ roughness: 0.9 }), {
      color: WALL_COLOR,
      normal: WALL_NORMAL,
    }),
  );
  wall.position.set(0, 7, -5.4);
  wall.receiveShadow = true;
  return wall;
}

/** Counter with glazed green tiles. */
export function createCounter(): THREE.Mesh {
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 0.22,
    clearcoat: 0.35,
    clearcoatRoughness: 0.08,
    envMapIntensity: 0.6,
  });
  const counter = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2),
    patchSurface(material, {
      declarations: TILE_DECLARATIONS,
      color: TILE_COLOR,
      roughness: TILE_ROUGHNESS,
      normal: TILE_NORMAL,
    }),
  );
  counter.receiveShadow = true;
  return counter;
}

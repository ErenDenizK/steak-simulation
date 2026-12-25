import type * as THREE from 'three';
import { FLAME_LIGHT } from './lighting.ts';
import { NOISE } from './noise.ts';

/** Uniforms by the name that the GLSL uses. */
export type Uniforms = Record<string, THREE.IUniform>;

/**
 * Replaces `#include <chunk>` lines in a three.js shader.
 *
 * @throws When three.js no longer has a chunk, so that an upgrade cannot drop an effect silently.
 */
export function replaceChunks(source: string, replacements: Record<string, string>): string {
  let result = source;
  for (const [chunk, code] of Object.entries(replacements)) {
    const include = `#include <${chunk}>`;
    if (!result.includes(include)) throw new Error(`The shader has no chunk named ${chunk}.`);
    result = result.replace(include, () => code);
  }
  return result;
}

/** GLSL that {@link patchSurface} adds to a standard material. */
export interface SurfacePatch {
  /** Functions, uniforms, and globals of the fragment shader. */
  declarations?: string;
  /** Sets `diffuseColor`. */
  color: string;
  /** Changes `roughnessFactor`, which starts at the roughness of the material. */
  roughness?: string;
  /** Changes `metalnessFactor`, which starts at the metalness of the material. */
  metalness?: string;
  /** Changes `normal`. */
  normal: string;
  /** Extra varyings, and the code that sets them in the vertex shader. */
  vertex?: { declarations: string; main: string };
  uniforms?: Uniforms;
}

let patchCount = 0;

/**
 * Adds procedural color, roughness, and relief to a material. The GLSL can read the position in
 * the world (`vWorld`) and in the object (`vObject`).
 */
export function patchSurface<T extends THREE.Material>(material: T, patch: SurfacePatch): T {
  const cacheKey = `surface-patch-${patchCount++}`;
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, patch.uniforms, { uFlameLight: FLAME_LIGHT });
    shader.vertexShader = replaceChunks(shader.vertexShader, {
      common: `#include <common>\nvarying vec3 vWorld, vObject;\n${patch.vertex?.declarations ?? ''}`,
      begin_vertex: /* glsl */ `#include <begin_vertex>
        ${patch.vertex?.main ?? ''}
        vObject = position;
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;`,
    });
    shader.fragmentShader = replaceChunks(shader.fragmentShader, {
      common: `#include <common>\nvarying vec3 vWorld, vObject;\n${NOISE}${patch.declarations ?? ''}`,
      color_fragment: patch.color,
      roughnessmap_fragment: `float roughnessFactor = roughness;\n${patch.roughness ?? ''}`,
      metalnessmap_fragment: `float metalnessFactor = metalness;\n${patch.metalness ?? ''}`,
      normal_fragment_maps: `{\n${patch.normal}\n}`,
    });
  };
  return material;
}

/** GLSL that tilts `normal` by an offset given in world space. */
export function shiftWorldNormal(offset: string): string {
  return /* glsl */ `
    vec3 worldNormal = inverseTransformDirection(normal, viewMatrix);
    worldNormal = normalize(worldNormal + ${offset});
    normal = normalize((viewMatrix * vec4(worldNormal, 0.0)).xyz);`;
}

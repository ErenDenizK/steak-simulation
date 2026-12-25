import * as THREE from 'three';
import { PAN_HEIGHT } from '../layout.ts';
import { WINDOW_LIGHT } from '../window-light.ts';

/** AgX with more contrast and color, close to the "Medium High Contrast" look in Blender. */
const TONE_MAPPING = /* glsl */ `
vec3 CustomToneMapping(vec3 color) {
  const mat3 inset = mat3(
    vec3(0.856627153315983, 0.137318972929847, 0.11189821299995),
    vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
    vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859)
  );
  const mat3 outset = mat3(
    vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
    vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
    vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405)
  );
  color = inset * (LINEAR_SRGB_TO_LINEAR_REC2020 * (color * toneMappingExposure));
  color = (log2(max(color, 1e-10)) + 12.47393) / 16.5;
  color = clamp(color, 0.0, 1.0);
  color = mix(vec3(dot(color, vec3(1.0 / 3.0))), color, 1.15);
  color = clamp((color - 0.70) * 1.2 + 0.70, 0.0, 1.0);
  color = outset * agxDefaultContrastApprox(color);
  color = LINEAR_REC2020_TO_LINEAR_SRGB * pow(max(color, 0.0), vec3(2.2));
  return clamp(color, 0.0, 1.0);
}
`;

/** Strength of the gas flames from 0 to 1. {@link patchSurface} hands it to every material. */
export const FLAME_LIGHT = { value: 0 };

const LIGHT_FUNCTIONS = /* glsl */ `
${WINDOW_LIGHT}
uniform float uFlameLight;

vec3 worldFromView(vec3 p) {
  return (p - viewMatrix[3].xyz) * mat3(viewMatrix);
}

// The environment map does not contain the pan. Returns the radiance of its wall where a ray hits
// it, and in the last component how much of the ray gets out over the rim.
vec4 panWall(vec3 p, vec3 direction, float roughness) {
  const float rim = ${(PAN_HEIGHT + 0.47).toFixed(3)};
  float inside = 1.0 - smoothstep(1.40, 1.46, length(p.xz));
  inside *= 1.0 - smoothstep(rim - 0.12, rim + 0.02, p.y);
  if (inside <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  float a = max(dot(direction.xz, direction.xz), 1e-4);
  float b = dot(p.xz, direction.xz);
  float reach = (sqrt(max(b * b - a * (dot(p.xz, p.xz) - 1.9), 0.0)) - b) / a;
  vec3 hit = p + direction * reach;
  float blur = 0.03 + (0.1 + reach) * roughness * roughness * 1.5;
  // The sun comes from the left, so it lights the wall on the right.
  float sunlit = smoothstep(0.35, 1.3, hit.x) * smoothstep(rim - 0.45, rim - 0.25, hit.y);
  vec3 iron = vec3(0.045, 0.038, 0.032) + vec3(0.26, 0.20, 0.145) * sunlit;
  return vec4(iron, mix(1.0, smoothstep(-blur, blur, hit.y - rim), inside));
}

// Blue light from the ring of flames on everything below the pan.
vec3 flameLight(vec3 p, vec3 normal) {
  float below = uFlameLight * smoothstep(0.62, 0.44, p.y);
  if (below <= 0.0) return vec3(0.0);
  vec3 facing = inverseTransformDirection(normal, viewMatrix);
  float sum = 0.0;
  for (int i = 0; i < 10; i++) {
    float angle = float(i) * 0.6283185;
    vec3 toFlame = vec3(cos(angle) * 0.6, 0.24, sin(angle) * 0.6) - p;
    float squared = dot(toFlame, toFlame) + 0.012;
    sum += max(0.0, dot(facing, toFlame) / sqrt(squared) * 0.85 + 0.15) / squared;
  }
  return vec3(0.09, 0.26, 1.0) * sum * below * 0.024;
}

vec3 surroundings(vec3 viewDir, vec3 normal, float roughness, vec3 world) {
#ifdef USE_ENVMAP
  vec3 direction = inverseTransformDirection(reflect(-viewDir, normal), viewMatrix);
  vec4 wall = panWall(world, direction, roughness);
  return mix(wall.rgb, getIBLRadiance(viewDir, normal, roughness), wall.a);
#else
  return vec3(0.0);
#endif
}
`;

/**
 * Light that does not come straight from the sun. Baked surfaces read it from the light map;
 * everything that moves reads it from the environment map.
 */
const INDIRECT_LIGHT = /* glsl */ `
#if defined(RE_IndirectDiffuse) && defined(STANDARD)
{
  vec3 world = worldFromView(geometryPosition);
  float openness = 1.0;
#ifdef USE_LIGHTMAP
  vec3 baked = texture2D(lightMap, vLightMapUv).rgb * lightMapIntensity;
  irradiance += baked;
  openness = smoothstep(0.0, 0.9, dot(baked, vec3(0.3333)));
#elif defined(USE_ENVMAP)
  irradiance += getIBLIrradiance(geometryNormal);
#endif
  vec3 flames = flameLight(world, geometryNormal);
  irradiance += flames;
  radiance += flames * 1.2;
  radiance += surroundings(geometryViewDir, geometryNormal, material.roughness, world) * openness;
#ifdef USE_CLEARCOAT
  clearcoatRadiance += surroundings(
    geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness, world
  ) * openness;
#endif
}
#endif
`;

const SUN_INFO = 'getDirectionalLightInfo( directionalLight, directLight );';

/**
 * Changes how three.js lights every material: the sun shines through the panes of the window, and
 * light that bounces comes from the light map or the environment map. Call it before the first
 * material compiles.
 */
export function installLighting(): void {
  const chunks = THREE.ShaderChunk;
  chunks.tonemapping_pars_fragment = replaceOnce(
    chunks.tonemapping_pars_fragment,
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    TONE_MAPPING,
  );
  chunks.lights_fragment_begin = replaceOnce(
    chunks.lights_fragment_begin,
    SUN_INFO,
    `${SUN_INFO}\ndirectLight.color *= windowLight( worldFromView( geometryPosition ) );`,
  );
  chunks.lights_pars_begin += LIGHT_FUNCTIONS;
  chunks.lights_fragment_maps = INDIRECT_LIGHT;
}

function replaceOnce(source: string, original: string, replacement: string): string {
  if (!source.includes(original)) throw new Error(`three.js no longer contains "${original}".`);
  return source.replace(original, () => replacement);
}

import * as THREE from 'three';
import type { KitchenTextures } from './kitchen-set.ts';
import { patchSurface, replaceChunks, shiftWorldNormal } from './shaders/patch.ts';

const DECLARATIONS = /* glsl */ `
uniform float uTime, uSteam, uButter, uFoam, uBrowning, uSteakPresent, uSteakSide, uResidue;
uniform sampler2D uShape, uFoamMap;
uniform vec2 uSize;
float film, foam, ambientOpenness;
vec2 domes, surfaceSlope;

float steakDistance(vec2 p) {
  vec2 uv = vec2(p.x / uSize.x + 0.5, -p.y * uSteakSide / uSize.y + 0.5);
  vec2 c = clamp(uv, 0.005, 0.995);
  return texture2D(uShape, c).z - length((uv - c) * uSize);
}

float butterLevel(vec2 p, float outside) {
  float radius = length(p);
  return f2(p * 1.6 + vec2(uTime * 0.010, 3.0)) + 0.07 * n2(p * 7.0) +
    0.22 * exp(-outside / 0.22) * uSteakPresent + 0.10 * pow(radius / 1.25, 4.0);
}

// One layer of bubbles. Each one lives for its own time, so the foam boils instead of sliding.
// Returns the slope of the domes and how much of the pixel they cover.
vec3 bubbles(vec2 p, float scale, float amount, float rate) {
  vec3 bubble = texture2D(uFoamMap, p * scale).rgb;
  float life = fract(bubble.b * 7.0 + uTime * rate * (0.5 + bubble.b));
  float alive = step(bubble.b, amount) * step(life, 0.93) * step(0.05, bubble.b);
  return vec3((bubble.r - 0.5) * 2.0, (0.5 - bubble.g) * 2.0, alive);
}
`;

const COLOR = /* glsl */ `
vec2 p = vObject.xz;
float radius = length(p);
float d = uSteakPresent > 0.5 ? steakDistance(p) : -1.0;
float outside = max(0.0, -d);
// Butter fills a height field above a threshold. It gathers around the steak and at the wall.
float level = butterLevel(p, outside);
float threshold = 0.92 - 0.46 * uButter;
float present = step(0.01, uButter);
float butter = smoothstep(threshold, threshold + 0.018, level) * present;
float depth = clamp((level - threshold) * 3.0, 0.0, 1.0) * butter;
float rim = butter * (1.0 - smoothstep(threshold + 0.010, threshold + 0.075, level));

// Steam pushes through the fat along the edge of the steak; foam also drifts in rafts.
float raft = f2(p * 3.1 + vec2(uTime * 0.03, -uTime * 0.02) + 5.0);
float atSteak = exp(-outside / mix(0.03, 0.17, n2(p * 6.0 + uTime * 0.05))) * uSteakPresent *
  smoothstep(0.22, 0.55, n2(p * 11.0 - uTime * 0.07 + 6.0));
float boil = clamp(uSteam * atSteak * (0.55 + 0.9 * n2(p * 5.0 + 2.0)), 0.0, 1.0);
float cream = butter * uFoam * clamp(
  0.8 * smoothstep(0.56, 0.72, raft) + 1.3 * atSteak, 0.0, 1.0
);
foam = clamp(max(cream, boil * mix(0.45, 0.9, butter)), 0.0, 1.0);
vec3 big = bubbles(p, 1.5, 0.10 + 0.60 * foam, 0.55),
     fine = bubbles(p + 0.37, 3.6, 1.05 * foam, 0.8),
     dust = bubbles(p + 0.71, 7.5, 1.3 * foam, 1.1);
float bigMask = big.z * smoothstep(0.16, 0.42, foam);
float fineMask = fine.z * smoothstep(0.08, 0.30, foam) * (1.0 - bigMask);
float dustMask = dust.z * smoothstep(0.02, 0.2, foam) * (1.0 - bigMask) * (1.0 - fineMask);
domes = big.xy * bigMask + fine.xy * fineMask + dust.xy * dustMask;
float bubbleRim = smoothstep(0.55, 0.98, length(domes));
float covered = max(bigMask, max(fineMask, dustMask));

vec3 liquid = mix(srgb(92.0, 55.0, 7.0), srgb(62.0, 31.0, 7.0), smoothstep(0.05, 0.7, uBrowning));
liquid = mix(liquid, srgb(38.0, 19.0, 9.0), smoothstep(0.7, 2.0, uBrowning));
vec3 foamColor = mix(srgb(204.0, 176.0, 112.0), srgb(150.0, 100.0, 48.0), smoothstep(0.1, 0.8, uBrowning));
foamColor = mix(srgb(140.0, 112.0, 76.0), foamColor, butter);
// Milk solids: brown specks that sink to the pan and stick to the foam.
float solids = smoothstep(0.70, 0.80, n2(p * 74.0) * 0.6 + n2(p * 31.0 + 4.0) * 0.4) * butter *
  smoothstep(0.02, 0.5, uBrowning);

vec3 color = mix(srgb(60.0, 40.0, 20.0), liquid, butter);
float alpha = mix(0.05 * smoothstep(0.3, 0.6, level), 0.22 + 0.46 * depth, butter);
float foamAlpha = covered * mix(0.16, 0.80, bubbleRim) * mix(0.75, 1.0, dustMask);
foamAlpha = max(foamAlpha, 0.30 * smoothstep(0.35, 0.95, foam) * butter);
color = mix(color, foamColor, foamAlpha);
alpha = max(alpha, foamAlpha * smoothstep(0.02, 0.25, foam) * 0.92);
color = mix(color, srgb(62.0, 30.0, 12.0), solids * 0.8);
alpha = max(alpha, solids * 0.85);

// What the steak leaves behind on the iron.
float residue = uResidue * smoothstep(-0.10, 0.05, uSteakPresent > 0.5 ? d : steakDistance(p)) *
  smoothstep(0.38, 0.72, f2(p * 17.0));
color = mix(color, srgb(46.0, 24.0, 13.0), residue * 0.7 * (1.0 - foamAlpha));
alpha = max(alpha, residue * 0.6);
// The steak hides the window from what lies next to it.
float hidden = uSteakPresent * (0.62 * exp(-outside / 0.06) + 0.30 * exp(-outside / 0.30));
ambientOpenness = 1.0 - clamp(hidden + smoothstep(-0.014, 0.012, d) * uSteakPresent, 0.0, 0.97);
float shade = clamp(hidden, 0.0, 0.92) * (1.0 - alpha);
color = mix(color, vec3(0.004, 0.003, 0.002), shade * 0.8);
alpha = max(alpha, shade * 0.75);

// Nothing lights the fat below the steak.
float under = smoothstep(-0.014, 0.012, d) * uSteakPresent;
color *= 1.0 - 0.95 * under;
float inPan = 1.0 - smoothstep(1.225, 1.262, radius + 0.02 * n2(p * 6.0));
alpha *= inPan;
film = max(max(butter, covered * step(0.02, foam)), 0.30 * smoothstep(0.35, 0.65, level)) * inPan;
diffuseColor = vec4(color, alpha);
`;

const ROUGHNESS = /* glsl */ `
roughnessFactor = mix(0.45, 0.6, foam);
`;

const NORMAL = /* glsl */ `
{
  // The rounded edge of a puddle, and slow waves on top.
  float e = 0.012;
  vec2 q = p * 3.4 + uTime * 0.06;
  vec2 waves = vec2(n2(q) - n2(q + vec2(e, 0.0)), n2(q) - n2(q + vec2(0.0, e))) / e;
  vec2 toward = vec2(
    level - butterLevel(p + vec2(e, 0.0), outside), level - butterLevel(p + vec2(0.0, e), outside)
  ) / e;
  surfaceSlope = waves * 0.10 * mix(1.0, 2.5, boil) + clamp(toward, -1.0, 1.0) * rim * 0.45;
}
${shiftWorldNormal('vec3(surfaceSlope.x + domes.x * 0.9, 0.0, surfaceSlope.y + domes.y * 0.9)')}
`;

/** The steak also hides the window from the film. */
const OCCLUSION = /* glsl */ `
#include <lights_fragment_maps>
irradiance *= ambientOpenness;
radiance *= ambientOpenness;
// The colors of the room look like dirt in the fat, so mute them.
clearcoatRadiance = mix(vec3(dot(clearcoatRadiance, vec3(0.3333))), clearcoatRadiance, 0.35) *
  vec3(0.80, 0.64, 0.46) * mix(ambientOpenness, 1.0, 0.3);
`;

/** Blends the color of a thin film with what is below, but keeps its reflection at full strength. */
const OPAQUE = /* glsl */ `
gl_FragColor = vec4(
  totalDiffuse * diffuseColor.a + max(outgoingLight - totalDiffuse, 0.0) * film, diffuseColor.a
);
`;

function createUniforms(foamMap: THREE.Texture) {
  return {
    uTime: { value: 0 },
    /** Strength of the bubbles around the steak. */
    uSteam: { value: 0 },
    /** Amount of melted butter, from 0 to 1. */
    uButter: { value: 0 },
    uFoam: { value: 0 },
    uBrowning: { value: 0 },
    /** 1 while the steak lies in the pan, 0 while it does not. */
    uSteakPresent: { value: 0 },
    /** -1 while the steak is flipped, which mirrors its outline. */
    uSteakSide: { value: 1 },
    uShape: { value: null as THREE.Texture | null },
    uFoamMap: { value: foamMap },
    uSize: { value: new THREE.Vector2(1, 1) },
    /** Strength of the residue that the steak leaves on the pan. */
    uResidue: { value: 0 },
  };
}

/** Values that the game sets on every frame to drive the film. */
export type FatFilmUniforms = ReturnType<typeof createUniforms>;

/** The film and the uniforms that drive it. */
export interface FatFilm {
  mesh: THREE.Mesh;
  uniforms: FatFilmUniforms;
}

/** Butter, foam, bubbles, and residue on the floor of the pan. */
export function createFatFilm(textures: KitchenTextures, cutPlane: THREE.Plane): FatFilm {
  const uniforms = createUniforms(textures.foam);
  const material = patchSurface(
    new THREE.MeshPhysicalMaterial({
      transparent: true,
      depthWrite: false,
      specularIntensity: 0.15,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      premultipliedAlpha: true,
      clippingPlanes: [cutPlane],
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    { declarations: DECLARATIONS, color: COLOR, roughness: ROUGHNESS, normal: NORMAL, uniforms },
  );
  const applyPatch = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    applyPatch(shader, renderer);
    shader.fragmentShader = replaceChunks(shader.fragmentShader, {
      clearcoat_normal_fragment_maps: 'clearcoatNormal = normal;',
      lights_fragment_maps: OCCLUSION,
      opaque_fragment: OPAQUE,
      premultiplied_alpha_fragment: '',
    });
  };

  const mesh = new THREE.Mesh(new THREE.CircleGeometry(1.27, 96).rotateX(-Math.PI / 2), material);
  mesh.position.y = 0.006;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return { mesh, uniforms };
}

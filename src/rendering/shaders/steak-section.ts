/** GLSL for the cut face. Each constant replaces or extends one three.js chunk. */

export const SECTION_POSITION = /* glsl */ `
float height = position.y * (uThickness + 0.14);
vec3 transformed = uAxis < 0.5 ? vec3(position.x * uSize.x, height, uOffset)
                               : vec3(uOffset, height, position.x * uSize.y);
vLocal = transformed;
`;

export const SECTION_DECLARATIONS = /* glsl */ `
const vec2 BUNDLES = vec2(0.80, 0.66);
float juice, fatShare, crustShare, heatSide;
vec2 cutUv;

vec3 heatColor(float T) {
  vec3 c = srgb(38.0, 44.0, 74.0);
  c = mix(c, srgb(82.0, 66.0, 104.0), smoothstep(5.0, 30.0, T));
  c = mix(c, srgb(158.0, 72.0, 84.0), smoothstep(30.0, 50.0, T));
  c = mix(c, srgb(206.0, 104.0, 70.0), smoothstep(50.0, 66.0, T));
  c = mix(c, srgb(228.0, 160.0, 96.0), smoothstep(66.0, 88.0, T));
  return mix(c, srgb(248.0, 232.0, 204.0), smoothstep(88.0, 130.0, T));
}

float isoline(float T, float L) {
  float w = max(fwidth(T), 0.02);
  return 1.0 - smoothstep(0.7, 1.7, abs(T - L) / w);
}
`;

export const SECTION_COLOR = /* glsl */ `
vec2 uv = steakUv(vLocal);
vec4 shape = texture2D(uShape, uv);
float g = sideBulge(vLocal);
shape.z += g * (1.0 - smoothstep(0.0, 0.16, shape.z));
float topY = topHeight(shape), bottomY = bottomHeight(shape);
if (shape.z < 0.0 || vLocal.y > topY || vLocal.y < bottomY) {
  discard;
}
float depth = (vLocal.y - bottomY) / max(0.001, topY - bottomY);
// The bundles lean, so the pattern drifts sideways as the cut moves through the steak.
cutUv = vec2(uAxis < 0.5 ? vLocal.x : -vLocal.z, -vLocal.y) + vec2(0.31, 0.12) * uOffset;
vec3 muscle = texture2D(uMuscle, cutUv * BUNDLES).rgb;
vec3 fatMap = texture2D(uMarbling, cutUv * vec2(0.62, 0.80) + 0.13).rgb;
float slow = texture2D(uMarbling, cutUv * 0.45 + 0.6).b;
vec4 volume = sampleVolume(uv, depth);
bool isTop = depth > 0.5;
vec4 face = isTop ? texture2D(uTopFace, uv) : texture2D(uBottomFace, uv);
float browning = face.r / (1.0001 - face.r) * 3.0;
float edge = min(min(topY - vLocal.y, vLocal.y - bottomY), shape.z);

// Heat follows the bundles, so the bands of doneness have soft, uneven borders.
float mottledPeak = volume.g + (muscle.b - 0.5) * 11.0 + (slow - 0.5) * 9.0;
vec3 meat = meatColor(mottledPeak) * (0.38 + 1.24 * muscle.b);

float ripple = (slow - 0.5) * 1.1 + (muscle.b - 0.5) * 0.9;
fatShare = max(
  smoothstep(0.3, 0.7, shape.w + ripple * smoothstep(0.05, 0.35, shape.w)),
  marbling(fatMap) * 0.80
);
vec3 fatTint = fatColor(volume.g + (slow - 0.5) * 60.0 + (muscle.b - 0.5) * 40.0, 0.0) *
  (0.70 + 0.60 * muscle.b);
vec3 tint = mix(meat, fatTint, fatShare);

// The crust is a thin skin of its own thickness everywhere, with a tan band behind it.
float ragged = 0.7 * (muscle.b - 0.5) + (slow - 0.5) + 0.5 * (n2(cutUv * 60.0) - 0.5);
float seared = mix(
  smoothstep(85.0, 140.0, volume.g) * 3.0, browning, smoothstep(0.015, 0.075, shape.z)
);
float crustDepth = (0.003 + 0.009 * (1.0 - exp(-seared / 2.5))) * (1.0 + 1.1 * ragged);
crustShare = smoothstep(crustDepth + 0.005, crustDepth - 0.002, edge) *
  smoothstep(0.05, 0.5, seared);
float tan_ = smoothstep(0.05, 0.0, edge - crustDepth) * smoothstep(0.1, 1.2, seared);
tint = mix(tint, srgb(116.0, 74.0, 44.0) * (0.55 + 0.9 * muscle.b), tan_ * 0.75);
tint = mix(tint, crustColor(srgb(96.0, 58.0, 34.0), seared * 0.9 + 0.3), crustShare);

heatSide = smoothstep(-0.004, 0.004, vLocal.x) * uHeatView;
tint = mix(tint, heatColor(volume.r) * 0.9, heatSide);
float lines = max(
  max(isoline(volume.r, 40.0), isoline(volume.r, 50.0)),
  max(max(isoline(volume.r, 60.0), isoline(volume.r, 70.0)), isoline(volume.r, 100.0))
);
tint = mix(tint, vec3(0.95, 0.92, 0.86), lines * uIsolines * mix(0.0, 0.75, heatSide));
tint = mix(
  tint, vec3(0.95, 0.92, 0.86),
  uHeatView * (1.0 - smoothstep(0.0035, 0.006, abs(vLocal.x))) * 0.9
);
diffuseColor.rgb = tint;
juice = clamp(volume.b * 1.5 - 0.55, 0.0, 1.0) * (1.0 - heatSide) * (1.0 - crustShare);
`;

export const SECTION_ROUGHNESS = /* glsl */ `
float roughnessFactor = mix(0.72, 0.42, juice);
`;

export const SECTION_NORMAL = /* glsl */ `
vec3 smoothNormal;
{
  vec2 slope = (texture2D(uMuscle, cutUv * BUNDLES).rg - 0.5) * 2.0;
  vec3 tangent = uAxis < 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, -1.0);
  vec3 bumps = (tangent * slope.x + vec3(0.0, slope.y, 0.0)) * (1.0 - heatSide);
  // The knife rounds the edge a little.
  float rounding = smoothstep(0.03, 0.0, edge);
  bumps += vec3(0.0, isTop ? 1.0 : -1.0, 0.0) * rounding * 0.5 * step(0.03, shape.z);
  normal = normalize(normalMatrix * (uCut.xyz + bumps * mix(0.95, 0.45, fatShare)));
  smoothNormal = normalize(normalMatrix * (uCut.xyz + bumps * mix(0.45, 0.20, fatShare)));
}
`;

export const SECTION_COAT_NORMAL = 'clearcoatNormal = smoothNormal;';

export const SECTION_LIGHTS = /* glsl */ `
#include <lights_physical_fragment>
float gloss = max(
  juice * smoothstep(0.25, 0.70, slow * 0.7 + muscle.b * 0.3), 0.45 * fatShare * (1.0 - heatSide)
);
material.clearcoat = clamp(gloss, 0.0, 1.0);
material.clearcoatRoughness = 0.16 + 0.14 * muscle.b;
float shade = mix(0.55, 1.0, heatSide) * (1.0 - 0.6 * crustShare);
material.specularColor *= shade;
material.specularColorBlended *= shade;
material.specularF90 *= shade;
`;

/** Light soaks into flesh and fat and comes out a little further, warmer than it went in. */
export const SECTION_GLOW = /* glsl */ `
#include <lights_fragment_maps>
totalEmissiveRadiance += diffuseColor.rgb * irradiance * (1.0 - crustShare) * (1.0 - heatSide) *
  mix(vec3(0.16, 0.05, 0.03), vec3(0.14, 0.10, 0.06), fatShare);
`;

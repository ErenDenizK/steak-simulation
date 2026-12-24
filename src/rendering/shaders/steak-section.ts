/** GLSL for the cut face. Each constant replaces or extends one three.js chunk. */

export const SECTION_POSITION = /* glsl */ `
float height = position.y * (uThickness + 0.14);
vec3 transformed = uAxis < 0.5 ? vec3(position.x * uSize.x, height, uOffset)
                               : vec3(uOffset, height, position.x * uSize.y);
vLocal = transformed;
`;

export const SECTION_DECLARATIONS = /* glsl */ `
float wetness;

float ridge(float x) {
  return 1.0 - abs(x * 2.0 - 1.0);
}

vec3 warp(vec3 p) {
  return p +
    vec3(n3(p * 8.0) - 0.5, (n3(p * 8.0 + 5.0) - 0.5) * 0.6, n3(p * 8.0 + 9.0) - 0.5) *
    0.034;
}

float fibers(vec3 p) {
  vec3 q = warp(p);
  return n3(q * vec3(38.0, 15.0, 38.0)) * 0.40 +
    ridge(n3(q * vec3(74.0, 30.0, 74.0) + 3.0)) * 0.30 +
    n3(q * vec3(150.0, 75.0, 150.0)) * 0.30;
}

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
vec4 volume = sampleVolume(uv, depth);
float edge = min(min(topY - vLocal.y, vLocal.y - bottomY), shape.z);
bool isTop = depth > 0.5;
vec4 face = isTop ? texture2D(uTopFace, uv) : texture2D(uBottomFace, uv);
float browning = face.r / (1.0001 - face.r) * 3.0;
vec3 tilted = vLocal + vec3(vLocal.y * 0.22, 0.0, vLocal.y * 0.15);
float fiber = fibers(tilted), bundle = n3(warp(tilted) * vec3(9.0, 4.5, 9.0)),
      moisture = n3(tilted * vec3(6.0, 6.0, 6.0) + 2.0);
float mottledPeak = volume.g + (bundle - 0.5) * 9.0 +
  (n3(tilted * vec3(3.0, 4.0, 3.0) + 8.0) - 0.5) * 8.0 + (fiber - 0.5) * 10.0;
vec3 meat = meatColor(mottledPeak);
meat *= (0.70 + 0.58 * fiber) * (0.90 + 0.20 * bundle);
float cleft =
  smoothstep(0.90, 0.99, ridge(n3(warp(tilted) * vec3(9.0, 3.4, 9.0) + 20.0))) *
  smoothstep(0.4, 0.6, moisture);
meat = mix(meat, meat * 0.55, cleft * 0.6);
float crust = smoothstep(92.0, 118.0, mottledPeak);
meat = mix(
  meat,
  mix(
    srgb(150.0, 88.0, 42.0), srgb(70.0, 32.0, 12.0), smoothstep(112.0, 165.0, volume.g)
  ) *
    (0.6 + 0.7 * fiber),
  crust * 0.95
);
float marble = marbling(vLocal) * 0.8,
      fat = max(
        smoothstep(
          0.2, 0.8,
          texture2D(
            uShape,
            steakUv(
              vLocal +
              (vec3(n3(vLocal * 13.0), 0.0, n3(vLocal * 13.0 + 7.0)) - 0.5) * 0.07 +
              (vec3(n3(vLocal * 40.0), 0.0, n3(vLocal * 40.0 + 7.0)) - 0.5) * 0.025
            )
          )
            .w
        ),
        marble
      );
vec3 fatTint = fatColor(volume.g, crust * 1.6) * (0.9 + 0.16 * fiber);
vec3 tint = mix(meat, fatTint, clamp(fat, 0.0, 1.0));
float rim = 1.0 - smoothstep(0.004, 0.016 + 0.020 * n3(vLocal * 22.0), edge);
tint = mix(
  tint,
  crustColor(
    tint,
    mix(browning * 1.3, smoothstep(80.0, 150.0, volume.g) * 3.0, step(shape.z, 0.03))
  ),
  rim
);

float heatSide = smoothstep(-0.004, 0.004, vLocal.x) * uHeatView;
tint = mix(tint, heatColor(volume.r) * 1.02, heatSide);
float lines = max(
  max(isoline(volume.r, 40.0), isoline(volume.r, 50.0)),
  max(max(isoline(volume.r, 60.0), isoline(volume.r, 70.0)), isoline(volume.r, 100.0))
);
tint = mix(tint, vec3(0.95, 0.92, 0.86), lines * uIsolines * mix(0.30, 0.75, heatSide));
tint = mix(
  tint, vec3(0.95, 0.92, 0.86),
  uHeatView * (1.0 - smoothstep(0.0035, 0.006, abs(vLocal.x))) * 0.9
);
diffuseColor.rgb = tint;
wetness = clamp(volume.b * 1.35 - 0.45, 0.0, 1.0) * (1.0 - heatSide) * (1.0 - crust);
`;

export const SECTION_ROUGHNESS = /* glsl */ `
float roughnessFactor = mix(0.74, 0.36, wetness) + (fiber - 0.5) * 0.2;
`;

export const SECTION_NORMAL = /* glsl */ `
{
  float e = 0.005;
  vec3 tangent = uAxis < 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
  float slopeX = (fibers(tilted + tangent * e) - fiber) / e,
        slopeY = (fibers(tilted + vec3(0.0, e, 0.0)) - fiber) / e;
  vec3 bumped =
    uCut.xyz - (tangent * slopeX + vec3(0.0, slopeY, 0.0)) * 0.0075 * (1.0 - heatSide);
  normal = normalize(normalMatrix * bumped);
}
`;

export const SECTION_LIGHTS = /* glsl */ `
#include <lights_physical_fragment>
float gloss = max(
  wetness * (0.35 + 0.9 * smoothstep(0.3, 0.7, moisture)), 0.35 * fat * (1.0 - heatSide)
);
material.clearcoat = clamp(gloss, 0.0, 1.0);
material.clearcoatRoughness = 0.13 + 0.12 * bundle;
float shade = mix(0.35, 1.0, heatSide) * (1.0 - 0.6 * crust);
material.specularColor *= shade;
material.specularColorBlended *= shade;
material.specularF90 *= shade;
totalEmissiveRadiance += tint * (1.0 - heatSide) * (0.05 + 0.06 * fat);
`;

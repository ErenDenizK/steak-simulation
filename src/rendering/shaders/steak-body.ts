/** GLSL for the outside of the steak. Each constant replaces or extends one three.js chunk. */

/** Lifts the unit-height geometry to the thickness, the rounded edge, and the relief. */
export const BODY_DISPLACEMENT = /* glsl */ `
vec3 transformed = position;
float side = position.y;
float topY = uThickness * 0.5 - edgeDrop(aRelief.z) + aRelief.x,
      bottomY = -uThickness * 0.5 + edgeDrop(aRelief.z) - aRelief.y;
transformed.y = side > 0.5 ? topY
  : side < -0.5            ? bottomY
                           : mix(bottomY, topY, aRelief.w * 0.5 + 0.5);
{
  float g = sideBulge(vec3(position.x, transformed.y, position.z));
  transformed.xz +=
    normalize(position.xz + 1e-5) * g * (1.0 - smoothstep(0.0, 0.16, aRelief.z));
}
vLocal = transformed;
vFace = aRelief.w;
`;

export const BODY_DECLARATIONS = /* glsl */ `
float wetness, crustAmount, fatSheen, fatAmount;

float fineRelief(vec2 p) {
  return f2(p * vec2(26.0, 34.0)) * 0.011 + n2(p * 95.0) * 0.0035;
}
`;

export const BODY_COLOR = /* glsl */ `
vec2 uv = steakUv(vLocal);
vec4 shape = texture2D(uShape, uv);
bool isTop = vFace > 0.0;
vec4 face = isTop ? texture2D(uTopFace, uv) : texture2D(uBottomFace, uv);
float wall = 1.0 - smoothstep(0.30, 1.0, abs(vFace));
float height = clamp((vLocal.y + uThickness * 0.5) / uThickness, 0.0, 1.0);
vec4 volume =
  sampleVolume(clamp(uv, 0.02, 0.98), mix(isTop ? 0.985 : 0.015, height, wall));
float browning = face.r / (1.0001 - face.r) * 3.0;
float speckle = f3(vLocal * 21.0), coarse = n3(vLocal * 5.5 + 3.0),
      grit = n3(vLocal * 62.0), relief = (isTop ? shape.x : shape.y) * 10.0;
float raised = smoothstep(-0.9, 1.1, relief + (grit - 0.5) * 0.9);
browning *= mix(0.38, 1.75, raised) * (0.35 + 1.3 * speckle) * (0.55 + 0.9 * coarse);
vec2 innerUv = clamp(uv, 0.02, 0.98);
volume.g = mix(
  volume.g,
  (volume.g * 2.0 + sampleVolume(innerUv, clamp(height - 0.13, 0.0, 1.0)).g +
   sampleVolume(innerUv, clamp(height + 0.13, 0.0, 1.0)).g +
   sampleVolume(innerUv, clamp(height - 0.24, 0.0, 1.0)).g +
   sampleVolume(innerUv, clamp(height + 0.24, 0.0, 1.0)).g) /
    6.0,
  wall
);
float peakCelsius = volume.g + (f3(vLocal * vec3(13.0, 8.0, 13.0)) - 0.5) * 30.0;
float sideSear = smoothstep(88.0, 150.0, peakCelsius);
browning = mix(browning, sideSear * sideSear * 4.0 * (0.3 + 1.4 * speckle), wall);
float marble = marbling(vLocal),
      fat = max(
        mix(
          shape.w,
          smoothstep(
            0.25, 0.75,
            texture2D(uShape, steakUv(vLocal * vec3(0.945, 1.0, 0.945))).w +
              (f3(vLocal * vec3(11.0, 16.0, 11.0)) - 0.5) * 0.7
          ),
          wall
        ),
        marble * 0.85
      );
vec2 cell = cellular(vLocal.xz * 24.0 + n2(vLocal.xz * 9.0));
float grain = smoothstep(0.0, 0.22, cell.y);
float bundles = n3(vLocal * vec3(17.0, 5.0, 17.0) + n3(vLocal * 9.0) * 1.5);
vec3 meat =
  meatColor(peakCelsius * wall + (1.0 - wall) * (volume.g + (speckle - 0.5) * 7.0));
meat *= mix(0.76, 1.06, mix(grain, 0.35 + 0.8 * bundles * (0.6 + 0.8 * grit), wall)) *
  (0.84 + 0.32 * coarse);
{
  float dry = wall * smoothstep(26.0, 44.0, peakCelsius);
  meat = mix(
    meat,
    mix(
      srgb(150.0, 84.0, 72.0), srgb(156.0, 108.0, 78.0),
      smoothstep(42.0, 62.0, peakCelsius)
    ) *
      (0.62 + 0.55 * bundles),
    dry * 0.7
  );
}
meat = crustColor(meat, browning);
vec3 fatTint =
  fatColor(peakCelsius, browning * 0.9) * (0.78 + 0.30 * speckle + 0.10 * grit);
vec3 tint = mix(meat, fatTint, clamp(fat, 0.0, 1.0));
tint = mix(
  tint, srgb(20.0, 11.0, 7.0),
  clamp(face.b * 1.2 * (0.4 + speckle) * (1.0 - wall), 0.0, 0.92)
);
// Salt and pepper.
vec2 pepperUv = vLocal.xz * 17.0;
vec2 pepperCell = floor(pepperUv);
vec2 pepperOffset = h22(pepperCell) - 0.5;
float pepperDistance = length(fract(pepperUv) - 0.5 - pepperOffset * 0.6);
float pepperChance = h21(pepperCell + 5.0);
float pepper = step(0.80, pepperChance) *
  (1.0 - smoothstep(0.10, 0.17, pepperDistance + 0.08 * n2(vLocal.xz * 120.0))) *
  (1.0 - wall);
tint = mix(tint, srgb(28.0, 22.0, 19.0), pepper * 0.9);
vec2 saltUv = vLocal.xz * 23.0 + 3.7;
vec2 saltCell = floor(saltUv);
float saltDistance = max(
  abs(fract(saltUv.x) - 0.5 + (h21(saltCell) - 0.5) * 0.5),
  abs(fract(saltUv.y) - 0.5 + (h21(saltCell + 9.0) - 0.5) * 0.5)
);
float salt = step(0.90, h21(saltCell + 2.0)) *
  (1.0 - smoothstep(0.07, 0.10, saltDistance)) * (1.0 - wall) *
  (1.0 - 0.75 * smoothstep(0.0, 1.5, browning));
tint = mix(tint, srgb(240.0, 236.0, 228.0), salt * 0.8);
float hollow = smoothstep(-2.2, 0.2, relief);
tint *= mix(0.42, 1.05, mix(hollow, 1.0, wall));
diffuseColor.rgb = tint;
crustAmount = 1.0 - exp(-browning / 2.0);
wetness = max((1.0 - face.g) * 0.8 * (1.0 - 0.5 * wall), face.a);
fatSheen = clamp(
  smoothstep(0.40, 0.72, n3(vLocal * 8.5 + 11.0) * 0.6 + n3(vLocal * 26.0) * 0.4) *
      (0.25 + 0.75 * crustAmount) +
    face.a * 0.8,
  0.0, 1.0
);
fatAmount = fat;
`;

export const BODY_ROUGHNESS = /* glsl */ `
float roughnessFactor =
  mix(mix(0.60, 0.80, crustAmount), 0.42, wetness * 0.6) + (speckle - 0.5) * 0.2;
`;

export const BODY_NORMAL = /* glsl */ `
{
  vec2 e = vec2(1.6 / 512.0, 1.6 / 300.0);
  vec4 right = texture2D(uShape, uv + vec2(e.x, 0.0)),
       left = texture2D(uShape, uv - vec2(e.x, 0.0)),
       above = texture2D(uShape, uv + vec2(0.0, e.y)),
       below = texture2D(uShape, uv - vec2(0.0, e.y));
  vec2 span = vec2(2.0 * e.x * uSize.x, -2.0 * e.y * uSize.y);
  vec2 edgeSlope = vec2(right.z - left.z, above.z - below.z) / span;
  vec2 reliefSlope = (isTop ? vec2(right.x - left.x, above.x - below.x)
                            : vec2(right.y - left.y, above.y - below.y)) /
    span;
  float delta = 0.004;
  vec2 p = vLocal.xz;
  float fine = fineRelief(p);
  vec2 fineSlope =
    vec2(fineRelief(p + vec2(delta, 0.0)) - fine, fineRelief(p + vec2(0.0, delta)) - fine) /
    delta;
  reliefSlope =
    reliefSlope * 1.25 + fineSlope * mix(0.22, 0.75, crustAmount) * (1.0 - 0.5 * shape.w);
  float r = edgeRadius(), q = clamp(shape.z, 0.0008, r);
  float dropSlope = (r - q) / sqrt(max(1e-6, r * r - (r - q) * (r - q)));
  vec2 slope = edgeSlope * dropSlope + reliefSlope;
  vec3 topNormal = normalize(vec3(-slope.x, 1.0, -slope.y));
  if (!isTop) {
    topNormal.y = -topNormal.y;
  }
  vec3 sideNormal = normalize(
    vec3(-edgeSlope.x, 0.0, -edgeSlope.y) +
    vec3(
      n3(vLocal * vec3(30.0, 9.0, 30.0)) - 0.5, (n3(vLocal * vec3(12.0, 22.0, 12.0)) - 0.5),
      n3(vLocal * vec3(30.0, 9.0, 30.0) + 5.0) - 0.5
    ) *
      0.5
  );
  normal = normalize(normalMatrix * mix(topNormal, sideNormal, wall));
}
`;

export const BODY_LIGHTS = /* glsl */ `
#include <lights_physical_fragment>
material.clearcoat =
  clamp(0.05 + 0.50 * wetness + 0.62 * fatSheen * crustAmount, 0.0, 1.0) * (1.0 - pepper);
material.clearcoatRoughness = clamp(
  mix(0.34 - 0.16 * wetness, 0.20, fatSheen * crustAmount) + (grit - 0.5) * 0.12, 0.07,
  1.0
);
// A rough crust shades itself. Without this, the broad base reflection turns it sky gray; the
// shine has to come from the film of fat.
float shade = mix(1.0, 0.10, crustAmount) * mix(1.0, 0.55, wall);
material.specularColor *= shade;
material.specularColorBlended *= shade;
material.specularF90 *= shade;
totalEmissiveRadiance += tint * fatAmount * (0.05 + 0.05 * wall);
`;

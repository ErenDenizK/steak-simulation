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
uniform float uGround;
uniform vec4 uPour;
uniform float uPourTime, uPourFace;
const float CRUST_SCALE = 1.42;
const float MUSCLE_SCALE = 0.95;
const float FAT_SCALE = 0.62;
float crustAmount, grease, fatAmount, rawWetness, cavity, puddle, puddleHeight;
vec3 weight, baseNormal;

// Butter from the spoon: a film that runs out from where the stream lands.
float puddleAt(vec2 p) {
  vec2 q = p - uPour.xy;
  float spread = length(q * vec2(0.8, 1.15)) +
    0.20 * (n2(p * 7.0 + 3.0) - 0.5) + 0.09 * (n2(p * 19.0) - 0.5);
  return smoothstep(uPour.z, uPour.z - 0.07, spread) * uPour.w;
}
`;

export const BODY_COLOR = /* glsl */ `
vec2 uv = steakUv(vLocal), innerUv = clamp(uv, 0.02, 0.98);
vec4 shape = texture2D(uShape, uv);
bool isTop = vFace > 0.0;
vec4 face = isTop ? texture2D(uTopFace, uv) : texture2D(uBottomFace, uv);
float wall = 1.0 - smoothstep(0.88, 1.0, abs(vFace));
float height = clamp((vLocal.y + uThickness * 0.5) / uThickness, 0.0, 1.0);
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
  float r = edgeRadius(), q = clamp(shape.z, 0.0008, r);
  float dropSlope = (r - q) / sqrt(max(1e-6, r * r - (r - q) * (r - q)));
  vec2 slope = edgeSlope * dropSlope + reliefSlope * 1.15;
  vec3 topNormal = normalize(vec3(-slope.x, 1.0, -slope.y));
  if (!isTop) {
    topNormal.y = -topNormal.y;
  }
  vec3 sideNormal = normalize(vec3(-edgeSlope.x, 0.0, -edgeSlope.y) +
    vec3(0.0, 0.55 * (height - 0.5), 0.0));
  baseNormal = normalize(mix(topNormal, sideNormal, wall));
  // A rounded edge is steep, so the direction of the surface chooses the projection.
  weight = pow(abs(normalize(mix(vec3(-edgeSlope.x * dropSlope, 1.0, -edgeSlope.y * dropSlope), sideNormal, wall))), vec3(4.0));
  weight /= weight.x + weight.y + weight.z;
  // From here on, the rounded edge counts as part of the side.
  wall = max(wall, smoothstep(0.9, 0.45, abs(baseNormal.y)));
}
vec3 crust = wrapped(uCrust, vLocal, weight, CRUST_SCALE);
vec3 muscle = wrapped(uMuscle, vLocal, weight, MUSCLE_SCALE);
vec3 fatMap = wrapped(uMarbling, vLocal, weight, FAT_SCALE);
float patches = texture2D(uMarbling, vLocal.xz * 0.43 + 0.2).b;
float relief = (isTop ? shape.x : shape.y) * 10.0;

// The peak temperature, blurred over the height, because the cells of the heat model are coarse.
float peakCelsius = sampleVolume(innerUv, clamp(height, 0.015, 0.985)).g;
{
  float sum = peakCelsius;
  for (int i = 1; i <= 3; i++) {
    float shift = 0.07 * float(i);
    sum += sampleVolume(innerUv, clamp(height - shift, 0.0, 1.0)).g +
      sampleVolume(innerUv, clamp(height + shift, 0.0, 1.0)).g;
  }
  peakCelsius = mix(peakCelsius, sum / 7.0, wall);
}
float mottled = peakCelsius + (muscle.b - 0.5) * 34.0 +
  ((patches - 0.5) * 34.0 + (crust.b - 0.5) * 46.0) * mix(0.35, 1.0, wall);

// Raised spots touch the iron and brown first; the hollows between them stay pale.
float browning = face.r / (1.0001 - face.r) * 3.0;
float touch = (crust.b - 0.5) * 2.5 + relief * 0.40 + (patches - 0.5) * 2.4 +
  (muscle.b - 0.5) * 1.3;
browning *= exp(clamp(touch, -2.2, 1.3)) * 1.25;
float sideSear = smoothstep(84.0, 135.0, mottled + (crust.b - 0.5) * 50.0);
browning = mix(browning, sideSear * sideSear * 4.5, wall);
crustAmount = 1.0 - exp(-browning / 1.6);

float capEdge = (muscle.b - 0.5) * 0.9 + (fatMap.b - 0.5) * 0.5;
float cap = mix(
  smoothstep(0.35, 0.65, shape.w + capEdge * 0.4),
  smoothstep(
    0.3, 0.7, texture2D(uShape, steakUv(vLocal * vec3(0.945, 1.0, 0.945))).w + capEdge * 0.6
  ),
  wall
);
float marble = marbling(fatMap) * mix(1.0, 0.16, wall);
fatAmount = max(cap, marble * 0.85 * (1.0 - 0.6 * crustAmount));

vec3 meat = meatColor(mix(mottled, max(mottled, 30.0), wall));
meat *= 0.62 + 0.72 * muscle.b;
// Air and steam dull the side of the steak long before it is cooked through.
float steamed = texture2D(uBottomFace, steakUv(vLocal * vec3(0.8, 1.0, 0.8))).g;
float dulled = max(smoothstep(24.0, 46.0, mottled), steamed * (0.86 + 0.5 * (patches - 0.5))) * wall;
meat = mix(
  meat, mix(srgb(112.0, 70.0, 60.0), srgb(110.0, 80.0, 60.0), smoothstep(30.0, 60.0, mottled)) *
    (0.40 + 1.15 * muscle.b), dulled * 0.9
);
meat = crustColor(meat, browning);
vec3 fatTint = fatColor(mottled, browning * 0.7) * (0.80 + 0.40 * muscle.b);
vec3 tint = mix(meat, fatTint, clamp(fatAmount, 0.0, 1.0));
tint = mix(
  tint, srgb(17.0, 11.0, 9.0),
  clamp(face.b * 1.4 * smoothstep(0.3, 0.8, crust.b) * (1.0 - wall), 0.0, 0.95)
);

// Coarse salt and cracked pepper.
vec2 pepperUv = vLocal.xz * 15.0 + 0.35 * vec2(n2(vLocal.xz * 60.0), n2(vLocal.xz * 60.0 + 7.0));
vec2 pepperCell = floor(pepperUv);
float pepperSize = 0.05 + 0.13 * h21(pepperCell + 2.0);
float pepper = step(0.74, h21(pepperCell + 5.0)) *
  smoothstep(pepperSize, pepperSize - 0.05,
             length(fract(pepperUv) - 0.5 - (h22(pepperCell) - 0.5) * 0.6)) *
  (1.0 - wall);
tint = mix(tint, mix(srgb(30.0, 23.0, 19.0), srgb(70.0, 54.0, 40.0), n2(vLocal.xz * 170.0)),
           pepper * 0.92);

cavity = mix(1.0, smoothstep(0.10, 0.52, crust.b), 0.25 + 0.55 * crustAmount) *
  mix(smoothstep(-2.6, 0.0, relief), 1.0, 0.45 + 0.55 * wall);
tint *= mix(0.45, 1.0, cavity);

puddle = isTop == (uPourFace > 0.0) ? puddleAt(vLocal.xz) * (1.0 - wall) : 0.0;
tint *= mix(vec3(1.0), vec3(0.72, 0.52, 0.30), puddle * 0.8);
diffuseColor.rgb = tint;

rawWetness = (1.0 - face.g) * (1.0 - crustAmount) * mix(1.0, 0.25, dulled);
// Rendered fat stands on the peaks of the crust and leaves the hollows dull.
grease = smoothstep(0.48, 0.80, crust.b * 0.55 + patches * 0.45 + 0.05) * crustAmount;
grease = max(grease, face.a * smoothstep(0.30, 0.6, crust.b) * (1.0 - 0.5 * wall));
grease = max(grease, cap * smoothstep(45.0, 80.0, mottled) * 0.8);
`;

export const BODY_ROUGHNESS = /* glsl */ `
float roughnessFactor = mix(0.50, 0.78, crustAmount) - 0.12 * rawWetness;
`;

export const BODY_NORMAL = /* glsl */ `
vec3 smoothNormal;
{
  vec3 rough = wrappedSlope(uCrust, vLocal, weight, CRUST_SCALE) * mix(mix(0.35, 1.25, wall), 1.0, crustAmount);
  vec3 grain = wrappedSlope(uMuscle, vLocal, weight, MUSCLE_SCALE) *
    mix(0.55, 0.25, crustAmount) * mix(1.0, 2.2, wall);
  if (!isTop) {
    rough.y = -rough.y;
  }
  vec3 detail = (rough + grain) * (1.0 - 0.6 * cap);
  normal = normalize(normalMatrix * normalize(baseNormal + detail * (1.0 - 0.55 * puddle)));
  // A film of fat fills the fine relief, so its reflection is calmer than the crust below it.
  vec2 wave = puddle > 0.0
    ? vec2(n2(vLocal.xz * 16.0 + uPourTime * 1.7), n2(vLocal.xz * 16.0 + 9.0 - uPourTime * 1.4)) - 0.5
    : vec2(0.0);
  vec2 fromStream = vLocal.xz - uPour.xy;
  float distanceToStream = length(fromStream) + 1e-4;
  wave += 0.8 * fromStream / distanceToStream * sin(distanceToStream * 70.0 - uPourTime * 34.0) *
    exp(-distanceToStream * 8.0);
  smoothNormal = normalize(
    normalMatrix * normalize(baseNormal + detail * mix(0.55, 0.10, puddle) +
                             vec3(wave.x, 0.0, wave.y) * 0.30 * puddle)
  );
}
`;

export const BODY_COAT_NORMAL = 'clearcoatNormal = smoothNormal;';

export const BODY_LIGHTS = /* glsl */ `
#include <lights_physical_fragment>
material.clearcoat = clamp(
  max(max(grease * 0.85, rawWetness * 0.75) * mix(1.0, 0.30, wall), puddle), 0.0, 1.0
) * (1.0 - pepper * (1.0 - puddle));
material.clearcoatRoughness = clamp(
  mix(mix(0.30, 0.22, rawWetness), 0.14, grease) - 0.08 * puddle + (muscle.b - 0.5) * 0.10, 0.05, 1.0
);
// A rough crust shades itself. The shine has to come from the film of fat.
float shade = mix(0.75, 0.22, crustAmount) * cavity;
material.specularColor *= shade;
material.specularColorBlended *= shade;
material.specularF90 *= shade;
`;

/** Darkens the light that bounces around where the steak nearly touches the pan or the board. */
export const BODY_OCCLUSION = /* glsl */ `
#include <lights_fragment_maps>
{
  float above = worldFromView(geometryPosition).y - uGround;
  float up = inverseTransformDirection(normal, viewMatrix).y;
  float open = mix(smoothstep(-0.03, 0.24, above), 1.0, smoothstep(0.2, 0.8, up));
  open *= mix(0.55, 1.0, cavity);
  irradiance *= open;
  radiance *= open;
  // Brown fat colors its reflection a little, or the crust would look like slate.
  clearcoatRadiance *= mix(open, 1.0, 0.3) * mix(vec3(1.0), vec3(0.88, 0.66, 0.46), crustAmount);
  // Light soaks into flesh and fat and comes out a little further, warmer than it went in.
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.45, 0.28) *
    (0.10 * fatAmount + 0.05) * irradiance * (1.0 - crustAmount);
}
`;

/** GLSL uniforms and helpers that map a point in the steak to the textures of the heat model. */
export const STEAK_COMMON = /* glsl */ `
uniform sampler2D uShape, uBottomFace, uTopFace;
uniform highp sampler3D uVolume;
uniform float uThickness, uGrading;
uniform vec2 uSize;
uniform vec4 uCut;

vec2 steakUv(vec3 p) {
  return vec2(p.x / uSize.x + 0.5, -p.z / uSize.y + 0.5);
}

float edgeRadius() {
  return min(0.09, uThickness * 0.40);
}

float edgeDrop(float d) {
  float r = edgeRadius(), q = clamp(d, 0.0, r);
  return r - sqrt(max(0.0, r * r - (r - q) * (r - q)));
}

float topHeight(vec4 b) {
  return uThickness * 0.5 - edgeDrop(b.z) + b.x;
}

float bottomHeight(vec4 b) {
  return -uThickness * 0.5 + edgeDrop(b.z) - b.y;
}

float layerCoordinate(float z) {
  float s = clamp(2.0 * z - 1.0, -0.9999, 0.9999) * tanh(uGrading);
  return 0.5 * (1.0 + atanh(s) / uGrading);
}

vec4 sampleVolume(vec2 uv, float z) {
  return texture(uVolume, vec3(uv, layerCoordinate(z)));
}
`;

/** GLSL colors and detail of meat, crust, and fat. Expects the noise functions. */
export const STEAK_COLORS = /* glsl */ `
uniform sampler2D uMuscle, uMarbling, uCrust;

// Myoglobin color from the peak temperature. Denaturation starts at 55 °C and ends at 75-80 °C.
vec3 meatColor(float T) {
  vec3 c = srgb(94.0, 28.0, 32.0);
  c = mix(c, srgb(122.0, 45.0, 47.0), smoothstep(14.0, 40.0, T));
  c = mix(c, srgb(152.0, 71.0, 67.0), smoothstep(40.0, 54.0, T));
  c = mix(c, srgb(161.0, 92.0, 81.0), smoothstep(52.0, 61.0, T));
  c = mix(c, srgb(144.0, 97.0, 77.0), smoothstep(59.0, 69.0, T));
  c = mix(c, srgb(118.0, 82.0, 61.0), smoothstep(67.0, 82.0, T));
  return mix(c, srgb(88.0, 58.0, 38.0), smoothstep(80.0, 99.0, T));
}

// b is the accumulated browning: gold, then mahogany, then nearly black.
vec3 crustColor(vec3 c, float b) {
  float e = 1.0 - exp(-b / 3.0);
  c = mix(c, srgb(106.0, 68.0, 42.0), smoothstep(0.03, 0.18, e));
  c = mix(c, srgb(78.0, 44.0, 27.0), smoothstep(0.14, 0.34, e));
  c = mix(c, srgb(52.0, 29.0, 19.0), smoothstep(0.32, 0.56, e));
  c = mix(c, srgb(36.0, 18.0, 11.0), smoothstep(0.54, 0.80, e));
  return mix(c, srgb(21.0, 13.0, 10.0), smoothstep(0.84, 0.99, e));
}

// Raw fat is white and dull. It turns glassy and golden as it renders, then browns.
vec3 fatColor(float T, float b) {
  vec3 c = mix(srgb(196.0, 176.0, 156.0), srgb(186.0, 148.0, 98.0), smoothstep(38.0, 85.0, T));
  c = mix(c, srgb(166.0, 112.0, 52.0), smoothstep(82.0, 115.0, T));
  float e = 1.0 - exp(-b / 4.0);
  c = mix(c, srgb(140.0, 78.0, 28.0), smoothstep(0.05, 0.32, e));
  c = mix(c, srgb(88.0, 42.0, 16.0), smoothstep(0.32, 0.66, e));
  return mix(c, srgb(38.0, 19.0, 11.0), smoothstep(0.66, 1.0, e));
}

// Horizontal bulges of the side in scene units. The body and the section edge share them.
float sideBulge(vec3 p) {
  vec2 u = normalize(p.xz + 1e-5);
  return (n3(vec3(u * 7.0, p.y * 7.0)) - 0.5) * 0.050 +
    (n3(vec3(u * 19.0, p.y * 13.0 + 4.0)) - 0.5) * 0.022 - 0.55 * p.y * p.y;
}

// Share of fat in the veins between the muscles and in the finer threads around them.
float marbling(vec3 fatMap) {
  float veins = smoothstep(0.10, 0.75, fatMap.r);
  return max(veins, 0.6 * smoothstep(0.15, 0.80, fatMap.g));
}

/** Reads a repeating texture along the three axes. */
vec3 wrapped(sampler2D map, vec3 p, vec3 weight, float scale) {
  return texture2D(map, p.xz * scale).rgb * weight.y +
    texture2D(map, p.xy * scale + 0.37).rgb * weight.z +
    texture2D(map, p.zy * scale + 0.71).rgb * weight.x;
}

/** Like wrapped(), for the slope in the red and green channels. */
vec3 wrappedSlope(sampler2D map, vec3 p, vec3 weight, float scale) {
  vec2 y = texture2D(map, p.xz * scale).rg - 0.5, z = texture2D(map, p.xy * scale + 0.37).rg - 0.5,
       x = texture2D(map, p.zy * scale + 0.71).rg - 0.5;
  return 2.0 * (vec3(y.x, 0.0, -y.y) * weight.y + vec3(z.x, -z.y, 0.0) * weight.z +
                vec3(0.0, -x.y, x.x) * weight.x);
}
`;

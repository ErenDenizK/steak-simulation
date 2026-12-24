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

/** GLSL colors of meat, crust, and fat. Expects the noise functions. */
export const STEAK_COLORS = /* glsl */ `
// Myoglobin color from the peak temperature. Denaturation starts at 55 °C and ends at 75-80 °C.
vec3 meatColor(float T) {
  vec3 c = srgb(134.0, 34.0, 42.0);
  c = mix(c, srgb(172.0, 48.0, 54.0), smoothstep(18.0, 44.0, T));
  c = mix(c, srgb(204.0, 84.0, 82.0), smoothstep(42.0, 55.0, T));
  c = mix(c, srgb(212.0, 122.0, 108.0), smoothstep(52.0, 62.0, T));
  c = mix(c, srgb(196.0, 140.0, 114.0), smoothstep(58.0, 70.0, T));
  c = mix(c, srgb(170.0, 124.0, 94.0), smoothstep(66.0, 82.0, T));
  c = mix(c, srgb(140.0, 94.0, 62.0), smoothstep(78.0, 99.0, T));
  return c;
}

vec3 crustColor(vec3 c, float b) {
  // b is the accumulated browning: amber, then mahogany, then nearly black.
  float e = 1.0 - exp(-b / 4.2);
  c = mix(c, srgb(190.0, 118.0, 54.0), smoothstep(0.02, 0.22, e));
  c = mix(c, srgb(152.0, 76.0, 26.0), smoothstep(0.18, 0.42, e));
  c = mix(c, srgb(100.0, 42.0, 14.0), smoothstep(0.40, 0.66, e));
  c = mix(c, srgb(58.0, 24.0, 10.0), smoothstep(0.62, 0.86, e));
  c = mix(c, srgb(27.0, 13.0, 8.0), smoothstep(0.84, 1.0, e));
  return c;
}

float vein(vec3 q, float w) {
  float e = 0.05, v = n3(q);
  vec3 g = vec3(
             n3(q + vec3(e, 0.0, 0.0)) - v, n3(q + vec3(0.0, e, 0.0)) - v,
             n3(q + vec3(0.0, 0.0, e)) - v
           ) /
    e;
  float L = length(g);
  float d = abs(v - 0.5) / max(L, 0.35);
  w *= 1.25 * smoothstep(0.55, 1.7, L);
  return (1.0 - smoothstep(w * 0.35, w + 0.004, d)) * smoothstep(0.004, 0.035, w);
}

float marbling(vec3 p) {
  // Fat veins: thin, broken lines with tapering ends.
  vec3 k = vec3(n3(p * 6.0) - 0.5, 0.0, n3(p * 6.0 + 9.0) - 0.5);
  float a = vein(
          p * vec3(3.4, 1.5, 6.2) + k * 1.5,
          0.105 * smoothstep(0.50, 0.80, n3(p * 3.3 + 2.0))
        ),
        b = vein(
          p * vec3(8.0, 3.2, 13.0) + k * 2.2 + 5.0,
          0.15 * smoothstep(0.52, 0.80, n3(p * 5.2 + 8.0))
        );
  float c = vein(
    p * vec3(19.0, 7.0, 27.0) + k * 3.0, 0.17 * smoothstep(0.55, 0.82, n3(p * 8.0 + 3.0))
  );
  return clamp(max(a, max(b * 0.85, c * 0.35)), 0.0, 1.0);
}

vec3 fatColor(float T, float b) {
  vec3 c =
    mix(srgb(240.0, 218.0, 196.0), srgb(232.0, 192.0, 140.0), smoothstep(35.0, 80.0, T));
  c = mix(c, srgb(214.0, 152.0, 84.0), smoothstep(78.0, 112.0, T));
  float e = 1.0 - exp(-b / 5.0);
  c = mix(c, srgb(196.0, 116.0, 40.0), smoothstep(0.03, 0.30, e));
  c = mix(c, srgb(132.0, 64.0, 20.0), smoothstep(0.30, 0.66, e));
  return mix(c, srgb(60.0, 27.0, 11.0), smoothstep(0.66, 1.0, e));
}

// Horizontal bulges of the side in scene units. The body and the section edge share them.
float sideBulge(vec3 p) {
  vec2 u = normalize(p.xz + 1e-5);
  return (n3(vec3(u * 7.0, p.y * 7.0)) - 0.5) * 0.050 +
    (n3(vec3(u * 19.0, p.y * 13.0 + 4.0)) - 0.5) * 0.022 - 0.55 * p.y * p.y;
}
`;

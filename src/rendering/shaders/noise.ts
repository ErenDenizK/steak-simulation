/** GLSL noise functions that every shader shares. The digit is the dimension of the input. */
export const NOISE = /* glsl */ `
float h31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float h21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec2 h22(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(h31(i), h31(i + vec3(1, 0, 0)), f.x),
      mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y
    ),
    mix(
      mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x),
      mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y
    ),
    f.z
  );
}

float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(h21(i), h21(i + vec2(1, 0)), f.x),
    mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y
  );
}

float f3(vec3 p) {
  return n3(p) * 0.55 + n3(p * 2.1 + 7.0) * 0.29 + n3(p * 4.3 + 3.0) * 0.16;
}

float f2(vec2 p) {
  return n2(p) * 0.55 + n2(p * 2.1 + 7.0) * 0.29 + n2(p * 4.3 + 3.0) * 0.16;
}

vec2 cellular(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float a = 9.0, b = 9.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y);
      float d = length(g + h22(i + g) - f);
      if (d < a) {
        b = a;
        a = d;
      } else if (d < b) {
        b = d;
      }
    }
  }
  return vec2(a, b - a);
}

vec3 srgb(float r, float g, float b) {
  return pow(vec3(r, g, b) / 255.0, vec3(2.2));
}
`;

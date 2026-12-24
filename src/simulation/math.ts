/** Limits `value` to the range from `min` to `max`. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Interpolates linearly from `from` to `to`. */
export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

/** Eases `t` from 0 to 1 with zero slope at both ends. Expects `t` between 0 and 1. */
export function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Rises smoothly from 0 at `edge0` to 1 at `edge1`, like the GLSL function. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  return ease(clamp((x - edge0) / (edge1 - edge0), 0, 1));
}

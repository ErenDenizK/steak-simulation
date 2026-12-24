// Shape of the steak: strip-steak outline, fat cap, and surface relief.
// The heat model and the renderer share these functions. Lengths are in meters.
import { smoothstep } from './math.ts';
import { fractalNoise, valueNoise } from './noise.ts';

/** Half of the size of the steak, without the margin of the heat grid. */
export const HALF_LENGTH_METERS = 0.088;
export const HALF_WIDTH_METERS = 0.05;

/** Bottom (0) or top (1) face of the steak as it first lies on the board. */
export type Face = 0 | 1;

// Hand-drawn strip steak in millimeters: wide at one end, tapering to the other,
// with the fat along the straight edge.
const OUTLINE_POINTS_MM: readonly (readonly [number, number])[] = [
  [85, -15],
  [74, -29],
  [50, -39],
  [18, -44],
  [-16, -44],
  [-48, -39],
  [-73, -27],
  [-86, -6],
  [-84, 17],
  [-69, 36],
  [-44, 47],
  [-14, 47],
  [12, 38],
  [34, 27],
  [57, 21],
  [77, 11],
  [87, -2],
];
const OUTLINE_SAMPLES = 720;
const OUTLINE_RADII = sampleOutline();

/** Interpolates the points with a periodic cubic Hermite curve in polar coordinates. */
function sampleOutline(): Float64Array {
  const points = OUTLINE_POINTS_MM.map(([x, y]): [number, number] => [
    Math.atan2(y, x),
    Math.hypot(x, y) / 1000,
  ]).sort((a, b) => a[0] - b[0]);
  const count = points.length;
  const pointAt = (i: number): [number, number] => {
    const turns = Math.floor(i / count);
    const [angle, radius] = points[i - turns * count];
    return [angle + turns * 2 * Math.PI, radius];
  };

  const radii = new Float64Array(OUTLINE_SAMPLES);
  for (let j = 0; j < OUTLINE_SAMPLES; j++) {
    const angle = -Math.PI + (j / OUTLINE_SAMPLES) * 2 * Math.PI;
    let i = -1;
    while (pointAt(i + 1)[0] <= angle) i++;
    const [t0, r0] = pointAt(i - 1);
    const [t1, r1] = pointAt(i);
    const [t2, r2] = pointAt(i + 1);
    const [t3, r3] = pointAt(i + 2);
    const width = t2 - t1;
    const u = (angle - t1) / width;
    const u2 = u * u;
    const u3 = u2 * u;
    const slope1 = ((r2 - r0) / (t2 - t0)) * width;
    const slope2 = ((r3 - r1) / (t3 - t1)) * width;
    radii[j] =
      (2 * u3 - 3 * u2 + 1) * r1 +
      (u3 - 2 * u2 + u) * slope1 +
      (3 * u2 - 2 * u3) * r2 +
      (u3 - u2) * slope2;
  }
  return radii;
}

/** Distance from the center to the outline in the direction `angle` (radians). */
export function outlineRadius(angle: number): number {
  const turn = (((angle / (2 * Math.PI) + 0.5) % 1) + 1) % 1;
  const position = turn * OUTLINE_SAMPLES;
  const i = Math.floor(position) % OUTLINE_SAMPLES;
  const t = position - Math.floor(position);
  return (
    OUTLINE_RADII[i] * (1 - t) +
    OUTLINE_RADII[(i + 1) % OUTLINE_SAMPLES] * t +
    0.0011 * Math.sin(7 * angle + 1) +
    0.0007 * Math.sin(13 * angle + 2)
  );
}

/** Radial distance to the outline: positive inside the steak, negative outside. */
export function edgeDistance(x: number, y: number): number {
  return outlineRadius(Math.atan2(y, x)) - Math.hypot(x, y);
}

/** Share of fat at a point, from 0 (lean) to 1 (the fat cap along the straight edge). */
export function fatFraction(x: number, y: number): number {
  const angle = Math.atan2(y, x);
  const distanceToEdge = y - outlineRadius(angle) * Math.sin(angle);
  const alongCap = smoothstep(-2.95, -2.45, angle) * (1 - smoothstep(-0.75, -0.22, angle));
  const capThickness = (0.0092 - 0.028 * x + 0.0034 * fractalNoise(x * 42, 2.2, 5, 3)) * alongCap;
  const cap =
    1 -
    smoothstep(
      capThickness - 0.0014,
      capThickness + 0.0012,
      Math.abs(distanceToEdge) + 0.0022 * fractalNoise(x * 120, y * 120, 9, 3),
    );
  return y < 0 ? cap * smoothstep(0.0015, 0.006, capThickness) : 0;
}

/** Height of the surface relief that decides how well each spot touches the pan. */
export function contactRelief(x: number, y: number, face: Face): number {
  const seed = face ? 101 : 211;
  const fat = fatFraction(x, y);
  const fibers = fractalNoise(x * 95 + y * 40, y * 210 - x * 60, seed + 3, 3) * 0.55;
  const coarse = fractalNoise(x * 34, y * 34, seed, 3) * 1.25;
  const seam = -0.9 * Math.exp(-Math.pow((fat - 0.5) / 0.28, 2));
  return (coarse + fibers * (1 - 0.7 * fat) + seam + 0.35 * fat) * 0.85e-3;
}

/**
 * Height of the coarse relief that only the renderer uses: muscle bundles, the clefts between
 * them, and a slow variation in thickness.
 */
export function visualRelief(x: number, y: number, face: Face): number {
  const seed = face ? 401 : 523;
  const u = x + 0.006 * fractalNoise(x * 60, y * 60, seed + 1, 2);
  const v = y + 0.006 * fractalNoise(x * 60, y * 60, seed + 2, 2);
  const cleft = Math.pow(1 - Math.min(1, Math.abs(valueNoise(u * 62, v * 88, seed + 5)) * 2.6), 2);
  const fineCleft = Math.pow(
    1 - Math.min(1, Math.abs(valueNoise(u * 150, v * 190, seed + 9)) * 2.4),
    2,
  );
  return (
    (1.0 * valueNoise(x * 21, y * 24, seed) - 0.42 * cleft - 0.16 * fineCleft) *
    1e-3 *
    (1 - 0.6 * fatFraction(x, y))
  );
}

/**
 * Multiplier on the pan contact coefficient. Raised spots touch well; hollows and the rounded
 * edge do not.
 */
export function contactFactor(x: number, y: number, face: Face): number {
  const distance = edgeDistance(x, y);
  if (distance <= 0) return 0;
  const reliefMm = contactRelief(x, y, face) * 1000;
  const touch = 0.52 + 0.8 * smoothstep(-1.25, 0.75, reliefMm);
  return touch * (0.06 + 0.94 * smoothstep(0.0015, 0.0075, distance));
}

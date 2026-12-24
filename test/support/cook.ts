import { Kitchen, type KitchenOptions } from '../../src/simulation/kitchen.ts';

const STEP_SECONDS = 0.25;

/** What a steak was like after cooking and resting. */
export interface CookingResult {
  /** Center temperature when the steak leaves the pan, °C. */
  centerAtExit: number;
  /** Highest center temperature while resting, °C, and when it occurs, s. */
  centerPeak: number;
  secondsToPeak: number;
  grayBandMm: number;
}

/** Prints a measured value under the test that produced it. */
export function report(...values: unknown[]): void {
  console.log('   ', ...values);
}

/**
 * Cooks a steak and rests it.
 *
 * @param sideSeconds - Time on each side. The steak is flipped between two sides, and leaves the
 *   pan after the last one. The entries must differ: the last one is recognized by its value.
 */
export function cook(
  options: KitchenOptions,
  sideSeconds: readonly number[],
  restSeconds = 600,
): CookingResult {
  const kitchen = new Kitchen({ heatLevel: 0.45, ...options });
  kitchen.putInPan();
  for (const seconds of sideSeconds) {
    for (let t = 0; t < seconds - 1e-9; t += STEP_SECONDS) kitchen.step(STEP_SECONDS);
    if (seconds !== sideSeconds.at(-1)) kitchen.flip();
  }

  const centerAtExit = kitchen.steak.centerCelsius();
  kitchen.moveToRest();
  let centerPeak = centerAtExit;
  let secondsToPeak = 0;
  for (let t = 0; t < restSeconds; t += STEP_SECONDS) {
    kitchen.step(STEP_SECONDS);
    const center = kitchen.steak.centerCelsius();
    if (center > centerPeak) {
      centerPeak = center;
      secondsToPeak = t;
    }
  }
  const grayBandMm = kitchen.steak.grayBandMeters() * 1000;
  return { centerAtExit, centerPeak, secondsToPeak, grayBandMm };
}

/** Splits a cooking time into equal sides. A tiny offset keeps the entries distinct. */
export function equalSides(count: number, totalSeconds: number): number[] {
  return Array.from({ length: count }, (_, i) => totalSeconds / count + i * 1e-7);
}

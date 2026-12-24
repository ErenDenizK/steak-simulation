import { donenessName } from '../simulation/doneness.ts';
import { GRAY_BAND_CELSIUS, type Steak } from '../simulation/steak.ts';
import type { Result } from './state.ts';

/** Describes the cross-section at `cutMeters` from the center of the steak. */
export function describeCut(steak: Steak, cutMeters: number): Result {
  const peaks = steak.profile(steak.peakTemperature, 0.009, cutMeters);
  let coolest = Infinity;
  let grayBandMeters = 0;
  for (let layer = 0; layer < steak.layers; layer++) {
    coolest = Math.min(coolest, peaks[layer]);
    // Above 100 °C the meat is crust, not gray band.
    if (peaks[layer] > GRAY_BAND_CELSIUS && peaks[layer] < 100) {
      grayBandMeters += steak.layerThicknessMeters[layer];
    }
  }
  const grayBandMm = Math.round(grayBandMeters * 1000);
  const lossPercent = Math.round(100 * (1 - steak.massKg() / steak.initialMassKg));
  return {
    doneness: donenessName(coolest),
    summary:
      `The coolest point reached ${Math.round(coolest)}°. ` +
      `The gray band totals ${grayBandMm}\u00a0mm over both sides. ` +
      `The steak lost ${lossPercent}% of its weight.`,
  };
}

import assert from 'node:assert/strict';
import test from 'node:test';
import { cook, equalSides, report, type CookingResult } from './support/cook.ts';

const STEAK = { thicknessMeters: 0.03, initialCelsius: 5 };

function describe({ centerAtExit, centerPeak, grayBandMm }: CookingResult): string {
  return (
    `center ${centerAtExit.toFixed(1)} °C at exit, ${centerPeak.toFixed(1)} °C at peak, ` +
    `gray band ${grayBandMm.toFixed(1)} mm`
  );
}

test('reaches the same center sooner, with a thinner gray band, when flipped often', () => {
  const oneFlip = cook(STEAK, [300, 300.001], 480);
  const manyFlips = cook(STEAK, equalSides(20, 600), 480);
  report(`one flip, 10 min: ${describe(oneFlip)}`);
  report(`flipped every 30 s, 10 min: ${describe(manyFlips)}`);

  let matched = manyFlips;
  for (const sides of [14, 15, 16, 17, 18]) {
    matched = cook(STEAK, equalSides(sides, sides * 30), 480);
    if (matched.centerPeak >= oneFlip.centerPeak - 0.7) {
      report(`flipped every 30 s, ${sides / 2} min: ${describe(matched)}`);
      break;
    }
  }
  assert.ok(manyFlips.centerAtExit > oneFlip.centerAtExit);
  assert.ok(matched.grayBandMm < oneFlip.grayBandMm);
  assert.ok(Math.abs(matched.centerPeak - oneFlip.centerPeak) < 4);
});

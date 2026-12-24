import assert from 'node:assert/strict';
import test from 'node:test';
import { cook, report, type CookingResult } from './support/cook.ts';

function describe({ centerAtExit, centerPeak, secondsToPeak }: CookingResult): string {
  return (
    `${centerAtExit.toFixed(1)} → ${centerPeak.toFixed(1)} °C ` +
    `after ${(secondsToPeak / 60).toFixed(1)} min`
  );
}

test('keeps warming at the center while resting', () => {
  const medium = cook({ thicknessMeters: 0.03, initialCelsius: 5 }, [330, 330.001]);
  const thick = cook(
    { thicknessMeters: 0.045, initialCelsius: 5, heatLevel: 0.4 },
    [480, 480.001],
    900,
  );
  report(`3 cm: ${describe(medium)}`);
  report(`4.5 cm: ${describe(thick)}`);
  assert.ok(medium.centerPeak - medium.centerAtExit > 3);
  assert.ok(thick.centerPeak > thick.centerAtExit);
});

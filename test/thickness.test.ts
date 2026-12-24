import assert from 'node:assert/strict';
import test from 'node:test';
import { cook, report } from './support/cook.ts';

test('cooks a thin steak further than a thick one in the same time', () => {
  const thin = cook({ thicknessMeters: 0.02, initialCelsius: 5 }, [150, 150.001]);
  const thick = cook({ thicknessMeters: 0.045, initialCelsius: 5 }, [150, 150.001]);
  report(
    `2.5 min per side: 2 cm peaks at ${thin.centerPeak.toFixed(1)} °C, ` +
      `4.5 cm at ${thick.centerPeak.toFixed(1)} °C`,
  );
  assert.ok(thin.centerPeak > thick.centerPeak + 20);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { cook, report } from './support/cook.ts';

test('carries the starting temperature through to the center', () => {
  const fridge = cook({ thicknessMeters: 0.03, initialCelsius: 4 }, [300, 300.001]);
  const room = cook({ thicknessMeters: 0.03, initialCelsius: 20 }, [300, 300.001]);
  report(
    `5 min per side: from 4 °C peaks at ${fridge.centerPeak.toFixed(1)} °C, ` +
      `from 20 °C at ${room.centerPeak.toFixed(1)} °C`,
  );
  const difference = room.centerPeak - fridge.centerPeak;
  assert.ok(difference > 4 && difference < 16);
});

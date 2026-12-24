import assert from 'node:assert/strict';
import test from 'node:test';
import { Kitchen } from '../src/simulation/kitchen.ts';
import { report } from './support/cook.ts';

test('loses more water as the center warms, as in a measured 19 mm steak (Moya et al. 2021)', () => {
  // Published: 4±2 / 8±1 / 11±2 percent with the center at 30/44/57 °C. The abstract does not
  // state the pan settings.
  const kitchen = new Kitchen({ thicknessMeters: 0.019, initialCelsius: 8, heatLevel: 0.45 });
  kitchen.putInPan();
  const centers = [30, 44, 57];
  const losses: number[] = [];
  for (let t = 0; t < 900 && losses.length < 3; t += 0.25) {
    kitchen.step(0.25);
    if (Math.abs(t - 120) < 0.1) kitchen.flip();
    const { steak } = kitchen;
    if (steak.centerCelsius() >= centers[losses.length]) {
      losses.push(100 * (1 - steak.massKg() / steak.initialMassKg));
    }
  }
  report(
    'water loss in the model, percent:',
    losses.map((loss) => loss.toFixed(1)).join(' / '),
    '(measured 4±2 / 8±1 / 11±2)',
  );
  assert.equal(losses.length, 3);
  assert.ok(losses[0] < losses[1] && losses[1] < losses[2]);
});

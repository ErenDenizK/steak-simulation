import assert from 'node:assert/strict';
import test from 'node:test';
import { Kitchen } from '../src/simulation/kitchen.ts';
import { Pan } from '../src/simulation/pan.ts';
import { Steak } from '../src/simulation/steak.ts';
import { report } from './support/cook.ts';

test('matches the closed-form solution for a slab with both faces heated suddenly', () => {
  // The face temperature is fixed (the coefficient is huge). The reference is a Fourier series.
  const thickness = 0.03;
  const conductivity = 0.45;
  const volumetricHeatCapacity = 3.6e6;
  const diffusivity = conductivity / volumetricHeatCapacity;
  const faceCelsius = 90;
  const initialCelsius = 5;
  const series = (z: number, t: number): number => {
    let sum = 0;
    for (let n = 1; n < 400; n += 2) {
      sum +=
        (4 / (n * Math.PI)) *
        Math.sin((n * Math.PI * z) / thickness) *
        Math.exp(-(((n * Math.PI) / thickness) ** 2) * diffusivity * t);
    }
    return faceCelsius + (initialCelsius - faceCelsius) * sum;
  };
  const largestError = (layers: number): number => {
    const steak = new Steak({
      slab: true,
      thicknessMeters: thickness,
      initialCelsius,
      constantProperties: { conductivity, volumetricHeatCapacity },
      evaporation: false,
      layers,
      uniformLayers: true,
      panContactCoefficient: 1e9,
      airCoefficient: 1e9,
    });
    const dt = (0.2 * (thickness / layers) ** 2) / diffusivity;
    const steps = Math.round(300 / dt);
    for (let i = 0; i < steps; i++) {
      steak.step(300 / steps, { plateCelsius: faceCelsius, airCelsius: faceCelsius });
    }
    let error = 0;
    for (let layer = 0; layer < layers; layer++) {
      const expected = series(steak.layerCenterMeters[layer], 300);
      error = Math.max(error, Math.abs(steak.temperature[layer] - expected));
    }
    return error;
  };

  const errors = [10, 20, 40].map(largestError);
  report(
    'largest error in °C with 10/20/40 layers:',
    errors.map((error) => error.toFixed(4)).join(' / '),
    ' ratios',
    (errors[0] / errors[1]).toFixed(2),
    (errors[1] / errors[2]).toFixed(2),
  );
  assert.ok(errors[2] < 0.05);
  assert.ok(errors[0] / errors[1] > 3 && errors[1] / errors[2] > 3, 'second-order convergence');
});

test('matches the published burger by Thiffeault (1 cm, 200 °C, coefficients 900 and 60)', () => {
  // Returns the time until every point has reached 70 °C at least once.
  const cookingTime = (flipIntervals: readonly number[]): number => {
    const patty = new Steak({
      slab: true,
      thicknessMeters: 0.01,
      initialCelsius: 25,
      constantProperties: { conductivity: 0.416, volumetricHeatCapacity: 3.4533e6 },
      evaporation: false,
      layers: 60,
      uniformLayers: true,
      panContactCoefficient: 900,
      airCoefficient: 60,
    });
    const last = patty.layers - 1;
    // The last point to heat up is the face that points to the air.
    const airFaceCelsius = (): number =>
      patty.temperature[last] +
      ((25 - patty.temperature[last]) * 60) / (60 + (2 * 0.416) / patty.layerThicknessMeters[0]);
    const dt = 0.02;
    let t = 0;
    let flips = 0;
    let lastFlip = 0;
    while (t < 600) {
      patty.step(dt, { plateCelsius: 200, airCelsius: 25 });
      t += dt;
      if (
        patty.peakTemperature.every((celsius) => celsius >= 70) &&
        (flipIntervals.length > 0 || airFaceCelsius() >= 70)
      ) {
        return t;
      }
      if (flips < flipIntervals.length && t - lastFlip >= flipIntervals[flips]) {
        patty.flipped = !patty.flipped;
        lastFlip = t;
        flips++;
      }
    }
    return Infinity;
  };

  const noFlip = cookingTime([]);
  let oneFlip = Infinity;
  let bestFlipAt = 0;
  for (let flipAt = 20; flipAt < 60; flipAt += 1) {
    const t = cookingTime([flipAt]);
    if (t < oneFlip) {
      oneFlip = t;
      bestFlipAt = flipAt;
    }
  }
  let manyFlips = Infinity;
  for (let interval = 2.4; interval < 3.6; interval += 0.1) {
    manyFlips = Math.min(manyFlips, cookingTime(Array<number>(19).fill(interval)));
  }
  report(
    `no flip ${noFlip.toFixed(1)} s (published 283), one flip ${oneFlip.toFixed(1)} s at second ` +
      `${bestFlipAt} (published 80.5), 19 flips ${manyFlips.toFixed(1)} s (published limit 63)`,
  );
  assert.ok(Math.abs(noFlip - 283) < 4);
  assert.ok(Math.abs(oneFlip - 80.5) < 1.5);
  assert.ok(manyFlips > 62 && manyFlips < 68);
});

test('conserves energy and mass in the steak and the pan, with evaporation on', () => {
  const pan = new Pan(215);
  const steak = new Steak({ thicknessMeters: 0.03, initialCelsius: 5 });
  steak.placeOn(pan);
  const steakEnergyBefore = steak.energyJoules();
  const panEnergyBefore = pan.energyJoules();
  const massBefore = steak.massKg();
  for (let i = 0; i < 1200; i++) {
    if (i === 600) {
      steak.flipped = true;
      steak.placeOn(pan);
    }
    steak.step(0.25, { pan });
    pan.step(0.25, 850);
  }

  const { totals } = steak;
  const received = totals.panJoules + totals.bastingJoules;
  const stored = steak.energyJoules() - steakEnergyBefore;
  const steakResidual =
    Math.abs(stored - (received + totals.airJoules + totals.waterJoules)) / received;
  const panResidual =
    Math.abs(
      pan.energyJoules() - panEnergyBefore - (pan.burnerJoules - pan.lostJoules - totals.panJoules),
    ) / pan.burnerJoules;
  const massResidual =
    Math.abs(massBefore - steak.massKg() - totals.evaporatedKg - totals.seepedKg) / massBefore;
  report(
    `from the pan ${(received / 1000).toFixed(1)} kJ: stored ${(stored / 1000).toFixed(1)}, ` +
      `left with water ${(-totals.waterJoules / 1000).toFixed(1)}, ` +
      `lost to air ${(-totals.airJoules / 1000).toFixed(1)} kJ`,
  );
  report(
    `relative residual: steak ${steakResidual.toExponential(1)}, ` +
      `pan ${panResidual.toExponential(1)}, mass ${massResidual.toExponential(1)}`,
  );
  assert.ok(steakResidual < 1e-9 && panResidual < 1e-9 && massResidual < 1e-9);
});

test('converges when the grid is refined through the thickness', () => {
  const run = (layers: number, firstLayerMeters: number) => {
    const steak = new Steak({
      slab: true,
      thicknessMeters: 0.03,
      initialCelsius: 5,
      layers,
      firstLayerMeters,
    });
    const steps = Math.round(240 / Math.min(0.1, steak.maxStepSeconds * 0.8));
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < steps; i++) steak.step(240 / steps, { plateCelsius: 215 });
      steak.flipped = !steak.flipped;
    }
    const area = steak.cellLengthMeters * steak.cellWidthMeters;
    return { center: steak.centerCelsius(), steam: steak.totals.evaporatedKg / area };
  };

  const layerCounts = [18, 26, 52, 104];
  const [coarse, game, fine, finest] = [
    run(18, 6e-4),
    run(26, 4e-4),
    run(52, 2e-4),
    run(104, 1e-4),
  ];
  [coarse, game, fine, finest].forEach(({ center, steam }, i) => {
    report(
      `${layerCounts[i]} layers: center ${center.toFixed(2)} °C, steam ${steam.toFixed(3)} kg/m²`,
    );
  });
  assert.ok(
    Math.abs(game.center - finest.center) < 1.0,
    'the grid in the game is within 1 °C of the fine grid',
  );
  assert.ok(Math.abs(fine.center - finest.center) <= Math.abs(coarse.center - finest.center));
  assert.ok(Math.abs(game.steam / finest.steam - 1) < 0.08);
});

test('keeps the surface at or below 100 °C until its water is gone', () => {
  const steak = new Steak({ slab: true, thicknessMeters: 0.03, initialCelsius: 5 });
  let violations = 0;
  let secondsToDry: number | null = null;
  let hottestWet = 0;
  for (let i = 0; i < 3000; i++) {
    steak.step(0.1, { plateCelsius: 230 });
    for (let layer = 0; layer < steak.layers; layer++) {
      if (steak.water[layer] <= steak.initialWater[0] * 0.0401) continue;
      hottestWet = Math.max(hottestWet, steak.temperature[layer]);
      if (steak.temperature[layer] > 100.0001) violations++;
    }
    if (secondsToDry === null && steak.water[0] < steak.initialWater[0] * 0.05) {
      secondsToDry = i * 0.1;
    }
  }
  report(
    `hottest wet cell ${hottestWet.toFixed(2)} °C, first 0.4 mm dry after ` +
      `${secondsToDry?.toFixed(1)} s, then the surface reaches ${steak.temperature[0].toFixed(0)} °C`,
  );
  assert.equal(violations, 0);
  assert.ok(steak.temperature[0] > 140);
});

test('cools the pan when a cold steak touches it', () => {
  const kitchen = new Kitchen({ thicknessMeters: 0.03, initialCelsius: 5, heatLevel: 0.45 });
  const before = kitchen.pan.meanCelsius(0.05);
  kitchen.putInPan();
  let lowest = before;
  let lowestAt = 0;
  for (let i = 0; i < 480; i++) {
    kitchen.step(0.25);
    const celsius = kitchen.pan.meanCelsius(0.05);
    if (celsius < lowest) {
      lowest = celsius;
      lowestAt = i / 4;
    }
  }
  report(
    `under the steak: ${before.toFixed(0)} → ${lowest.toFixed(0)} °C ` +
      `after ${lowestAt.toFixed(0)} s`,
  );
  assert.ok(before - lowest > 20);
});

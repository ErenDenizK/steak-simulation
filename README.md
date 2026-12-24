# Steak Simulation

A realistic steak-cooking simulation for the browser. The temperature inside the meat comes from a three-dimensional heat model. The gray, pink, and red in the cross-section are colored from the highest temperature each point has reached.

![Steak browning in butter](docs/screenshots/02-butter.jpg)

> **Status:** early prototype. The heat model is tested. The game described in the [brief](docs/brief.md) is not built yet.

[Open the current version in your browser](https://erendenizk.github.io/steak-simulation/).

## Run it

You need Node.js 22.18 or later.

```bash
npm install
npm run dev
```

Open the address that the command prints.

| Command | What it does |
|---|---|
| `npm test` | Runs the numerical tests, in one to two minutes |
| `npm run typecheck` | Checks the types |
| `npm run lint` | Runs ESLint |
| `npm run format` | Formats the code with Prettier |
| `npm run build` | Writes the production build to `dist/` |
| `npm run check` | Runs every check that CI runs |

For the structure of the code, see [Architecture](docs/architecture.md).

## How to play

Choose the thickness and starting temperature, then put the steak in the pan. Fling it upward to flip it. Set the heat with the control on the right. **Look inside** opens the pan and the steak through the middle: meat color on the left, current temperature on the right. After resting, swipe across the steak to cut it. Drag empty space to move the camera. Time starts at 8x; you can choose 1x, 8x, or 20x.

## Model

- The grid has 58 × 34 × 26 cells and an explicit time step. It gets finer toward the surfaces; the first cell is 0.4 mm thick.
- Conductivity differs along and across the muscle fibers. Conductivity and heat capacity fall as a cell dries.
- A cell that holds water cannot exceed 100 °C, because extra energy evaporates the water. When the water is gone, the temperature rises and a crust forms.
- The pan is a separate heat grid (cast iron, 4.5 mm). It cools under a cold steak.
- Browning accumulates at about 1 mm resolution from surface temperature and time, through an Arrhenius relation. Raised spots touch the pan better and brown more.
- Butter foams until its water is gone, then browns and burns. Basting heats the upper face.
- The number of sizzle pulses per second follows the computed evaporation rate.

## Sourced values

| Value | Used | Source |
|---|---|---|
| Conductivity along / across fibers | 0.500 / 0.404 W/mK | AlShehadeh et al., [A Mathematical Model for Meat Cooking](https://arxiv.org/pdf/1908.10787), parameter table |
| Specific heat, solid protein / water | 2008 / 4178 J/kgK | Same |
| Heat of vaporization | 2.257 MJ/kg | Same |
| Contact coefficient, meat to pan | 900 W/m²K | Thiffeault, [The mathematics of burger flipping](https://arxiv.org/pdf/2206.13900), citing Zorrilla and Singh |
| Browning activation energy | 65.9 kJ/mol | Measured for dough, [Massey University thesis](https://mro.massey.ac.nz/bitstreams/afbfbc60-15a3-44ad-aa59-2bb5e02fdf03/download). Adapted to meat; read from a search summary only |
| Myoglobin denaturation | Starts at 55 °C, ends at 75-80 °C | [Meat and Muscle Biology 9470](https://iastatedigitalpress.com/mmb/article/id/9470) and an [MPI review](https://www.mpi.govt.nz/dmsdocument/26006/direct); search summary only |
| Doneness limits | 46 / 55 / 60 / 65 / 71 °C | [Doneness](https://en.wikipedia.org/wiki/Doneness) table, gaps joined |
| Wet surface stays at 100 °C; role of drying | As a principle | [Modernist Cuisine](https://modernistcuisine.com/mc/the-maillard-reaction/) |

## Tuned values

These values are choices, not measurements:

- Dry crust conductivity 0.24 W/mK and fat conductivity 0.20 W/mK; initial water 750 kg/m³ and solids 300 kg/m³.
- Browning rate (a 150-second scale at 150 °C), burning rate, and every color stop. Colors are set by eye.
- The water-holding curve and the 800 s seepage time. The seepage time was chosen to approach the water-loss measurement below, so that comparison is not independent validation.
- Air convection 11 W/m²K, peak burner power 1900 W, pan thickness, and the butter and spoon coefficients.

## Test results

- Against the closed-form slab solution, the largest error with 10/20/40 cells is 0.256 / 0.065 / 0.016 °C, about four times smaller per halving.
- Against the published burger calculation: no flip 282.7 s (published 283), best single flip 80.5 s (80.5), and 19 evenly spaced flips 66.3 s (published limit for many flips 63).
- The relative residual of the energy and mass balance is below 1e-12.
- Between the game's 26 layers and 104 layers, the center differs by 0.14 °C and the steam by 3 percent.
- For a 3 cm steak cooked 10 minutes, the center peaks at 48.2 °C with one flip and 60.5 °C when flipped every 30 seconds. Frequent flipping reaches the single-flip center in 7 minutes, with a 10.3 mm gray band instead of 11.6 mm, crust included.
- At 5 minutes per side, a steak that starts at 4 °C peaks at 47.7 °C, and one that starts at 20 °C peaks at 55.6 °C. At 2.5 minutes per side, a 2 cm steak peaks at 50.4 °C and a 4.5 cm steak at 20.3 °C.
- While resting, a 3 cm steak rises from 40.7 °C to 50.7 °C in 6 minutes.
- For 19 mm meat with the center at 30/44/57 °C, water loss is 6.7 / 9.3 / 13.1 percent. Measured: 4±2 / 8±1 / 11±2 ([Moya et al. 2021](https://agris.fao.org/search/en/records/65df757f7c7033e84bedbb09)). All three values are just above the measured range.

## Known limits

- The side faces of the grid are vertical. The rounded edge you see affects the model only as reduced contact.
- The meat does not shrink or curl in the model. The slight shrinkage you see is derived from water loss.
- Steam that moves inward does not recondense, and the crust does not soften while resting, so the crust may be thicker than in reality.
- A 3 cm steak warms by about 10 °C while resting; the commonly cited range is 3-5 °C. Taking the steak off while its center is still very cold may explain it. This is not verified by measurement.
- Color depends only on peak temperature, not on time at that temperature.
- Evaporation advances cell by cell and fluctuates in steps. Sound and steam use a smoothed value.
- Frame rate, phones, Safari, and sound are not verified in the current version.
- This is not a food-safety tool.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). No license has been chosen yet.

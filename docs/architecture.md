# Architecture

Steak Simulation is a static web page. Vite bundles it, three.js draws it, and everything runs in the browser. There is no server.

## Modules

| Folder | Responsibility | May import |
|---|---|---|
| `src/simulation/` | Heat, water, browning, butter, and the pan, in SI units and °C | Nothing outside the folder |
| `src/rendering/` | Scene, materials, shaders, camera | `simulation` |
| `src/audio/` | Sizzle sound | Nothing outside the folder |
| `src/game/` | Rules of a round, player actions, animations, the clock | `simulation`, `rendering`, `audio` |
| `src/interface/` | Buttons, text, pointer input | `game`, `rendering/layout.ts`, `simulation` |
| `src/main.ts` | Creates the parts, sizes the canvas, and runs the frame loop | Everything |

ESLint and the type checker enforce the first row. The other rows are conventions, so check them in review.

### Simulation

- `kitchen.ts` is the entry point. `Kitchen` owns the pan, the steak, the butter, and the juice, and advances them together.
- `steak.ts` holds the three-dimensional grid of temperature, peak temperature, and water. `pan.ts` holds the separate grid of the pan.
- `surface-map.ts` tracks browning, dryness, and charring on each face at about 1 mm, which is finer than the heat grid.
- `steak-shape.ts` defines the outline, the fat edge, and the relief of the steak. The heat model and the visible mesh share it, so raised spots brown where you see them.
- `constants.ts` separates `SOURCED` values, which have a reference, from `TUNED` values, which are choices.

### Rendering

- `stage.ts` creates everything that stays when a new steak arrives. `steak-model.ts` creates the steak.
- `steak-textures.ts` copies the simulation arrays into textures. The steak shaders read the color of the meat from them.
- `shaders/` holds GLSL as template literals. `shaders/patch.ts` inserts it into the standard three.js materials and throws an error if a three.js upgrade removes an insertion point.
- `layout.ts` holds the shared positions and the scale: 10 scene units are 1 meter.

### Game

- `state.ts` defines `GameState`: the phase of the round and the progress of each animation. Anything physical stays in `Kitchen`.
- `game.ts` defines `Game`, whose methods are the actions a player can take.
- `advance.ts` defines `GameClock`, which moves the animations, the simulation, the textures, the effects, and the sound forward.
- `result.ts` describes the cross-section after the cut.

## Data flow

```text
pointer, buttons ──> Game actions ──> GameState, Kitchen
                                             │
frame loop ──> GameClock.advance ────────────┤ advances both
                                             │
                 ┌───────────────────────────┼──────────────────┐
                 v                           v                  v
        textures and uniforms        steam rate, foam     status text, labels
                 │                           │                  │
              three.js                 audio worklet           DOM
```

On each frame, `main.ts` does the following:

1. It measures the elapsed time and limits it to 0.05 seconds. Below 20 frames per second, the game slows down instead of jumping.
2. `GameClock.advance` moves the animations, then calls `Kitchen.advance` with the elapsed time multiplied by the time speed. While the steak is in the air, the simulation runs in real time, so that the hand and the heat stay in step.
3. `Kitchen.advance` divides that time into stable steps and carries the remainder over to the next frame. It runs at most 40 steps and drops the rest.
4. `GameClock` uploads at most one steak texture, about every 0.055 seconds, and updates the uniforms and the sound.
5. The camera and the labels follow, and three.js draws the scene. The status text updates about eight times per second.

Actions call `Game.onChange` when the buttons need to change. The simulation never calls the game, and the game never reads the DOM controls.

## Reasons for the boundaries

- **The simulation stands alone.** The tests run it in Node.js without a browser and compare it with known solutions. It can also move to a worker later without changes to the model.
- **The simulation decides the look.** Meat color, steam, foam, and sound follow computed values, so the cross-section is an honest answer to what you did.
- **`Game` separates input from effect.** The buttons and the pointer call the same actions, so you can replace the interface without touching the rules. Only view settings, such as the camera angle and the time speed, go to `GameState` directly.
- **Physical state and animation state are separate.** `Kitchen` knows whether the steak touches the pan. `GameState` knows how far the flip has turned.

## Things to know before you change the code

- three.js draws opaque materials in the order of their creation. `stage.ts` and `heat-knob.ts` keep a fixed order, because another order changes a few pixels at overlapping edges.
- The simulation is deterministic: it uses no clock and no random numbers. Only the sound and the visual effects vary.
- `src/audio/sizzle-worklet.ts` runs on the audio thread. The `?worker&url` import makes Vite compile it to a separate JavaScript file.
- In development, `window.steakSimulation` exposes the game and an `advance(seconds)` function, so a script can step through a round without waiting for frames. The production build does not contain it.

## Tests

`npm test` runs the simulation core only. The tests in `test/heat-model.test.ts` compare the model with a closed-form solution and a published calculation, and check conservation and grid convergence. The other files cook a steak and check the outcome. Each slow scenario has its own file, because Node.js runs files in parallel.

No automated test covers rendering, input, or sound.

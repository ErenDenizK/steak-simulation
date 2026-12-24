# Brief: Steak Simulation

Eren's requirements are under "Goal". Everything after it is a proposal: if you find something better, change it and record why in `docs/decisions/`.

## Goal

A cooking simulation that looks astonishingly real and is a pleasure to handle. You turn, slide, and flip the steak, move the pan, render the meat's own fat, choose how much butter goes in, and season by hand. A demo lasts 15-20 minutes without a dull moment, and something new arrives every few minutes: a mechanic, a dish, a recipe, a cut of meat, or a way of cutting and cooking. It is funny. Food, tools, and kitchen are all extremely realistic and carefully styled. Easy control matters a great deal. Desktop browser first. No person is ever shown.

## Core idea

An order ticket asks for something in one sentence ("crisp outside, but I don't want to see blood"). You cook, rest, and cut. The answer is the **cross-section**, not a score: cutting the steak shows what you did.

## One round, 2-3 minutes

1. **Prepare.** Choose the steak, pat it dry, and sprinkle salt and pepper with your fingers. Amount and height make a visible difference.
2. **Heat.** Wait for the pan, then lay the steak down. Position and angle matter, because the pan has hot and cool areas.
3. **Cook.** Slide, turn, and flip with tongs. Hold the fatty edge upright to render it. Tilt the pan so fat pools, then baste. Cut butter to the thickness you want.
4. **Rest.** A short breath. Cut too early and the juice runs onto the board.
5. **Cut and serve.** The cross-section, the returned plate with its note, and a photo for the notebook.

Real cooking takes 8-12 minutes. Game time runs fast and slows at the critical moments.

## Renewal

Each round adds exactly **one** new thing that changes what the hand does. A steak with only a different name or color does not count.

| Round | New | What the hand learns |
|---|---|---|
| 1 | Thin ribeye | Set the heat, flip once |
| 2 | Salt, pepper, drying | Sprinkle by hand; wet meat does not brown |
| 3 | Strip steak with a fat edge | Hold it upright, render its own fat |
| 4 | Butter, garlic, thyme | Tilt, baste, do not burn |
| 5 | Bavette | Cook very briefly, slice across the grain |
| 6 | Smash burger | Press, scrape, melt the cheese |
| 7 | Thick bone-in steak | Low heat first, sear last |
| 8 | Charcoal grill | Dripping fat flares; move the meat away |

After each round you choose one of two novelties; the other can return later. A second playthrough therefore differs, and skills combine. Build four novelties to final quality first.

## Order tickets instead of people

A small kitchen printer chatters and a paper ticket comes out. You never see who ordered; you know them by their writing. The plate leaves through the pass and **comes back empty or full**, with a short note. The state of the plate is half of the message.

**Humor** comes from absurd requests written with complete seriousness, and from the honest answer physics gives. Each ticket hides a measurable request. Short, flat, no exclamation marks. Examples of tone:

- "Rare, please, but don't let me find out."
- "Same as last time. (This is my first order.)"
- "My wife likes it well done. My wife is not at the table."
- A steak burned to charcoal comes back: "The colleague who ran out of pencils is delighted."

Write many, then let a fresh reviewer and Eren cut. A line that does not make Eren laugh does not ship.

## Path to realism

A browser cannot compute Blender-quality light every frame. Bake the light of **everything that does not move** in Blender, and render what moves (meat, fat, flame, steam, pan) live. Keep the camera to a few beautiful angles. Do not rely on procedural surfaces alone: use scanned CC0 materials, and photographs from Eren if offered. Styled means chosen light, color, and objects, not cartoonish: one strong window light and a few well-made things.

## Control

One hand on the mouse: grab, drag, release. The same gesture means the same thing for every tool. There is no permanent row of buttons; tools lie on the counter and you pick them up. Clumsy grabs are forgiven. Within 30 seconds, without reading, a new player has put the steak in the pan and flipped it.

## Stages

Stop after each gate and wait for Eren.

0. **English codebase.** The prototype source has Turkish identifiers, comments, interface text, and test names, with many statements packed on one line. On `refactor/english-typescript`, move it to the standards in `CONTRIBUTING.md`: TypeScript, ESLint, Prettier, and CI for all three. Behavior and numbers stay the same, and every existing assertion still passes. Do not polish visual code that gate 1 will replace.
1. **Gate 1, one frame.** Kitchen, pan, and cooking steak, captured **from the game engine**, next to real photographs. Continue only when Eren asks "is this real?".
2. **Gate 2, feel.** Tongs, slide, flip, tilt, fat. One steak, no order. Is five minutes without a goal enjoyable? If not, fix the feel first.
3. **One full round,** from ticket to returned plate.
4. **Four novelties** and the choice between them, then the others one at a time.
5. **Polish:** sound, phone, speed.

## What exists

| Exists | To build |
|---|---|
| 3D heat model, browning, water loss, resting | Free position and angle in the pan; regional pan temperature |
| Flip, baste, cut, cross-section | Tongs, holding upright, tilting, flowing fat |
| Butter and foam | Butter amount that matters; rendering the meat's own fat |
| Prototype look | Kitchen, seasoning, new cuts, novelty choice, notebook |

## Risks

- Feel is the largest risk: tongs on a mouse can easily turn clumsy.
- Free position and angle make the heat model heavier. The budget is 60 fps.

## Working in the cloud

- Check for a graphics card first. Without one, Blender runs on the processor: iterate small and with few samples, and spend full quality only on a frame that already works. Install Blender only from its official source.
- Software-rendered browser screenshots are slow; say so when you use them. Speed, feel, and the final look are judged on Eren's own computer.
- A Blender image shows the target. It is not the deliverable.
- Use extra agents only for independent parts. One agent owns the look; a fresh one that did not make the frames criticizes them.
- GitHub Pages goes live only after Eren approves it.

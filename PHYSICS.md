# What the engine knows about physics, and how well

This is the working list for people and AIs improving the physics. Run `npm run physics` to repeat every check. The goal is to be as close to reality as possible, so a measured experiment beats a formula, and a change that makes a result honestly worse is still welcome.

## Compared with real experiments

| What | Engine against measurement | Average error | Where the measurement is from |
|---|---|---|---|
| Steel ruler clamped at one end, seven loads | 0.276 m against 0.283 m at the heaviest load | 2.7% | T. Beléndez and colleagues, cantilever beams bent by their own weight and a load on the end (University of Alicante archive, rua.ua.es) |
| Clamped steel bar with three sensors on it, vibrating | 30.1 against 31.9 per second | 5.7% | [arXiv 1110.3382](https://arxiv.org/abs/1110.3382) |
| Hot thermometer cooling in a vacuum, 240 °C to 80 °C | 6.26 against 6.14 times the speed at 80 °C | 4.1% (was 5.1%: see the log for why this is not proof of progress) | Dulong and Petit's figures as printed in [Nature, 6 June 1872](https://www.nature.com/articles/006106a0.pdf); conditions (vacuum, walls at 0 °C) from [arXiv 1807.02270](https://arxiv.org/abs/1807.02270) |
| Collapsing wall of water, speed of the front | 1.74 against 1.47 (ten published runs range from 1.14 to 1.74) | 18% | Table 1 of [arXiv 1308.0115](https://arxiv.org/abs/1308.0115) |
| Wind on a cube, edge first | drag coefficient 0.74 against 0.80 | 7.1% | Hoerner, Fluid-Dynamic Drag |
| Six magnets falling in a copper pipe | 0.0659 against 0.0687 m/s for the first | 4.4% | [arXiv 0909.3880](https://arxiv.org/abs/0909.3880) |

The ball tests in `reality/tests.js` (drag, curveballs, steel on steel) also rest on published measurements.

## Compared with exact answers

| What | Average error |
|---|---|
| Load that breaks wood and glass, or bends steel for good | 1.1% |
| Heat made by a skidding box | under 0.1% |
| Heat creeping along a copper bar | 3.6% |
| Middle of a hot ball cooled from outside, four cases | 0.7% (the old one-temperature model: 56%) |
| Middle and average of a hot cube, brick and plate cooled from outside | 2.1%, worst single value 10% (old model: 48%) |
| How deep floating blocks sit | 6.7% |
| Water rocking in a tank | 3.8% |
| Magnet floating above a magnet | under 0.1% |
| Escape angle of a magnetic bottle | 0.5% |

`limit` in `reality/physics.js` is a tripwire set a little above today's error. It shows that something got worse, not that the physics is good enough. Lower it when a result improves. Never raise it to make a change pass.

## How each part works

- **Bending and breaking** (`engine/bars.js`): a bar is a row of pieces joined by elastic beams that can turn a long way (corotational beams, average-acceleration steps). Metal bends for good past its yield stress; wood, glass and concrete snap.
- **Heat** (`engine/heat.js`): each block or ball has eight nested shells, so its middle can stay hot while its skin cools; bar pieces keep one temperature each. Heat spreads by touch, along bars, into air or water, and by glowing. Lost motion becomes heat. Steel weakens when hot, following Eurocode EN 1993-1-2, table 3.1.
- **Water** (`engine/water.js`): particles on a grid (FLIP). Water and things are solved together, so floating is a result, not a rule.
- **Moving air** (`engine/world.js`): wind on each face of a block, and fans as round jets (Hussein, Capp and George 1994).
- **Magnets and electricity** (`engine/magnets.js`): permanent magnets, coils, plain steel, copper pipes that slow magnets, electric charge, and charged particles circling in a field.

## Known gaps, most useful first

1. The water front runs too fast, because there is no friction with the floor and no viscosity or surface tension.
2. Bars do not include shear, so short thick ones are too stiff. Heat lost while a bar bends or bounces is not counted.
3. Only bars bend. There are no bending plates, shells, cloth or solid blocks.
4. Heat inside a box is worked out in a stand-in ball, rod or slab, not the real shape: corners and edges are not resolved, so the middle of a brick can be off by up to a tenth of the starting difference. Heat that comes in through one face spreads over the whole skin. Bar pieces have no inside. Nothing melts, boils or burns, and heating does not make things expand.
5. Air pushes on things, but things do not push back on the air. There is no wake, no shelter behind a wall and no lift on wings.
6. Coils carry a fixed current. A moving magnet does not change it. Only upright pipes slow a magnet, not plates.
7. Steel in a field is treated as a ball of easily magnetised metal, with no saturation.
8. Charged particles do not feel each other, so this is not a plasma. Fusion calculations are in `fusion/`.
9. Blocks have no drag from friction along their sides and nothing extra for spinning.

## Numbers that are assumed, not looked up

How well steel, wood and rubber glow; the density and heat capacity of rubber; the strength values for wood and spring steel. The cooling check uses a ratio, so it does not depend on how well glass glows, but it assumes that this is the same at every temperature.

Other material values are typical ones from Wikipedia's tables and the Engineering Toolbox. Real wood and glass vary a lot from piece to piece.

## Log

- **2026-12-25**: Heat inside thick bodies. Before, each body had one temperature, so a thick or poorly conducting block cooled as if it were stirred. Now each block or ball has eight nested shells solved implicitly with the rest of the heat (`shellStep`). A ball is a ball; a box is replaced by a ball, rod or slab (`standIn`) chosen so that its slowest cooling matches the box's exactly and, where possible, so does its volume-to-surface ratio. This was worked out from the exact box answer, not tuned to the test numbers. Checked against the exact answers in Carslaw and Jaeger, *Conduction of Heat in Solids* (1959), sections 3.11 and 9.4: the middle of a ball is within 0.7% (one temperature gave 56%); a cube, a brick and a plate within 2.1% on average (48% before); the worst single value, late in cooling, is still 10% off, the price of the stand-in. A cube held at a cold skin fades at the exact rate. The answer settles as shells are added (4, 8, 16). All bar pieces and shells are now solved together as one linear system (conjugate gradients), so heat passed between strongly joined bodies is kept exactly, even with big time steps; the old 12 sweeps could lose or make most of the heat between two touching copper cubes at 1000 times speed (found by a review of this change). Touching bodies and bars now meet a block at its outer shell. A side effect: the cooling-thermometer check moved from 5.1% to 4.1%, because the engine's solid glass ball now has a slightly cooler skin. A real thermometer bulb is thin glass full of mercury, so this does not show the model got better there. No measured cooling curve of a thick body was found this run; that is the next check to add.

- **2026-12-24**: Added bending, breaking, heat, water, fans, wind on tilted blocks, magnets and charged particles, with 13 checks, six of them against experiments. Four faults were found and fixed on the way: bars gained energy when hit, pinned beams could roll, water slowly swelled after splashing, and strong magnets sank into each other.

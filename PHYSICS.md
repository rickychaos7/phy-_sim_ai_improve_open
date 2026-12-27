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
| Magnet dropped through a coil from 10 to 45 cm, time between the two voltage peaks (16 drops, nothing fitted) | 5.49 against 5.42 ms from 45 cm | 0.9% | Table 1 of Hessel, Freschi and dos Santos, [Rev. Bras. Ens. Fís. 37, 1506 (2015)](https://www.scielo.br/j/rbef/a/XRRCJrYmcYKrxLGx9y5SXgr/?format=pdf) |
| Same drops, peak-to-peak voltage (magnet strength fitted on one drop, tested on the other 15) | 1.87 against 1.93 V, 40 turns from 45 cm | 1.5% (20-turn coil 0.3%, 40-turn coil 2.6%) | same |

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
| Steel bar held at both ends and warmed to 50 and 80 °C: push on the ends | under 0.01% |
| Slender steel bar on pins, warmed until it buckles: the push at which it buckles, against Euler | 0.7% (1.6% with 8 pieces, 0.5% with 32) |
| Magnet floating above a magnet | under 0.1% |
| Escape angle of a magnetic bottle | 0.5% |

`limit` in `reality/physics.js` is a tripwire set a little above today's error. It shows that something got worse, not that the physics is good enough. Lower it when a result improves. Never raise it to make a change pass.

## How each part works

- **Bending and breaking** (`engine/bars.js`): a bar is a row of pieces joined by elastic beams that can turn a long way (corotational beams, average-acceleration steps). Metal bends for good past its yield stress; wood, glass and concrete snap.
- **Heat makes things longer** (`engine/materials.js`, `expansion`): each bar beam's natural length follows its average temperature. Steel follows the thermal-elongation formula of EN 1993-1-2 (section 3.4.1.1, read in COMSOL's implementation of it), including the step from 750 to 860 °C where steel changes its crystal form. Copper follows the NIST cryogenic-materials fit for OFHC copper (4 to 300 K), so a copper winding cooled to -269 °C shrinks 0.33%. A bar held at both ends pushes on them when warmed, and a slender one buckles. A bar given a `temp` in a scene is taken to have been made at that temperature.
- **Heat** (`engine/heat.js`): each block or ball has eight nested shells, so its middle can stay hot while its skin cools; bar pieces keep one temperature each. Heat spreads by touch, along bars, into air or water, and by glowing. Lost motion becomes heat. Steel weakens when hot, following Eurocode EN 1993-1-2, table 3.1.
- **Water** (`engine/water.js`): particles on a grid (FLIP). Water and things are solved together, so floating is a result, not a rule.
- **Moving air** (`engine/world.js`): wind on each face of a block, and fans as round jets (Hussein, Capp and George 1994).
- **Magnets and electricity** (`engine/magnets.js`): permanent magnets, coils, plain steel, copper pipes that slow magnets, electric charge, and charged particles circling in a field. A coil's field is the exact formula for a circular loop. A coil given a `resistance` is a circuit: moving magnets and changing currents in other coils drive a current in it (Faraday and Lenz), and that current pushes back on the magnets. Currents and magnet speeds are solved together each step, so strong braking stays calm and the energy books balance. `resistance: Infinity` is an open coil whose voltage is read.

## Known gaps, most useful first

1. The water front runs too fast, because there is no friction with the floor and no viscosity or surface tension.
2. Bars do not include shear, so short thick ones are too stiff. Heat lost while a bar bends or bounces is not counted.
3. Only bars bend. There are no bending plates, shells, cloth or solid blocks.
4. Heat inside a box is worked out in a stand-in ball, rod or slab, not the real shape: corners and edges are not resolved, so the middle of a brick can be off by up to a tenth of the starting difference. Heat that comes in through one face spreads over the whole skin. Bar pieces have no inside. Nothing melts, boils or burns.
5. Heat expansion (new) is only in bars, and only for steel and copper; aluminium, wood, glass, concrete and rubber do not expand yet, and blocks and balls never do. Below 20 °C steel uses the EN 1993-1-2 formula carried on, which has not been checked against low-temperature measurements, so cooling shrinkage of steel is an assumption; copper above 27 °C keeps its room-temperature rate (the NIST fit stops at 300 K), so hot copper grows too little. A bar's pieces each have one temperature, so a bar hot on one side does not curl. No measured experiment of thermal stress or thermal buckling has been added yet; the checks are exact answers.
6. Air pushes on things, but things do not push back on the air. There is no wake, no shelter behind a wall and no lift on wings.
7. Coil circuits (new) cannot move, and they do not feel forces from each other or from magnets. Steel and charged particles do not change the flux through them. A coil is a set of thin loops: real windings with thick cross-sections, and the heat that warms them, are not modelled. Only upright pipes slow a magnet, not plates. A magnet held up by a coil's current slides off the axis (this may be real, but is untested).
8. Steel in a field is treated as a ball of easily magnetised metal, with no saturation.
9. Charged particles do not feel each other, so this is not a plasma. Fusion calculations are in `fusion/`.
10. Blocks have no drag from friction along their sides and nothing extra for spinning.

## Numbers that are assumed, not looked up

Steel's thermal strain below 20 °C and copper's above 27 °C (see gap 5). The default inductance of a coil (thin-ring formula, from memory). In the coil-drop check: the coil's winding radius (wire laid straight on the 24 mm spool, no wall or coating) and the magnet's strength (fitted). How well steel, wood and rubber glow; the density and heat capacity of rubber; the strength values for wood and spring steel. The cooling check uses a ratio, so it does not depend on how well glass glows, but it assumes that this is the same at every temperature.

Other material values are typical ones from Wikipedia's tables and the Engineering Toolbox. Real wood and glass vary a lot from piece to piece.

## Log

- **2026-12-27**: Heat now makes bars longer, so heat and stress are linked. Before, a steel bar heated to 600 °C stayed the same length, so a frame or a magnet support held at both ends felt nothing when warmed or cooled. Now each bar beam's natural length follows its temperature: steel by the EN 1993-1-2 thermal-elongation formula (20 to 1200 °C, including the flat step at 750 to 860 °C), copper by the NIST fit for OFHC copper (4 to 300 K, curve-fit error 5 to 10%). Only these two have a looked-up law, so only they expand. Checks: a free bar warmed to 600 °C (steel) or cooled to -196 °C (copper) changes length by the law to 0.1%; a steel bar held at both ends and warmed to 50 and 80 °C pushes on its ends with E x area x strain to under 0.01%; a slender steel bar on pins with a small sideways load, warmed in steps, bows by the classic 1 / (1 - P / Pcr), and the buckling push worked out from that is on average 1.6% above Euler's with 8 pieces, 0.7% with 16 and 0.5% with 32, so it settles towards Euler as pieces get finer. Found on the way: a temperature changed suddenly by hundreds of degrees (setting it by hand) makes a stress wave large enough to bend steel for good; the Heat system changes temperatures gradually, so this only matters for hand-set jumps. No measured experiment was found this run (a measured study of S355 steel to 1000 °C, McCann, Gardner and Kirk, records thermal strain but does not print it); a measured thermal-buckling or restrained-beam fire test is the next check to add. Other results are unchanged.

- **2026-12-26**: Coils became circuits. Before, a coil carried a fixed current whatever happened near it. Now a coil with a resistance obeys inductance x change of current + resistance x current = battery voltage - change of the flux through it. The flux from a magnet is found by summing over the magnet's volume (a cylinder magnet is now a real cylinder for this), using the exact (elliptic-integral) field of a circular loop, which also replaced the 48-sided wire loops for coil fields. Mutual inductance between coils comes from Neumann's formula. Currents and magnet speeds are solved together each step (trapezoidal rule for the current, so stored energy is kept), and a coil's own inductance, if not given, comes from the usual thin-ring formula (written from memory, not looked up: listed under assumed numbers), and a magnet passing a coil gets steps short enough to move a twentieth of the coil's radius in each. New measured check: a 15 mm magnet dropped through a 20- or 40-turn coil (Hessel, Freschi and dos Santos 2015, 16 drops). The time between the two voltage peaks depends only on shapes and speed and was not fitted: 0.9% off. The voltage depends on the magnet's strength, which the paper does not give, so it was fitted on one drop (1.19 T, typical of a neodymium magnet) and tested on the other 15: 1.5% off, 0.3% for the 20-turn coil but 2.6% low for the 40-turn coil, probably because the real second layer of wire sits further out than our guess (spool wall and wire coating unknown). Exact checks: a small magnet coasting through a ring matches the textbook voltage within 0.3% and settles with smaller steps; a coil switched onto a battery follows the exact rise within 1%; Neumann's mutual inductance matches the exact formula within 0.2%; a transformer and a magnet braked by a shorted coil keep their energy books within 2% (the rest is the time-stepping of the rigid-body engine, which shrinks with finer steps). Found on the way: a magnet dropped onto a shorted coil can bounce and float on the coil's current, and explicit coupling made that bounce gain energy without limit, which is why currents and speeds are now solved together. The magnetic-bottle check is unchanged at 0.5%.

- **2026-12-25**: Heat inside thick bodies. Before, each body had one temperature, so a thick or poorly conducting block cooled as if it were stirred. Now each block or ball has eight nested shells solved implicitly with the rest of the heat (`shellStep`). A ball is a ball; a box is replaced by a ball, rod or slab (`standIn`) chosen so that its slowest cooling matches the box's exactly and, where possible, so does its volume-to-surface ratio. This was worked out from the exact box answer, not tuned to the test numbers. Checked against the exact answers in Carslaw and Jaeger, *Conduction of Heat in Solids* (1959), sections 3.11 and 9.4: the middle of a ball is within 0.7% (one temperature gave 56%); a cube, a brick and a plate within 2.1% on average (48% before); the worst single value, late in cooling, is still 10% off, the price of the stand-in. A cube held at a cold skin fades at the exact rate. The answer settles as shells are added (4, 8, 16). All bar pieces and shells are now solved together as one linear system (conjugate gradients), so heat passed between strongly joined bodies is kept exactly, even with big time steps; the old 12 sweeps could lose or make most of the heat between two touching copper cubes at 1000 times speed (found by a review of this change). Touching bodies and bars now meet a block at its outer shell. A side effect: the cooling-thermometer check moved from 5.1% to 4.1%, because the engine's solid glass ball now has a slightly cooler skin. A real thermometer bulb is thin glass full of mercury, so this does not show the model got better there. No measured cooling curve of a thick body was found this run; that is the next check to add.

- **2026-12-24**: Added bending, breaking, heat, water, fans, wind on tilted blocks, magnets and charged particles, with 13 checks, six of them against experiments. Four faults were found and fixed on the way: bars gained energy when hit, pinned beams could roll, water slowly swelled after splashing, and strong magnets sank into each other.

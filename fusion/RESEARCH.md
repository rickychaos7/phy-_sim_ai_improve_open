# Fusion research log

## What we use now

A quick whole-machine ("0-D") model of a D-T tokamak: fusion rates from Bosch and Hale (1992), energy confinement from the IPB98(y,2) fit, magnet thickness from Freidberg, Mangiarotti and Minervini (2015), and standard stability, density and exhaust limits. Starting points are [SPARC](https://doi.org/10.1017/S0022377820001257) and [ARC](https://arxiv.org/abs/1409.3540).

We chose the tokamak because it has the most published data to check against. No concept, including this one, has yet produced net electricity.

## Known weak spots, biggest first

1. **Confinement is the biggest unknown.** We now use the ITPA20 fit, and each possible world picks IPB98, ITPA20 or ITPA20-IL. The fit for metal-walled machines ("high-Z") is much more pessimistic and is only a stress test. Q depends strongly on which one is right.
2. **How radiation counts as a loss is unsettled.** Each world picks a share between 0 and 1; 0.6 is the middle choice ([Lux et al.](https://pure.mpg.de/pubman/item/item_2306505_5/component/file_2316492/Lux_Radiation.pdf)). Tungsten content (1.5e-5) is a guess with a wide range.
3. **Profiles are fixed shapes.** A real transport model would predict them.
4. **Pulses are ignored.** The model does not check how long the central coil can drive the current, or the cost of driving it another way.
5. **The blanket is idealised.** Breeding and magnet life now come from our own 3-D neutron runs ([neutronics/](neutronics/README.md)), but without ports, pipes, gamma heating or material damage. Our estimate of ARC's own magnet life disagrees with the published one.
6. **Disruptions, wall lifetime and cost** are missing.
7. **The guesses** marked "assumed" in `tokamak.js` need sources.

## Promising solutions

- **Tungsten boride shield (magnet damage, size).** In the same space as titanium hydride it cut magnet dose by roughly 30 times in our runs. Still to answer: how to cool it, make it in large pieces, and how radioactive it becomes.
- **Thicker beryllium (fuel).** Going from 1 cm to 3 cm raised breeding from 1.10 to 1.19. Beryllium is toxic, costly and damaged by neutrons, so the amount needed should be tracked.
- **Thinner outer blanket (size).** Breeding hardly changed between 1.0 m and 0.6 m of salt on the outer side.

## Other concepts to add

- **Polywell.** Ricardo's earlier simulation studied one. [Park et al. (2015)](https://arxiv.org/abs/1406.0133) measured better electron confinement at high pressure, but [Rider (1995)](https://www.osti.gov/biblio/165283) found serious problems with this family of reactors. A fair model needs both.
- **Stellarators**, such as Wendelstein 7-X, which avoid disruptions but are harder to make small.

## Log

- 2026-12-20: First version. Fusion power within about 10% of published values for SPARC, ITER and ARC.
- 2026-12-21: Replaced the assumed blanket with 3-D neutron calculations. Best plant went from 10.84 m to 10.30 m wide. The search now tests reliability directly.
- 2026-12-21: Added radiation (bremsstrahlung, tungsten lines, synchrotron) and four confinement fits, all checked against published values: SPARC 0.76/0.77/0.53 s against 0.77/0.77/0.52 s, ITER 3.59/3.07 s against 3.62/3.07 s. ITER's Q went from 27 to 8 (planned 10). The plant grew from 10.3 m to 11.2 m, because the physics is now less forgiving. Added a third goal, "most likely to work", which ignores size up to 30 m: best so far is 13.5 m at about 91%.

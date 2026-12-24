# Fusion research log

## What we use now

A quick whole-machine ("0-D") model of a D-T tokamak: fusion rates from Bosch and Hale (1992), energy confinement from the IPB98(y,2) fit, magnet thickness from Freidberg, Mangiarotti and Minervini (2015), and standard stability, density and exhaust limits. Starting points are [SPARC](https://doi.org/10.1017/S0022377820001257) and [ARC](https://arxiv.org/abs/1409.3540).

We chose the tokamak because it has the most published data to check against. No concept, including this one, has yet produced net electricity.

## Known weak spots, biggest first

1. **Confinement is the biggest unknown.** We now use the ITPA20 fit, and each possible world picks IPB98, ITPA20 or ITPA20-IL. The fit for metal-walled machines ("high-Z") is much more pessimistic and is only a stress test. Q depends strongly on which one is right.
2. **How radiation counts as a loss is unsettled.** Each world picks a share between 0 and 1; 0.6 is the middle choice ([Lux et al.](https://pure.mpg.de/pubman/item/item_2306505_5/component/file_2316492/Lux_Radiation.pdf)). Tungsten content (1.5e-5) is a guess with a wide range.
3. **Profiles are fixed shapes.** A real transport model would predict them.
4. **Pulses are ignored, and PROCESS says this matters.** It gave our 13.5 m tokamak a pulse of about a minute, against 2 hours wanted. It also flagged too much current in the inner magnet for safe shutdown and poor helium removal. The model does not check how long the central coil can drive the current, or the cost of driving it another way.
5. **The blanket is idealised.** Breeding and magnet life now come from our own 3-D neutron runs ([neutronics/](neutronics/README.md)), but without ports, pipes, gamma heating or material damage. Our estimate of ARC's own magnet life disagrees with the published one.
6. **Disruptions, wall lifetime and cost** are missing.
7. **The guesses** marked "assumed" in `tokamak.js` need sources.

## Promising solutions

- **Stellarator magnets shaped for less force (size, buildability).** Re-shaping our best stellarator coils with SIMSOPT's force target cut peak force by 23% and the strongest field at the magnets by about 16%. It also needs 30% less total steel (frame.py). In our plant model the best chance up to 30 m wide rose from 25% to 87%, and with 1.5 times the steel round each coil from 2% to 34%. Unchecked by a whole-plant code; field error rose from 0.10% to 0.28% and the coil-plasma gap shrank by 10%; the steel factor is still assumed.

- **Tungsten boride shield (magnet damage, size).** In the same space as titanium hydride it cut magnet dose by roughly 30 times in our runs. Still to answer: how to cool it, make it in large pieces, and how radioactive it becomes.
- **Thicker beryllium (fuel).** Going from 1 cm to 3 cm raised breeding from 1.10 to 1.19. Beryllium is toxic, costly and damaged by neutrons, so the amount needed should be tracked.
- **Thinner outer blanket (size).** Breeding hardly changed between 1.0 m and 0.6 m of salt on the outer side.

## Other concepts to add

- **Polywell.** Ricardo's earlier simulation studied one. [Park et al. (2015)](https://arxiv.org/abs/1406.0133) measured better electron confinement at high pressure, but [Rider (1995)](https://www.osti.gov/biblio/165283) found serious problems with this family of reactors. A fair model needs both.
- **Stellarators.** Started: see [stellarator/](stellarator/README.md). Next: stability of the full-pressure QH5 plasma (VMEC/DESC), coil placement errors, planar coils plus shaping coils, StellCoilBench. Re-shaping coils to swing out less failed (Dec 22); a full-pressure plasma shape with 6 coils per section matched but did not beat the champion (Dec 23).

## Breakthrough watch

- 2026-12-21: No new machine record or magnet milestone from the last few weeks found in 4 searches. The IAEA's World Fusion Outlook 2026 (Nov 12) reports record funding ($4.5 billion, July 2025 to July 2026) and 174 fusion facilities, but no new physics results ([ANS](https://www.ans.org/news/2026-11-13/article-8577/)). Wendelstein 7-X's latest records (43 s with a record long-pulse triple product, May 2025; 8 minutes, 2023) are already older ([IPP](https://www.ipp.mpg.de/5585948/10jahre_w7x)). Nothing here changes the model.

- 2026-12-22: Again no new machine record or magnet test from the last few weeks in 4 searches. The newest magnet news found is older: CFS shipped the first of SPARC's 18 toroidal-field magnets in December 2025, without a published test result for it ([CFS, Jan 6 2026](https://blog.cfs.energy/?p=464)). The fusion news pages surfaced only funding reports. Nothing here changes the model.

- 2026-12-23: Still no new machine record or magnet test result in the last few weeks (3 searches). Thea Energy and MIT announced (Nov 6) that they will test a full-size, full-force HTS coil from Thea's Eos stellarator; no results yet ([ANS](https://www.ans.org/news/2026-11-06/article-8563/thea-energy-mit-collaborate-on-testing-stellarator-magnet-technology/)). Worth watching because it is a real stellarator magnet under full force. Nothing here changes the model.

## Check everything with a second code

Before claiming a design works, run it through an independent one: [PROCESS](https://github.com/ukaea/PROCESS) for whole plants, [SIMSOPT](https://github.com/hiddenSymmetries/simsopt) for magnet shapes, [TORAX](https://github.com/google-deepmind/torax) for how a plasma evolves, OpenMC for neutrons. PROCESS found the biggest error in this project so far.

## Log

- 2026-12-20: First version. Fusion power within about 10% of published values for SPARC, ITER and ARC.
- 2026-12-21: Replaced the assumed blanket with 3-D neutron calculations. Best plant went from 10.84 m to 10.30 m wide. The search now tests reliability directly.
- 2026-12-21: Added radiation (bremsstrahlung, tungsten lines, synchrotron) and four confinement fits, all checked against published values: SPARC 0.76/0.77/0.53 s against 0.77/0.77/0.52 s, ITER 3.59/3.07 s against 3.62/3.07 s. ITER's Q went from 27 to 8 (planned 10). The plant grew from 10.3 m to 11.2 m, because the physics is now less forgiving. Added a third goal, "most likely to work", which ignores size up to 30 m: best so far is 13.5 m at about 91%.
- 2026-12-21: **Correction.** The 13.5 m design claimed 139 MW net at about 90%. PROCESS agreed on the plasma (312 MW of fusion against our 362) but found the plant used about 11 MW more electricity than it made, and that the inner magnet was 37% over its stress limit. We had counted 33 MW of plant electricity where PROCESS counts about 180. Both are now fixed in `tokamak.js`. The best tokamak is now 15.1 m, 63 MW net, about 70%, and pulse length still counts against it. The small power plant no longer works at all. (PROCESS modelled an older superconductor at 4.5 K, so its cryogenics figure is too high for ours.)
- 2026-12-21: Added stellarators: 17 magnet sets designed with SIMSOPT, tested for fast-particle loss and put through a plant model.
- 2026-12-21: Replaced the guess for stellarator magnet steel with a structural calculation (`fusion/stellarator/frame.py`), checked against textbook rings and the independent code coil-fem. Total steel is 3.5 to 7 times energy / stress, not 2, but most of it sits outside the coils, so the chance of working hardly changes (77% to 76%). The 40 m plant needs roughly 11,000 to 23,000 tonnes of magnet steel, which makes cost and lower-energy coil shapes the main targets.
- 2026-12-21: **Stellarator magnets that push on themselves less.** `coils.py` gained SIMSOPT's stored-energy and force targets (Hurwitz et al. 2025). Reproduced the old best set first (field error 0.10%, energy within 0.5%); SIMSOPT's energy agrees with our `energy.py` within 0.5%, and a round loop matches the textbook inductance and force within 0.1%. Same trend as the paper: less force costs field quality and coil-plasma gap. Less energy alone barely helped (coils squeeze closer to the plasma). Less force helped a lot: set QH-5-0.13-3.2-f0.01 gives about 87% at 30 m (was 25%) and 96% at 35.7 m (was 70% at 38 m), with the new steel model from `frame.py`; with 1.5 times the steel round each coil, 34% and 56% (were 2% and 11%). `frame.py` also finds it needs 30% less total steel. The gain comes from a lower peak field at the magnets, so a stronger plasma field is allowed, and wider coil spacing. Fast helium: 0 of 300 lost over 0.01 s and 0 of 200 over 0.03 s. Not checked by a whole-plant code. A first mistake, fixed before any result: without fixed currents the optimiser "saved" energy by weakening the whole field.
- 2026-12-21: **Correction.** Building the stellarator in CAD showed our plant widths were too small, because they left out how far the magnets swing outward (`reach` in magnets.json). The lower-force design is about 56 m wide, not 36. Chances of working are unchanged. The ring loads in SolidWorks as 40 separate magnets made from 5 shapes.
- 2026-12-22: **Dead end: stellarator magnets that swing out less.** The best coils reach out to almost twice the ring radius, which sets the plant's width (about 56 m). `coils.py` gained a limit on that reach and an optional floor on the plasma field (both new SIMSOPT objectives, gradients checked). Re-shaping the lower-force set with reach limits of 1.75 and 1.6 (from 1.96) kept the field shape and fast helium, but cut the field per amp by 22%, so the magnets must carry more current: peak field at the coils up 25 to 28%, stored energy up 15 to 28%. The chance of working fell at every width (at 50 m: 91% to 57% and 23%). Tighter limits, or holding the field strong, raised the field error to 0.5 to 1.2% and lost 20 to 31% of fast helium. A narrower plant needs a different plasma shape or more coils per section (focus step 3). The published champion is unchanged. Checked only inside SIMSOPT and our own models.
- 2026-12-23: **Stellarator magnets for a plasma at full pressure.** All earlier coil sets were designed for plasmas computed without pressure. `coils.py` can now design coils for a plasma at pressure, which makes its own field through its boundary: SIMSOPT's virtual casing finds that field and the coils cancel it. It matches the independent BNORM code within 1.2%. Tried the published 5%-pressure QH plasma of Landreman, Buller and Drevlak (2022), with 4 to 7 coils per section. Best: 6 coils per section with the force target (QH5-6-0.13-3.6-f0.01): field error 0.27%, coils swing out to 1.80 R instead of 1.96 R, 25% less stored energy per cubic metre of plasma, 0 of 200 fast helium lost in the full-pressure equilibrium (new `alphas_eq.py`). In the plant model it is about level with the champion (76/85/95/95% at 45/50/55/60 m against 76/91/96/94%), so the champion is unchanged. The 4% pressure limit was kept; the plasma's stability at 5% is unchecked. Checked only inside SIMSOPT and our own models.

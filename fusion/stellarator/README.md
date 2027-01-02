# Can twisted magnets hold a fusion plasma?

A stellarator shapes its magnets so the field alone holds the plasma. No large current has to be driven through it, so it avoids the tokamak's two worst habits: pulses that end and sudden crashes. We designed 17 magnet sets with [SIMSOPT](https://github.com/hiddenSymmetries/simsopt) for two published plasma shapes (Landreman and Paul, 2022): QA (two-fold) and QH (four-fold).

> **Warning (Dec 24, 2026):** the plasma shapes behind all our magnet sets fail the Mercier stability test at plant pressure (see "Stability at full pressure" below). Every chance of working on this page assumes a stable plasma.
>
> **Update (Dec 26):** they also fail the ballooning test at 4% pressure on every surface. The reshaped plasma below is stable to ballooning in its middle but not its outer third. See "Ballooning" below.
>
> **Update (Dec 27):** reshaping once more for ballooning lowered the edge growth in DESC but not in VMEC++, the second code. No shape is yet ballooning-stable at 4%. See "Reshaping again for ballooning" below.
>
> **Update (Dec 28):** the Dec 26 and 27 "VMEC++" ballooning numbers were wrong: the VMEC file had been refitted into DESC without re-solving, a fit that is 26 to 42% out of force balance. Read straight from VMEC++ (new `balloon_vmec.py`), both codes now agree: the reshaped plasmas are unstable only in their outer part at 4% pressure, and at 3% stable out to 80 to 90% of the radius, with only the outer edge unstable. See "Ballooning, checked properly" below.
>
> **Update (Dec 31):** the coils made for the stable shape were put through a free-boundary check (coils alone decide the edge). They make nearly the designed plasma, but the small differences make its outer part Mercier-unstable again. See "Do the coils really hold the stable plasma?" below.
>
> **Update (Jan 1, 2027):** lowering the pressure does not rescue it. With the same coils, the unstable outer zone grows from 78% of the flux outward at 3% pressure to 36% at 1%, because the coils give a shallower magnetic well than the designed plasma. See "Less pressure makes it worse" below.
>
> **Update (Dec 25):** reshaping the plasma can fix most of this. A reshaped QH plasma passes the test from 15% of the radius outward in two independent codes at 4% pressure, with its quasi-symmetry slightly *better*. No magnets have been made for it yet. See "Reshaping the plasma to pass" below.

## Correction: the plants are wider than we said (Dec 21, 2026)

Building the ring in CAD (`cad.py`) showed that our width left out how far the twisted magnets swing outward, to almost twice the ring radius. Every width written before this ("30 m", "34 m", "40 m", "35.7 m") is too small. Chances of working and ring radii are not affected, but a design we called 40 m wide is really about 60 m. At true widths:

| True width up to | QH-5-0.13-3.2 | (1.5 times the steel) | QH-5-0.13-3.2-f0.01, lower force | (1.5 times the steel) |
|---|---|---|---|---|
| 45 m | not run | | 78% | 22% |
| 50 m | 36% | 8% | 91% | 65% |
| 55 m | not run | | 96% | 48% |
| 60 m | 75% | 27% | 95% | 53% |
| 70 m | 88% | 32% | 98% | 70% |

The published lower-force design (13.8 m ring radius) is about 56 m wide and 26 m tall, with 0.17 m between its closest magnets and 1.19 m from magnet surface to plasma. Tables further down keep the old widths. Coils that swing out less are now worth looking for.

## Results

| Magnets | Field error | Fast helium lost | Best chance up to 30 m wide |
|---|---|---|---|
| Round, QA | 22% | 100% | not run |
| Round, QH | 38% | 100% | not run |
| QA-4-0.35-6 | 0.02% | 0 of 300 | 0% |
| QH-5-0.13-3.2 | 0.10% | 0 of 300 | 30% |
| QH-6-0.16-3.8 | 0.05% | 0 of 300 | 30% |

With QH-5-0.13-3.2 the chance rises to about 52% at 34 m and 76% at 40 m wide. "Chance" counts only the unknowns in this model.

## How much steel?

`frame.py` pushes every coil with its real magnetic force and finds the least steel that can hold the whole ring, then rebuilds it with coils that also bend. Steel is given as a multiple of stored energy / allowed stress (660 MPa).

| QH-5-0.13-3.2 | Steel |
|---|---|
| Our earlier assumption | 2 |
| Least possible with one thin layer of ties | 7.5 |
| Least possible with a deep lattice outside the coils | 3.5 |
| Same, with one gap in five opened for maintenance | 3.9 |
| Lattice doubled so that 95% of the coil stays within the limit when bending is counted | 7.1 |

So the total was badly underestimated. For the 40 m plant it means about 11,000 tonnes of steel at the very best and about 23,000 with bending. But three quarters of it sits outside the coils, where it does not take space from the blanket. The part wrapped round each coil comes out at 0.9 to 1.9, close to the 2 we assumed, so the chance of working barely moves.

Even the doubled lattice still has spots at up to 1.7 times the limit in the coils and 2.6 times in some ties, so it is not a finished structure. Making those spots thicker is the next job.

QH-5-0.13-3.2 also needs the least steel of all 17 sets. Three sets (QA-4-0.4-6.5, QA-4-0.45-7, QH-5-0.22-4.6) could not be held at all in the room they have.

**Checks.** Textbook rings match within 1%. The member forces add up to the magnetic load's own total within 0.1%. For five coils held at eight points, the independent 3-D code [coil-fem](https://github.com/lankef/coil-fem) gives a strain energy of 36.5 MJ against our 36.8, a largest movement of 42 mm against 37, and an average stress of 301 MPa against 328, once both grip the coils over about the same length.
### Magnets that push on themselves less (Dec 21, 2026)

`coils.py` can now also aim for less stored energy (SIMSOPT's `B2Energy`) or less force on the magnets (`LpCurveForce`, p = 4), as in [Hurwitz, Landreman, Huslage and Kaptanoglu (2025)](https://arxiv.org/abs/2410.09337). We started from a fresh copy of QH-5-0.13-3.2 (`-r`, which reproduces the old set: field error 0.10%, energy within 0.5%, steel 3.53 against 3.54) and re-shaped it with the currents held fixed, keeping the same limits. Chance is the best found up to that width, over 1,000 possible worlds, with the steel model above; "more steel" asks for 1.5 times the steel round each coil. Total steel is from `frame.py`, relative to `-r`.

| Magnets | Field error | Stored energy | Peak force | Total steel | Gap | Fast helium lost | Chance at 30 m (more steel) | at 40 m (more steel) |
|---|---|---|---|---|---|---|---|---|
| QH-5-0.13-3.2-r | 0.10% | 100% | 100% | 100% | 0.133 | 0 of 300 | 25% (2%) | 70% (11%) |
| -e0.001 | 0.11% | 95% | 95% | 100% | 0.131 | 0 of 300 | 26% (1%) | 80% (21%) |
| -e0.01 | 0.24% | 72% | 86% | 72% | 0.127 | 1 of 300 | 15% (1%) | 82% (23%) |
| -e0.03 | 0.36% | 60% | 81% | 63% | 0.118 | 1 of 300 | 19% (1%) | 77% (19%) |
| -f0.001 | 0.14% | 95% | 86% | 97% | 0.125 | 0 of 300 | 43% (7%) | 86% (31%) |
| **-f0.01** | 0.28% | 84% | 77% | 70% | 0.120 | 0 of 300 | **87% (34%)** | **96% at 35.7 m (56%)** |

What we learned:
- **Less force helps far more than less energy.** Cutting stored energy by 40% barely helped the plant, because the coils got there by hugging the plasma and each other, which leaves less room for blanket and steel. Cutting peak force by 23% lowered the strongest field at the magnet by about 16% (peak.py; SIMSOPT's own self-field calculation agrees on the direction), spread the coils further apart and cut the total steel by 30%. A stronger plasma field is then allowed, which keeps plasma pressure further from its limit.
- **The price is field quality and gap**, as the paper found: the field error rose from 0.10% to 0.28% and the coil-plasma gap shrank by 10%. Fast helium was still held: 0 of 300 over 0.01 s, and 0 of 200 over 0.03 s (three times longer). Real slowing down takes longer still and includes collisions, so losses could yet appear.
- Stored energy from SIMSOPT and from our own `energy.py` agree within 0.5% on every set; a round loop matches the textbook inductance and force formulas within 0.1%.

**Unchecked**: no whole-plant second code was run on these. PROCESS's stellarator model uses its own coil scalings and cannot take our coils.

Coil sets are saved compactly in `coilsets/` (`coils.save`, a few kB each; `framejson.py` adds their steel), with the runs in `designs.jsonl`, `alphas.jsonl` and `plant.jsonl`.

**What limited it was steel.** Before we counted the steel that holds the magnets together, the same search claimed 96% at 28 m. The virial theorem gives the least steel possible (stored energy / stress); we assume real structures need twice that. If they need half as much again, the 40 m design falls to about 16%. So the most useful next step is a real stress calculation, or a coil shape that stores less energy.

### Magnets that swing out less: tried, and it made things worse (Dec 22, 2026)

The best magnets swing out to almost twice the ring radius (reach 1.96 R), while the plasma ends at 1.125 R. That wasted room sets the plant's width, so `coils.py` gained a limit on how far any coil may reach from the machine's axis (`rmax`, a new SIMSOPT objective `CurveReach`), and optionally a floor on the field strength in the plasma (`hold_field`, objective `MeanField`). Both gradients are checked against finite differences, and the reach penalty against a hand-worked round coil (`test_coils.py`). We re-shaped the published lower-force set QH-5-0.13-3.2-f0.01 with each limit, keeping its force target and all other limits.

| Magnets | Reach | Field error | Field per amp | Peak field at magnet, per plasma tesla | Total steel | Fast helium lost | Chance at true width 45 / 50 / 55 / 60 m (1.5 times the steel) |
|---|---|---|---|---|---|---|---|
| -f0.01 (published) | 1.96 | 0.28% | 100% | 2.06 | 2.93 | 0 of 300 | 78 / 91 / 96 / 95% (22 / 65 / 48 / 53%) |
| -f0.01-w1.75 | 1.75 | 0.35% | 78% | 2.58 | 4.56 | 4 of 300 | 37 / 57 / 69 / 84% (6 / 10 / 19 / 31%) |
| -f0.01-w1.6 | 1.60 | 0.35% | 78% | 2.64 | 2.59 | 1 of 300 | 0 / 23 / 38 / 54% (0 / 1 / 5 / 9%) |
| -f0.01-w1.5 | 1.50 | 0.49% | 78% | | 3.99 | 60 of 300 | fails: loses fast helium |
| -f0.01-w1.4 | 1.41 | 0.92% | 78% | | | 91 of 300 | fails |
| -f0.01-w1.7h0.9 (field held at 90%) | 1.70 | 1.17% | 79% | | | 86 of 300 | fails |
| -f0.01-w1.6h0.9 | 1.60 | 1.17% | 79% | | | 93 of 300 | fails |

(A limit of 1.3 made the optimiser collapse the coils onto the plasma; it was not kept. Holding the field at 100% gave an 18% field error.)

What we learned:
- **Pulling the coils in weakens the field they make.** With the currents fixed, every reach limit cut the field in the plasma by about 22%. The plant then needs more current per tesla, so the field at the magnets rises by 25 to 28% and the stored energy by 15 to 28%. That costs more than the narrower ring saves: at every width the chance of working fell.
- **Forcing the field to stay strong ruins its shape.** Holding it at 90% or 100% gave field errors of 1.2% to 18%, and then about 30% of fast helium escapes.
- **Fast helium sets a sharp edge.** Field errors up to 0.35% kept it (0 to 4 of 300 lost); 0.49% lost 20%.

So, for this plasma shape and five coils per section, re-shaping the coils to swing out less is a **dead end**. The wide swing is how these coils make a strong, accurate field with little force. A narrower plant needs a different plasma shape or more coils per section (focus step 3), not tighter limits on these coils. Checked only within SIMSOPT (fields, forces, particle orbits) and our own steel and plant models; no whole-plant second code.

### A plasma shape made for full pressure, with 5 and 6 coils per section (Dec 23, 2026)

Every set above was designed for plasmas computed without pressure, while the plant runs them at 4%. So we tried a published shape that was computed *at* full pressure: the four-fold quasi-helical plasma of [Landreman, Buller and Drevlak (2022)](https://arxiv.org/abs/2205.02914) ("QH5": 5% average pressure, its own bootstrap current included, aspect 6.5, so fatter than QH's 8). A plasma at pressure carries currents that make their own field, so the coils must cancel that field through the boundary instead of making none. `coils.py` now does this (`target()`): SIMSOPT's virtual-casing calculation finds the plasma's field, and the coils are scored on what is left. **Check:** that field matches the file from the independent BNORM code within 1.2% (rms), same shape (correlation 0.9999) and same size within 0.3% (`test_coils.py`).

The magnets were designed from round coils (`scan.py`, same gap 0.13 R and spacing as QH) with 4 to 7 coils per section, and the best two re-shaped for less force (`-f0.01`, as for QH). Fast helium can no longer be followed in the coils' field alone, because at full pressure the plasma's own field matters, so `alphas_eq.py` follows it in the VMEC equilibrium itself (Boozer coordinates). Chance is at true width, 1,000 worlds, best of 3 searches; in brackets, 1.5 times the steel round each coil.

| Magnets | Field error | Reach | Stored energy at 1 m, 1 T | Peak force | Total steel | Fast helium lost | Chance at 45 / 50 / 55 / 60 m (1.5 times the steel) |
|---|---|---|---|---|---|---|---|
| QH-5-0.13-3.2-f0.01 (published) | 0.28% | 1.96 | 1.85 MJ | 155 kN/m | 2.93 | 0 of 300 | 76 / 91 / 96 / 94% (41 / 66 / 48 / 48%) |
| QH5-5-0.13-3.6 | 0.14% | 1.84 | 2.39 MJ | 265 kN/m | 4.15 | 0 of 200* | not run |
| QH5-6-0.13-3.6 | 0.13% | 1.82 | 2.32 MJ | 216 kN/m | 3.94 | 0 of 200* | 67 / 80 / 91 / 94% (17 / 29 / 49 / 57%) |
| QH5-5-0.13-3.6-f0.01 | 0.24% | 1.92 | 2.18 MJ | 167 kN/m | 4.24 | 0 of 200* | 55 / 71 / 86 / 90% (9 / 18 / 36 / 45%) |
| **QH5-6-0.13-3.6-f0.01** | 0.27% | 1.80 | 2.11 MJ | 164 kN/m | 3.11 | 0 of 200* | 76 / 85 / 95 / 95% (19 / 43 / 54 / 49%) |

\* In the full-pressure equilibrium over 0.01 s, without collisions; the paper reports about 2% or less with collisions over the full slowing-down time. To check that losses are caught at all, helium started near the edge (s = 0.9) lost 20 of 50 in 0.002 s. The 4% pressure limit was kept, although this plasma was computed at 5%: whether it is stable there has not been checked (the paper says so too).

What we learned:
- **The full-pressure plasma is about as good, not better, in our plant model.** Its plasma is 50% bigger for the same ring, and its magnets store about 25% less energy per cubic metre of plasma and swing out less (1.80 R instead of 1.96 R). But the plant comes out at about the same chance per width: better at 55 m, worse at 50 m and with more steel. Differences of a few percent are within the search's scatter.
- **Six coils per section beat five here**: lower force and field error at the start, and after the force target a third less steel round the ring (3.11 against 4.24).
- **The gain is realism, not size**: these magnets make the field of a plasma that exists at full pressure with its own current, where the older sets were designed for a plasma without pressure. The published champion is unchanged.

Checked inside SIMSOPT (fields, forces, virtual casing against BNORM, orbits in the equilibrium) and our own steel and plant models; no whole-plant second code.

### Stability at full pressure, and magnets built slightly wrong (Dec 24, 2026)

Focus step 4. Two new tools: `stability.py` (Mercier test with [DESC](https://github.com/PlasmaControl/DESC), a second equilibrium code) and `errors.py` (random build errors on every coil, as in SIMSOPT's stochastic coil example).

**1. The plasma shapes fail the Mercier stability test.** The Mercier test asks whether small "interchange" ripples grow on each magnetic surface; a positive number means stable. It is a necessary test, not a full one (ballooning and global modes are separate).

| Plasma | Pressure | Code | Unstable share of the radius |
|---|---|---|---|
| W7-X (published, built to pass) | 4.5% | VMEC's own, and DESC on the same equilibrium | 0% (both) |
| W7-X boundary re-solved by DESC, no net current | 4% | DESC | 16% (only at the axis and the very edge) |
| QH5 (full-pressure shape of our second-best magnets) | 5% | VMEC's own, and DESC on the same equilibrium | 95% to 100% (both) |
| QH (shape of the published champion), solved by DESC with no net current | 2, 3, 4, 5% | DESC | 100% at every pressure |
| same, at 4% with three pressure shapes (linear, QH5's, W7-X's) | 4% | DESC | 100% for all three |

On the two published equilibria DESC and VMEC agree in sign on every surface and in size within a factor of 2 (`test_stability.py`). The QH result is converged: going from resolution 6 to 8 cut the force error from 0.13% to 0.009% and moved the numbers by about 5%. As a test of the solving step itself, DESC re-solved W7-X's boundary at 4% with its own pressure shape and no net current: stable from s = 0.15 to 0.9, unstable only right at the axis and the very edge, where that run is least accurate (force error 0.29%, because W7-X needs finer resolution than 8). So the method does find a stable plasma when there is one, though it is rough near the axis and edge.

Why: the QH shapes have a magnetic well (good), but their twist hardly changes with radius (almost no magnetic shear), so nothing outweighs the destabilising "geodesic" part, which grows with pressure. The paper that published QH5 says its stability was not checked.

How bad is that? The Large Helical Device ran at about 4% pressure with its edge in the Mercier-unstable range and did not collapse, but confinement got gradually worse as pressure rose ([Watanabe et al., IAEA FEC](https://www-pub.iaea.org/MTCD/Meetings/PDFplus/fusion-20-preprints/EX_3-3.pdf)). Our QH plasmas are unstable across the whole radius, not only the edge, which is worse. **We did not change the plant model** (4% pressure limit kept), because there is no published way to turn "Mercier-unstable" into a pressure limit for this shape. But the stellarator chances in the tables above assume a stable plasma, and for these shapes that is now in doubt. The next magnets should be designed for a plasma that passes this test (W7-X's 5% shape is in SIMSOPT's test files and passes it).

**2. Magnets built slightly wrong.** Each coil gets two smooth random shape errors, one shared by every copy of a coil shape and one of its own, each with standard deviation sigma (per metre of ring radius; SIMSOPT's example uses 0.001) and a correlation length of 0.5. Field error is over the whole ring; fast helium as in `alphas.py` but in the full, non-symmetric field, 200 particles, 0.01 s.

| Magnets | Sigma (mm on a 13.8 m ring) | Field error, perfect | Field error, 3 to 8 builds | Fast helium lost |
|---|---|---|---|---|
| QH-5-0.13-3.2-f0.01 (champion) | 0.0005 (7 mm) | 0.27% | 0.28 to 0.29% | 0, 0, 0 of 200 |
| | 0.001 (14 mm) | | 0.30 to 0.33% | 0, 2, 1 of 200 |
| | 0.002 (28 mm) | | 0.38 to 0.46% | 6, 7, 8 of 200 |
| QH-5-0.13-3.2-r (before the force target) | 0.0005 / 0.001 / 0.002 | 0.10% | 0.12-0.13 / 0.16-0.19 / 0.26-0.34% | not run |
| QH5-6-0.13-3.6-f0.01 | 0.0005 / 0.001 / 0.002 | 0.27% | 0.28-0.29 / 0.31-0.34 / 0.40-0.48% | not run |

Checks: perfect coils give the same field error over the whole ring as over one half-section (within 2%, also for the full-pressure shape whose wanted field is rebuilt round the ring); with the same random draw, coil shifts scale exactly with sigma; and the added field error (in quadrature) doubles when sigma doubles (0.08, 0.16, 0.32% for the champion). With perfect coils the non-symmetric tracer loses 0 of 100, like the symmetric one.

What we learned: errors of about 7 mm barely matter. Around 14 mm the champion starts to lose a little fast helium (up to 1% in 0.01 s), and around 28 mm it loses 3 to 4% in 0.01 s, which would grow over a full slowing-down time. So **the champion needs its coils built and placed to roughly 1 cm or better** on a 13.8 m ring. The lower-force coils are not more sensitive than the old ones: the same errors add about the same field error. Not checked: magnetic islands (which these errors can open), and errors in coil currents.

## Reshaping the plasma to pass (Dec 25, 2026)

Ricardo's idea is that the right magnet shapes can make a stable plasma. The magnets set the shape of the plasma's edge, so the honest first test is: is there an edge shape that passes the Mercier test and still keeps the helium-holding (quasi-helical) symmetry? `stable_qh.py` asks DESC to change the edge of the Landreman-Paul QH plasma to push the Mercier number above zero on every surface, while keeping the symmetry and the aspect ratio (8). Pressure 4%, no plasma current, field 5.86 T. Then the result is checked twice: re-solved more finely in DESC, and solved from scratch by a second code, VMEC++.

| Plasma | Unstable surfaces (of 19) | Quasi-symmetry error | Checks |
|---|---|---|---|
| Landreman-Paul QH (behind our magnets) | 19 | 0.017 | DESC |
| First reshape, `qh_w30` (coarse, 6 modes) | 2 in its own run | 0.013 | **failed both checks**: DESC finer 19 of 19, VMEC++ 19 of 19 (but 30 times closer to passing) |
| Second reshape, `qh_r8` (8 modes, safety margin) | 0 in its own run | 0.012 | DESC finer (10 modes): **0 of 19**. VMEC++ (101 surfaces): **2 of 19**, the two nearest the centre (s = 0.05, 0.1) |

qh_r8: stable from 15% of the radius outward in both codes. Between 30% and 90% of the radius they agree on the size of the Mercier number within 8 to 22%; nearer the centre they disagree more, and at the very centre on its sign, so it is not fully confirmed. The margin is thin: at mid-radius it is about a fifteenth of how far the original shape was from passing. Its edge is saved as a VMEC input in `shapes/input.qh_r8_stable_beta4`.

What this does and does not show:
- **Lesson:** the first reshape looked stable only because it was solved too coarsely. Every stable answer must now be repeated at finer resolution and by VMEC++ (`test/stellarator.test.js` enforces this for the README).
- Mercier is only the first, local test. Ballooning modes, global kink modes and turbulence (see the Breakthrough watch in `../RESEARCH.md`: kinetic ballooning turbulence can appear well below the MHD limit) are not tested.
- Fast-helium losses in this new shape have not been followed. Only the symmetry error, which usually tracks them, is known.
- The plant model and `champion.json` are unchanged: the champion's magnets were made for the old shape. **Next:** design magnets for `qh_r8` with `coils.py`, follow fast helium in it, and add DESC's ballooning test.

## Ballooning: the second stability test (Dec 26, 2026)

Focus step 4 continued. Mercier (above) asks about ripples spread round a whole surface. **Ballooning** modes are ripples stretched along the field lines that bulge out where the field line curves the wrong way, driven by how steeply the pressure falls. `ballooning.py` uses DESC's ideal-ballooning solver (method of Gaur and colleagues, [doi:10.1017/S0022377823000107](https://doi.org/10.1017/S0022377823000107), as cited in DESC's source; the paper itself was not opened): on each surface it follows 16 field lines for 3 turns and reports the largest growth number, lambda. **Above zero means unstable.** Pressure 4%, no plasma current.

| Plasma | Equilibrium from | Unstable surfaces (of 8, from 20% to 90% of the radius) | Largest lambda |
|---|---|---|---|
| Landreman-Paul QH with no pressure (sanity check) | VMEC (published file) | none | below zero everywhere, as it must be |
| Landreman-Paul QH, the shape behind our champion magnets | DESC, resolution 8 | **all 8** | 0.034 (edge), 0.004 (middle) |
| Reshaped `qh_r8` (passes Mercier, Dec 25) | DESC, resolution 8 | 3: at 70, 80, 90% | 0.0057 (edge); middle stable |
| | VMEC++ (second equilibrium code) | 3: at 40, 50 and 90% (the 40 and 50% ones barely: 0.0001 to 0.0003) | 0.13 (edge) |
| W7-X at 4.5% (published, built for stability) | VMEC (published file) | 6: from 40% outward | 0.038 (edge) |

Checks: with no pressure every surface is stable; **not yet repeated at finer resolution** (resolution 10 ran out of memory twice on this 8 GB machine, and a third try was still solving after 30 minutes), so the `qh_r8` verdicts are not confirmed the way Mercier was; following the field lines for 5 turns instead of 3, or with twice as many points, moves lambda by under 3% at the unstable surfaces and changes no verdict; splitting the field lines into groups (to fit in memory) gives the same numbers.

What this says:
- **The champion's plasma shape fails ballooning too**, on the whole radius, as it failed Mercier. `champion.json` now carries both warnings.
- **Reshaping for Mercier also helped ballooning a lot**: the middle of `qh_r8` is stable in DESC, and the growth at the edge is about 6 times smaller than the original's. Ricardo's idea (shape decides stability) holds up here, but only partly: the outer third is still unstable in DESC, and the two equilibrium codes disagree on which inner surfaces are marginal.
- **A warning about the yardstick:** run the same way, W7-X, which was designed to be stable near this pressure, also comes out ballooning-unstable from 40% of the radius outward. Either W7-X really is ballooning-unstable there in the ideal-MHD sense (ideal ballooning is a strict test, and real plasmas often survive past it), or reading a VMEC file into DESC is not accurate enough near the edge. We have not settled which. So these numbers are best used to compare shapes with each other, not as a pass mark.
- Ballooning instability is also what feeds the kinetic-ballooning turbulence in the Breakthrough watch (Wright and Faber), so a shape with less ballooning drive should also be better for turbulence. Not tested.

Not checked by a separate ballooning code (COBRAVMEC or similar is not installed); the second check here is only a second equilibrium code. The plant model is unchanged. **Next:** reshape `qh_r8` again with DESC's ballooning objective added at 70 to 90% of the radius, keeping Mercier and quasi-symmetry; then design magnets for the result.

## Reshaping again for ballooning: helped in one code, not in the other (Dec 27, 2026)

Focus step 4 continued. `ballooning_qh.py` started from `qh_r8` and let DESC change the boundary again, now with DESC's ballooning objective (lambda at most zero at 70, 80 and 90% of the radius, 4 field lines, 3 boundary-mode steps, 24 minutes), while keeping quasi-symmetry, Mercier (at least 1e-5 on 9 surfaces) and the aspect ratio. Pressure 4%, no plasma current. The result, `qh_b8`, was then tested the same way as yesterday (8 surfaces, 16 field lines), and re-solved in VMEC++ as a second equilibrium code.

| Largest ballooning lambda (above zero = unstable) at radius | 20% | 30% | 40% | 50% | 60% | 70% | 80% | 90% |
|---|---|---|---|---|---|---|---|---|
| `qh_r8`, DESC | stable | stable | stable | stable | stable | 0.0001 | 0.0012 | 0.0057 |
| `qh_b8`, DESC | stable | stable | stable | stable (barely) | **0.0002** | 0.0003 | 0.0005 | **0.0007** |
| `qh_r8`, VMEC++ (Dec 26) | stable | stable | 0.0001 | 0.0002 | stable | stable | stable | 0.13 |
| `qh_b8`, VMEC++ | stable | stable | 0.0011 | 0.0017 | 0.0003 | stable | stable | **0.26** |

- In DESC the edge growth fell about 8 times, but the unstable zone spread inward from 70% to 60% of the radius (4 unstable surfaces instead of 3), because the optimiser only watched 70 to 90%.
- *(Corrected Dec 28: the VMEC++ rows in this table came from a refit that was far out of force balance. Read properly, VMEC++ agrees with DESC; see "Ballooning, checked properly".)*
- **VMEC++ does not confirm it:** there the edge got twice as bad and the middle (40 to 60%) became more unstable. VMEC++ also finds `qh_b8` Mercier-unstable inside 20% of the radius (DESC: stable everywhere).
- Quasi-symmetry was kept (error 0.0120 before and after); the twist of the field lines rose from about 1.24 to 1.33 turns per turn.
- Including 50 and 60% of the radius with more field lines needs about 10 GB and ran out of memory on this 8 GB machine.

**Verdict:** no shape of ours is yet stable to ballooning at 4% pressure, and the two equilibrium codes disagree too much near the edge to trust small gains. Ricardo's idea that shaping decides stability is still supported for Mercier, but for ballooning this run did not show a clear gain. A published DESC study (Gaur and colleagues 2025, see Breakthrough watch in `fusion/RESEARCH.md`) also found helical shapes like ours the hardest to stabilise at high pressure. **Next:** find out why DESC and VMEC++ disagree at the edge (finer radial grids in both, or a third code), and try the same reshape at 3% pressure, which may be the honest limit for a QH shape. The plant model and the champion are unchanged.

## Ballooning, checked properly: the two codes agree, and 3% pressure nearly passes (Dec 28, 2026)

Focus step 4 continued. Why did DESC and VMEC++ disagree so much at the edge (Dec 26, 27)? Because the "VMEC++" numbers were not really VMEC++'s. They came from reading the VMEC++ file into DESC, which refits it, and DESC's own documentation says such a fit "is not expected to be in force balance". `refit_check.py` measured it: for `qh_r8` the refit is **42% out of force balance** at DESC's default resolution, and still 34% and 26% at two and three times the radial resolution, while its edge lambda jumped from 0.13 to -0.001 to 0.0075. Those numbers meant nothing, and the same applies to the W7-X "yardstick" of Dec 26.

So `balloon_vmec.py` solves the same ideal-ballooning equation straight on VMEC's own surfaces (field-line geometry from SIMSOPT's `vmec_fieldlines`, the equation in SI units, 16 field lines, 15 ballooning angles, 3 turns, no refit). **Checks:**
- With no pressure every surface is stable.
- On one and the same DESC equilibrium (`qh_r8`, written out by DESC as a VMEC file), it agrees with DESC's own solver in sign at every surface where either is clearly away from zero, and in size within about 30%: 0.0042 against 0.0057 at 90% of the radius, 0.00087 against 0.00125 at 80%.
- Published W7-X at 4.5% pressure comes out **stable on every surface** (the refit had said unstable from 40% outward). Raising its pressure on the same boundary in VMEC++ makes it unstable at 6.0% (from 50 to 70% of the radius) and more so at 6.9%. That matches an independent study with the COBRA code, which found W7-X ballooning-unstable above about 5% ([Zhou, Aleynikova, Liu and Ferraro, arXiv 2404.01966](https://arxiv.org/html/2404.01966v2)). So the yardstick works.
- VMEC++ with 101 or 201 radial surfaces gives the same lambdas within 1%.

**Results** (largest lambda; above zero is unstable; DESC is its own equilibrium at resolution 8, VMEC++ is solved from the same boundary with 201 surfaces):

| Plasma, pressure | Code | 20-50% | 60% | 70% | 80% | 90% | 95% |
|---|---|---|---|---|---|---|---|
| `qh_r8`, 4% | DESC | stable | stable | 0.0001 | 0.0012 | 0.0057 | |
| | VMEC++ | stable | stable | 0.00001 | 0.0009 | 0.0036 | |
| `qh_b8`, 4% | DESC | stable | 0.0002 | 0.0003 | 0.0005 | 0.0007 | |
| | VMEC++ | stable | 0.00002 | 0.0003 | 0.0009 | 0.0018 | |
| `qh_r8`, 3% | VMEC++ | stable | stable | stable | stable | stable (barely) | **0.0005** |
| | DESC | stable | stable | stable | stable | **0.0003** | **0.0015** |
| `qh_b8`, 3% | VMEC++ | stable | stable | stable | stable | stable (barely) | 0.00001 |
| `qh_r8` and `qh_b8`, 2% | VMEC++ | stable | stable | stable | stable | stable | stable |

What this says:
- **The two codes now tell the same story.** Reshaping for ballooning (`qh_b8`) halved the edge growth in VMEC++ (8 times in DESC) but spread the unstable zone in from 70% to 60% of the radius in both. Neither shape is ballooning-stable at 4%.
- **At 3% pressure the reshaped plasma is stable from the centre out to 80% of the radius in both codes**; the edge is still unstable (DESC from 90%, VMEC++ from 95%, where 90% is only just stable). At 2% both shapes are stable everywhere tested (VMEC++ only). At 3%, VMEC++ also finds `qh_r8` Mercier-stable from 10% of the radius outward (only the point nearest the axis fails, as at 4%). So for these shapes the honest pressure limit is about 3%, not the 4% the plant model assumes.
- Ricardo's idea, that the right shape makes the plasma stable, holds up better than yesterday's verdict said: the original shape fails the Mercier test on every surface even at 2% (Dec 24) and ballooning on every surface at 4% (Dec 26), while the reshaped one passes Mercier and is ballooning-stable out to 80% of the radius at 3% in both codes. It did not reach the 4% the plant was designed for.

**What a 3% limit does to the plant** (a sensitivity run only; the model was not changed, because these shapes have no magnets yet and the 3% result is not yet confirmed at finer resolution): with the champion magnets and the pressure limit and its spread centred on 3% instead of 4%, the best chance at true widths of 45 / 50 / 60 / 70 m falls from 76 / 91 / 94 / 98% to 57 / 82 / 94 / 96%. So roughly 5 m more width for the same chance. Whole-plant second code (PROCESS): not run, so this is unchecked.

Not tested: global (kink) modes, finer DESC resolution (resolution 10 runs out of memory here), turbulence, and magnets for these shapes. **Next:** design coils for `qh_r8` at 3% with `coils.py` (virtual casing), follow fast helium in it, and try a reshape that targets 85 to 95% of the radius at 3% to clear the last unstable edge.

## Fast helium over its whole slowing-down time, with collisions (Dec 29, 2026)

Until now fast helium was followed for only 0.01 s without collisions. Real 3.5 MeV helium takes about 0.1 to 0.2 s to slow down, and collisions both drain its energy and turn it, which can knock a trapped particle onto an orbit that leaves. New `slowing.py` adds the standard collision physics (speed lost to electrons and ions, Stix 1972; pitch-angle scattering on ions, Monte Carlo rule of Boozer and Kuo-Petravic 1981) and `alphas_slow.py` alternates it with SIMSOPT's collisionless orbit tracer every 2 ms, from birth (spread by the D-T fusion rate) until a particle leaves (lost) or falls below 100 keV (kept). Other sizes are reached by rescaling (an orbit in a field scaled by length L and strength K is the orbit of a particle with L*K times the charge, with time stretched by L).

Checks of the collision part (`test_slowing.py`, exact or textbook): critical energy 32.8 times the electron temperature against the textbook 33 (14.8 A [sum n Z^2/(n_e A)]^(2/3)), slowing-down time within 1% of Wesson's formula, energy steps compose exactly, and the random turning gives the exact Legendre decay rates (first and second order) to 0.3%, settled for 2 ms and 0.5 ms steps.

| Plasma | Size (R, minor radius, field) | Profiles | Helium lost before slowing down | Published (code ANTS) |
|---|---|---|---|---|
| QH5, 5% pressure (Landreman, Buller and Drevlak 2022) | 11.1 m, 1.70 m, 5.86 T | as the paper: n_D = n_T = 2e20 (1 - s^5), T = 12 keV (1 - s) | 0 of 400 (under 0.75% at 95% confidence) | "about 2% or less"; QH shapes below ITER's ~1% |
| Champion's QH plasma (no pressure), at the champion's size | 13.8 m, 1.73 m, 7.05 T | same shapes scaled to the champion's averages (2.23e20, 6.55 keV) | 0 of 400 (under 0.75%) | |
| QH5 at half size | 5.5 m, 0.85 m, 5.86 T | as the paper | 1 of 300 (0.3%; 0.07% of the energy) | |
| QH5 at quarter size | 2.8 m, 0.43 m, 5.86 T | as the paper | 0 of 120 with 2 ms kicks; 4 of 120 (3%, 0.3% of the energy) with 1 ms kicks | |

What this means: helium confinement over the full slowing-down time, collisions included, is not the problem for these QH shapes, and the published result is reproduced with an independent method (our tracer and collision model against the ANTS code). Even at half size the losses stay well under 1%; at quarter size (R 2.8 m) losses of a few per cent begin to appear. The two kick lengths disagree there (0 against 4 of 120, the same births): that could be chance (about a 1-in-10 result if the true loss is 2%), but step convergence has not been shown where losses occur, so small-size numbers are rough. Caveats: the champion's helium was followed in the plasma computed without pressure (the plant assumes 4%, and the QH plasma is not stable there: see above); energy diffusion, electron deflection, the electric field, and coil build errors are left out; Boozer angles at birth are uniform, not weighted by volume; and 100 keV as "thermalised" (losses below it were not counted). Each case is 300 to 400 particles, so losses below about 0.5% cannot be resolved.

## Magnets for the plasma shape that is stable at 3% pressure (Dec 30, 2026)

Focus step 4 continued. Until now the only plasma shape that passed the stability tests (`qh_r8`: Mercier-stable, and ballooning-stable out to 80% of the radius at 3% pressure in both DESC and VMEC++, Dec 25 to 28) had no magnets. This run designed them, to test Ricardo's idea directly: can real coils make the shape that keeps the plasma stable?

The plasma was solved again in VMEC++ at 3% pressure (`shapes/input.qh_r8_stable_beta3`: the Dec 25 shape with its pressure scaled by 0.75; VMEC++ gives 2.99%, no plasma current, R 14.0 m, minor radius 1.75 m, 4.8 T on axis). `coils.py` now knows it as `QHR3` (the coils cancel the plasma's own field through its edge, found with virtual casing, as for QH5 on Dec 23). Same settings as the QH5 sets: coils at least 0.13 R from the plasma, at most 3.6 R long, then re-shaped for less force (`-f0.01`).

| Magnets | Field error (average / worst) | Reach | Stored energy at 1 m, 1 T | Peak force | Average force |
|---|---|---|---|---|---|
| QHR3-5-0.13-3.6 | 0.24% / 1.3% | 1.83 | 2.28 MJ | 178 kN/m | 78 kN/m |
| QHR3-6-0.13-3.6 | 0.27% / 1.5% | 1.82 | 2.21 MJ | 205 kN/m | 65 kN/m |
| QHR3-5-0.13-3.6-f0.01 | 0.34% / 1.7% | 2.00 | 2.02 MJ | 158 kN/m | 76 kN/m |
| **QHR3-6-0.13-3.6-f0.01** | 0.32% / 1.5% | 1.88 | 1.81 MJ | 154 kN/m | 58 kN/m |
| for comparison: QH-5-0.13-3.2-f0.01 (published shape, plant champion's kind) | 0.28% | 1.96 | 1.85 MJ | 155 kN/m | |
| for comparison: QH5-6-0.13-3.6-f0.01 (published 5% shape) | 0.27% | 1.80 | 2.11 MJ | 164 kN/m | |

What this says (SIMSOPT only):
- **Yes, coils can make the stable shape, about as easily as the unstable ones.** The best set, six coils per section re-shaped for less force, matches the wanted field to 0.32% on average, with less stored energy and force than the QH5 set and about the same as the published QH set, and it swings out a little less than that one (1.88 R against 1.96 R). Six coils again beat five.
- **Field accuracy is close to the line that matters for fast helium**: in earlier sets, errors up to 0.35% kept the helium and 0.49% lost 20% (Dec 22). At 0.32% this set is just inside; it has not been tracked with helium yet.
- The plasma is a little slimmer (aspect 7.8 against 6.5 for QH5), so per cubic metre of plasma these magnets store more energy than QH5's. The plant chance was **not** computed: the plant model still assumes 4% pressure for every stellarator, and these magnets are meant for 3%. Putting a per-shape pressure limit into `plant.js` is the step that would show what this does to size and chance; the Dec 28 sensitivity run suggests about 5 m more width for the same chance.

**Second-code check, attempted and not passed yet.** `freeb.py` builds the coils at full size and current, writes their field on a grid with SIMSOPT, and solves the plasma again in VMEC++ in free-boundary mode, where only the coils and the plasma's pressure decide the edge. That would show whether these coils really hold this plasma. The set-up is checked (`test_freeb.py`: the coils make the plasma's field strength within 3%, pointing the way VMEC expects, with 0.5% field through the edge; in a separate trial VMEC++ refused the run with the coil current reversed, as it should). But the free-boundary solve did not settle: started cold it stalled, started from the fixed-boundary answer it broke (self-crossing surfaces), and with a gentler step it ran 40,000 iterations with the force imbalance stuck near 5% (grid of 64 and of 128 points across). We do not know yet whether this is a set-up problem (VMEC free-boundary runs on strongly shaped plasmas are known to be delicate) or a sign that the coils do not hold this plasma at 3%. **So these magnets are unchecked by a second code.** Next: repeat `freeb.py` on a case known to work (the QH5 plasma with its published coils, or W7-X from SIMSOPT's test files) to find out which; then follow fast helium in the best set and put a per-shape pressure limit into the plant model.

## Do the coils really hold the stable plasma? Free-boundary check (Dec 31, 2026)

Focus step 4, second-code check of the Dec 30 magnets. First we tested the method on a case known to work: W7-X's real coils (SIMSOPT's `get_w7x_data`, standard configuration) and SIMSOPT's W7-X input, put through exactly the same route (coil field written on a grid by SIMSOPT, plasma solved free-boundary in VMEC++). It settled in about 10 seconds: twist of the field lines (iota) 0.849 at the axis and 0.967 at the edge against 0.845 and 0.965 in the fixed-boundary run, volume within 0.01%, edge moved at most 3.9% of the minor radius (`freeb_w7x.py`, now part of `test_freeb.py`). **So the method works; the Dec 30 failure was a settings problem, not proof that the coils fail.**

With a finer field grid (96 points across, 36 planes per section) and lower plasma resolution (6 poloidal and 6 toroidal harmonics), the free-boundary solve now settles for **QHR3-6-0.13-3.6-f0.01** at 3% pressure:

| | Designed (fixed edge) | Made by the coils (free edge) |
|---|---|---|
| Pressure | 2.99% | 2.99% |
| Twist (iota) at axis / edge | -1.238 / -1.253 | -1.211 / -1.243 |
| Plasma volume (at the 14 m size) | 847.2 m³ | 846.7 m³ |
| Edge moved | | 3.9% of the minor radius on average, 12.6% at most (W7-X: 1.5% and 3.9%) |
| Mercier-unstable (VMEC's own test) | inner 14% of the flux (at this coarse resolution; 5% at full resolution) | inner 8% **and the outer part, 78 to 98% of the flux** |
| Ballooning-unstable (`balloon_vmec.py`) | at 90% of the radius (as at full resolution, Dec 28) | from 85% of the radius outward (checked at 85, 90, 95%) |

The result is the same with 25 and 51 surfaces. But it does **not** settle at 7 or 8 harmonics (force residual stuck near 1%, or self-crossing surfaces), and the other set without the force target (QHR3-6-0.13-3.6) did not settle at all. So this is a first, coarse answer.

What it says:
- **The coils do make nearly the plasma they were designed for**: same pressure, volume within 0.1%, twist within 2%. Ricardo's idea holds at this level: shaped coils can make a plasma shape that was designed to be stable.
- **But not quite accurately enough to keep it stable at the edge.** The coils' small field error (0.32%) moves the edge by up to an eighth of the minor radius, and that is enough to make the outer part Mercier-unstable again; the ballooning-unstable edge grows a little, from 90% to 85% of the radius. The designed shape was itself only marginal there (Dec 28: edge ballooning-unstable). Stability margins of a few per cent are wiped out by coil errors of a few tenths of a per cent.
- Next: get the solve to settle at full resolution (smaller steps, more surfaces in stages), then design coils with the stability of the free-boundary plasma as a target (a "single-stage" design, where coils and plasma are optimised together), or aim for a shape with more margin, for example 2.5% pressure.

Checked with VMEC++ (second equilibrium code) against SIMSOPT's coil design. No PROCESS run: the plant model was not changed, and it still assumes 4% pressure for every stellarator.

## Less pressure makes it worse: the coils' magnetic well is too shallow (Jan 1, 2027)

Focus step 4 continued. Yesterday's free-boundary check found the coils' plasma Mercier-unstable in its outer part at 3% pressure. The obvious fix is to run at lower pressure and accept a bigger plant. We tested that with the same coils (QHR3-6-0.13-3.6-f0.01, same currents) in VMEC++ free-boundary mode, each time comparing with the designed shape solved at the same pressure.

Started from the designed shape at each pressure, as yesterday, VMEC++ settled at 2.5% but not at 2% or 1.5% (even with smaller steps). So `freeb.py` can now lower the pressure step by step (`FREEB_STEPS`), each solve starting from the one before. **Check:** at 2.5% both routes give the same plasma (pressure, volume and twist within 0.02%, the same unstable surfaces), so the answer does not depend on the path (`test_freeb_steps.py`). The 3% case repeats yesterday's numbers exactly.

| Pressure (volume average) | Edge moved (mean / most, share of minor radius) | Mercier-unstable, designed shape | Mercier-unstable, made by the coils | Magnetic well, designed / coils |
|---|---|---|---|---|
| 3.0% | 3.9% / 12.6% | inner 14% of the flux only | inner 8%, and **78 to 98%** | 4.3% / 4.3% |
| 2.5% | 3.9% / 12.5% | inner 14% | inner 8%, and **76 to 98%** | 3.8% / 3.6% |
| 2.0% | 3.9% / 12.6% | inner 14% | inner 8%, and **70 to 98%** | 3.2% / 2.9% |
| 1.5% | 4.0% / 12.7% | inner 14% | inner 8%, and **54 to 98%** | 2.6% / 2.3% |
| 1.0% | 4.1% / 12.8% | inner 18% | inner 10%, and **36 to 98%** | 2.0% / 1.6% |

What it says:
- **Less pressure makes the coils' plasma less stable, not more.** The designed shape stays Mercier-stable outside its centre at every pressure, but the one the coils actually make loses its outer part, and more of it as the pressure falls.
- **Why:** the Mercier test is a balance between the magnetic well (the field growing outward, which holds the plasma) and a destabilising term that grows with pressure. In this shape much of the well is dug by the plasma's own pressure: it deepens from about 2% at 1% pressure to 4.3% at 3%. VMEC's breakdown shows the well and the destabilising term nearly cancelling at the edge. The coils give a shallower well than designed, and the gap matters more as the pressure falls: 2% shallower at 3% pressure, 17% at 1% (1.6% against 2.0%), and about 30% when extrapolated to no pressure (about 0.9% against 1.35%).
- **What this means for Ricardo's idea:** shaped coils can make a plasma that is stable, but only if the coils reproduce the shape's magnetic well with margin. These coils match the wanted field to 0.32% on average, and that is not enough. A real machine would also have to pass through low pressure every time it starts up. (Mercier instability at low pressure is a weak drive; LHD ran with Mercier-unstable regions and lost confinement only gradually, so this is a warning, not proof of failure.)
- **Next:** design coils with the magnetic well of the coil-made plasma as a target (SIMSOPT with VMEC in the loop, a "single-stage" design), or start from a shape whose well does not depend on pressure (a deeper vacuum well). Lowering the pressure limit in the plant model would not help this shape.

Also tried: the two five-coil QHR3 sets, which did not settle at 3% (self-crossing surfaces), so they stay unchecked. Resolution is still coarse (6 harmonics, 51 surfaces), no second stability code was run on the coil-made plasmas (DESC would have to refit them, which the Dec 28 check showed is not in force balance), and the plant model and champion are unchanged. No PROCESS run: nothing in the whole-plant numbers changed.

## What is not tested

- Global (kink) stability. The Mercier test (Dec 24) is failed by both published QH plasma shapes at plant pressure; a reshaped one passes from 15% of the radius outward (Dec 25); it has magnets since Dec 30 (`QHR3-*` sets, for 3% pressure); in a coarse free-boundary equilibrium (Dec 31) the coils make nearly that plasma, but its outer part is Mercier-unstable again, and more of it at lower pressure (Jan 1: from 36% of the flux outward at 1%), because the coils' magnetic well is too shallow. Ballooning (Dec 26, corrected Dec 28): the champion's shape fails everywhere; the reshaped ones fail in their outer part at 4% and only at the edge (90 to 95% of the radius) at 3%, in two codes. The 4% pressure limit is still assumed for all.
- Turbulence. Confinement uses the ISS04 fit to past stellarators.
- Buckling, gravity, cooling shrinkage, welds and fatigue in the steel, and how far the whole ring moves.
- Magnetic islands from coil errors, coil current errors, the exhaust, and openings for pipes and maintenance. (Coil shape and placement errors: Dec 24.)
- Fast helium with collisions over the whole slowing-down time (Dec 29) was followed only in the plasma without pressure for the champion, without coil build errors, and with 300 to 400 particles.

## Files

- `coils.py`, `scan.py` design magnets (`rmax` limits how far coils swing out, `hold_field` keeps the plasma field strong; `test_coils.py` checks both); `tradeoff.py` re-shapes a set for less energy or force; `add.py` puts new sets into `magnets.json`; `search.js` finds the best chance per width (`node fusion/stellarator/search.js id 30,40 300 1.5`); `alphas.py`, `test_all.py` follow fast helium in the coils' field, `alphas_eq.py` in a full-pressure equilibrium; `peak.py` finds the field at the magnets; `energy.py` the stored energy; `frame.py` the steel; `collect.py` gathers it into `magnets.json` and `shapes.json`. Set `SIMSOPT_FILES` to SIMSOPT's `tests/test_files` folder (and `COILSETS` for `energy.py`). Full-pressure shapes (`coils.FULL_PRESSURE`) also need the `virtual_casing` package, and `alphas_eq.py` needs `booz_xform`. `collect.py` still has paths from the first machine; the first 17 sets were not saved.
- `freeb.py` re-solves a full-pressure plasma in VMEC++ free-boundary mode inside a coil set's field (needs `vmecpp` and `netCDF4`; `FREEB_PRES` scales the pressure and `FREEB_STEPS` lowers it step by step from the 3% solve, checked by `test_freeb_steps.py`; `test_freeb.py` checks the set-up and, with `freeb_w7x.py`, the method on W7-X's own coils; results in `freeb.jsonl`). Its VMEC file for `QHR3` is made with `vmecpp` from `shapes/input.qh_r8_stable_beta3` (about a minute) and found through `WOUTS`.
- `slowing.py` has the collision physics for fast helium (`test_slowing.py` checks it, no SIMSOPT needed); `alphas_slow.py` follows helium with collisions until it slows down or leaves (`test_alphas_slow.py`; results in `alphas_slow.jsonl`; needs `booz_xform`).
- `balloon_vmec.py` runs the ideal-ballooning test straight on a VMEC file (no refit; needs SIMSOPT); `refit_check.py` shows how far a VMEC file refitted into DESC is from force balance.
- `ballooning.py` runs DESC's ideal-ballooning test (results in `ballooning.jsonl`; `ballooning_qh4.py` solves the champion's shape at 4% for it). `ballooning_qh.py` reshapes a plasma for ballooning as well as Mercier (`shapes/input.qh_b8_ballooning_beta4` is its result).
- `stability.py` runs the Mercier test with DESC (`test_stability.py` checks it against VMEC); `stable_qh.py` reshapes a QH plasma to pass it and re-checks at finer resolution, `vmec_check.py` repeats the test in VMEC++ (results in `stable_qh.jsonl`); `errors.py` builds the coils slightly wrong at random (results in `coilsets/errors.jsonl`).
- `cad.py` saves the best design as STEP files for Onshape or SolidWorks (needs cadquery).
- `plant.js` is the whole-plant estimate. On PROCESS's own stellarator example it gives 2,768 MW of fusion (PROCESS: 2,973), 2.95 s confinement (3.04) and 4.08% pressure (4.00).

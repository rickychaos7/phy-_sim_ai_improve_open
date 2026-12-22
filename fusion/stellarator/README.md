# Can twisted magnets hold a fusion plasma?

A stellarator shapes its magnets so the field alone holds the plasma. No large current has to be driven through it, so it avoids the tokamak's two worst habits: pulses that end and sudden crashes. We designed 17 magnet sets with [SIMSOPT](https://github.com/hiddenSymmetries/simsopt) for two published plasma shapes (Landreman and Paul, 2022): QA (two-fold) and QH (four-fold).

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

## What is not tested

- Whether the plasma stays stable and keeps its shape at full pressure. The fields are vacuum fields; the 4% pressure limit is assumed.
- Turbulence. Confinement uses the ISS04 fit to past stellarators.
- Buckling, gravity, cooling shrinkage, welds and fatigue in the steel, and how far the whole ring moves.
- Magnet placement errors, the exhaust, and openings for pipes and maintenance.
- Fast helium was followed for 0.01 s without collisions. It takes longer than that to slow down, so real losses would be higher.

## Files

- `coils.py`, `scan.py` design magnets; `alphas.py`, `test_all.py` follow fast helium; `peak.py` finds the field at the magnets; `energy.py` the stored energy; `frame.py` the steel; `collect.py` gathers it into `magnets.json` and `shapes.json`. Paths at the top of the scripts are from the machine they were run on.
- `plant.js` is the whole-plant estimate. On PROCESS's own stellarator example it gives 2,768 MW of fusion (PROCESS: 2,973), 2.95 s confinement (3.04) and 4.08% pressure (4.00).

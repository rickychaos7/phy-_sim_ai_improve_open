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

With QH-5-0.13-3.2 the chance rises to 52% at 34 m and 77% at 40 m wide. "Chance" counts only the unknowns in this model.

**What limits it is steel.** Before we counted the steel that holds the magnets together, the same search claimed 96% at 28 m. The virial theorem gives the least steel possible (stored energy / stress); we assume real structures need twice that. If they need half as much again, the 40 m design falls to about 16%. So the most useful next step is a real stress calculation, or a coil shape that stores less energy.

## What is not tested

- Whether the plasma stays stable and keeps its shape at full pressure. The fields are vacuum fields; the 4% pressure limit is assumed.
- Turbulence. Confinement uses the ISS04 fit to past stellarators.
- Magnet placement errors, the exhaust, and openings for pipes and maintenance.
- Fast helium was followed for 0.01 s without collisions. It takes longer than that to slow down, so real losses would be higher.

## Files

- `coils.py`, `scan.py` design magnets; `alphas.py`, `test_all.py` follow fast helium; `peak.py` finds the field at the magnets; `energy.py` the stored energy; `collect.py` gathers it into `magnets.json` and `shapes.json`. Paths at the top of the scripts are from the machine they were run on.
- `plant.js` is the whole-plant estimate. On PROCESS's own stellarator example it gives 2,768 MW of fusion (PROCESS: 2,973), 2.95 s confinement (3.04) and 4.08% pressure (4.00).

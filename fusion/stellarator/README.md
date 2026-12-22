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

### Magnets that push on themselves less (Dec 21, 2026)

`coils.py` can now also aim for less stored energy (SIMSOPT's `B2Energy`) or less force on the magnets (`LpCurveForce`, p = 4), as in [Hurwitz, Landreman, Huslage and Kaptanoglu (2025)](https://arxiv.org/abs/2410.09337). We started from a fresh copy of QH-5-0.13-3.2 (`-r`, which reproduces the old set: field error 0.10%, energy within 0.5%) and re-shaped it with the currents held fixed, keeping the same limits. Chance is the best found up to that width, over 1,000 possible worlds; "more steel" asks for 1.5 times the assumed steel.

| Magnets | Field error | Stored energy | Peak force | Gap | Fast helium lost | Chance at 30 m (more steel) | at 40 m (more steel) |
|---|---|---|---|---|---|---|---|
| QH-5-0.13-3.2-r | 0.10% | 100% | 100% | 0.133 | 0 of 300 | 31% (2%) | 79% (19%) |
| -e0.001 | 0.11% | 95% | 95% | 0.131 | 0 of 300 | 33% (5%) | 84% (31%) |
| -e0.01 | 0.24% | 72% | 86% | 0.127 | 1 of 300 | 34% (4%) | 84% (31%) |
| -e0.03 | 0.36% | 60% | 81% | 0.118 | 1 of 300 | 29% (2%) | 82% (30%) |
| -f0.001 | 0.14% | 95% | 86% | 0.125 | 0 of 300 | 51% (8%) | 90% (46%) |
| **-f0.01** | 0.28% | 84% | 77% | 0.120 | 0 of 300 | **90% (45%)** | **95% (79%)** |

What we learned:
- **Less force helps far more than less energy.** Cutting stored energy by 40% barely helped, because the coils got there by hugging the plasma and each other, which leaves less room for blanket and steel. Cutting peak force by 23% lowered the strongest field at the magnet by about 16% (peak.py; SIMSOPT's own self-field calculation agrees on the direction) and spread the coils further apart. A stronger plasma field is then allowed, which keeps plasma pressure further from its limit.
- **The price is field quality and gap**, as the paper found: the field error rose from 0.10% to 0.28% and the coil-plasma gap shrank by 10%. Fast helium was still held: 0 of 300 over 0.01 s, and 0 of 200 over 0.03 s (three times longer). Real slowing down takes longer still and includes collisions, so losses could yet appear.
- Stored energy from SIMSOPT and from our own `energy.py` agree within 0.5% on every set; a round loop matches the textbook inductance and force formulas within 0.1%.

**Unchecked**: no whole-plant second code was run on these. PROCESS's stellarator model uses its own coil scalings and cannot take our coils. The steel factor is still assumed (focus step 2: a real stress calculation).

Coil sets are saved compactly in `coilsets/` (`coils.save`, a few kB each), with the runs in `designs.jsonl`, `alphas.jsonl` and `plant.jsonl`.

**What limited it was steel.** Before we counted the steel that holds the magnets together, the same search claimed 96% at 28 m. The virial theorem gives the least steel possible (stored energy / stress); we assume real structures need twice that. If they need half as much again, the 40 m design falls to about 16%. So the most useful next step is a real stress calculation, or a coil shape that stores less energy.

## What is not tested

- Whether the plasma stays stable and keeps its shape at full pressure. The fields are vacuum fields; the 4% pressure limit is assumed.
- Turbulence. Confinement uses the ISS04 fit to past stellarators.
- Magnet placement errors, the exhaust, and openings for pipes and maintenance.
- Fast helium was followed for 0.01 s without collisions. It takes longer than that to slow down, so real losses would be higher.

## Files

- `coils.py`, `scan.py` design magnets; `tradeoff.py` re-shapes a set for less energy or force; `add.py` puts new sets into `magnets.json`; `search.js` finds the best chance per width (`node fusion/stellarator/search.js id 30,40 300 1.5`); `alphas.py`, `test_all.py` follow fast helium; `peak.py` finds the field at the magnets; `energy.py` the stored energy; `collect.py` gathers it into `magnets.json` and `shapes.json`. Set `SIMSOPT_FILES` to SIMSOPT's `tests/test_files` folder (and `COILSETS` for `energy.py`). `collect.py` still has paths from the first machine; the first 17 sets were not saved.
- `plant.js` is the whole-plant estimate. On PROCESS's own stellarator example it gives 2,768 MW of fusion (PROCESS: 2,973), 2.95 s confinement (3.04) and 4.08% pressure (4.00).

# Neutron calculations

`blanket.py` follows millions of simulated neutrons through a 3-D tokamak blanket with [OpenMC](https://openmc.org) and ENDF/B-VII.1 nuclear data. `scan.py` runs a grid of layer thicknesses, and `results.jsonl` holds every result. The formulas `breeding` and `magnetFlux` in `../tokamak.js` are fits to them.

Layers, from the plasma out: 5 cm gap; 1 cm tungsten; 1 cm Inconel; 2 cm FLiBe salt; 1 to 5 cm beryllium; 3 cm Inconel; FLiBe with 90% lithium-6; tungsten boride (W2B5) shield; magnet. The vessel follows the [ARC study](https://arxiv.org/abs/1409.3540), section 5.4.3.

## Checks

| What | Ours | Published |
|---|---|---|
| Breeding ratio, ARC-like layers | 1.13 to 1.15 | at least 1.1 (ARC, 2015); 1.08 (ARC update, [arXiv 1809.10555](https://arxiv.org/abs/1809.10555)) |
| W2B5: thickness that halves fast neutrons | about 3 to 4 cm | about 3.5 to 4 cm ([Windsor et al. 2021](https://arxiv.org/abs/2104.06886)) |
| ARC magnet life | 1 to 2 years, guessing how its layers split | 9 years |

The last row does **not** agree. The ARC text we read does not give its layer thicknesses, and we count dose at the very hottest spot, so we may be too pessimistic. It needs resolving.

A direct run of the current best plant gave breeding 1.171 and dose 4.95e-11 (±19%); the fitted formulas give 1.165 and 5.06e-11.

## Limits

- No ports, pipes, supports, exhaust or gaps, so we reduce breeding by 5%, based on the ARC comparison.
- Gamma rays, heating, material damage and radioactivity are not calculated.
- The magnet limit, 3e18 fast neutrons per cm2, is the ARC study's assumption, taken from older superconductors.

## Run it

Install OpenMC (for example `conda install -c conda-forge openmc`), point `OPENMC_CROSS_SECTIONS` at an ENDF/B-VII.1 library, then run `python scan.py results.jsonl`.

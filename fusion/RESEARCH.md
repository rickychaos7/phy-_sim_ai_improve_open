# Fusion research log

## What we use now

A quick whole-machine ("0-D") model of a D-T tokamak: fusion rates from Bosch and Hale (1992), energy confinement from the IPB98(y,2) fit, magnet thickness from Freidberg, Mangiarotti and Minervini (2015), and standard stability, density and exhaust limits. Starting points are [SPARC](https://doi.org/10.1017/S0022377820001257) and [ARC](https://arxiv.org/abs/1409.3540).

We chose the tokamak because it has the most published data to check against. No concept, including this one, has yet produced net electricity.

## Known weak spots, biggest first

1. **Q is unreliable.** ITER comes out near Q 27 instead of 10. Small errors in confinement or impurities change Q a lot.
2. **Confinement may be worse than assumed.** A 2026 study, [arXiv 2604.22728](https://arxiv.org/abs/2604.22728), says a newer fit for metal-walled machines gives SPARC about 0.52 s instead of 0.77 s. We should add this as a second opinion.
3. **Impurity radiation is too simple.** Only bremsstrahlung is counted, not tungsten or line radiation.
4. **Pulses are ignored.** The model does not check how long the central coil can drive the current, or the cost of driving it another way.
5. **Tritium is assumed.** An 0.85 m blanket is taken as enough to breed fuel. That needs a neutron calculation.
6. **Disruptions, wall lifetime and cost** are missing.
7. **The guesses** marked "assumed" in `tokamak.js` need sources.

## Other concepts to add

- **Polywell.** Ricardo's earlier simulation studied one. [Park et al. (2015)](https://arxiv.org/abs/1406.0133) measured better electron confinement at high pressure, but [Rider (1995)](https://www.osti.gov/biblio/165283) found serious problems with this family of reactors. A fair model needs both.
- **Stellarators**, such as Wendelstein 7-X, which avoid disruptions but are harder to make small.

## Log

- 2026-12-20: First version. Fusion power within about 10% of published values for SPARC, ITER and ARC.

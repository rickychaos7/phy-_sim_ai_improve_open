"""Fast helium in the plasma's own equilibrium field (Boozer coordinates), for full-pressure shapes.

At full pressure the plasma carries currents, so the field of the coils alone is not the field the helium
sees: alphas.py (which follows particles in the coils' field) would be wrong there. This follows the
3.5 MeV helium nuclei in the VMEC equilibrium itself, through SIMSOPT's Boozer-coordinate tracer, with no
collisions. Like alphas.py they start at a quarter of the plasma volume (s = 0.25), with random angles and
pitch, at the VMEC file's own size, and are counted lost when they reach the boundary (s = 1).
The coils are judged separately by how closely they make that field (field error in coils.py).
Usage: python alphas_eq.py SHAPE [json options]   (SHAPE: a key of coils.FULL_PRESSURE, or QH for the vacuum check)
"""
import json, sys
import numpy as np
from simsopt.mhd import Vmec
from simsopt.mhd.boozer import Boozer
import simsopt.field.boozermagneticfield as _bmf
from simsopt.field import (BoozerRadialInterpolant, InterpolatedBoozerField, trace_particles_boozer,
                           MaxToroidalFluxStoppingCriterion, MinToroidalFluxStoppingCriterion)
from simsopt.util.constants import ALPHA_PARTICLE_MASS, ALPHA_PARTICLE_CHARGE, FUSION_ALPHA_PARTICLE_ENERGY
from coils import FILES, FULL_PRESSURE
from alphas import WOUT
_bmf.Vmec, _bmf.Boozer = Vmec, Boozer  # SIMSOPT only imports these when mpi4py is installed


def losses(shape, n=200, tmax=1e-2, s0=0.25, seed=1, degree=3, grid=15):
    vmec = Vmec(f'{FILES}/{FULL_PRESSURE.get(shape) or WOUT[shape]}')
    vacuum = shape not in FULL_PRESSURE
    bri = BoozerRadialInterpolant(vmec, 3, enforce_vacuum=vacuum)
    nfp = vmec.wout.nfp
    field = InterpolatedBoozerField(bri, degree, (0, 1, grid), (0, np.pi, grid), (0, 2 * np.pi / nfp, grid), True, nfp=nfp, stellsym=True)
    rng = np.random.default_rng(seed)
    stz = np.column_stack([np.full(n, s0), rng.uniform(0, 2 * np.pi, n), rng.uniform(0, 2 * np.pi / nfp, n)])
    v = np.sqrt(2 * FUSION_ALPHA_PARTICLE_ENERGY / ALPHA_PARTICLE_MASS); vpar = v * rng.uniform(-1, 1, n)
    ty, hits = trace_particles_boozer(field, stz, vpar, tmax=tmax, mass=ALPHA_PARTICLE_MASS, charge=ALPHA_PARTICLE_CHARGE,
                                      Ekin=FUSION_ALPHA_PARTICLE_ENERGY, tol=1e-8, mode='gc_vac' if vacuum else 'gc_noK',
                                      stopping_criteria=[MaxToroidalFluxStoppingCriterion(1.0), MinToroidalFluxStoppingCriterion(1e-4)], forget_exact_path=True)
    lost = sum(1 for h in hits if len(h) and h[-1][1] == -1) / n  # stopping criterion 0: reached s = 1
    return dict(id=f'{shape}-equilibrium', lost=lost, error_bar=float(np.sqrt(max(lost, 1 / n) * (1 - lost) / n)), particles=n, seconds=tmax,
                minor=float(vmec.wout.Aminor_p), field=float(vmec.wout.volavgB), beta=float(vmec.wout.betatotal))


if __name__ == '__main__':
    print(json.dumps(losses(sys.argv[1], **(json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}))))

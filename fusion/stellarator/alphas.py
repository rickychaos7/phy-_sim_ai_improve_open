"""Do the magnets hold the 3.5 MeV helium nuclei that keep a fusion plasma hot?

Follows them (guiding centre, no collisions) in the field of the actual coils, at
the usual comparison size: 1.7 m minor radius and 5.7 T. They start a quarter of
the way through the plasma volume (half radius). Prints the share that escapes.
"""
import json, sys
import numpy as np
from simsopt import load
from simsopt.field import BiotSavart, InterpolatedField, Coil, Current, trace_particles_starting_on_surface, SurfaceClassifier, LevelsetStoppingCriterion
from simsopt.geo import SurfaceRZFourier
from simsopt.util.constants import ALPHA_PARTICLE_MASS, ALPHA_PARTICLE_CHARGE, FUSION_ALPHA_PARTICLE_ENERGY
from coils import surface, FILES, load_set

WOUT = {'QA': 'wout_LandremanPaul2021_QA_lowres.nc', 'QH': 'wout_LandremanPaul2021_QH_reactorScale_lowres_reference.nc'}


class Scaled:
    """Coils computed at 1 m, rescaled to reactor size and field."""
    def __init__(self, bs, size, field, s):
        bs.set_points(s.gamma().reshape((-1, 3))); self.size, self.factor = size, field / np.mean(np.linalg.norm(bs.B(), axis=1))


def losses(shape, bs, n=200, tmax=1e-2, degree=3, grid=20, minor=1.7, field=5.7, seed=1):
    full = surface(shape, 64, 32, 'full torus'); size = minor / full.minor_radius()
    base = Scaled(bs, size, field, full)
    from simsopt.geo import CurveXYZFourier
    coils = []
    for c in bs.coils:
        g = c.curve.gamma() * size; k = CurveXYZFourier(len(g), 12); k.least_squares_fit(g)
        coils.append(Coil(k, Current(c.current.get_value() * base.factor * size)))
    big = BiotSavart(coils); full.x = full.x * size
    inner = SurfaceRZFourier.from_wout(f'{FILES}/{WOUT[shape]}', s=0.25, range='full torus', nphi=64, ntheta=32); inner.x = inner.x * (size / inner.get_rc(0, 0)) * 1.0
    pts = full.gamma(); r = np.linalg.norm(pts[:, :, :2], axis=2); z = pts[:, :, 2]; pad = .1 * minor
    nfp = full.nfp
    f = InterpolatedField(big, degree, (r.min() - pad, r.max() + pad, grid), (0, 2 * np.pi / nfp, grid * 2), (0, z.max() + pad, grid // 2), True, nfp=nfp, stellsym=True)
    big.set_points(pts.reshape((-1, 3))); f.set_points(pts.reshape((-1, 3))); err = float(np.max(np.abs(big.B() - f.B())) / field)
    edge = SurfaceClassifier(full, h=.1 * minor, p=2)
    ty, hits = trace_particles_starting_on_surface(inner, f, n, tmax=tmax, seed=seed, mass=ALPHA_PARTICLE_MASS, charge=ALPHA_PARTICLE_CHARGE, Ekin=FUSION_ALPHA_PARTICLE_ENERGY,
        umin=-1, umax=1, stopping_criteria=[LevelsetStoppingCriterion(edge.dist)], mode='gc_vac', tol=1e-8, forget_exact_path=True)
    lost = sum(1 for h in hits if len(h)) / n
    return dict(lost=lost, error_bar=float(np.sqrt(max(lost, 1 / n) * (1 - lost) / n)), particles=n, seconds=tmax, field_fit_error=err)


if __name__ == '__main__':
    f = sys.argv[2]; d = json.load(open(f))
    bs = BiotSavart(load_set(f)[4]) if 'curves' in d else load(f)  # compact set (coils.save) or a full SIMSOPT file
    print(json.dumps(losses(sys.argv[1], bs, **(json.loads(sys.argv[3]) if len(sys.argv) > 3 else {}))))

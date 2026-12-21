"""Shape a stellarator's magnets with SIMSOPT.

Starts from plain round coils and bends them until their field matches a target
plasma shape. The target shapes, "QA" and "QH", are the precisely symmetric ones
published by Landreman and Paul (arXiv 2108.03705). All lengths are per metre of
major radius, so results scale to any size.
"""
import json, os, sys
import numpy as np
from scipy.optimize import minimize
from simsopt.field import BiotSavart, Current, coils_via_symmetries
from simsopt.geo import (SurfaceRZFourier, create_equally_spaced_curves, CurveLength, CurveCurveDistance,
                         MeanSquaredCurvature, LpCurveCurvature, CurveSurfaceDistance)
from simsopt.objectives import SquaredFlux, QuadraticPenalty

FILES = os.environ.get('SIMSOPT_FILES', '/home/claude/simsopt-src/tests/test_files')
SHAPES = {'QA': 'input.LandremanPaul2021_QA', 'QH': 'input.LandremanPaul2021_QH_reactorScale_lowres'}


def surface(shape, nphi=32, ntheta=32, range='half period'):
    s = SurfaceRZFourier.from_vmec_input(f'{FILES}/{SHAPES[shape]}', range=range, nphi=nphi, ntheta=ntheta)
    s.x = s.x / s.get_rc(0, 0)  # major radius 1
    return s


def field_error(s, bs):
    """Average and worst |B.n|/|B| on the plasma surface: 0 means the magnets make exactly the wanted shape."""
    bs.set_points(s.gamma().reshape((-1, 3))); B = bs.B().reshape(s.gamma().shape)
    e = np.abs(np.sum(B * s.unitnormal(), axis=2)) / np.linalg.norm(B, axis=2)
    return float(e.mean()), float(e.max())


def design(shape='QA', ncoils=4, gap=0.2, length=5.0, spacing=0.08, bend=6.0, order=6, iters=400, start_radius=None, seed=0):
    """gap: least distance from coil centre to plasma. length: most length per coil. bend: sharpest curvature."""
    s = surface(shape); a = s.minor_radius()
    base = create_equally_spaced_curves(ncoils, s.nfp, stellsym=True, R0=1.0, R1=start_radius or a + gap + 0.12, order=order, numquadpoints=120)
    current = [Current(1.0) * 1e5 for _ in range(ncoils)]; current[0].fix_all()
    if seed:
        rng = np.random.default_rng(seed)
        for c in base: c.x = c.x + 0.01 * rng.normal(size=c.x.shape)
    coils = coils_via_symmetries(base, current, s.nfp, True); bs = BiotSavart(coils); curves = [c.curve for c in coils]
    bs.set_points(s.gamma().reshape((-1, 3))); round_error = field_error(s, bs)
    flux = SquaredFlux(s, bs, definition='normalized'); lens = [CurveLength(c) for c in base]
    cc = CurveCurveDistance(curves, spacing, num_basecurves=ncoils); cs = CurveSurfaceDistance(curves, s, gap)
    limits = 1e-1 * sum(QuadraticPenalty(l, length, 'max') for l in lens) + 1e2 * cc + 1e2 * cs \
        + 1e-4 * sum(LpCurveCurvature(c, 2, bend) for c in base) + 1e-4 * sum(QuadraticPenalty(MeanSquaredCurvature(c), bend, 'max') for c in base)
    for weight in (1, 10, 100):  # press harder on field quality as the shape settles
        J = weight * flux + limits
        def f(x): J.x = x; return J.J(), J.dJ()
        r = minimize(f, J.x, jac=True, method='L-BFGS-B', options={'maxiter': iters, 'maxcor': 200}, tol=1e-14); J.x = r.x
    mean, worst = field_error(s, bs)
    return dict(shape=shape, coils=ncoils, total_coils=len(coils), gap_wanted=gap, length_wanted=length, mean_error=mean, max_error=worst, round_error=round_error[0],
                lengths=[float(l.J()) for l in lens], gap=float(cs.shortest_distance()), spacing=float(cc.shortest_distance()), bend=float(max(c.kappa().max() for c in base)),
                aspect=float(1 / a), currents=[float(c.get_value()) for c in current]), bs, s


if __name__ == '__main__':
    r, bs, s = design(**json.loads(sys.argv[1])); print(json.dumps(r))
    if len(sys.argv) > 2: bs.save(sys.argv[2])

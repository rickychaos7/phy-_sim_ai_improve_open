"""Shape a stellarator's magnets with SIMSOPT.

Starts from plain round coils (or a saved set) and bends them until their field
matches a target plasma shape. Two optional extra targets push the magnets to
store less energy (B2Energy) and to push on themselves less (LpCurveForce), from
Hurwitz, Landreman, Huslage and Kaptanoglu, Nucl. Fusion 65 056044 (2025),
arXiv 2410.09337. The target shapes, "QA" and "QH", are the precisely symmetric ones
published by Landreman and Paul (arXiv 2108.03705). All lengths are per metre of
major radius, so results scale to any size.
"""
import json, os, sys
import numpy as np
from scipy.optimize import minimize
from simsopt.field import BiotSavart, Current, coils_via_symmetries
from simsopt.field.force import B2Energy, LpCurveForce
from simsopt.field.selffield import regularization_circ
from simsopt.geo import (SurfaceRZFourier, create_equally_spaced_curves, CurveLength, CurveCurveDistance,
                         MeanSquaredCurvature, LpCurveCurvature, CurveSurfaceDistance)
from simsopt.objectives import SquaredFlux, QuadraticPenalty

FILES = os.environ.get('SIMSOPT_FILES', '/home/claude/simsopt-src/tests/test_files')
SHAPES = {'QA': 'input.LandremanPaul2021_QA', 'QH': 'input.LandremanPaul2021_QH_reactorScale_lowres'}
# Plasmas at full pressure: the shape is a VMEC equilibrium that carries its own currents, so the magnets must
# cancel the plasma's own field through the boundary instead of making zero field through it.
# QH5: four-fold quasi-helical plasma at 5% average pressure, aspect 6.5, with its self-consistent bootstrap
# current (Landreman, Buller and Drevlak, Phys. Plasmas 29, 082501 (2022), arXiv 2205.02914).
# QHR3: our own reshaped QH plasma (shapes/input.qh_r8_stable_beta4, Dec 25) at 3% pressure (PRES_SCALE 0.75, saved as
# shapes/input.qh_r8_stable_beta3), the pressure at which it is ballooning-stable out to 80% of the radius (Dec 28).
# No plasma current. Its VMEC file is not kept in the repository: make it with VMEC++ (see the README) and put it in
# SIMSOPT_FILES or in the folder named by WOUTS.
FULL_PRESSURE = {'QH5': 'wout_20220102-01-053-003_QH_nfp4_aspect6p5_beta0p05_iteratedWithSfincs_reference.nc',
                 'QHR3': 'wout_qh_r8_beta3.nc'}


def wout(shape):
    for d in (os.environ.get('WOUTS', ''), FILES):
        if d and os.path.exists(os.path.join(d, FULL_PRESSURE[shape])): return os.path.join(d, FULL_PRESSURE[shape])
    return os.path.join(FILES, FULL_PRESSURE[shape])
TOTAL = 4e6  # sum of all coil currents for full-pressure shapes, in A at 1 m (sets the field scale, about 0.64 T)


def surface(shape, nphi=32, ntheta=32, range='half period'):
    if shape in FULL_PRESSURE:
        s = SurfaceRZFourier.from_wout(wout(shape), range=range, nphi=nphi, ntheta=ntheta)
    else:
        s = SurfaceRZFourier.from_vmec_input(f'{FILES}/{SHAPES[shape]}', range=range, nphi=nphi, ntheta=ntheta)
    s.x = s.x / s.get_rc(0, 0)  # major radius 1
    return s


_TARGETS = {}


def target(shape, nphi=32, ntheta=32):
    """Field through the plasma boundary that the magnets must supply (T, at 1 m and TOTAL amps), on surface()'s
    half-period grid. Zero for vacuum shapes. For full-pressure shapes it cancels the plasma's own field, found with
    SIMSOPT's virtual-casing calculation (needs the virtual_casing package) and rescaled from the VMEC size."""
    if shape not in FULL_PRESSURE: return None
    if (shape, nphi, ntheta) not in _TARGETS:
        from simsopt.mhd import VirtualCasing, Vmec
        f = wout(shape); v = Vmec(f)
        vc = VirtualCasing.from_vmec(f, src_nphi=80, trgt_nphi=nphi, trgt_ntheta=ntheta)
        R0 = SurfaceRZFourier.from_wout(f).get_rc(0, 0)  # amps scale with size at fixed field
        _TARGETS[(shape, nphi, ntheta)] = np.array(vc.B_external_normal) * TOTAL / (v.external_current() / R0)
    return _TARGETS[(shape, nphi, ntheta)]


def field_error(s, bs, shape=None):
    """Average and worst |B.n - wanted|/|B| on the plasma surface: 0 means the magnets make exactly the wanted shape."""
    bs.set_points(s.gamma().reshape((-1, 3))); B = bs.B().reshape(s.gamma().shape)
    t = target(shape, *s.gamma().shape[:2]) if shape in FULL_PRESSURE else 0
    e = np.abs(np.sum(B * s.unitnormal(), axis=2) - t) / np.linalg.norm(B, axis=2)
    return float(e.mean()), float(e.max())


def metrics(s, coils, wind=0.03):
    """Stored energy W/B^2 (J per T^2 at 1 m) and the force on the magnets per metre of
    winding (largest and average, N/m per T^2 at 1 m), for conductor radius `wind`."""
    from simsopt.field import RegularizedCoil
    reg = [c if isinstance(c, RegularizedCoil) else RegularizedCoil(c.curve, c.current, regularization_circ(wind)) for c in coils]
    bs = BiotSavart(reg); bs.set_points(s.gamma().reshape((-1, 3))); B = float(bs.AbsB().mean())
    W = float(B2Energy(reg).J()) * 1e6
    n = len(coils) // (2 * s.nfp); f = np.concatenate([np.linalg.norm(c.force(reg), axis=1) for c in reg[:n]])
    return dict(energy=W / B**2, force_max=float(f.max()) / B**2, force_mean=float(f.mean()) / B**2, B=B)


from simsopt._core.optimizable import Optimizable
from simsopt._core.derivative import derivative_dec


class CurveReach(Optimizable):
    """How far a coil swings out past radius `rmax` from the machine's axis:
    J = mean over the coil of max(0, R - rmax)^2, with R = sqrt(x^2 + y^2).
    The plant is as wide as its outermost coil, so this keeps the ring narrow.
    The rotated and flipped copies of a coil have the same R, so one term per base coil is enough."""

    def __init__(self, curve, rmax):
        self.curve, self.rmax = curve, rmax
        super().__init__(depends_on=[curve])

    def J(self):
        g = self.curve.gamma(); over = np.maximum(0, np.hypot(g[:, 0], g[:, 1]) - self.rmax)
        return float(np.mean(over ** 2))

    @derivative_dec
    def dJ(self):
        g = self.curve.gamma(); R = np.hypot(g[:, 0], g[:, 1]); over = np.maximum(0, R - self.rmax)
        d = np.zeros_like(g); d[:, 0] = g[:, 0] / R; d[:, 1] = g[:, 1] / R
        return self.curve.dgamma_by_dcoeff_vjp(2 * over[:, None] * d / len(g))

    return_fn_map = {'J': J, 'dJ': dJ}


class MeanField(Optimizable):
    """Average field strength |B| on the plasma surface. With the currents fixed, the usual field-shape
    target does not care how strong the field is, so a reach limit can quietly weaken it: more amps per
    tesla, more stored energy and a higher field at the magnets."""

    def __init__(self, bs, s):
        self.bs, self.points = bs, s.gamma().reshape((-1, 3))
        super().__init__(depends_on=[bs])

    def J(self):
        self.bs.set_points(self.points); return float(np.mean(self.bs.AbsB()))

    @derivative_dec
    def dJ(self):
        self.bs.set_points(self.points); B = self.bs.B()
        return self.bs.B_vjp(B / np.linalg.norm(B, axis=1)[:, None] / len(B))

    return_fn_map = {'J': J, 'dJ': dJ}


def reach(base):
    """Outermost and highest point of the coil centre lines, per metre of major radius."""
    return float(max(np.hypot(*c.gamma()[:, :2].T).max() for c in base)), float(max(np.abs(c.gamma()[:, 2]).max() for c in base))


def save(path, shape, base, current):
    """Coil set in a few kilobytes: the Fourier shape of each different coil and its current."""
    json.dump(dict(shape=shape, order=base[0].order, curves=[[round(float(v), 7) for v in c.x] for c in base], currents=[float(c.get_value()) for c in current]), open(path, 'w'))


def load_set(path, wind=0.03):
    from simsopt.geo import CurveXYZFourier
    d = json.load(open(path)); s = surface(d['shape']); base = []
    for x in d['curves']:
        c = CurveXYZFourier(120, d['order']); c.x = x; base.append(c)
    current = [Current(1.0) * i for i in d['currents']]
    return d['shape'], s, base, current, coils_via_symmetries(base, current, s.nfp, True, [regularization_circ(wind)] * len(base))


def load_any(path, wind=0.03):
    """BiotSavart for a coil file: a compact set written by save(), or a full SIMSOPT file."""
    if 'curves' in json.load(open(path)): return BiotSavart(load_set(path, wind)[4])
    from simsopt import load
    return load(path)


def design(shape='QA', ncoils=4, gap=0.2, length=5.0, spacing=0.08, bend=6.0, order=6, iters=400, start_radius=None, seed=0, energy=0.0, force=0.0, start=None, wind=0.03, steps=(1, 10, 100), fix_currents=None, rmax=None, hold_field=0, hold_weight=1e2):
    """gap: least distance from coil centre to plasma. length: most length per coil. bend: sharpest curvature.
    energy, force: weights on stored energy and on magnet force, relative to the starting set's values (computed on every 2nd point for speed; reported values use all points).
    start: a saved set (see save) to begin from instead of round coils. wind: conductor radius per metre.
    fix_currents: keep every current as it is (default: whenever energy or force is weighted). Otherwise the
    optimiser lowers the energy simply by weakening the whole field, which helps nothing.
    hold_field: do not let the average field on the plasma fall below this share of its starting value (1: not at all; 0: off;
    needs fixed currents), pressed with weight hold_weight.
    rmax: farthest any coil centre may swing from the machine's axis, per metre of major radius (None: no limit)."""
    if start:
        shape, s, base, current, coils = load_set(start, wind); ncoils = len(base); current[0].fix_all()
    else:
        s = surface(shape); a = s.minor_radius()
        base = create_equally_spaced_curves(ncoils, s.nfp, stellsym=True, R0=1.0, R1=start_radius or a + gap + 0.12, order=order, numquadpoints=120)
        if shape in FULL_PRESSURE:  # total fixed, so the field matches the plasma's own field in size
            current = [Current(1.0) * (TOTAL / (2 * s.nfp * ncoils)) for _ in range(ncoils - 1)]
            total = Current(TOTAL / (2 * s.nfp)); total.fix_all(); current.append(total - sum(current))
        else:
            current = [Current(1.0) * 1e5 for _ in range(ncoils)]; current[0].fix_all()
        if seed:
            rng = np.random.default_rng(seed)
            for c in base: c.x = c.x + 0.01 * rng.normal(size=c.x.shape)
        coils = coils_via_symmetries(base, current, s.nfp, True, [regularization_circ(wind)] * ncoils)
    if fix_currents if fix_currents is not None else (energy or force or (start and shape in FULL_PRESSURE)):
        for c in current: c.fix_all()
    bs = BiotSavart(coils); curves = [c.curve for c in coils]
    bs.set_points(s.gamma().reshape((-1, 3))); round_error = field_error(s, bs, shape)
    flux = SquaredFlux(s, bs, target=target(shape), definition='normalized'); lens = [CurveLength(c) for c in base]
    cc = CurveCurveDistance(curves, spacing, num_basecurves=ncoils); cs = CurveSurfaceDistance(curves, s, gap)
    limits = 1e-1 * sum(QuadraticPenalty(l, length, 'max') for l in lens) + 1e2 * cc + 1e2 * cs \
        + 1e-4 * sum(LpCurveCurvature(c, 2, bend) for c in base) + 1e-4 * sum(QuadraticPenalty(MeanSquaredCurvature(c), bend, 'max') for c in base)
    if hold_field:
        Bm = MeanField(bs, s); B0 = float(hold_field) * Bm.J(); limits = limits + hold_weight * QuadraticPenalty(Bm, B0, 'min') * (1 / B0 ** 2)
    if rmax:
        limits = limits + 1e3 * sum(CurveReach(c, rmax) for c in base)
    if energy:
        We = B2Energy(coils, downsample=2); limits = limits + (energy / float(We.J())) * We
    if force:
        Fl = LpCurveForce(coils[:ncoils], coils, p=4, downsample=2); limits = limits + (force / float(Fl.J())) * Fl
    for weight in steps:  # press harder on field quality as the shape settles
        J = weight * flux + limits
        def f(x): J.x = x; return J.J(), J.dJ()
        r = minimize(f, J.x, jac=True, method='L-BFGS-B', options={'maxiter': iters, 'maxcor': 200}, tol=1e-14); J.x = r.x
    mean, worst = field_error(s, bs, shape)
    out = dict(shape=shape, coils=ncoils, total_coils=len(coils), gap_wanted=gap, length_wanted=length, energy_weight=energy, force_weight=force, mean_error=mean, max_error=worst, round_error=round_error[0],
               lengths=[float(l.J()) for l in lens], gap=float(cs.shortest_distance()), spacing=float(cc.shortest_distance()), bend=float(max(c.kappa().max() for c in base)),
               aspect=float(1 / s.minor_radius()), currents=[float(c.get_value()) for c in current], rmax_wanted=rmax, hold_field=hold_field, reach=reach(base)[0], height=reach(base)[1])
    out.update(metrics(s, coils, wind))
    return out, bs, s, base, current


if __name__ == '__main__':
    r, bs, s, base, current = design(**json.loads(sys.argv[1])); print(json.dumps(r))
    if len(sys.argv) > 2: save(sys.argv[2], r['shape'], base, current)

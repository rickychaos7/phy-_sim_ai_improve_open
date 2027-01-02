"""Checks for the coil-reach limit in coils.py (needs SIMSOPT): python test_coils.py
1. A round coil of radius 0.3 standing upright at R = 1 reaches exactly 1.3 and is 0.3 high.
2. The penalty is 0 inside the limit and equals the hand-worked mean of (R - rmax)^2 outside it.
3. Its gradient matches finite differences.
"""
import numpy as np
from simsopt.geo import create_equally_spaced_curves
from coils import CurveReach, reach

c = create_equally_spaced_curves(1, 1, stellsym=False, R0=1.0, R1=0.3, order=4, numquadpoints=400)[0]
far, high = reach([c])
assert abs(far - 1.3) < 1e-3 and abs(high - 0.3) < 1e-3, (far, high)
assert CurveReach(c, 1.31).J() == 0
# The coil sits in the plane phi = 0 (x = 1 + 0.3 cos t, z = 0.3 sin t), so R = x; mean of max(0, x - 1.2)^2 over t:
t = np.linspace(0, 2 * np.pi, 200001)[:-1]; hand = np.mean(np.maximum(0, 1 + 0.3 * np.cos(t) - 1.2) ** 2)
assert abs(CurveReach(c, 1.2).J() / hand - 1) < 1e-3, (CurveReach(c, 1.2).J(), hand)
J = CurveReach(c, 1.2); x0 = c.x.copy(); h = np.random.default_rng(1).normal(size=x0.shape); g = J.dJ() @ h
c.x = x0 + 1e-6 * h; a = J.J(); c.x = x0 - 1e-6 * h; b = J.J(); c.x = x0
assert abs((a - b) / 2e-6 / g - 1) < 1e-5, ((a - b) / 2e-6, g)
print('coil reach checks pass')

# The field-strength hold: its gradient with respect to the coil shapes matches finite differences.
import os
from simsopt.field import BiotSavart
from coils import load_set, MeanField
sh, s, base, cur, coils = load_set(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'coilsets', 'QH-5-0.13-3.2-f0.01.json'))
for c in cur: c.fix_all()
bs = BiotSavart(coils); M = MeanField(bs, s); x0 = M.x.copy(); h = np.random.default_rng(2).normal(size=x0.shape); g = M.dJ() @ h
M.x = x0 + 1e-6 * h; a = M.J(); M.x = x0 - 1e-6 * h; b = M.J(); M.x = x0
assert abs((a - b) / 2e-6 / g - 1) < 1e-4, ((a - b) / 2e-6, g)
print('field-strength checks pass')

# Full-pressure target: the plasma's own field through the boundary from SIMSOPT's virtual casing (coils.target)
# matches the independent BNORM code's file shipped with SIMSOPT, once both use the VMEC size and current.
# BNORM gives B.n / curpol as sin(m theta + n nfp phi) modes, curpol = (2 pi / nfp) * edge B_v.
from coils import target, surface, FILES, FULL_PRESSURE, TOTAL
from simsopt.mhd import Vmec
from simsopt.geo import SurfaceRZFourier
w = Vmec(f'{FILES}/{FULL_PRESSURE["QH5"]}').wout; R0 = SurfaceRZFourier.from_wout(f'{FILES}/{FULL_PRESSURE["QH5"]}').get_rc(0, 0)
t = target('QH5') / (TOTAL / (Vmec(f'{FILES}/{FULL_PRESSURE["QH5"]}').external_current() / R0))  # back to tesla at VMEC size
d = np.loadtxt(f'{FILES}/bnorm.20220102-01-053-003_QH_nfp4_aspect6p5_beta0p05_iteratedWithSfincs'); s5 = surface('QH5')
P, TH = np.meshgrid(s5.quadpoints_phi * 2 * np.pi, s5.quadpoints_theta * 2 * np.pi, indexing='ij')
curpol = 2 * np.pi / w.nfp * (1.5 * w.bsubvmnc[0][-1] - 0.5 * w.bsubvmnc[0][-2])
bnorm = curpol * sum(c * np.sin(m * TH + n * w.nfp * P) for m, n, c in d)
rel = np.sqrt(((t - bnorm) ** 2).mean() / (bnorm ** 2).mean())
assert rel < 0.03, rel
print('full-pressure target matches BNORM within %.1f%% (rms)' % (100 * rel))

# Built-wrong magnets (errors.py): the whole-ring field error of perfect coils matches the half-period one, for a
# vacuum shape and for a full-pressure shape (whose wanted field is rebuilt round the ring by symmetry), and
# build errors shrink to nothing as sigma does.
from simsopt.field import BiotSavart as _BS
from coils import field_error
from errors import full_error, perturbed
here = os.path.dirname(os.path.abspath(__file__))
for name in ['QH-5-0.13-3.2-f0.01', 'QH5-6-0.13-3.6-f0.01']:
    sh, s, base, cur, coils = load_set(os.path.join(here, 'coilsets', name + '.json'))
    half, ring = field_error(s, _BS(coils), sh)[0], full_error(sh, _BS(coils))[0]
    assert abs(ring / half - 1) < 0.02, (name, half, ring)
    e = [full_error(sh, perturbed(os.path.join(here, 'coilsets', name + '.json'), sg, 0.5, 1)[1])[0] for sg in (1e-7, 1e-3)]
    assert abs(e[0] / ring - 1) < 1e-3 and e[1] > ring, (name, ring, e)
    _, _, shift = perturbed(os.path.join(here, 'coilsets', name + '.json'), 2e-3, 0.5, 1)
    _, _, shift1 = perturbed(os.path.join(here, 'coilsets', name + '.json'), 1e-3, 0.5, 1)
    assert abs(shift / shift1 - 2) < 1e-6, (shift, shift1)  # same random draw, errors scale with sigma
print('build-error checks pass')

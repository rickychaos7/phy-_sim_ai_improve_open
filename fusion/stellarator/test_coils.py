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

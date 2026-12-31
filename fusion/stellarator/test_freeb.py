"""Checks for freeb.py and the QHR3 plasma (needs SIMSOPT, VMEC++'s wout_qh_r8_beta3.nc in WOUTS or SIMSOPT_FILES,
and a QHR3 coil set: set QHR3_COILS, default coilsets/QHR3-6-0.13-3.6.json)."""
import os
import numpy as np
from simsopt.geo import SurfaceRZFourier
from simsopt.mhd import Vmec
from coils import wout, FULL_PRESSURE
from freeb import scaled_field

HERE = os.path.dirname(os.path.abspath(__file__))
f = wout('QHR3'); w = Vmec(f).wout
assert abs(float(w.betatotal) - 0.03) < 0.001, w.betatotal  # the 3% plasma, made from input.qh_r8_stable_beta3
shape, bs, f, R0 = scaled_field(os.environ.get('QHR3_COILS', f'{HERE}/coilsets/QHR3-6-0.13-3.6.json'))
s = SurfaceRZFourier.from_wout(f, range='full torus', nphi=32, ntheta=32); g = s.gamma().reshape(-1, 3)
bs.set_points(g); B = bs.B()
# The coils at real size and current make the plasma's field strength, pointing the way VMEC expects.
assert abs(np.linalg.norm(B, axis=1).mean() / float(w.volavgB) - 1) < 0.03, (np.linalg.norm(B, axis=1).mean(), w.volavgB)
ph = np.stack([-g[:, 1], g[:, 0], 0 * g[:, 0]], 1); ph /= np.linalg.norm(ph, axis=1)[:, None]
assert np.sum(B * ph, 1).mean() > 0
# Little field through the edge (the rest cancels the plasma's own field, see coils.target).
Bn = np.sum(B.reshape(s.gamma().shape) * s.unitnormal(), axis=2) / np.linalg.norm(B.reshape(s.gamma().shape), axis=2)
assert np.abs(Bn).mean() < 0.01
print('freeb set-up ok')

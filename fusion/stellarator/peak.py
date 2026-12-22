"""Highest field at each coil set's own magnets, for a given plasma field and winding size."""
import json, sys, glob, os
import numpy as np
from simsopt import load
from coils import surface, FILES, load_any
MU = 4e-7 * np.pi
def ratio(bs, s, w):  # w: conductor radius per metre of major radius
    bs.set_points(s.gamma().reshape((-1, 3))); B0 = np.mean(np.linalg.norm(bs.B(), axis=1)); worst = 0
    P = [c.curve.gamma() for c in bs.coils]; D = [c.curve.gammadash() / len(c.curve.gamma()) for c in bs.coils]; I = [c.current.get_value() for c in bs.coils]
    n = len(bs.coils) // (2 * s.nfp)
    for i in range(n):
        x = P[i]; B = np.zeros_like(x)
        for p, d, cur in zip(P, D, I):
            r = x[:, None] - p[None]; B += MU * cur / 4 / np.pi * np.sum(np.cross(d[None], r) / ((r**2).sum(-1) + w * w * np.exp(-.5))[..., None]**1.5, axis=1)
        worst = max(worst, np.linalg.norm(B, axis=1).max() + MU * abs(I[i]) / (2 * np.pi * w))
    return worst / B0, max(map(abs, I)) / B0
if __name__ == '__main__':
    from scipy.io import netcdf_file
    for sh, f in (('QA', 'wout_LandremanPaul2021_QA_lowres.nc'), ('QH', 'wout_LandremanPaul2021_QH_reactorScale_lowres_reference.nc')):
        i = netcdf_file(f'{FILES}/{f}', mmap=False).variables['iotaf'][()]; print(sh, 'iota edge', abs(i[-1]), 'mid', abs(i[len(i) * 4 // 9]), 'aspect', 1 / surface(sh).minor_radius())
    for f in sorted(glob.glob(sys.argv[1] + '/*.json')):
        n = os.path.basename(f); s = surface(n[:2]); bs = load_any(f); print(n, [round(ratio(bs, s, w)[0], 2) for w in (.02, .03, .04)], 'A per T per m %.3g' % ratio(bs, s, .03)[1])

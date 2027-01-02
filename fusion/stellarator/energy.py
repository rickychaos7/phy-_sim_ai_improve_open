
"""Magnetic energy of each coil set. By the virial theorem the energy W sets the least
steel that can hold the magnets: volume >= W / stress. W is given in J for 1 T, 1 m
major radius, as w0 - w1*ln(r), with r the coil's half thickness over major radius."""
import json, os, sys
import numpy as np
from simsopt import load
def energy(coils, B, r):
    k = [(c.curve.gamma(), c.curve.gammadash() / len(c.curve.quadpoints), c.current.get_value()) for c in coils]
    P = np.array([x[0] for x in k]); D = np.array([x[1] for x in k]) * np.array([x[2] for x in k])[:, None, None]
    W = 0
    for i in range(len(P)):
        d2 = ((P[i][:, None, None, :] - P[None]) ** 2).sum(-1)      # finite round coil: Landreman, Hurwitz & Antonsen regularisation
        W += 0.5e-7 * (np.einsum('ax,cbx->acb', D[i], D) / np.sqrt(d2 + r * r * np.exp(-0.5))).sum()
    return W / B ** 2
if __name__ == '__main__':
    # check: one round loop, radius 1, wire 0.05, uniform current: L = mu0 R (ln(8R/a) - 7/4)
    from simsopt.geo import CurveXYZFourier
    from simsopt.field import Coil, Current
    c = CurveXYZFourier(400, 1); c.x = [0, 0, 1, 0, 1, 0, 0, 0, 0]
    print('loop', energy([Coil(c, Current(1.))], 1, .05) * 2, 'exact', 4e-7 * np.pi * (np.log(160) - 1.75))
    sys.path.insert(0, sys.argv[1]); from coils import surface, load_any
    M = json.load(open(sys.argv[1] + '/magnets.json')); shapes = {}
    for m in M:
        bs = load_any(os.environ.get('COILSETS', 'coilsets') + '/' + m['id'] + '.json'); s = shapes.setdefault(m['shape'], surface(m['shape']))
        bs.set_points(s.gamma().reshape(-1, 3)); B = bs.AbsB().mean()
        lo, hi = [energy(bs.coils, B, r) for r in (.02, .04)]
        w1 = (lo - hi) / np.log(2); m['energy'] = [round(lo + w1 * np.log(.02)), round(w1)]
        print(m['id'], m['energy'], 'W at 7.5 T, 10 m (GJ)', round(hi * 7.5**2 * 1000 / 1e9, 1))
    json.dump(M, open(sys.argv[1] + '/magnets.json', 'w'), indent=1)

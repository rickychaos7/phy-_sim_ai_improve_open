"""Read a VMEC wout into DESC at a chosen radial fit resolution, report how far the fit is from force balance,
and the largest ballooning lambda on chosen surfaces (8 field lines, 3 turns).

DESC's own documentation warns that such a fit "is not expected to be in force balance" and should be re-solved
before computing derived quantities. This script measures how far off it is. (Dec 28: 26-42% for qh_r8 from
VMEC++, so ballooning numbers from refitted VMEC files are not trusted; balloon_vmec.py works on VMEC's data directly.)

  python refit_check.py WOUT L [RHO ...]     (L = 0: DESC's default radial resolution)
"""
import json, os, sys, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ballooning import ballooning
from desc.vmec import VMECIO
path, L = sys.argv[1], (int(sys.argv[2]) if sys.argv[2] != '0' else None)
rho = [float(x) for x in sys.argv[3:]] or [0.5, 0.7, 0.8, 0.9]
t = time.time(); eq = VMECIO.load(path, L=L)
f = eq.compute(['<|F|>_vol', '<|grad(|B|^2)|/2mu0>_vol'])
from desc.grid import LinearGrid
fe = []
for r in rho:
    g = LinearGrid(rho=np.array([r]), M=2 * eq.M_grid, N=2 * eq.N_grid, NFP=eq.NFP)
    d = eq.compute(['|F|', '|grad(|B|^2)|/2mu0'], grid=g); fe.append(float(np.mean(d['|F|']) / np.mean(d['|grad(|B|^2)|/2mu0'])))
lam = ballooning(eq, rho, nalpha=4, chunk=4)
print(json.dumps(dict(file=path, L=eq.L, M=eq.M, N=eq.N, force_error_vol=float(np.ravel(f['<|F|>_vol'])[0] / np.ravel(f['<|grad(|B|^2)|/2mu0>_vol'])[0]), rho=rho, force_error=fe, max_lambda=lam, minutes=(time.time() - t) / 60)))

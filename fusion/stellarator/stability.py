"""Is the plasma stable at full pressure? Mercier test with DESC (a second equilibrium code, independent of VMEC).

The Mercier criterion asks whether small 'interchange' ripples on each magnetic surface grow. D_Mercier > 0
means stable on that surface. It adds four parts: magnetic shear (twist changing with radius, stabilising),
magnetic well (field stronger outward, stabilising), and the current and geodesic parts (usually destabilising).
It is a local, necessary test: passing it does not prove stability (ballooning and global modes are separate).

  python stability.py check WOUT             DESC's Mercier on a VMEC equilibrium, beside VMEC's own DMerc
  python stability.py solve WOUT BETA RES B [AM]   keep WOUT's boundary, solve a new DESC equilibrium with average
        pressure BETA, no net plasma current, field B (T). AM: pressure shape as VMEC power-series coefficients in s
        (JSON list, e.g. [1,-1] for p0 (1 - s)); default: WOUT's own pressure shape.
Needs DESC (pip install desc-opt), in its own Python environment.
"""
import json, sys
import numpy as np
from desc.vmec import VMECIO
from desc.grid import LinearGrid

KEYS = ['D_Mercier', 'D_well', 'D_geodesic', 'D_shear', 'D_current', 'iota']


def mercier(eq, s):
    rho = np.sqrt(np.asarray(s))
    g = LinearGrid(rho=rho, M=2 * eq.M_grid + 1, N=2 * eq.N_grid + 1, NFP=eq.NFP, sym=eq.sym)
    d = eq.compute(KEYS, grid=g)
    return {k: [float(x) for x in d[k][g.unique_rho_idx]] for k in KEYS}


def check(wout, s=(0.1, 0.2, 0.3, 0.5, 0.7, 0.9)):
    from scipy.io import netcdf_file
    v = netcdf_file(wout, 'r', mmap=False).variables; ns = int(v['ns'][()])
    vm = [float(v['DMerc'][()][int(round(x * (ns - 1)))]) for x in s]
    out = dict(wout=wout.split('/')[-1], beta=float(v['betatotal'][()]), s=list(s), vmec_DMerc=vm, **mercier(VMECIO.load(wout), s))
    return out


def solve(wout, beta_want, res=6, B=5.7, am=None, save=None):
    from desc.equilibrium import Equilibrium
    from desc.profiles import PowerSeriesProfile
    from desc.continuation import solve_continuation_automatic
    src = VMECIO.load(wout); surf = src.surface; surf.change_resolution(M=res, N=res)
    if am is None:
        from scipy.io import netcdf_file
        am = [float(x) for x in netcdf_file(wout, 'r', mmap=False).variables['am'][()]]
    am = np.trim_zeros(np.array(am, float), 'b'); am = am / am[0]
    shape = np.zeros(2 * len(am) - 1); shape[::2] = am  # s^k = rho^(2k)
    p0 = beta_want * B ** 2 / (4e-7 * np.pi)  # first guess: beta = 2 mu0 <p> / B^2 with <p> about p0 / 2
    eq = Equilibrium(Psi=src.Psi, NFP=src.NFP, L=res, M=res, N=res, surface=surf, sym=True,
                     pressure=PowerSeriesProfile(p0 * shape), current=PowerSeriesProfile([0, 0, 0]))
    eq = solve_continuation_automatic(eq, verbose=0, maxiter=60)[-1]
    beta = float(eq.compute('<beta>_vol')['<beta>_vol'])
    eq.pressure = PowerSeriesProfile(p0 * shape * beta_want / beta)  # rescale to the wanted pressure
    eq.solve(verbose=0, maxiter=60, ftol=1e-4)
    if save: eq.save(save)
    s = list(np.round(np.linspace(0.05, 0.95, 19), 3)); d = eq.compute(['<beta>_vol', '<|F|>_vol', '<|grad(|B|^2)|/2mu0>_vol'])
    m = mercier(eq, s)
    return dict(wout=wout.split('/')[-1], beta=float(d['<beta>_vol']), res=res, B=B, am=[float(x) for x in am], s=s,
                force_error=float(np.ravel(d['<|F|>_vol'])[0] / np.ravel(d['<|grad(|B|^2)|/2mu0>_vol'])[0]),
                unstable_share=float(np.mean(np.array(m['D_Mercier']) < 0)), **m)


if __name__ == '__main__':
    if sys.argv[1] == 'check': print(json.dumps(check(sys.argv[2])))
    else: print(json.dumps(solve(sys.argv[2], float(sys.argv[3]), int(sys.argv[4]), float(sys.argv[5]), json.loads(sys.argv[6]) if len(sys.argv) > 6 else None)))

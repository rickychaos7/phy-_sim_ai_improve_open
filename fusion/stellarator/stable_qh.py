"""Can the plasma shape itself be made stable at full pressure? Reshape a QH plasma with DESC.

stability.py found the Landreman-Paul QH shape (behind our champion magnets) unstable to Mercier interchange
across the whole radius at 2 to 5% pressure. Here DESC changes the plasma boundary - which is what the magnets
then have to produce - to push the Mercier number above zero while keeping the field quasi-helically
symmetric (so fast helium stays confined) and keeping the aspect ratio. Pressure 4%, no net plasma current.

  python stable_qh.py OUT.h5 [BETA] [WEIGHT] [MAXITER] [KMAX] [FTOL] [START.h5 RES] [MARGIN]

Writes OUT.h5 (DESC equilibrium) and prints one JSON line: quasi-symmetry error before/after, Mercier
before/after on 19 surfaces, aspect ratio, iota.
  python stable_qh.py check OUT.h5 [RES]   re-solve at finer resolution (default 10) and repeat the test Needs DESC (pip install desc-opt).
Objectives follow DESC's own precise_QH example (Dudt, Conlin, Panici and Kolemen 2023) plus DESC's
MercierStability objective with a lower bound of zero.
"""
import json, os, sys, time
import numpy as np
from desc.vmec import VMECIO
from desc.grid import LinearGrid
from desc.objectives import (ObjectiveFunction, ForceBalance, FixBoundaryR, FixBoundaryZ, FixPressure, FixCurrent,
                             FixPsi, QuasisymmetryTwoTerm, MercierStability, AspectRatio)
from stability import mercier

FILES = os.environ.get('SIMSOPT_FILES', '/home/claude/simsopt-src/tests/test_files')
WOUT = f'{FILES}/wout_LandremanPaul2021_QH_reactorScale_lowres_reference.nc'
S = list(np.round(np.linspace(0.05, 0.95, 19), 3))


def summary(eq, helicity):
    g = LinearGrid(M=eq.M_grid, N=eq.N_grid, NFP=eq.NFP, rho=np.linspace(0.2, 1, 9), sym=eq.sym)
    qs = QuasisymmetryTwoTerm(eq, helicity=helicity, grid=g, normalize=False); qs.build(verbose=0)
    f = qs.compute(*qs.xs(eq)); B = float(eq.compute('<|B|>_vol')['<|B|>_vol'])
    m = mercier(eq, S)
    d = eq.compute(['R0/a', '<beta>_vol'])
    return dict(qs_rms=float(np.sqrt(np.mean(f ** 2))) / B ** 3, aspect=float(d['R0/a']), beta=float(d['<beta>_vol']),
                unstable_share=float(np.mean(np.array(m['D_Mercier']) < 0)), D_Mercier=m['D_Mercier'],
                D_well=m['D_well'], D_shear=m['D_shear'], iota=m['iota'])


def run(out, beta=0.04, weight=10.0, maxiter=25, kmax=3, ftol=1e-2, start=None, res=6, margin=0.0, B=5.86):
    """start: an earlier OUT.h5 to continue from at resolution res; otherwise the published QH shape at res 6.
    margin: the Mercier number (Wb^-2) every surface must reach, so that a stable answer is not a rounding effect."""
    from stability import solve
    from desc.io import load
    t = time.time()
    if start:
        eq = load(start); eq.change_resolution(L=res, M=res, N=res, L_grid=2 * res, M_grid=2 * res, N_grid=2 * res)
        eq.solve(verbose=0, maxiter=150, ftol=1e-5)
    else:
        eq_file = out.replace('.h5', '_start.h5')
        if not os.path.exists(eq_file):
            solve(WOUT, beta, res, B, [1, -1], save=eq_file)
        eq = load(eq_file)
    # pick the helicity sign that the starting shape actually has
    hel = min([(1, eq.NFP), (1, -eq.NFP)], key=lambda h: summary(eq, h)['qs_rms'])
    before = summary(eq, hel); A0 = before['aspect']
    rho = np.linspace(0.2, 1, 9)
    gq = LinearGrid(M=eq.M_grid, N=eq.N_grid, NFP=eq.NFP, rho=rho, sym=eq.sym)
    gm = LinearGrid(M=eq.M_grid, N=eq.N_grid, NFP=eq.NFP, rho=np.sqrt(np.linspace(0.1, 0.9, 9)), sym=eq.sym)
    for k in range(1, kmax + 1):
        obj = ObjectiveFunction((QuasisymmetryTwoTerm(eq, helicity=hel, grid=gq),
                                 MercierStability(eq, grid=gm, bounds=(margin, np.inf), weight=weight),
                                 AspectRatio(eq, target=A0, weight=10)))
        R_fix = np.vstack([eq.surface.R_basis.modes[np.max(np.abs(eq.surface.R_basis.modes), 1) > k, :], [0, 0, 0]])
        Z_fix = eq.surface.Z_basis.modes[np.max(np.abs(eq.surface.Z_basis.modes), 1) > k, :]
        cons = (ForceBalance(eq), FixBoundaryR(eq, modes=R_fix), FixBoundaryZ(eq, modes=Z_fix),
                FixPressure(eq), FixCurrent(eq), FixPsi(eq))
        eq, _ = eq.optimize(objective=obj, constraints=cons, optimizer='proximal-lsq-exact', maxiter=maxiter,
                            verbose=1, copy=True, ftol=ftol, options={'initial_trust_ratio': 0.5})
    # the reshaped plasma holds a little more or less pressure for the same profile: scale back to BETA and re-solve
    from desc.profiles import PowerSeriesProfile
    b = float(eq.compute('<beta>_vol')['<beta>_vol']); eq.pressure = PowerSeriesProfile(np.asarray(eq.pressure.params) * beta / b, modes=eq.pressure.basis.modes[:, 0])
    eq.solve(verbose=0, maxiter=100, ftol=1e-4)
    eq.save(out)
    after = summary(eq, hel)
    return dict(start=os.path.basename(start or WOUT), margin=margin, helicity=hel, beta_target=beta, weight=weight, maxiter=maxiter, kmax=kmax, ftol=ftol,
                res=res, B=B, s=S, minutes=round((time.time() - t) / 60, 1), before=before, after=after)


def check(path, res=10):
    """Re-solve a saved equilibrium at a finer resolution and repeat the Mercier test (a stable answer at coarse
    resolution can be a rounding effect). Also writes PATH.input for the VMEC++ check in vmec_check.py."""
    from desc.io import load
    eq = load(path); VMECIO.write_vmec_input(eq, path.replace('.h5', '.input'))
    eq.change_resolution(L=res, M=res, N=res, L_grid=2 * res, M_grid=2 * res, N_grid=2 * res); eq.solve(verbose=0, maxiter=150, ftol=1e-5)
    m = mercier(eq, S)
    return dict(check=os.path.basename(path), code='DESC', res=res, beta=float(eq.compute('<beta>_vol')['<beta>_vol']), s=S,
                unstable_share=float(np.mean(np.array(m['D_Mercier']) < 0)), D_Mercier=m['D_Mercier'], iota=m['iota'])


if __name__ == '__main__':
    if sys.argv[1] == 'check': print(json.dumps(check(sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 10))); sys.exit()
    a = sys.argv[1:]; d = [None, 0.04, 10.0, 25, 3, 1e-2, None, 6, 0.0]; t = [str, float, float, int, int, float, str, int, float]
    args = [f(x) for f, x in zip(t, a)] + d[len(a):]
    print(json.dumps(run(*args)))

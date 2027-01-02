"""Reshape qh_r8 so its outer third also passes the ideal-ballooning test, keeping Mercier and quasi-symmetry.

qh_r8 (stable_qh.py, Dec 25) passes Mercier everywhere but ballooning.py (Dec 26) found it ballooning-unstable at
70, 80 and 90% of the radius (DESC, resolution 8). Here DESC changes the plasma boundary again with four goals:
  - quasi-helical symmetry (QuasisymmetryTwoTerm, as in stable_qh.py), so fast helium stays confined,
  - Mercier number at least MARGIN on 9 surfaces (MercierStability, as in stable_qh.py),
  - ballooning lambda at most zero at RHO_OPT (DESC's BallooningStability objective; same solver as ballooning.py),
  - the same aspect ratio.
Pressure stays at 4% with no net plasma current. Then the full ballooning test (8 surfaces, 16 field lines) and the
Mercier test are repeated on the result.

  python ballooning_qh.py START.h5 OUT.h5 [WEIGHT] [MAXITER] [KMAX] [NALPHA] [MARGIN] [RHO,RHO,...]

START.h5: qh_r8 solved by DESC at resolution 8 (python ballooning.py input shapes/input.qh_r8_stable_beta4 8).
Prints one JSON line. Writes OUT.h5 and OUT.input (VMEC input, for a VMEC++ check).
Needs DESC (pip install desc-opt).
"""
import json, sys, time
import numpy as np
from desc.io import load
from desc.vmec import VMECIO
from desc.grid import LinearGrid
from desc.objectives import (ObjectiveFunction, ForceBalance, FixBoundaryR, FixBoundaryZ, FixPressure, FixCurrent,
                             FixPsi, QuasisymmetryTwoTerm, MercierStability, AspectRatio, BallooningStability)
from desc.profiles import PowerSeriesProfile
from stable_qh import summary as qs_mercier
from ballooning import summary as ball, RHO

RHO_OPT = [0.7, 0.8, 0.9]


def run(start, out, weight=10.0, maxiter=15, kmax=3, nalpha=4, margin=1e-5, rho_opt=None, beta=0.04):
    rho_opt = rho_opt or RHO_OPT
    t = time.time()
    eq = load(start)
    hel = min([(1, eq.NFP), (1, -eq.NFP)], key=lambda h: qs_mercier(eq, h)['qs_rms'])
    before = dict(**qs_mercier(eq, hel), ballooning=ball(eq, RHO))
    A0 = before['aspect']
    gq = LinearGrid(M=eq.M_grid, N=eq.N_grid, NFP=eq.NFP, rho=np.linspace(0.2, 1, 9), sym=eq.sym)
    gm = LinearGrid(M=eq.M_grid, N=eq.N_grid, NFP=eq.NFP, rho=np.sqrt(np.linspace(0.1, 0.9, 9)), sym=eq.sym)
    alpha = np.linspace(0, np.pi, nalpha, endpoint=False)  # field lines on half the surface (stellarator symmetry)
    for k in range(1, kmax + 1):
        obj = ObjectiveFunction((
            QuasisymmetryTwoTerm(eq, helicity=hel, grid=gq),
            MercierStability(eq, grid=gm, bounds=(margin, np.inf), weight=30),
            BallooningStability(eq, rho=np.array(rho_opt), alpha=alpha, nturns=3, nzetaperturn=100, lambda0=0.0, w0=1.0, w1=10.0,
                                weight=weight),
            AspectRatio(eq, target=A0, weight=10)))
        R_fix = np.vstack([eq.surface.R_basis.modes[np.max(np.abs(eq.surface.R_basis.modes), 1) > k, :], [0, 0, 0]])
        Z_fix = eq.surface.Z_basis.modes[np.max(np.abs(eq.surface.Z_basis.modes), 1) > k, :]
        cons = (ForceBalance(eq), FixBoundaryR(eq, modes=R_fix), FixBoundaryZ(eq, modes=Z_fix),
                FixPressure(eq), FixCurrent(eq), FixPsi(eq))
        eq, _ = eq.optimize(objective=obj, constraints=cons, optimizer='proximal-lsq-exact', maxiter=maxiter,
                            verbose=1, copy=True, ftol=1e-3, options={'initial_trust_ratio': 0.5})
    b = float(eq.compute('<beta>_vol')['<beta>_vol'])
    eq.pressure = PowerSeriesProfile(np.asarray(eq.pressure.params) * beta / b, modes=eq.pressure.basis.modes[:, 0])
    eq.solve(verbose=0, maxiter=100, ftol=1e-4)
    eq.save(out); VMECIO.write_vmec_input(eq, out.replace('.h5', '.input'))
    after = dict(**qs_mercier(eq, hel), ballooning=ball(eq, RHO))
    keep = lambda d: {k: d[k] for k in ('qs_rms', 'aspect', 'beta', 'unstable_share', 'D_Mercier', 'iota', 'ballooning')}
    return dict(start=start.split('/')[-1], weight=weight, maxiter=maxiter, kmax=kmax, nalpha=nalpha, margin=margin, rho_opt=rho_opt,
                minutes=round((time.time() - t) / 60, 1), before=keep(before), after=keep(after))


if __name__ == '__main__':
    a = sys.argv[1:]; rl = lambda x: [float(r) for r in x.split(',')]
    t = [str, str, float, int, int, int, float, rl]; d = [None, None, 10.0, 15, 3, 4, 1e-5, None]
    args = [f(x) for f, x in zip(t, a)] + d[len(a):]
    print(json.dumps(run(*args)))

"""Ideal ballooning stability with DESC: the next test after Mercier (stability.py).

Ballooning modes are ripples stretched along field lines that grow where the pressure falls off on the outer,
'bad-curvature' side. DESC solves the ideal-MHD ballooning equation along field lines (the method of Gaur et al., doi:10.1017/S0022377823000107, as cited in DESC's source;
paper not opened here)
and returns lambda, the largest eigenvalue: lambda > 0 means unstable on that surface.

  python ballooning.py wout WOUT [RHO ...]           on a VMEC equilibrium (read by DESC)
  python ballooning.py input INPUT RES [RHO ...]      solve INPUT (a VMEC input file) with DESC at resolution RES, then test
  python ballooning.py h5 FILE.h5 [RHO ...]           on a saved DESC equilibrium
Prints one JSON line: for each rho, the largest lambda over 16 field lines and 15 ballooning angles.
Needs DESC (pip install desc-opt).
"""
import json, sys
import numpy as np

RHO = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]


def ballooning(eq, rho=RHO, nturns=3, nzetaperturn=200, nalpha=8, chunk=4):
    from desc.objectives import BallooningStability
    out = []
    alphas = np.linspace(0, 2 * np.pi, 2 * nalpha, endpoint=False)
    for r in rho:
        best = -np.inf
        for k in range(0, len(alphas), chunk):  # a few field lines at a time, to fit in memory at high resolution
            obj = BallooningStability(eq, rho=np.array([r]), nturns=nturns, nzetaperturn=nzetaperturn, lambda0=-1.0, w0=0.0, w1=1.0,
                                      alpha=alphas[k:k + chunk])
            obj.build(verbose=0, use_jit=False)
            # with lambda0 = -1 and w0 = 0 the metric is max(lambda) + 1 (a result of -1 means lambda <= -1, well stable)
            best = max(best, float(np.ravel(obj.compute(*obj.xs(eq)))[0]) - 1.0)
        out.append(best)
    return out


def summary(eq, rho, **kw):
    lam = ballooning(eq, rho, **kw)
    return dict(rho=list(rho), max_lambda=lam, unstable=[r for r, l in zip(rho, lam) if l > 0],
                beta=float(eq.compute('<beta>_vol')['<beta>_vol']))


def from_input(path, res):
    from desc.input_reader import InputReader
    from desc.equilibrium import Equilibrium
    from desc.continuation import solve_continuation_automatic
    inp = InputReader.parse_vmec_inputs(path)[-1]
    inp.update(dict(L=res, M=res, N=res, L_grid=2 * res, M_grid=2 * res, N_grid=2 * res))
    eq = Equilibrium(**{k: v for k, v in inp.items() if k in ('Psi', 'NFP', 'L', 'M', 'N', 'L_grid', 'M_grid', 'N_grid', 'pressure', 'current', 'iota', 'surface', 'sym', 'spectral_indexing', 'axis')})
    return solve_continuation_automatic(eq, verbose=0, maxiter=100)[-1]


if __name__ == '__main__':
    mode, path = sys.argv[1], sys.argv[2]
    if mode == 'wout':
        from desc.vmec import VMECIO
        eq = VMECIO.load(path); rho = [float(x) for x in sys.argv[3:]] or RHO; extra = {}
    elif mode == 'input':
        res = int(sys.argv[3]); eq = from_input(path, res); rho = [float(x) for x in sys.argv[4:]] or RHO
        f = eq.compute(['<|F|>_vol', '<|grad(|B|^2)|/2mu0>_vol']); extra = dict(res=res, force_error=float(np.ravel(f['<|F|>_vol'])[0] / np.ravel(f['<|grad(|B|^2)|/2mu0>_vol'])[0]))
        eq.save(path.split('/')[-1] + f'_desc{res}.h5')
    else:
        from desc.io import load
        eq = load(path); rho = [float(x) for x in sys.argv[3:]] or RHO; extra = {}
    print(json.dumps(dict(mode=mode, file=path.split('/')[-1], **extra, **summary(eq, rho))))

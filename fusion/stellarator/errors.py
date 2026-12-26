"""What happens when the magnets are built or placed slightly wrong?

Every real coil comes out a little off its drawing. Following SIMSOPT's stochastic coil example
(examples/2_Intermediate/stage_two_optimization_stochastic.py, from Wechsung et al.), each coil gets two smooth
random errors along its length: one shared by every copy of a coil shape (a 'systematic' manufacturing error)
and one of its own (a placement or winding error). Each is a Gaussian process with standard deviation `sigma`
and correlation length `length`, both per metre of major radius (the example uses 0.001 and 0.5 at 1 m).
For our 13.8 m ring, sigma = 0.001 means about 14 mm.

For each of `samples` random builds, this reports the field error (as in coils.field_error, but over the whole
ring because the errors break the symmetry) and, with --alphas, the share of fast helium lost (alphas.py).
Usage: python errors.py COILSET.json '{"sigma": 0.001, "samples": 4, "alphas": 1}'
"""
import json, os, sys
import numpy as np
from simsopt.field import BiotSavart, Coil, coils_via_symmetries
from simsopt.geo import GaussianSampler, CurvePerturbed, PerturbationSample
from coils import load_set, surface, target, FULL_PRESSURE


def full_error(shape, bs):
    """Average and worst |B.n - wanted|/|B| over the whole plasma boundary (full torus)."""
    s = surface(shape, 128, 32, 'full torus'); g = s.gamma()
    bs.set_points(g.reshape((-1, 3))); B = bs.B().reshape(g.shape)
    t = 0
    if shape in FULL_PRESSURE:  # the wanted field repeats every half period with stellarator symmetry: rebuild it
        h = target(shape, 32, 32)  # half period, 32 x 32
        sh = surface(shape, 32, 32, 'half period')
        from scipy.interpolate import RegularGridInterpolator
        nfp = s.nfp; ph = s.quadpoints_phi * nfp % 1; th = s.quadpoints_theta  # fraction of one period
        P, T = np.meshgrid(ph, th, indexing='ij'); flip = P > 0.5  # second half of each period: mirror image, B.n flips sign
        Pm = np.where(flip, 1 - P, P); Tm = np.where(flip, (1 - T) % 1, T)
        phq = sh.quadpoints_phi * nfp; thq = sh.quadpoints_theta
        ext = np.concatenate([h, h[:, :1]], axis=1); thx = np.append(thq, 1.0)
        f = RegularGridInterpolator((phq, thx), ext, bounds_error=False, fill_value=None)
        t = f(np.stack([np.clip(Pm, phq[0], phq[-1]), Tm], -1)) * np.where(flip, -1, 1)
    e = np.abs(np.sum(B * s.unitnormal(), axis=2) - t) / np.linalg.norm(B, axis=2)
    return float(e.mean()), float(e.max())


def perturbed(path, sigma, length, seed):
    """BiotSavart for one random build of the coil set: systematic + individual errors, as in the SIMSOPT example."""
    shape, s, base, current, _ = load_set(path)
    rg = np.random.Generator(np.random.PCG64DXSM(seed))
    sampler = GaussianSampler(base[0].quadpoints, sigma, length, n_derivs=1)
    sysb = [CurvePerturbed(c, PerturbationSample(sampler, randomgen=rg)) for c in base]
    coils = coils_via_symmetries(sysb, current, s.nfp, True)
    coils = [Coil(CurvePerturbed(c.curve, PerturbationSample(sampler, randomgen=rg)), c.current) for c in coils]
    shift = max(float(np.linalg.norm(c.curve.gamma() - c0.curve.gamma(), axis=1).max()) for c, c0 in zip(coils, coils_via_symmetries(base, current, s.nfp, True)))
    return shape, BiotSavart(coils), shift


def run(path, sigma=1e-3, length=0.5, samples=4, alphas=0, particles=200, seed0=1):
    shape, s, base, current, coils = load_set(path)
    out = dict(id=os.path.basename(path)[:-5], sigma=sigma, length=length, perfect_error=full_error(shape, BiotSavart(coils))[0], builds=[])
    if alphas and sigma == 0:
        from alphas import losses
        out['perfect_lost'] = losses(shape, BiotSavart(coils), n=particles, symmetric=False)['lost']
    for k in range(samples if sigma > 0 else 0):
        shape, bs, shift = perturbed(path, sigma, length, seed0 + k)
        b = dict(seed=seed0 + k, error=full_error(shape, bs)[0], largest_shift=shift)
        if alphas:
            from alphas import losses
            b['lost'] = losses(shape, bs, n=particles, symmetric=False)['lost']
        out['builds'].append(b); print(json.dumps(b), file=sys.stderr, flush=True)
    return out


if __name__ == '__main__':
    print(json.dumps(run(sys.argv[1], **(json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}))))

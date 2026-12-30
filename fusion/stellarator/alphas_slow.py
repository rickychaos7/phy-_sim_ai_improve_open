"""Fast helium followed over its whole slowing-down time, with collisions (focus step 4).

alphas_eq.py follows 3.5 MeV helium for 0.01 s with no collisions. Real helium takes a few tenths of a second
to slow down, and collisions both drain its energy and change its direction, which can knock a trapped
particle onto a losing orbit. Here each particle alternates between
  1. a stretch of collisionless guiding-centre motion in the VMEC equilibrium (SIMSOPT's Boozer tracer, as in
     alphas_eq.py), of length dt, and
  2. a collision kick from slowing.py (speed lost to electrons and ions, pitch-angle scattering on ions),
until it reaches the boundary (lost) or slows below E_STOP (thermalised, kept).
Births follow the D-T fusion rate over the radius (VMEC volume weights, Boozer angles uniform), with
isotropic directions, as in Landreman, Buller and Drevlak (2022), whose losses (computed with the separate
code ANTS) are the check: "about 2% or less" for their new shapes, and QH shapes below ITER's ~1%.

Other sizes: guiding-centre orbits in a field scaled by length L and strength K are the orbits in the original
field of a particle with charge multiplied by L*K, with time stretched by L (dimensional analysis). So the
champion (R = 13.8 m, B = 7.05 T) is followed in the 13.6 m, 5.86 T VMEC file with that rescaling.

Usage: python alphas_slow.py SHAPE '{"n":100, "dt":2e-3, "scale":[L,K], "plasma":[n_avg_1e20, T_avg_keV]}'
SHAPE: QH (vacuum reactor-scale QH behind the champion's magnets) or QH5 (5% pressure, coils.FULL_PRESSURE).
"""
import json, sys, time
import numpy as np
import multiprocessing as mp
Pool = mp.get_context('fork').Pool
import slowing as sl

E_STOP = 100.0  # keV: counted as thermalised below this (sensitivity checked with 50 keV)
_F = {}


def _field(shape, degree=3, grid=15):
    from simsopt.mhd import Vmec
    from simsopt.mhd.boozer import Boozer
    import simsopt.field.boozermagneticfield as _bmf
    from simsopt.field import BoozerRadialInterpolant, InterpolatedBoozerField
    from coils import FILES, FULL_PRESSURE
    from alphas import WOUT
    _bmf.Vmec, _bmf.Boozer = Vmec, Boozer
    vmec = Vmec(f'{FILES}/{FULL_PRESSURE.get(shape) or WOUT[shape]}')
    vacuum = shape not in FULL_PRESSURE
    bri = BoozerRadialInterpolant(vmec, 3, enforce_vacuum=vacuum, no_K=True)  # K is not used by the gc_noK and gc_vac tracers
    nfp = vmec.wout.nfp
    field = InterpolatedBoozerField(bri, degree, (0, 1, grid), (0, np.pi, grid), (0, 2 * np.pi / nfp, grid), True, nfp=nfp, stellsym=True)
    vp = np.abs(np.array(vmec.wout.vp[1:]))  # dV/ds on the half grid
    return dict(field=field, bri=bri, vacuum=vacuum,  # bri must stay alive: the field calls back into it
                nfp=nfp, vp=vp, R=float(vmec.wout.Rmajor_p), a=float(vmec.wout.Aminor_p), B=float(vmec.wout.volavgB))


def births(n, prof, vp, nfp, rng):
    """Birth points (s, theta, zeta) and pitch, weighted by fusion rate times volume."""
    sh = (np.arange(len(vp)) + 0.5) / len(vp)
    w = vp * prof.birth(sh); w = w / w.sum()
    i = rng.choice(len(sh), size=n, p=w)
    s = np.clip(sh[i] + (rng.random(n) - 0.5) / len(vp), 1e-3, 0.999)
    return np.column_stack([s, rng.uniform(0, 2 * np.pi, n), rng.uniform(0, 2 * np.pi / nfp, n)]), rng.uniform(-1, 1, n)


def follow(args):
    """One particle from birth to loss or thermalisation. Returns (lost, time, energy keV at the end, kicks)."""
    from simsopt.field import trace_particles_boozer, MaxToroidalFluxStoppingCriterion, MinToroidalFluxStoppingCriterion
    stz, lam, prof, dt, L, K, seed, tol, collide, tmax, e_stop = args
    rng = np.random.default_rng(seed)
    f = _F['field']; mode = 'gc_vac' if _F['vacuum'] else 'gc_noK'
    e_kev, t, k = 3.5e3, 0.0, 0
    stz = np.array(stz, float)
    stop = [MaxToroidalFluxStoppingCriterion(1.0), MinToroidalFluxStoppingCriterion(1e-4)]
    while t < tmax:
        ekin = e_kev * 1e3 * sl.E; v = np.sqrt(2 * ekin / sl.M_ALPHA)
        ty, hits = trace_particles_boozer(f, stz[None, :], np.array([lam * v]), tmax=dt / L, mass=sl.M_ALPHA,
                                          charge=sl.Z_ALPHA * sl.E * L * K, Ekin=ekin, tol=tol, mode=mode,
                                          stopping_criteria=stop, forget_exact_path=True)
        h = hits[0]
        if len(h) and h[-1][1] == -1:  # reached s = 1
            return (True, t + h[-1][0] * L, e_kev, k)
        last = ty[0][-1]
        t += dt; k += 1
        stz = np.array(last[1:4]); stz[0] = min(max(stz[0], 1e-4), 0.9999)
        lam = float(np.clip(last[4] / v, -1, 1))
        if collide:
            s = stz[0]
            vn, ln = sl.kick(np.array([v]), np.array([lam]), prof.ne(s), prof.te(s), dt, rng)
            lam = float(ln[0]); e_kev = 0.5 * sl.M_ALPHA * float(vn[0]) ** 2 / (1e3 * sl.E)
            if e_kev < e_stop:
                return (False, t, e_kev, k)
    return (False, t, e_kev, k)


def run(shape, n=100, dt=2e-3, scale=(1.0, 1.0), plasma=None, seed=1, tol=1e-8, collide=True, tmax=2.0, procs=2, e_stop=E_STOP):
    prof = sl.Profiles.averaged(*[plasma[0] * 1e20, plasma[1]]) if plasma else sl.Profiles()
    geo = _field(shape)
    L, K = scale
    rng = np.random.default_rng(seed)
    stz, lam = births(n, prof, geo['vp'], geo['nfp'], rng)
    jobs = [(stz[i], lam[i], prof, dt, L, K, seed * 100003 + i, tol, collide, tmax, e_stop) for i in range(n)]
    t0 = time.time()
    _F.update(geo)  # built once; the worker processes inherit it (fork)
    follow((stz[0], lam[0], prof, 1e-7, L, K, 0, tol, False, 1e-7, e_stop))  # fills the field's lazy interpolants before forking
    with Pool(procs) as pool:
        out = pool.map(follow, jobs, chunksize=1)
    lost = [o for o in out if o[0]]
    frac = len(lost) / n
    e_lost = sum(o[2] for o in lost) / (3.5e3 * n)  # share of birth energy carried out at the moment of loss
    return dict(id=f'{shape}-slowing', particles=n, dt=dt, tol=tol, collisions=collide, e_stop_kev=e_stop, tmax=tmax,
                scale=list(scale), R=geo['R'] * L, a=geo['a'] * L, B=geo['B'] * K,
                ne0=prof.ne0, t0=prof.t0, lost=frac, error_bar=float(np.sqrt(max(frac, 1 / n) * (1 - frac) / n)),
                energy_lost=e_lost, loss_times=sorted(round(o[1], 5) for o in lost), loss_energies_kev=[round(o[2]) for o in lost],
                mean_life=float(np.mean([o[1] for o in out])), kicks=int(sum(o[3] for o in out)), cpu_s=round(time.time() - t0))


if __name__ == '__main__':
    r = run(sys.argv[1], **(json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}))
    print(json.dumps(r))

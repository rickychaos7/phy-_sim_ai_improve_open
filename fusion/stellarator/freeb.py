"""Second check for magnets designed for a full-pressure plasma: do the coils really hold that plasma?

Builds the coils at the plasma's real size and current, writes their field on a grid (mgrid) with SIMSOPT, then
solves the plasma again in VMEC++ in free-boundary mode, where nothing fixes the edge: the coils' field and the
plasma's own pressure decide it. Compares the new edge with the shape the coils were designed for.
Usage: python freeb.py coilset.json [out-folder]
"""
import json, os, sys
import numpy as np
from simsopt.field import BiotSavart
from simsopt.mhd import Vmec
from simsopt.geo import SurfaceRZFourier
import vmecpp
from coils import load_set, wout, TOTAL, FULL_PRESSURE

INPUTS = {'QHR3': os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shapes', 'input.qh_r8_stable_beta3')}


def scaled_field(path):
    shape, s, base, current, coils = load_set(path, 0.03)
    f = wout(shape); v = Vmec(f); R0 = SurfaceRZFourier.from_wout(f).get_rc(0, 0)
    k = v.external_current() / R0 / TOTAL  # amps per amp at 1 m, then times R0 for the real size
    from simsopt.field import Coil, Current
    from simsopt.geo import CurveXYZFourier
    big = []
    for c in coils:
        g = c.curve.gamma() * R0  # points of the coil at real size
        cu = CurveXYZFourier(len(g), 16); cu.least_squares_fit(g)
        big.append(Coil(cu, Current(c.current.get_value() * k * R0)))
    return shape, BiotSavart(big), f, R0


def edge_distance(a, b, n=64):
    """Largest and average gap between two plasma edges, measured on the same angle grid (m)."""
    sa = SurfaceRZFourier.from_wout(a, range='full torus', nphi=n, ntheta=n); sb = SurfaceRZFourier.from_wout(b, range='full torus', nphi=n, ntheta=n)
    pa, pb = sa.gamma().reshape(-1, 3), sb.gamma().reshape(-1, 3)
    from scipy.spatial import cKDTree
    d = cKDTree(pb).query(pa)[0]
    return float(d.max()), float(d.mean()), float(sa.minor_radius())


if __name__ == '__main__':
    path = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else '.'
    shape, bs, f, R0 = scaled_field(path)
    v = Vmec(f); nfp = v.wout.nfp
    mg = os.path.join(out, 'mgrid_' + os.path.basename(path).replace('.json', '.nc'))
    a = 1.75 * R0 / 14.0
    NR = int(os.environ.get('FREEB_NR', 64)); mg = mg.replace('.nc', f'_{NR}.nc')
    if not os.path.exists(mg): bs.to_mgrid(mg, nr=NR, nphi=20, nz=NR, rmin=R0 - 3.2 * a, rmax=R0 + 3.2 * a, zmin=-3.2 * a, zmax=3.2 * a, nfp=nfp)
    # Start from the fixed-boundary answer at the same resolution (a cold free-boundary start stalls), then let the edge go.
    inp = vmecpp.VmecInput.from_file(INPUTS[shape]); NS = int(os.environ.get('FREEB_NS', 65))
    inp.ns_array = np.array([NS]); inp.niter_array = np.array([20000]); inp.ftol_array = np.array([1e-12]); inp.nzeta = 20
    fixed = vmecpp.run(inp, max_threads=4, verbose=False)
    inp.lfreeb = True; inp.mgrid_file = mg; inp.extcur = np.array([1.0])  # mgrid planes per period must match nzeta
    inp.nvacskip = 6; inp.niter_array = np.array([40000]); inp.ftol_array = np.array([1e-11]); inp.delt = float(os.environ.get('FREEB_DELT', 0.9))
    r = vmecpp.run(inp, max_threads=4, verbose=False, restart_from=fixed)
    fw = os.path.join(out, 'wout_free_' + os.path.basename(path).replace('.json', f'_{NS}_{NR}.nc')); r.wout.save(fw)
    dmax, dmean, a_m = edge_distance(fw, f)
    res = dict(coils=os.path.basename(path), shape=shape, beta_fixed=float(v.wout.betatotal), beta_free=float(r.wout.betatotal),
               iota_axis_fixed=float(v.wout.iotaf[0]), iota_axis_free=float(r.wout.iotaf[0]), iota_edge_fixed=float(v.wout.iotaf[-1]), iota_edge_free=float(r.wout.iotaf[-1]),
               volume_fixed=float(v.wout.volume_p), volume_free=float(r.wout.volume_p), edge_gap_max=dmax / a_m, edge_gap_mean=dmean / a_m)
    print(json.dumps(res))

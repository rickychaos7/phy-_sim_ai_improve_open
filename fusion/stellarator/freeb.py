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


def mercier_unstable(path):
    """Surfaces (normalised flux s) where VMEC's own Mercier criterion DMerc is negative (unstable), axis and edge left out."""
    from netCDF4 import Dataset
    m = np.array(Dataset(path)['DMerc'][:]); s = np.linspace(0, 1, len(m))
    return [round(float(x), 2) for x, y in zip(s, m) if y < 0 and 0 < x < 1]


def well_depth(path):
    """Magnetic well depth (V'(0) - V'(edge)) / V'(0) from a VMEC file: above zero the field grows outward on average,
    which is what holds the plasma against the Mercier interchange. In these plasmas part of the well is dug by the
    plasma's own pressure, so it shrinks when the pressure falls."""
    from netCDF4 import Dataset
    vp = np.array(Dataset(path)['vp'][1:]); return float((vp[0] - vp[-1]) / vp[0])


if __name__ == '__main__':
    # Settings that converge (Dec 31): a 96 x 96 field grid with 36 planes per period, poloidal and toroidal
    # resolution 6 (FREEB_MN), 25 or 51 surfaces (FREEB_NS). At resolution 7 and 8 the free-boundary solve does not
    # settle yet (force residual stuck near 1%, or self-crossing surfaces), so results are provisional.
    path = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else '.'
    shape, bs, f, R0 = scaled_field(path)
    v = Vmec(f); nfp = v.wout.nfp; a = 1.75 * R0 / 14.0
    NR = int(os.environ.get('FREEB_NR', 96)); NZ = int(os.environ.get('FREEB_NZETA', 36)); MN = int(os.environ.get('FREEB_MN', 6)); NS = int(os.environ.get('FREEB_NS', 51))
    mg = os.path.join(out, 'mgrid_' + os.path.basename(path).replace('.json', f'_{NR}_{NZ}.nc'))
    if not os.path.exists(mg): bs.to_mgrid(mg, nr=NR, nphi=NZ, nz=NR, rmin=R0 - 3.2 * a, rmax=R0 + 3.2 * a, zmin=-3.2 * a, zmax=3.2 * a, nfp=nfp)
    # Start from the fixed-boundary answer at the same resolution (a cold free-boundary start stalls), then let the edge go.
    # FREEB_PRES scales the plasma pressure (1: as designed). The coils keep their currents, so a value below 1 asks
    # whether the same magnets hold a lower-pressure plasma with more stability margin (Jan 1, 2027).
    PS = float(os.environ.get('FREEB_PRES', 1.0)); tag = '' if PS == 1.0 else f'_p{PS:g}'
    inp = vmecpp.VmecInput.from_file(INPUTS[shape]); inp.mpol = MN; inp.ntor = MN; inp.pres_scale = inp.pres_scale * PS; base_ps = inp.pres_scale / PS
    inp.ns_array = np.array([NS]); inp.niter_array = np.array([20000]); inp.ftol_array = np.array([1e-12]); inp.nzeta = NZ
    fixed = vmecpp.run(inp, max_threads=4, verbose=False)
    ff = os.path.join(out, 'wout_fixed_' + os.path.basename(path).replace('.json', f'_{MN}_{NS}{tag}.nc')); fixed.wout.save(ff)
    inp.lfreeb = True; inp.mgrid_file = mg; inp.extcur = np.array([1.0])  # mgrid planes per period must match nzeta
    inp.nvacskip = 6; inp.niter_array = np.array([30000]); inp.ftol_array = np.array([1e-11]); inp.delt = float(os.environ.get('FREEB_DELT', 0.7))
    r = vmecpp.run(inp, max_threads=4, verbose=False, restart_from=fixed)
    fw = os.path.join(out, 'wout_free_' + os.path.basename(path).replace('.json', f'_{MN}_{NS}{tag}.nc')); r.wout.save(fw)
    dmax, dmean, a_m = edge_distance(fw, ff)
    res = dict(coils=os.path.basename(path), shape=shape, mn=MN, ns=NS, pressure_scale=PS, beta_fixed=float(fixed.wout.betatotal), beta_free=float(r.wout.betatotal),
               iota_axis_fixed=float(fixed.wout.iotaf[0]), iota_axis_free=float(r.wout.iotaf[0]), iota_edge_fixed=float(fixed.wout.iotaf[-1]), iota_edge_free=float(r.wout.iotaf[-1]),
               volume_fixed=float(fixed.wout.volume_p), volume_free=float(r.wout.volume_p), edge_gap_max=dmax / a_m, edge_gap_mean=dmean / a_m,
               mercier_unstable_fixed=mercier_unstable(ff), mercier_unstable_free=mercier_unstable(fw))
    print(json.dumps(res))
    # FREEB_STEPS (e.g. "0.8333,0.6667,0.5"): then lower the pressure step by step with the same coils, each
    # free-boundary solve starting from the one before. A lower-pressure plasma started from its own fixed-boundary
    # answer does not settle (Jan 1, 2027: 2% and 1.5% stalled or self-crossed), so this continuation is used instead.
    # Each step is compared with the designed shape solved at the same pressure.
    for q in [float(x) for x in os.environ.get('FREEB_STEPS', '').split(',') if x]:
        tq = f'_p{q:g}'; fi = vmecpp.VmecInput.from_file(INPUTS[shape]); fi.mpol = MN; fi.ntor = MN; fi.pres_scale = base_ps * q
        fi.ns_array = np.array([NS]); fi.niter_array = np.array([20000]); fi.ftol_array = np.array([1e-12]); fi.nzeta = NZ
        fx = vmecpp.run(fi, max_threads=4, verbose=False); ffq = os.path.join(out, 'wout_fixed_' + os.path.basename(path).replace('.json', f'_{MN}_{NS}{tq}.nc')); fx.wout.save(ffq)
        inp.pres_scale = base_ps * q; r = vmecpp.run(inp, max_threads=4, verbose=False, restart_from=r)
        fwq = os.path.join(out, 'wout_free_' + os.path.basename(path).replace('.json', f'_{MN}_{NS}{tq}_cont.nc')); r.wout.save(fwq)
        dmax, dmean, a_m = edge_distance(fwq, ffq)
        print(json.dumps(dict(coils=os.path.basename(path), shape=shape, mn=MN, ns=NS, pressure_scale=q, start='previous free-boundary step',
                              beta_fixed=float(fx.wout.betatotal), beta_free=float(r.wout.betatotal), iota_edge_fixed=float(fx.wout.iotaf[-1]), iota_edge_free=float(r.wout.iotaf[-1]),
                              volume_fixed=float(fx.wout.volume_p), volume_free=float(r.wout.volume_p), edge_gap_max=dmax / a_m, edge_gap_mean=dmean / a_m,
                              mercier_unstable_fixed=mercier_unstable(ffq), mercier_unstable_free=mercier_unstable(fwq), well_fixed=well_depth(ffq), well_free=well_depth(fwq))), flush=True)

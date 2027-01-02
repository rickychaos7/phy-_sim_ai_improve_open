"""Known case for freeb.py's method: W7-X's real coils (SIMSOPT's configs, 1.62 MA per non-planar coil, planar coils
off: the standard configuration) and SIMSOPT's W7-X standard-configuration input, solved fixed-boundary and then
free-boundary in VMEC++ inside an mgrid written by SIMSOPT, exactly as freeb.py does for our own coils.
Dec 31, 2026: settles in about 10 s; iota 0.849/0.967 (axis/edge) against 0.845/0.965 fixed, volume within 0.01%,
edge moves at most 3.9% (mean 1.5%) of the minor radius. Usage: python freeb_w7x.py [folder with SIMSOPT test files]
"""
import json, os, sys
import numpy as np
import vmecpp
from simsopt.configs import get_w7x_data
from simsopt.field import BiotSavart, coils_via_symmetries
from freeb import edge_distance


def run(files, out='.'):
    c, cur, _ = get_w7x_data()
    bs = BiotSavart(coils_via_symmetries(c, cur, 5, True)); mg = os.path.join(out, 'mgrid_w7x_64.nc')
    if not os.path.exists(mg): bs.to_mgrid(mg, nr=64, nphi=36, nz=64, rmin=4.3, rmax=6.6, zmin=-1.2, zmax=1.2, nfp=5)
    inp = vmecpp.VmecInput.from_file(os.path.join(files, 'input.W7-X_standard_configuration'))
    inp.ns_array = np.array([25]); inp.niter_array = np.array([20000]); inp.ftol_array = np.array([1e-12]); inp.nzeta = 36; inp.mpol = 8; inp.ntor = 8
    fixed = vmecpp.run(inp, max_threads=4, verbose=False); ff = os.path.join(out, 'wout_w7x_fixed.nc'); fixed.wout.save(ff)
    inp.lfreeb = True; inp.mgrid_file = mg; inp.extcur = np.array([1.0]); inp.nvacskip = 6; inp.niter_array = np.array([20000]); inp.ftol_array = np.array([1e-11])
    r = vmecpp.run(inp, max_threads=4, verbose=False, restart_from=fixed); fw = os.path.join(out, 'wout_w7x_free.nc'); r.wout.save(fw)
    dmax, dmean, a = edge_distance(fw, ff)
    return dict(iota_fixed=[float(fixed.wout.iotaf[0]), float(fixed.wout.iotaf[-1])], iota_free=[float(r.wout.iotaf[0]), float(r.wout.iotaf[-1])],
                volume=[float(fixed.wout.volume_p), float(r.wout.volume_p)], fsqr=float(r.wout.fsqr), edge_gap_max=dmax / a, edge_gap_mean=dmean / a)


if __name__ == '__main__':
    print(json.dumps(run(sys.argv[1] if len(sys.argv) > 1 else os.environ.get('SIMSOPT_FILES', '/home/claude/simsopt-src/tests/test_files'))))

"""Second-code check of a DESC equilibrium: solve the same plasma boundary, pressure and (zero) current with
VMEC++ (Proxima Fusion's re-implementation of VMEC, pip install vmecpp) and read VMEC's own Mercier number.

  python vmec_check.py INPUT [S ...]     INPUT: VMEC input file written by DESC (VMECIO.write_vmec_input)
Prints one JSON line with DMerc (VMEC's sign convention: > 0 stable) at the requested s (default 0.05..0.95).
"""
import json, os, re, sys
import numpy as np
import vmecpp


def run(path, s=None):
    txt = open(path).read()
    txt = re.sub(r'NS_ARRAY *=.*', 'NS_ARRAY = 16 51 101', txt); txt = re.sub(r'NITER_ARRAY *=.*', 'NITER_ARRAY = 5000 10000 30000', txt)
    txt = re.sub(r'FTOL_ARRAY *=.*', 'FTOL_ARRAY = 1E-9 1E-11 1E-12', txt)
    tmp = os.path.join(os.path.dirname(os.path.abspath(path)), 'input.' + os.path.basename(path).replace('.input', '') + '_vmecpp'); open(tmp, 'w').write(txt)
    out = vmecpp.run(vmecpp.VmecInput.from_file(tmp), verbose=False)
    w = out.wout; ns = int(w.ns); s = s or list(np.round(np.linspace(0.05, 0.95, 19), 3))
    dm = np.asarray(out.mercier.DMerc); grid = np.linspace(0, 1, ns)
    return dict(input=path.split('/')[-1], ns=ns, beta=float(w.betatotal), s=s, DMerc=[float(np.interp(x, grid, dm)) for x in s],
                iota=[float(np.interp(x, grid, np.asarray(w.iotaf))) for x in s])


if __name__ == '__main__':
    print(json.dumps(run(sys.argv[1], [float(x) for x in sys.argv[2:]] or None)))

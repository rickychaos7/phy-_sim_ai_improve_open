"""Ballooning test of the published Landreman-Paul QH plasma (behind our champion magnets) at 4% pressure, solved by DESC
at resolution 8 with no plasma current, for comparison with the reshaped qh_r8. Needs DESC and SIMSOPT_FILES."""
import json, os, sys
FILES = os.environ.get('SIMSOPT_FILES', '/home/claude/simsopt-src/tests/test_files')
from stability import solve
from ballooning import summary
from desc.io import load
r = solve(FILES + '/wout_LandremanPaul2021_QH_reactorScale_lowres_reference.nc', 0.04, 8, 5.86, [1, -1], save='qh_lp_beta4_desc8.h5')
eq = load('qh_lp_beta4_desc8.h5')
print(json.dumps(dict(file='LandremanPaul2021_QH at 4%', res=8, force_error=r['force_error'], mercier_unstable=r['unstable_share'], **summary(eq, [0.2,0.3,0.4,0.5,0.6,0.7,0.8,0.9]))))

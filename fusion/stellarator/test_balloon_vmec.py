"""Checks for balloon_vmec.py (needs SIMSOPT and its test files): python test_balloon_vmec.py
With no pressure nothing drives ballooning, so every surface is stable; published W7-X at 4.5% pressure, built to
be stable (COBRA puts its limit near 5%, arXiv 2404.01966), is stable on the surfaces tested.
"""
import os
from balloon_vmec import scan
FILES = os.environ.get('SIMSOPT_FILES', '/home/claude/simsopt-src/tests/test_files')
vac = scan(f'{FILES}/wout_LandremanPaul2021_QH_reactorScale_lowres_reference.nc', [0.25, 0.81], nalpha=4, nphi0=3)
assert all(l < 0 for l in vac), vac
w7x = scan(f'{FILES}/wout_W7-X_without_coil_ripple_beta0p05_d23p4_tm_reference.nc', [0.25, 0.49, 0.81], nalpha=8, nphi0=5)
assert all(l < 0 for l in w7x), w7x
print('balloon_vmec checks pass (no pressure: stable; W7-X at 4.5%: stable)', vac, w7x)

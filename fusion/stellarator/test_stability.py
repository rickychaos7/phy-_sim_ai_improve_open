"""Checks for stability.py (needs DESC and SIMSOPT's test files): python test_stability.py
DESC's Mercier calculation, run on two published VMEC equilibria, agrees in sign with VMEC's own on every
surface tested: Wendelstein 7-X at 4.5% pressure (built to pass this test) comes out stable, and the
full-pressure QH plasma of Landreman, Buller and Drevlak (2022) comes out unstable. Sizes agree within a factor 2.
"""
import os
from stability import check
FILES = os.environ.get('SIMSOPT_FILES', '/home/claude/simsopt-src/tests/test_files')
for f, stable in [('wout_W7-X_without_coil_ripple_beta0p05_d23p4_tm_reference.nc', True),
                  ('wout_20220102-01-053-003_QH_nfp4_aspect6p5_beta0p05_iteratedWithSfincs_reference.nc', False)]:
    d = check(f'{FILES}/{f}')
    for a, b in zip(d['D_Mercier'], d['vmec_DMerc']):
        assert (a > 0) == stable and (b > 0) == stable, (f, a, b)
        assert 0.5 < a / b < 2, (f, a, b)
print('Mercier checks pass (DESC agrees with VMEC: W7-X stable, QH5 unstable)')

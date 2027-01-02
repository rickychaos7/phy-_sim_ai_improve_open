"""Check for freeb.py's pressure continuation (FREEB_STEPS), Jan 1, 2027. Needs what test_freeb.py needs; about 5 minutes.
1. Path independence: the QHR3-6-0.13-3.6-f0.01 coils at 2.5% pressure give the same plasma whether VMEC++ starts from
   the fixed-boundary answer at 2.5% or continues from the free-boundary answer at 3%.
2. The finding: with these coils the Mercier-unstable outer zone grows as the pressure falls, and the magnetic well
   the coils give is shallower than the designed plasma's."""
import json, os, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); COILS = f'{HERE}/coilsets/QHR3-6-0.13-3.6-f0.01.json'
run = lambda d, env: [json.loads(l) for l in subprocess.run([sys.executable, f'{HERE}/freeb.py', COILS, d], env={**os.environ, **env}, capture_output=True, text=True, check=True).stdout.splitlines() if l.startswith('{')]
with tempfile.TemporaryDirectory() as d:
    direct = run(d, {'FREEB_PRES': '0.8333'})[0]
    three, cont, low = run(d, {'FREEB_STEPS': '0.8333,0.6667'})
for k in ('beta_free', 'volume_free', 'iota_edge_free'): assert abs(cont[k] / direct[k] - 1) < 1e-3, (k, cont[k], direct[k])
assert cont['mercier_unstable_free'] == direct['mercier_unstable_free']
outer = lambda r: min(x for x in r['mercier_unstable_free'] if x > 0.3)
assert outer(low) < outer(cont) <= outer(three), (outer(three), outer(cont), outer(low))
assert low['well_free'] < low['well_fixed'], low
print('freeb continuation ok', outer(three), outer(cont), outer(low), low['well_fixed'], low['well_free'])

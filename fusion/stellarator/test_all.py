"""Follow fast helium in every saved coil set. Usage: python test_all.py coilfolder results.jsonl"""
import json, multiprocessing as mp, os, sys
from simsopt.field import BiotSavart, Current, coils_via_symmetries
from simsopt.geo import create_equally_spaced_curves
from alphas import losses
from coils import load_any
def go(name):
    shape = name[:2]
    if 'round' in name:
        nfp, a, n = (2, .168, 4) if shape == 'QA' else (4, .125, 5)
        bs = BiotSavart(coils_via_symmetries(create_equally_spaced_curves(n, nfp, stellsym=True, R0=1., R1=a + .3, order=6), [Current(1e5) for _ in range(n)], nfp, True))
    else: bs = load_any(f'{sys.argv[1]}/{name}')
    try: return dict(file=name, **losses(shape, bs, n=300, tmax=1e-2))
    except Exception as e: return dict(file=name, failed=repr(e)[:200])
if __name__ == '__main__':
    names = ['QA-round', 'QH-round'] + sorted(f for f in os.listdir(sys.argv[1]) if f.endswith('.json'))
    with mp.Pool(2) as p, open(sys.argv[2], 'a') as out:
        for r in p.imap_unordered(go, names): out.write(json.dumps(r) + '\n'); out.flush()

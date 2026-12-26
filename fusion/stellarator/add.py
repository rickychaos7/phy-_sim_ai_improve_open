"""Add new compact coil sets (coils.save) to magnets.json and shapes.json.
Usage: python add.py designs.jsonl alphas.jsonl folder id1 id2 ...
Takes field error and gap from the design run, fast-helium loss from alphas.py, the field at the
magnets from peak.py, how far the coils swing out (reach, over R) and the stored energy from SIMSOPT's B2Energy (checked against energy.py)."""
import json, os, sys
import numpy as np
from simsopt.field import BiotSavart
from coils import load_set, metrics, reach
from peak import ratio
from energy import energy
HERE = os.path.dirname(os.path.abspath(__file__))
if __name__ == '__main__':
    runs = {r['file'][:-5]: r for r in map(json.loads, open(sys.argv[1]))}; al = {r.get('id') or r['file'][:-5]: r for r in map(json.loads, open(sys.argv[2]))}  # alphas.py gives id, test_all.py gives file
    M = json.load(open(f'{HERE}/magnets.json')); G = json.load(open(f'{HERE}/shapes.json')); folder = sys.argv[3]
    for id in sys.argv[4:]:
        r = runs[id]; sh, s, base, cur, coils = load_set(f'{folder}/{id}.json'); bs = BiotSavart(coils)
        a, b = ratio(bs, s, .02)[0], ratio(bs, s, .04)[0]; q = (a - b) / (1 / .02 - 1 / .04)
        lo, hi = [metrics(s, load_set(f'{folder}/{id}.json', w)[4], w)['energy'] for w in (.02, .04)]; w1 = (lo - hi) / np.log(2)
        check = energy(coils, metrics(s, coils)['B'], .03) / metrics(s, coils)['energy'] - 1
        m = dict(id=id, shape=sh, total=len(coils), gap=round(r['gap'], 4), spacing=round(r['spacing'], 4), length=round(float(np.mean(r['lengths'])), 2), error=r['mean_error'], worstError=r['max_error'],
                 lost=al[id]['lost'], particles=al[id]['particles'], peak=[round(b - q / .04, 4), round(q, 5)], current=round(ratio(bs, s, .03)[1]), energy=[round(lo + w1 * np.log(.02)), round(w1)],
                 force=round(r['force_max']), reach=round(reach(base)[0], 3), energyWeight=r.get('energy_weight', 0), forceWeight=r.get('force_weight', 0), **({'reachWanted': r['rmax_wanted']} if r.get('rmax_wanted') else {}))
        print(id, m, 'energy.py differs by %.2f%%' % (100 * check))
        M = [x for x in M if x['id'] != id] + [m]
        G['coils'][id] = [[round(float(v), 3) for v in c.curve.gamma()[::4].ravel()] for c in coils]
    json.dump(M, open(f'{HERE}/magnets.json', 'w'), indent=1); json.dump(G, open(f'{HERE}/shapes.json', 'w'), separators=(',', ':'))

"""Runs the grid of layer thicknesses behind fusion/blanket.json. Usage: python scan.py results.jsonl"""
import json, multiprocessing as mp, os, sys
from blanket import run
GEOM = {'plant': (2.825, .872, 1.806), 'arc': (3.3, 1.13, 1.84), 'small': (2.2, .7, 1.8)}
# geometry, inner breeder (m), inner shield (m), shield material, outer breeder (m), outer shield (m)
GRID = [('plant', .1, w, 'w2b5', .8, .2) for w in (.1, .2, .3, .4)] + [('plant', f, w, 'w2b5', .8, .2) for f in (0, .2, .3) for w in (.15, .3)] \
     + [('plant', .1, .3, 'w2b5', fo, wo) for fo, wo in ((.6, .2), (.6, .3), (1.0, .2))] + [('plant', .1, w, 'wc', .8, .2) for w in (.15, .3)] \
     + [(g, f, w, 'w2b5', .8, .2) for g in ('arc', 'small') for f, w in ((.1, .3), (.2, .15))] + [('arc', .3, .42, 'tih2', 1.0, .2)]
BE = [('plant', f, w, 'w2b5', .6, .3, be) for f, w, be in ((.2, .3, .02), (.2, .3, .03), (.2, .3, .05), (.1, .3, .03), (.3, .3, .03), (.1, .15, .05), (.1, .3, .05), (.2, .15, .03))]
def go(p):
    g, f, w, m, fo, wo = p[:6]; be = p[6] if len(p) > 6 else .01; R, a, k = GEOM[g]
    r = run(R, a, k, [('flibe', f), (m, w)], [('flibe', fo), (m, wo)], beryllium=be, particles=15000, batches=8, threads=1)
    return dict(geom=g, R=R, a=a, kappa=k, breeder=f, shield=w, material=m, outer_breeder=fo, outer_shield=wo, beryllium=be, **r)
if __name__ == '__main__':
    with mp.Pool(os.cpu_count()) as pool, open(sys.argv[1], 'a') as out:
        for r in pool.imap_unordered(go, BE if 'be' in sys.argv else GRID): out.write(json.dumps(r) + '\n'); out.flush()

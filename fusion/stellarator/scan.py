"""Grid of magnet designs. Usage: python scan.py results.jsonl folder-for-coils [grid as JSON: [[shape, coils, gap, length], ...]]"""
import json, multiprocessing as mp, sys
from coils import design, save
GRID = [('QA', n, g, l) for n, g, l in ((2, .25, 6), (3, .25, 5), (3, .25, 6), (4, .25, 4.2), (4, .28, 5), (4, .3, 5.5), (4, .35, 6), (4, .4, 6.5), (4, .45, 7), (5, .28, 5), (5, .35, 6))] \
     + [('QH', n, g, l) for n, g, l in ((4, .13, 3.5), (5, .13, 3.2), (5, .16, 3.8), (5, .19, 4.2), (5, .22, 4.6), (6, .16, 3.8))]
def go(p):
    s, n, g, l = p[:4]
    try: r, bs, _, base, cur = design(s, n, gap=g, length=l, spacing=.08 if s == 'QA' else .06, iters=p[4] if len(p) > 4 else 250)
    except Exception as e: return dict(shape=s, coils=n, gap_wanted=g, length_wanted=l, failed=repr(e)[:200])
    r['file'] = f'{s}-{n}-{g}-{l}.json'; save(f"{sys.argv[2]}/{r['file']}", s, base, cur); return r
if __name__ == '__main__':
    if len(sys.argv) > 3: GRID = [tuple(x) for x in json.loads(sys.argv[3])]
    with mp.Pool(2) as pool, open(sys.argv[1], 'a') as out:
        for r in pool.imap_unordered(go, GRID): out.write(json.dumps(r) + '\n'); out.flush()

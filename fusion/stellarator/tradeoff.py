"""Trade-off between field quality and how hard the magnets push on themselves.

Starts from a saved coil set and re-optimises it with growing weight on stored
energy (or on force), keeping the same gap, length, spacing and bend limits.
Usage: python tradeoff.py start.json out.jsonl folder-for-sets [energy|force] w1 w2 ...
"""
import json, os, sys
from coils import design, save
if __name__ == '__main__':
    start, out, folder, kind = sys.argv[1:5]; d = json.load(open(start)); stem = os.path.basename(start)[:-5]
    g = dict(QH=dict(gap=.13, length=3.2, spacing=.06), QA=dict(gap=.35, length=6, spacing=.08))[d['shape']]
    g.update(json.loads(os.environ.get('LIMITS', '{}')))
    for w in map(float, sys.argv[5:]):
        r, bs, s, base, cur = design(start=start, iters=300, steps=(100,), **{kind: w}, **g)
        r['file'] = f'{stem}-{kind[0]}{w:g}.json'; save(f'{folder}/{r["file"]}', r['shape'], base, cur)
        open(out, 'a').write(json.dumps(r) + '\n'); print(r['file'], r['mean_error'], r['energy'], r['force_max'], r['gap'], flush=True)

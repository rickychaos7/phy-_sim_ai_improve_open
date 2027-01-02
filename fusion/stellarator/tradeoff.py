"""Trade-off between field quality and how hard the magnets push on themselves.

Starts from a saved coil set and re-optimises it with growing weight on stored
energy (or on force), keeping the same gap, length, spacing and bend limits.
Usage: python tradeoff.py start.json out.jsonl folder-for-sets [energy|force|rmax] w1 w2 ...
rmax values are the farthest a coil may swing from the axis (file tag -w). Extra fixed settings, such as
a force weight or hold_field (tag h and its value), go in the LIMITS environment variable as JSON.
"""
import json, os, sys
from coils import design, save
if __name__ == '__main__':
    start, out, folder, kind = sys.argv[1:5]; d = json.load(open(start)); stem = os.path.basename(start)[:-5]
    g = dict(QH=dict(gap=.13, length=3.2, spacing=.06), QH5=dict(gap=.13, length=3.6, spacing=.06), QA=dict(gap=.35, length=6, spacing=.08))[d['shape']]
    g.update(json.loads(os.environ.get('LIMITS', '{}')))
    for w in map(float, sys.argv[5:]):
        r, bs, s, base, cur = design(start=start, iters=300, steps=(100,), **{kind: w}, **g)
        r['file'] = f'{stem}-{dict(energy="e", force="f", rmax="w")[kind]}{w:g}{"h%g" % g["hold_field"] if g.get("hold_field") else ""}.json'; save(f'{folder}/{r["file"]}', r['shape'], base, cur)
        open(out, 'a').write(json.dumps(r) + '\n'); print(r['file'], r['mean_error'], r['energy'], r['force_max'], r['gap'], r['reach'], flush=True)

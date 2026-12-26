"""Add frame.py's least steel (total, round each coil, with one gap in five opened) to magnets.json for the given ids.
Same field and winding as frame.py's own command line (5.44 T, winding 0.0147 R)."""
import json, os, sys
import numpy as np
from frame import shell
HERE = os.path.dirname(os.path.abspath(__file__))
if __name__ == '__main__':
    M = json.load(open(f'{HERE}/magnets.json')); B, w = 5.44, .0147
    for m in M:
        if m['id'] not in sys.argv[1:]: continue
        W = (m['energy'][0] - m['energy'][1] * np.log(w)) * B ** 2 / 660e6; sh = shell(m, w); a = sh.least(B); o = sh.least(B, openings=.3)
        m['frame'] = dict(total=float(round(a["steel"] / W, 2)), coil=float(round(a["coil"] / W, 2)), openings=float(round(o["steel"] / W, 2))) if a['ok'] and o['ok'] else dict(failed=a.get('why') or o.get('why'))
        print(m['id'], m['frame'], flush=True)
    json.dump(M, open(f'{HERE}/magnets.json', 'w'), indent=1)

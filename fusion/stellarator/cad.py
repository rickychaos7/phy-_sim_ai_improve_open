"""Save the best stellarator's magnets and plasma as STEP files for Onshape, SolidWorks and others.

  python cad.py OUTFOLDER      (needs cadquery; reads shapes.json, magnets.json and champion.json)
"""
import json, math, sys
from pathlib import Path
import numpy as np
import cadquery as cq
from OCP.BRep import BRep_Tool
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge
here = Path(__file__).parent; out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
best = json.load(open(here / 'champion.json')); m = next(x for x in json.load(open(here / 'magnets.json')) if x['id'] == best['magnet']); shapes = json.load(open(here / 'shapes.json'))
R, B = best['design']['R'], best['design']['B']; amps = m['current'] * B * R; winding = math.sqrt(amps / 100e6 / math.pi)          # same rules as plant.js
energy = (m['energy'][0] - m['energy'][1] * math.log(winding / R)) * B * B * R ** 3; case = math.sqrt(winding ** 2 + 2 * energy / 660e6 / (m['length'] * m['total'] * R) / math.pi)
mm = R * 1000; V = lambda p: cq.Vector(*map(float, p))
def tube(p, r):                          # two half loops joined: a single closed sweep comes out with a bad seam
    curve = BRep_Tool.Curve_s(cq.Edge.makeSpline([V(x) for x in p], periodic=True).wrapped, 0., 1.); a, b = curve.FirstParameter(), curve.LastParameter(); half = []
    for t in ((a, (a + b) / 2), ((a + b) / 2, b)):
        path = cq.Wire.assembleEdges([cq.Edge(BRepBuilderAPI_MakeEdge(curve, *t).Edge())]); ring = cq.Wire.assembleEdges([cq.Edge.makeCircle(r, path.startPoint(), path.tangentAt(0))]); half.append(cq.Solid.sweep(ring, [], path, True, False))
    return half[0].fuse(half[1]).Solids()
coils = [np.array(c).reshape(-1, 3) * mm for c in shapes['coils'][m['id']]]
def fit(p, n=48):                       # smooth: the stored points are rounded to 1/1000 of the major radius
    c = np.fft.rfft(p, axis=0) / len(p); k = np.arange(len(c)); w = np.where((k == 0) | (2 * k == len(p)), 1, 2)[:, None]
    at = lambda t: (np.exp(2j * np.pi * np.outer(t, k)) @ (c * w)).real
    q = at(np.arange(2049) / 2048); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]; return at(np.interp(np.arange(n) / n * s[-1], s, np.arange(2049) / 2048))
ring = cq.Assembly(name='Magnet_ring'); per, nfp = {'QA': (len(coils) // 4, 2), 'QH': (len(coils) // 8, 4), 'QH5': (len(coils) // 8, 4)}[m['shape']]; parts = []
for i in range(per):
    q = fit(coils[i]); L = np.linalg.norm(np.roll(q, -1, 0) - q, axis=1).sum()
    for turn in range(0, 48, 5):        # move the joins until the halves merge into one sound solid
        s = tube(np.roll(q, turn, 0), case * 1000)
        if len(s) == 1 and s[0].isValid() and abs(s[0].Volume() / (math.pi * (case * 1000) ** 2 * L) - 1) < .02:
            f = str(out / f'Magnet_shape_{"ABCDEF"[i]}.step'); s[0].exportStep(f)
            if cq.importers.importStep(f).solids().vals()[0].isValid(): break   # still sound after saving and reopening
    else: raise SystemExit(f'magnet {i + 1} could not be built')
    parts.append(s[0])
tints = [(.18, .5, .61), (.25, .6, .7), (.35, .68, .76), (.15, .4, .52), (.45, .74, .8), (.3, .55, .65)]; n = 0
for k in range(nfp):                    # the other magnets are the same parts turned: half of them flipped over, then all repeated round the ring
    for flip in (0, 1):
        for i in range(per):
            t = 360 / nfp * k * (-1 if flip else 1); c, z = math.cos(math.radians(t)), math.sin(math.radians(t)); want = coils[n]; have = coils[i] * ([1, -1, -1] if flip else [1, 1, 1]) @ np.array([[c, z, 0], [-z, c, 0], [0, 0, 1]])
            assert max(np.linalg.norm(have - w, axis=1).min() for w in want) < .004 * mm + 200, n
            loc = cq.Location(cq.Vector(0, 0, 0), cq.Vector(0, 0, 1), t) * (cq.Location(cq.Vector(0, 0, 0), cq.Vector(1, 0, 0), 180) if flip else cq.Location())
            n += 1; ring.add(parts[i], name=f'Magnet_{n:02d}_shape_{"ABCDEF"[i]}', loc=loc, color=cq.Color(*tints[i]))
nu, nv = 96, 32; p = np.array(shapes['plasma'][m['shape']]).reshape(nu, nv, 3) * mm
def section(u):                        # smooth outline of one slice
    q = fit(p[u % nu], 40); return cq.Wire.assembleEdges([cq.Edge.makeSpline([V(x) for x in q], periodic=True)])
step = nu // nfp; quarter = None
for skip, ruled in ((2, False), (3, False), (4, False), (1, True)):
    try:
        quarter = cq.Solid.makeLoft([section(u) for u in range(0, step + 1, skip)], ruled)
        if quarter.isValid(): break
    except Exception: pass
    quarter = None
assert quarter, 'plasma could not be built'
for k in range(nfp): ring.add(quarter, name=f'Plasma_part_{k + 1}', loc=cq.Location(cq.Vector(0, 0, 0), cq.Vector(0, 0, 1), 360 / nfp * k), color=cq.Color(1, .45, .15, .6))
print('plasma sections every', skip, 'straight' if ruled else 'smooth')
ring.export(str(out / 'Magnet_ring_with_plasma.step'))
box = cq.Compound.makeCompound([c.obj.moved(c.loc) for c in ring.children if 'Plasma' not in c.name]).BoundingBox()
print(dict(magnets=len(coils), thickness_m=round(2 * case, 3), winding_m=round(2 * winding, 3), size_m=[round(x / 1000, 2) for x in (box.xlen, box.ylen, box.zlen)], plasma_m3=round(nfp * quarter.Volume() / 1e9, 1)))

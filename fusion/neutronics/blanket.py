"""3-D neutron transport through a tokamak's blanket and shield, using OpenMC.

Answers two questions for a given stack of layers:
  * does it breed enough tritium?  (TBR: tritium made per neutron)
  * how long do the superconducting magnets behind it last?

The plasma, vessel, blanket and shield are nested elliptical doughnuts, thinner
on the inner side. Pipes, ports, supports and the exhaust are left out, so real
machines breed less and leak more than this.
"""
import json, math, os, sys, tempfile
import numpy as np
import openmc

YEAR = 3.156e7                 # seconds
FLUENCE = 3e18                 # n/cm2 above 0.1 MeV that REBCO tape is assumed to take (ARC study)
MEV = 1.602176634e-13


def materials(li6=0.90):
    def make(name, density, parts, percent='wo'):
        m = openmc.Material(name=name); m.set_density('g/cm3', density)
        for el, x in parts.items():
            if isinstance(x, tuple): m.add_element(el, x[0], percent, enrichment=x[1], enrichment_target=x[2], enrichment_type='ao')
            elif el[-1].isdigit(): m.add_nuclide(el, x, percent)
            elif el == 'H': m.add_nuclide('H1', x, percent)
            elif el == 'O': m.add_nuclide('O16', x, percent)
            elif el == 'C': m.add_nuclide('C0', x, percent)
            elif el == 'W':
                iso = {'W182': .265, 'W183': .1431, 'W184': .3064, 'W186': .2843}; tot = sum(iso.values())
                for k, v in iso.items(): m.add_nuclide(k, x * v / tot, percent)
            else: m.add_element(el, x, percent)
        return m
    return {m.name: m for m in [
        make('tungsten', 19.3, {'W': 1.0}),
        make('inconel', 8.19, {'Ni': .53, 'Cr': .19, 'Fe': .18, 'Nb': .053, 'Mo': .031, 'Ti': .009, 'Mn': .002}),
        make('beryllium', 1.85, {'Be': 1.0}),
        make('flibe', 1.94, {'Li6': 2 * li6, 'Li7': 2 * (1 - li6), 'Be': 1, 'F': 4}, 'ao'),
        make('steel', 7.93, {'Fe': .68, 'Cr': .17, 'Ni': .12, 'Mn': .02, 'Mo': .01}),
        make('tih2', 3.75, {'Ti': 1, 'H': 2}, 'ao'),
        make('zrh2', 5.6, {'Zr': 1, 'H': 2}, 'ao'),
        make('wc', 15.6, {'W': 1, 'C': 1}, 'ao'),
        make('w2b5', 12.91, {'W': 2, 'B': 5}, 'ao'),
        make('magnet', 8.1, {'Fe': .45, 'Cr': .11, 'Ni': .09, 'Cu': .35}),
    ]}


# Vessel from the plasma outwards, as in the ARC study, section 5.4.3 (metres)
VESSEL = [('tungsten', .01), ('inconel', .01), ('flibe', .02), ('beryllium', .01), ('inconel', .03)]


def run(R, a, kappa, inner, outer, gap=0.05, particles=200000, batches=10, li6=0.90, beryllium=0.01, slices=0.05, threads=2):
    """inner and outer are lists of (material, thickness in m) behind the vessel."""
    mats = materials(li6); cm = 100
    pick = lambda layers: [(n, t) for n, t in layers if t > 1e-6]
    vessel = [(n, beryllium if n == 'beryllium' else t) for n, t in VESSEL]
    full_in, full_out = pick(vessel + inner), pick(vessel + outer)
    build = gap + sum(t for _, t in full_in); face = R - a - build
    if face <= 0.05: raise ValueError('no room for a magnet')
    # cut the inner layers finely, so the flux can be read at every depth
    fine = []
    for n, t in full_in:
        k = max(1, round(t / slices)) if t > 0.03 else 1; fine += [(n, t / k)] * k
    # The inner and outer sides have different layers. Split space at the plasma centre line.
    def shells(layers):
        s, out = 0.0, []
        for n, t in [(None, gap)] + layers:
            s += t; out.append((n, s))
        return out
    side = openmc.ZCylinder(r=R * cm)
    core = openmc.ZCylinder(r=face * cm)
    top = max(kappa * a + gap + sum(t for _, t in full_out), kappa * a + build) + .2
    world_r = R + a + gap + sum(t for _, t in full_out) + .1
    lo, hi = openmc.ZPlane(-top * cm, boundary_type='vacuum'), openmc.ZPlane(top * cm, boundary_type='vacuum')
    edge = openmc.ZCylinder(r=world_r * cm, boundary_type='vacuum')
    torus = lambda s: openmc.ZTorus(a=R * cm, b=(kappa * a + s) * cm, c=(a + s) * cm)
    cells, tallies, depth = [], openmc.Tallies(), []
    def fill_side(layers, region, inboard):
        prev = None
        for i, (n, s) in enumerate(shells(layers)):
            t = torus(s); reg = (-t if prev is None else (-t & +prev)) & region
            c = openmc.Cell(region=reg, fill=mats[n] if n else None); cells.append(c)
            if inboard and n: depth.append((s, n, c))
            prev = t
        return prev
    last_in = fill_side(fine, -side & +core, True)
    last_out = fill_side(full_out, +side, False)
    cells.append(openmc.Cell(region=+last_in & -side & +core & +lo & -hi))
    # The hottest magnet spots: a thin skin of the inner leg, and the outer leg, both near the middle
    zl, zh = openmc.ZPlane(-.3 * a * cm), openmc.ZPlane(.3 * a * cm)
    far = R + a + gap + sum(t for _, t in full_out); shell = openmc.ZCylinder(r=(far + .03) * cm); near = openmc.ZCylinder(r=far * cm)
    outer_hot = openmc.Cell(region=+near & -shell & +zl & -zh, fill=mats['magnet'])
    cells += [outer_hot, openmc.Cell(region=+last_out & +side & -edge & +lo & -hi & ~outer_hot.region)]
    skin = openmc.ZCylinder(r=(face - .03) * cm)
    hot = openmc.Cell(region=-core & +skin & +zl & -zh, fill=mats['magnet'])
    cells += [hot, openmc.Cell(region=-skin & +zl & -zh, fill=mats['magnet']), openmc.Cell(region=-core & +zh & -hi, fill=mats['magnet']), openmc.Cell(region=-core & -zl & +lo, fill=mats['magnet'])]
    model = openmc.Model(); model.geometry = openmc.Geometry(cells); model.materials = openmc.Materials(mats.values())

    def bell(mid, half):  # most fusion happens near the centre of the plasma
        x = np.linspace(-1, 1, 41); return openmc.stats.Tabular((mid + x * half * .95) * cm, (1 - x**2)**2.2, interpolation='linear-linear')
    s = openmc.IndependentSource() if hasattr(openmc, 'IndependentSource') else openmc.Source()
    s.space = openmc.stats.CylindricalIndependent(r=bell(R, a * .7), phi=openmc.stats.Uniform(0, 2 * math.pi), z=bell(0, kappa * a * .7))
    s.angle = openmc.stats.Isotropic(); s.energy = openmc.stats.Normal(14.08e6, 0.25e6)
    st = model.settings; st.run_mode = 'fixed source'; st.source = s; st.particles = particles; st.batches = batches; st.output = {'tallies': False}

    # Weight windows steer computing effort inwards, where few neutrons arrive.
    # They change the cost of the answer, not the answer itself.
    mesh = openmc.CylindricalMesh(r_grid=np.concatenate([[0, max(face - .1, face / 2)], np.linspace(face, R - a, 26), [R, R + a, world_r]]) * cm, z_grid=np.linspace(-top, top, 12) * cm)
    ww = openmc.WeightWindowGenerator(mesh=mesh, energy_bounds=[0, 1e5, 2e7], method='magic', max_realizations=batches, update_interval=1)
    st.weight_window_generators = [ww]; st.weight_windows_on = True; st.max_splits = 1000 if hasattr(st, 'max_splits') else None

    fast = openmc.EnergyFilter([1e5, 2e7])
    def tally(name, scores, filters):
        t = openmc.Tally(name=name); t.scores = scores; t.filters = filters; tallies.append(t)
    tally('tbr', ['H3-production'], [])
    tally('hot', ['flux'], [openmc.CellFilter([hot]), fast]); tally('outer', ['flux'], [openmc.CellFilter([outer_hot]), fast]); model.tallies = tallies
    where = tempfile.mkdtemp(prefix='omc-'); here = os.getcwd()
    try:
        path = model.run(cwd=where, output=False, threads=threads)
        with openmc.StatePoint(path) as sp:
            t = sp.get_tally(name='tbr'); tbr, tbr_e = float(t.mean.sum()), float(np.sqrt((t.std_dev**2).sum()))
            o = sp.get_tally(name='outer'); ofl, ofl_e = float(o.mean.sum()), float(o.std_dev.sum())
            f = sp.get_tally(name='hot'); fl, fl_e = float(f.mean.sum()), float(f.std_dev.sum())
    finally: os.chdir(here)
    vol = math.pi * (face**2 - (face - .03)**2) * .6 * a * cm**3
    flux = fl / vol                                     # per cm2 per source neutron
    outer_flux = ofl / (math.pi * ((far + .03)**2 - far**2) * .6 * a * cm**3)
    per_mw = 1e6 / (17.59 * MEV)                        # neutrons per second per MW of fusion
    fpy_mw = FLUENCE / (flux * per_mw * YEAR) if flux else math.inf
    return {'tbr': tbr, 'tbr_error': tbr_e, 'flux': flux, 'flux_rel_error': fl_e / fl if fl else None, 'life_MW_years': fpy_mw, 'outer_flux': outer_flux, 'outer_rel_error': ofl_e / ofl if ofl else None, 'build': build, 'face': face}


if __name__ == '__main__':
    print(json.dumps(run(**json.loads(sys.argv[1])), indent=1))

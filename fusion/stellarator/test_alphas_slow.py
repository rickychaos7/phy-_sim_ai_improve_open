"""Checks of alphas_slow.py (needs SIMSOPT, booz_xform and SIMSOPT_FILES; a few minutes). python test_alphas_slow.py
The collision physics itself is checked without SIMSOPT in test_slowing.py."""
import numpy as np
import alphas_slow as a
import slowing as sl


def main():
    g = a._field('QH'); a._F.update(g)
    prof = sl.Profiles(); rng = np.random.default_rng(3)
    # Births follow the fusion rate: mostly in the hot middle, none piled at the edge.
    stz, lam = a.births(4000, prof, g['vp'], g['nfp'], rng)
    sh = (np.arange(len(g['vp'])) + 0.5) / len(g['vp']); w = np.cumsum(g['vp'] * prof.birth(sh)); w /= w[-1]
    expected = np.interp(0.5, w, sh)  # median of the fusion-rate-times-volume weight, worked directly
    assert abs(np.median(stz[:, 0]) - expected) < 0.02 and (stz[:, 0] > 0.9).mean() < 0.01, (np.median(stz[:, 0]), expected)
    assert abs(lam.mean()) < 0.05  # isotropic
    # Losses are caught: deeply trapped helium started at the very edge leaves within a few kicks.
    out = [a.follow((np.array([0.98, t, 0.1]), 0.05, prof, 1e-3, 1, 1, i, 1e-7, True, 0.05, 100.0)) for i, t in enumerate(np.linspace(0, 3, 12))]
    assert sum(o[0] for o in out) >= 3, out
    # Without collisions energy never changes; with them, a particle held in the middle ends thermalised near
    # the slowing-down time worked by hand (it may wander, so allow a factor of two).
    o = a.follow((np.array([0.1, 0.3, 0.2]), 0.9, prof, 2e-3, 1, 1, 7, 1e-7, False, 0.01, 100.0)); assert o[2] == 3500.0 and not o[0]
    o = a.follow((np.array([0.1, 0.3, 0.2]), 0.9, prof, 2e-3, 1, 1, 7, 1e-7, True, 2.0, 100.0))
    t_hand = sl.slow_time(3500, 100, prof.ne(0.1), prof.te(0.1))
    assert not o[0] and o[2] < 100 and 0.5 * t_hand < o[1] < 2 * t_hand, (o, t_hand)
    print('ok alphas_slow')


if __name__ == '__main__':
    main()

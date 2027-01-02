"""Checks of slowing.py (collisions of fast helium) against textbook numbers and exact answers. python test_slowing.py"""
import numpy as np
import slowing as sl


def test_critical_energy():
    # Textbook: E_c = 14.8 T_e A [sum n_i Z_i^2 / (n_e A_i)]^(2/3); for 50/50 D-T about 33 T_e.
    book = 14.8 * 4.0026 * (0.5 / 2.014 + 0.5 / 3.016) ** (2 / 3)
    for te in (5, 10, 20):
        assert abs(sl.critical_energy(te) / te / book - 1) < 0.01, (sl.critical_energy(te) / te, book)


def test_tau_s():
    # Wesson, Tokamaks: tau_s = 6.27e8 A T_e[eV]^1.5 / (Z^2 n_e[cm^-3] lnL) s.
    ne, te = 1e20, 10.0
    book = 6.27e8 * 4.0026 * (te * 1e3) ** 1.5 / (4 * ne * 1e-6 * sl.log_lambda(ne, te))
    assert abs(sl.tau_s(ne, te) / book - 1) < 0.02, (sl.tau_s(ne, te), book)


def test_energy_steps_compose():
    # The speed law is integrated exactly, so many short steps equal one long one and match slow_time.
    rng = np.random.default_rng(0)
    ne, te = 2e20, 10.0
    v0 = np.sqrt(2 * 3.5e6 * sl.E / sl.M_ALPHA)
    t = sl.slow_time(3500, 100, ne, te)
    for steps in (1, 10, 200):
        v = np.array([v0]); lam = np.array([0.0])
        for _ in range(steps):
            v, lam = sl.kick(v, lam, ne, te, t / steps, rng)
        e = 0.5 * sl.M_ALPHA * v[0] ** 2 / (1e3 * sl.E)
        assert abs(e / 100 - 1) < 1e-6, (steps, e)


def _legendre_decay(dt, n=40000, t_end=0.03, seed=1):
    ne, te = 2e20, 10.0
    rng = np.random.default_rng(seed)
    v = np.full(n, np.sqrt(2 * 0.4e6 * sl.E / sl.M_ALPHA)); lam = np.full(n, 0.9)
    steps = int(round(t_end / dt)); integral = 0.0
    for _ in range(steps):
        v0 = v[0]
        v, lam = sl.kick(v, lam, ne, te, dt, rng)
        integral += sl.nu_d(ne, te, 0.5 * (v0 + v[0])) * dt  # integral of nu_D along the (deterministic) speed
    return lam.mean(), (0.5 * (3 * lam ** 2 - 1)).mean(), integral


def test_pitch_scattering():
    # Lorentz operator: Legendre P_l(lambda) decays as exp(-l(l+1)/2 * integral of nu_D): P1 at 1x, P2 at 3x.
    # P2 tests the random part of the kick, not just its drift. Also check step-size convergence.
    for dt in (2e-3, 5e-4):
        p1, p2, I = _legendre_decay(dt)
        assert I > 0.1, I  # enough scattering for the test to mean something
        assert abs(p1 - 0.9 * np.exp(-I)) < 0.01, (dt, p1, 0.9 * np.exp(-I))
        assert abs(p2 - 0.5 * (3 * 0.81 - 1) * np.exp(-3 * I)) < 0.01, (dt, p2)


def test_profiles():
    p = sl.Profiles()
    assert abs(p.ne(0) - 4e20) < 1 and abs(p.te(0.5) - 6) < 1e-12
    q = sl.Profiles.averaged(2.0e20, 6.0)
    s = (np.arange(100000) + 0.5) / 100000
    assert abs(q.ne(s).mean() / 2e20 - 1) < 1e-3 and abs(q.te(s).mean() / 6 - 1) < 1e-3
    assert abs(sl.reactivity(10) / 1.136e-22 - 1) < 0.02  # Bosch and Hale table: 1.136e-16 cm^3/s at 10 keV


if __name__ == '__main__':
    for name, f in list(globals().items()):
        if name.startswith('test_'):
            f(); print('ok', name)

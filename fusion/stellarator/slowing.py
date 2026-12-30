"""Collisions for fast helium: how 3.5 MeV helium nuclei slow down and change direction in a hot D-T plasma.

Pure Python and NumPy, no SIMSOPT, so it can be tested on its own (test_slowing.py). alphas_slow.py uses it
between stretches of collisionless orbit following.

Physics (standard fast-ion theory for ion thermal speed << v << electron thermal speed):
- Speed: dv/dt = -(v / tau_s) (1 + v_c^3 / v^3). tau_s is the Spitzer slowing-down time on electrons,
  v_c the critical speed where ions and electrons take energy equally (Stix 1972, Plasma Physics 14, 367).
  Integrated exactly over a step at fixed local plasma: v^3(t) = (v0^3 + v_c^3) exp(-3t/tau_s) - v_c^3.
- Direction: Lorentz pitch-angle scattering on the ions, nu_D = sum_i n_i Z_i^2 Z^2 e^4 lnL / (4 pi eps0^2 m^2 v^3)
  (Helander and Sigmar 2002, slow-field-particle limit), applied with the Monte Carlo rule of Boozer and
  Kuo-Petravic (1981): lambda -> lambda (1 - nu_D dt) +- sqrt((1 - lambda^2) nu_D dt).
Left out: energy diffusion (spreading of energies around the mean), deflection by electrons (smaller by about
the electron-to-helium mass ratio), and the breakdown of these formulas near thermal speed (particles are
dropped as thermalised well above it, see E_STOP).
"""
import numpy as np

E = 1.602176634e-19; EPS0 = 8.8541878128e-12; ME = 9.1093837015e-31; AMU = 1.66053906660e-27
M_ALPHA = 6.644657230e-27; Z_ALPHA = 2
IONS = ((2.014, 1, 0.5), (3.016, 1, 0.5))  # (mass in amu, charge, share of electron density): 50/50 D-T, Zeff = 1


def log_lambda(ne, te_kev):
    """Electron Coulomb logarithm, NRL Plasma Formulary (T > 10 eV): 24 - ln(sqrt(n_e[cm^-3]) / T_e[eV])."""
    return 24 - np.log(np.sqrt(ne * 1e-6) / (te_kev * 1e3))


def tau_s(ne, te_kev, m=M_ALPHA, z=Z_ALPHA):
    """Spitzer slowing-down time on electrons, s."""
    te = te_kev * 1e3 * E
    return 3 * (2 * np.pi) ** 1.5 * EPS0 ** 2 * m * te ** 1.5 / (ne * z ** 2 * E ** 4 * np.sqrt(ME) * log_lambda(ne, te_kev))


def vc3(te_kev, ions=IONS):
    """Critical speed cubed, m^3/s^3 (Stix): (3 sqrt(pi)/4) v_te^3 m_e sum(n_i Z_i^2 / m_i) / n_e."""
    vte3 = (2 * te_kev * 1e3 * E / ME) ** 1.5
    return 0.75 * np.sqrt(np.pi) * vte3 * ME * sum(f * zi ** 2 / (a * AMU) for a, zi, f in ions)


def nu_d(ne, te_kev, v, m=M_ALPHA, z=Z_ALPHA, ions=IONS):
    """Pitch-angle scattering rate on the ions, 1/s."""
    ni_z2 = ne * sum(f * zi ** 2 for a, zi, f in ions)
    return ni_z2 * z ** 2 * E ** 4 * log_lambda(ne, te_kev) / (4 * np.pi * EPS0 ** 2 * m ** 2 * v ** 3)


def critical_energy(te_kev, m=M_ALPHA):
    """Energy at which electrons and ions take equal shares, keV."""
    return 0.5 * m * vc3(te_kev) ** (2 / 3) / (1e3 * E)


def kick(v, lam, ne, te_kev, dt, rng):
    """One collision step of length dt at fixed local plasma. v and lam (= v_parallel / v) are arrays."""
    ts, c3 = tau_s(ne, te_kev), vc3(te_kev)
    v3 = (v ** 3 + c3) * np.exp(-3 * dt / ts) - c3
    vnew = np.cbrt(np.maximum(v3, 0.0))
    nd = nu_d(ne, te_kev, 0.5 * (v + np.maximum(vnew, 1.0)))
    lam = lam * (1 - nd * dt) + rng.choice((-1.0, 1.0), size=np.shape(lam)) * np.sqrt(np.maximum(1 - lam ** 2, 0) * nd * dt)
    lam = np.where(lam > 1, 2 - lam, np.where(lam < -1, -2 - lam, lam))  # reflect at the ends
    return vnew, lam


def slow_time(e0_kev, e1_kev, ne, te_kev):
    """Time to slow from e0 to e1 in a uniform plasma, s (exact for the speed law above)."""
    v = lambda e: np.sqrt(2 * e * 1e3 * E / M_ALPHA)
    c3 = vc3(te_kev)
    return tau_s(ne, te_kev) / 3 * np.log((v(e0_kev) ** 3 + c3) / (v(e1_kev) ** 3 + c3))


def reactivity(t_kev):
    """D-T fusion rate coefficient, m^3/s (Bosch and Hale 1992), as in fusion/tokamak.js."""
    t = np.asarray(t_kev, float)
    th = t / (1 - t * (1.51361e-2 + t * (4.60643e-3 - 1.0675e-4 * t)) / (1 + t * (7.51886e-2 + t * (1.35e-2 + 1.366e-5 * t))))
    x = (34.3827 ** 2 / (4 * th)) ** (1 / 3)
    return 1.17302e-15 * th * np.sqrt(x / (1124656 * t ** 3)) * np.exp(-3 * x)


class Profiles:
    """Plasma profiles against normalised toroidal flux s. Default: Landreman, Buller and Drevlak (2022, Phys.
    Plasmas 29, 082501, section VII): n_D = n_T = 2e20 (1 - s^5) m^-3, T = 12 keV (1 - s), electrons the same T."""

    def __init__(self, ne0=4e20, t0=12.0, npow=5, tpow=1, t_edge=0.05):
        self.ne0, self.t0, self.npow, self.tpow, self.t_edge = ne0, t0, npow, tpow, t_edge

    def ne(self, s):
        return np.maximum(self.ne0 * (1 - np.asarray(s) ** self.npow), 1e17)

    def te(self, s):
        return np.maximum(self.t0 * (1 - np.asarray(s)) ** self.tpow, self.t_edge)

    def birth(self, s):
        """Fusion rate per unit volume (up to a constant): n_D n_T <sigma v>."""
        return (self.ne(s) / 2) ** 2 * reactivity(self.te(s))

    @staticmethod
    def averaged(n_avg, t_avg):
        """The same shapes, scaled so their volume averages (taking volume proportional to s) are n_avg and t_avg."""
        return Profiles(ne0=n_avg * 6 / 5, t0=t_avg * 2)

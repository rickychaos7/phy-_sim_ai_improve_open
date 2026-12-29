"""Ideal ballooning stability read straight from a VMEC equilibrium, with no refit into DESC.

A second, independent route to the test in ballooning.py. Geometry along each field line comes from SIMSOPT's
vmec_fieldlines (which works on VMEC's own surfaces and splines). With B = grad(psi) x grad(alpha) (psi =
toroidal flux / 2 pi), the ideal ballooning equation along a field line, written with the toroidal angle phi, is

  d/dphi( g dX/dphi ) + c X = lambda f X,
  g = B^phi |grad alpha|^2 / B^2,   c = 2 mu0 dp/dpsi (B x kappa . grad alpha) / (B^2 B^phi),   f = |grad alpha|^2 / (B^2 B^phi),

with X = 0 at both ends of the line. lambda = mu0 rho_mass gamma^2 (SI); we report it times a^2 / B_n^2,
B_n = 2 psi_edge / a^2, the same normalisation DESC uses (lambda = a^2 gamma^2 / v_A^2). Above zero: unstable.
The equation is solved by second-order finite differences, like DESC's, but on VMEC data.

  python balloon_vmec.py WOUT [S ...]     (S: normalised toroidal flux, s = rho^2)
"""
import json, sys
import numpy as np
from scipy.linalg import eigh_tridiagonal
from simsopt.mhd.vmec import Vmec
from simsopt.mhd.vmec_diagnostics import vmec_fieldlines, vmec_splines

MU0 = 4e-7 * np.pi


def largest(vs, s, alpha, phi_center, nturns=3, npts=1201):
    iota = float(vs.iota(s)); half = nturns * np.pi / abs(iota)  # +- nturns/2 poloidal turns about phi_center
    phi = phi_center + np.linspace(-half, half, npts)
    r = vmec_fieldlines(vs, s, alpha, phi1d=phi, phi_center=phi_center)
    B2 = r.modB[0, 0] ** 2; Bphi = r.B_sup_phi[0, 0]; ga2 = r.grad_alpha_dot_grad_alpha[0, 0]
    psi_edge = float(r.edge_toroidal_flux_over_2pi); dpdpsi = float(np.ravel(r.d_pressure_d_s)[0]) / psi_edge
    g = Bphi * ga2 / B2; c = 2 * MU0 * dpdpsi * r.B_cross_kappa_dot_grad_alpha[0, 0] / (B2 * Bphi); f = ga2 / (B2 * Bphi)
    dz = phi[1] - phi[0]; gh = (g[1:] + g[:-1]) / (2 * dz * dz); binv = 1 / f[1:-1]
    d = (c[1:-1] - gh[1:] - gh[:-1]) * binv; e = gh[1:-1] * np.sqrt(binv[:-1] * binv[1:])
    lam = eigh_tridiagonal(d, e, eigvals_only=True, select='i', select_range=(len(d) - 1, len(d) - 1))[0]
    a = float(vs.Aminor_p); Bn = 2 * abs(psi_edge) / a ** 2
    return float(lam * a * a / Bn ** 2)


def scan(path, s_list, nalpha=16, nphi0=15, **kw):
    vs = vmec_splines(Vmec(path))
    out = []
    for s in s_list:
        iota = float(vs.iota(s)); best = -np.inf
        for alpha in np.linspace(0, 2 * np.pi, nalpha, endpoint=False):
            for t0 in np.linspace(-0.5 * np.pi, 0.5 * np.pi, nphi0):  # ballooning angle, as iota * phi0 (DESC's zeta0 range)
                best = max(best, largest(vs, s, alpha, t0 / iota, **kw))
        out.append(best)
    return out


if __name__ == '__main__':
    path = sys.argv[1]; rho = [float(x) for x in sys.argv[2:]] or [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
    lam = scan(path, [r * r for r in rho])
    print(json.dumps(dict(file=path.split('/')[-1], code='balloon_vmec (VMEC geometry via SIMSOPT, no DESC refit)', rho=rho, max_lambda=lam, unstable=[r for r, l in zip(rho, lam) if l > 0])))

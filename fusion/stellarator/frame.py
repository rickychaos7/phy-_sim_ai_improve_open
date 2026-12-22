
"""How much steel does it really take to hold a stellarator's magnets together?

The whole ring as a frame: every coil is a chain of 3-D beams (a steel tube round
the winding) pushed by its real magnetic force, and steel struts tie neighbouring
coils together. least() finds the least steel that can balance the load; check() then
builds it with coils that also bend. Everything is per metre of major radius.

  python frame.py                      compare with textbook answers
  python frame.py magnets.json QH-5-0.13-3.2   steel for one magnet set (needs SIMSOPT)
"""
import json, os, sys
import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import splu
MU = 4e-7 * np.pi
E, G = 200e9, 77e9      # steel, Pa

def resample(x, n):
    """n points equally spaced along a closed curve, by Fourier interpolation."""
    m = len(x); c = np.fft.rfft(x, axis=0) / m; k = np.arange(len(c)); w = np.where((k == 0) | ((m % 2 == 0) & (k == m // 2)), 1, 2)[:, None]
    at = lambda t: (np.exp(2j * np.pi * np.outer(t, k)) @ (c * w)).real
    fine = at(np.arange(4096) / 4096); s = np.r_[0, np.cumsum(np.linalg.norm(np.roll(fine, -1, 0) - fine, axis=1))]
    t = np.interp(np.arange(n) / n * s[-1], s, np.arange(4097) / 4096); return at(t), s[-1]

def tangents(X):
    n = X.shape[1]; k = np.fft.fftfreq(n, 1 / n); k[n // 2] = 0
    return np.fft.ifft(1j * 2 * np.pi * k[None, :, None] * np.fft.fft(X, axis=1), axis=1).real / n   # dl vectors

def forces(X, I, r):
    """Magnetic force on each piece of coil, N. Round coils of radius r with even
    current (Hurwitz, Landreman & Antonsen's reduced model for the self-force)."""
    D = tangents(X); F = np.zeros_like(X); C = X.reshape(-1, 3); S = (D * I[:, None, None]).reshape(-1, 3); n = X.shape[1]
    for i in range(len(X)):
        d = X[i][:, None] - C[None]; q = (d ** 2).sum(-1); own = np.zeros(len(C)); own[i * n:(i + 1) * n] = r * r * np.exp(-.5)
        q = q + own; q[q == 0] = np.inf
        F[i] = I[i] * np.cross(D[i], 1e-7 * (np.cross(S[None], d) / q[..., None] ** 1.5).sum(1))
    return F

def beams(P, conn, A, Iy, J, ref=None):
    """Stiffness entries of 3-D Euler-Bernoulli beams, with the matrices that recover end forces."""
    a, b = P[conn[:, 0]], P[conn[:, 1]]; L = np.linalg.norm(b - a, axis=1); x = (b - a) / L[:, None]
    h = np.where(np.abs(x[:, 2:3]) < .9, [[0, 0, 1.]], [[1., 0, 0]]); y = np.cross(h, x); y /= np.linalg.norm(y, axis=1)[:, None]; z = np.cross(x, y)
    R = np.stack([x, y, z], 1); m = len(L); T = np.zeros((m, 12, 12))
    for k in range(4): T[:, 3 * k:3 * k + 3, 3 * k:3 * k + 3] = R
    K = np.zeros((m, 12, 12)); ea, gj, ei = E * A / L, G * J / L, E * Iy
    for i, j, v in [(0, 0, ea), (6, 6, ea), (0, 6, -ea), (3, 3, gj), (9, 9, gj), (3, 9, -gj)]: K[:, i, j] = v; K[:, j, i] = v
    for (u, t, s) in [(1, 5, 1), (2, 4, -1)]:
        a12, a6, a4, a2 = 12 * ei / L ** 3, 6 * ei / L ** 2 * s, 4 * ei / L, 2 * ei / L
        for i, j, v in [(u, u, a12), (u + 6, u + 6, a12), (u, u + 6, -a12), (u, t, a6), (u, t + 6, a6), (u + 6, t, -a6), (u + 6, t + 6, -a6), (t, t, a4), (t + 6, t + 6, a4), (t, t + 6, a2)]: K[:, i, j] = v; K[:, j, i] = v
    return L, T, K

def solve(P, coil, tube, ties, At, load, fixed=None):
    """Displacements and member forces. Free-floating unless some nodes are fixed: the loads balance, so soft springs only stop drift."""
    A, I2 = tube; L, T, K = beams(P, coil, A, I2, 2 * I2); n = 6 * len(P); KT = K @ T
    dof = np.concatenate([coil[:, [k // 6]] * 6 + k % 6 for k in range(12)], 1); G1 = np.einsum('mji,mjk->mik', T, KT)
    r = [np.repeat(dof, 12, 1).ravel()]; c = [np.tile(dof, (1, 12)).ravel()]; v = [G1.ravel()]
    if len(ties):
        d = P[ties[:, 1]] - P[ties[:, 0]]; Lt = np.linalg.norm(d, axis=1); u = d / Lt[:, None]; g = np.concatenate([-u, u], 1)
        td = np.concatenate([ties[:, [k // 3]] * 6 + k % 3 for k in range(6)], 1); kt = (E * At / Lt)[:, None, None] * g[:, :, None] * g[:, None, :]
        r.append(np.repeat(td, 6, 1).ravel()); c.append(np.tile(td, (1, 6)).ravel()); v.append(kt.ravel())
    M = sp.csc_matrix((np.concatenate(v), (np.concatenate(r), np.concatenate(c))), (n, n)); soft = 1e-7 * M.diagonal().max(); diag = np.zeros(n)
    f = np.zeros((len(P), 6)); f[:, :3] = load
    if fixed is not None: diag[np.concatenate([6 * fixed + k for k in range(6)])] = 1e6 * M.diagonal().max()
    else: diag[:] = soft / len(P)
    U = splu(M + sp.diags(diag).tocsc()).solve(f.ravel()); end = np.einsum('mij,mj->mi', KT, U[dof])
    N = end[:, 6]; bend = np.maximum(np.hypot(end[:, 4], end[:, 5]), np.hypot(end[:, 10], end[:, 11])); twist = np.abs(end[:, 9])
    Nt = E * At / Lt * (g * U[td]).sum(1) if len(ties) else np.zeros(0)
    return U.reshape(-1, 6), dict(N=N, bend=bend, twist=twist, L=L, Nt=Nt, Lt=Lt if len(ties) else np.zeros(0))

def tube(ro, ri): return np.pi * (ro ** 2 - ri ** 2), np.pi / 4 * (ro ** 4 - ri ** 4)
def stress(m, ro, ri):
    A, I2 = tube(ro, ri); return np.sqrt((np.abs(m['N']) / A + m['bend'] * ro / I2) ** 2 + 3 * (m['twist'] * ro / (2 * I2)) ** 2)

class Ring:
    """All coils of one set at 1 T and 1 m major radius."""
    def __init__(self, m, coils, plasma, winding, nodes=60, fine=240):
        X = [resample(c.curve.gamma(), fine) for c in coils]; order = np.argsort([np.arctan2(*x[0].mean(0)[[1, 0]]) for x in X])
        self.X = np.array([X[i][0] for i in order]); scale = 1 / m['field']; I = np.array([coils[i].current.get_value() for i in order]) * scale
        F = forces(self.X, I, winding); step = fine // nodes; near = np.roll(F, step // 2, 1).reshape(len(F), nodes, step, 3)
        # lump each piece on its nearest node (two half weights at the ends keep it centred)
        w = np.ones(step + 1); w[[0, -1]] = .5; self.load = sum(w[k] * np.roll(F, step // 2 - k, 1)[:, ::step] for k in range(step + 1)).reshape(-1, 3)
        self.P = self.X[:, ::step].reshape(-1, 3); C = len(self.X); a = np.arange(C * nodes); self.coil = np.c_[a, a // nodes * nodes + (a + 1) % nodes]
        self.virial = float((F * self.X).sum()); self.net = np.linalg.norm(F.sum(1), axis=1); self.ri = winding; self.C, self.n = C, nodes
        self.peak = np.linalg.norm(F, axis=2).max() / (X[0][1] / fine)
        P = self.P.reshape(C, nodes, 3); room = []; ties = set()
        for i in range(C):
            others = np.delete(self.X, i, 0).reshape(-1, 3); room.append([.5 * np.sqrt(((others - p) ** 2).sum(1).min()) for p in P[i]]); j = (i + 1) % C
            d = np.linalg.norm(P[i][:, None] - P[j][None], axis=2)
            for k in range(nodes):
                b = int(d[k].argmin())
                for s in (0, -2, 2): ties.add((i * nodes + k, j * nodes + (b + s) % nodes))
            for k in range(nodes): ties.add((i * nodes + int(d[:, k].argmin()), j * nodes + k))
        self.room = np.array(room).ravel(); self.ties = np.array(sorted(ties)); self.plasma = np.array([np.sqrt(((plasma - p) ** 2).sum(1).min()) for p in self.P])

def ring(m, winding, base='/home/claude/coilsets/'):
    from simsopt import load; from coils import surface
    bs = load(base + m['id'] + '.json'); s = surface(m['shape'], 96, 48, 'full torus'); pts = s.gamma().reshape(-1, 3); bs.set_points(pts); return Ring(dict(m, field=bs.AbsB().mean()), bs.coils, pts, winding)

class Shell:
    """One repeating section of the ring with a steel lattice outside the magnets: ties between coils,
    and an outer layer `depth` further from the plasma so the lattice can resist bending."""
    def __init__(self, m, coils, plasma, winding, nodes=60, depth=.08, fine=240, reach=2):
        nfp = {'QA': 2, 'QH': 4}[m['shape']]; self.m, self.ri, self.nfp = m, winding, nfp
        ring = Ring(m, coils, plasma, winding, nodes, fine); C = ring.C // nfp; n = nodes; self.C, self.n = C, n
        inner = ring.P[:C * n]; self.room = np.minimum(ring.room, np.maximum(ring.plasma - .055, winding * 1.15))[:C * n]; self.load = ring.load[:C * n]; self.virial = ring.virial
        far = np.array([plasma[((plasma - p) ** 2).sum(1).argmin()] for p in inner]); out = inner - far; out /= np.linalg.norm(out, axis=1)[:, None]; outer = inner + depth * out
        self.P = np.r_[inner, outer] if depth else inner; N = C * n; t = 2 * np.pi / nfp * np.sign(np.cross(ring.P[:n].mean(0), ring.P[n:2 * n].mean(0))[2]); self.Q = np.array([[np.cos(t), -np.sin(t), 0], [np.sin(t), np.cos(t), 0], [0, 0, 1]])
        E_ = set(); layer = [0, N] if depth else [0]
        for i in range(C):
            nxt = (i + 1) % C; turn = int(i == C - 1); A = inner[i * n:(i + 1) * n]; Bn = inner[nxt * n:(nxt + 1) * n] @ (self.Q.T if turn else np.eye(3)); near = np.linalg.norm(A[:, None] - Bn[None], axis=2); ab, ba = near.argmin(1), near.argmin(0)
            for k in range(n):
                a = i * n + k
                if depth:
                    E_.add((a, a + N, 0))
                    for q in (-2, -1, 1, 2): E_.add((a, i * n + (k + q) % n + N, 0))
                    for q in (1, 2): E_.add((a + N, i * n + (k + q) % n + N, 0))
                pairs = [(k, (ab[k] + q) % n) for q in range(-reach, reach + 1)] + [(ba[k], k)]
                for (g, h) in pairs:
                    for x in layer:
                        for y in layer: E_.add((i * n + g + x, nxt * n + h + y, turn))
        a = np.arange(N); self.mem = np.r_[np.c_[a, a // n * n + (a + 1) % n, 0 * a], np.array(sorted(E_))]; self.N = N

    def least(self, B, allow=660e6, openings=0., every=5, thick=True):
        """Least steel for any member forces that balance the load (a linear programme, as in Michell's 1904 least-weight frames)."""
        from scipy.optimize import linprog
        s = allow / B ** 2; mem = self.mem; p, q = self.P[mem[:, 0]], self.P[mem[:, 1]].copy(); w = mem[:, 2] == 1; q[w] = q[w] @ self.Q.T; N = self.N; rho = np.hypot(*((p + q) / 2)[:, :2].T); keep = np.ones(len(mem), bool); across = np.arange(len(mem)) >= N; pair = mem[:, 0] % N // self.n; across &= (pair != mem[:, 1] % N // self.n) | w
        for k in range(self.C):      # openings: the outermost share of the gap between two coils, in one gap of every `every`
            here = across & (pair == k)
            if openings and k % every == every // 2: keep &= ~(here & (rho > np.quantile(rho[here], 1 - openings)))
        mem, p, q, w = mem[keep], p[keep], q[keep], w[keep]; v = q - p; L = np.linalg.norm(v, axis=1); u = v / L[:, None]; back = -u.copy(); back[w] = back[w] @ self.Q; m = len(mem)
        H = sp.csc_matrix((np.concatenate([u[:, k] for k in range(3)] + [back[:, k] for k in range(3)]), (np.concatenate([3 * mem[:, 0] + k for k in range(3)] + [3 * mem[:, 1] + k for k in range(3)]), np.tile(np.arange(m), 6))), (3 * len(self.P), m))
        cap = np.minimum(self.room[self.mem[:N, 0]], self.room[self.mem[:N, 1]]); top = np.full(m, np.inf)
        if thick: top[:N] = tube(cap, self.ri)[0] * s
        unit = np.abs(self.load).max(); f = np.zeros((len(self.P), 3)); f[:N] = self.load
        # two loads cannot be balanced by a symmetric ring: a net push along the axis, and a net twist about it. Rounding only; remove them.
        f[:N, 2] -= f[:N, 2].mean(); x = self.P[:N]; r2 = (x[:, :2] ** 2).sum(); tw = (x[:, 0] * f[:N, 1] - x[:, 1] * f[:N, 0]).sum() / r2; f[:N, 0] += tw * x[:, 1]; f[:N, 1] -= tw * x[:, 0]
        o = linprog(np.r_[L, L], A_eq=sp.hstack([H, -H]), b_eq=-f.ravel() / unit, bounds=np.c_[np.zeros(2 * m), np.r_[top, top] / unit], method='highs-ipm', options=dict(ipm_optimality_tolerance=1e-6))
        if o.status: return dict(ok=False, why=o.message[:60])
        F = (o.x[:m] - o.x[m:]) * unit; vol = np.abs(F) * L / s * self.nfp
        return dict(ok=True, steel=vol.sum(), coil=vol[:N].sum(), mem=mem, F=F, L=L, area=np.abs(F) / s, balance=float((F * L).sum() * self.nfp / self.virial))

def shell(m, winding, base=os.environ.get('COILSETS', '/home/claude/coilsets/'), **k):
    from simsopt import load; from simsopt.field import BiotSavart; from coils import surface, load_set
    f = os.path.join(base, m['id'] + '.json'); bs = BiotSavart(load_set(f)[4]) if 'curves' in json.load(open(f)) else load(f)  # compact set (coils.save) or full SIMSOPT file
    s = surface(m['shape'], 96, 48, 'full torus'); pts = s.gamma().reshape(-1, 3); bs.set_points(pts); return Shell(dict(m, field=bs.AbsB().mean()), bs.coils, pts, winding, **k)

    
def check(sh, b, B, extra=1., allow=660e6):
    """Build the least-steel design with real coil tubes that also bend, all round the ring, and return stress / allowed."""
    s = allow / B ** 2; N, M = sh.N, len(sh.P); used = (np.arange(len(b['mem'])) < N) | (b['area'] > 1e-4 * b['area'].max()); mem, A = b['mem'][used], b['area'][used] * extra; P = []; load = []; coil = []; ties = []; Ac = []; At = []; Q = np.eye(3)
    for k in range(sh.nfp):
        P.append(sh.P @ Q.T); f = np.zeros((M, 3)); f[:N] = sh.load; load.append(f @ Q.T); g = mem[:, :2] + k * M; g[mem[:, 2] == 1, 1] = mem[mem[:, 2] == 1, 1] + (k + 1) % sh.nfp * M; coil.append(g[:N]); ties.append(g[N:]); Ac.append(A[:N]); At.append(A[N:]); Q = sh.Q @ Q
    ro = np.maximum(np.sqrt(np.concatenate(Ac) / np.pi + sh.ri ** 2), sh.ri * 1.05); At = np.concatenate(At); P = np.concatenate(P)
    U, m = solve(P, np.concatenate(coil), tube(ro, sh.ri), np.concatenate(ties), At, np.concatenate(load))
    return stress(m, ro, sh.ri) / s, np.abs(m['Nt']) / At / s, np.linalg.norm(U[:, :3], axis=1).max(), (tube(ro, sh.ri)[0] * m['L']).sum() + (At * m['Lt']).sum()


if __name__ == '__main__':
    if len(sys.argv) > 2:
        m = {x['id']: x for x in json.load(open(sys.argv[1]))}[sys.argv[2]]; B, w = 5.44, .0147; W = (m['energy'][0] - m['energy'][1] * np.log(w)) * B ** 2 / 660e6; sh = shell(m, w)
        for o in (0, .3):
            b = sh.least(B, openings=o); print('openings', o, 'steel / (energy / stress):', round(b['steel'] / W, 2) if b['ok'] else b['why'])
    else:
        n = 96; t = np.arange(n) / n * 2 * np.pi; P = np.c_[np.cos(t), np.sin(t), 0 * t] * 10; coil = np.c_[np.arange(n), (np.arange(n) + 1) % n]; r = tube(np.full(n, .4), .2); none = np.zeros((0, 2), int), np.zeros(0)
        m = solve(P, coil, r, *none, P / 10 * 1e6 * 2 * np.pi * 10 / n)[1]; assert abs(m['N'].mean() / 1e7 - 1) < .01                 # hoop tension q R
        F = np.zeros((n, 3)); F[0, 0], F[n // 2, 0] = 1e6, -1e6; m = solve(P, coil, r, *none, F)[1]; assert abs(m['bend'].max() / (1e7 / np.pi) - 1) < .01   # ring pulled apart: P R / pi
        F = np.zeros((n, 3)); F[[0, n // 2], 2], F[[n // 4, 3 * n // 4], 2] = 1e6, -1e6; m = solve(P, coil, r, *none, F)[1]; assert abs(m['bend'].max() / 5e6 - 1) < .01   # twisted ring: P R / 2
        n = 480; t = np.arange(n) / n * 2 * np.pi; f = forces(np.c_[np.cos(t), np.sin(t), 0 * t][None], np.array([1e6]), .02)[0]
        assert abs(np.linalg.norm(f, axis=1).mean() / (2 * np.pi / n) / (MU * 1e12 / (4 * np.pi) * (np.log(8 / .02) - .75)) - 1) < .01                          # a loop's force on itself
        print('frame.py matches the textbook answers')

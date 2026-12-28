// Water in a tank (the FLIP method). Particles carry the water; a grid finds the
// pressure that keeps it from being squeezed. Things in the water are part of the same
// equation, so they float, sink, splash and get pushed without any special rule.
import { rotate, cross } from './bars.js';

export class Water {
  // box: [x0,y0,z0,x1,y1,z1] of the tank. fill: a list of boxes that start full of water.
  constructor(sim, { box, cell, fill, density = 998, T = 20, perCell = 2, blend = 0.97, nu = 1.0e-6, walls = true }) {
    const n = [0, 1, 2].map(i => Math.max(1, Math.round((box[i + 3] - box[i]) / cell))); Object.assign(this, { nu, walls, rubbed: 0, sim, box: [...box.slice(0, 3), ...n.map((m, i) => box[i] + m * cell)], h: cell, density, T, blend, nx: n[0], ny: n[1], nz: n[2] });
    sim.water = this; sim.systems.push(this); this.wet = new Map();
    const { nx, ny, nz } = this, N = this.N = nx * ny * nz, F = () => new Float64Array(N);
    this.sx = ny * nz; this.sy = nz; // cell (i,j,k) is i*sx + j*sy + k
    // Speeds live on the faces between cells: u[c] is on the low side of cell c. The high walls of the tank never move.
    this.vel = [F(), F(), F()]; this.old = [F(), F(), F()]; this.sum = [F(), F(), F()]; this.open = [F(), F(), F()]; this.solid = [F(), F(), F()];
    this.p = F(); this.full = new Uint8Array(N); this.count = F(); this.step = [this.sx, this.sy, 1]; this.dim = [nx, ny, nz];
    const pts = [], d = cell / perCell, flat = nz === 1; // a tank one cell deep is a two-dimensional tank
    for (const f of fill.map(f => f.map((v, i) => i < 3 ? v : Math.min(v, this.box[i]) - 1e-9))) for (let x = f[0] + d / 2; x < f[3]; x += d) for (let y = f[1] + d / 2; y < f[4]; y += d) for (let z = f[2] + d / 2; z < f[5]; z += d) pts.push(x - box[0], y - box[1], z - box[2]);
    this.x = Float64Array.from(pts); this.v = new Float64Array(pts.length); this.n = pts.length / 3; this.rest = perCell ** 3; this.flat = flat; this.time = 0;
    this.W = new Float64Array(8); this.C = new Int32Array(8); this.flow = new Float64Array(pts.length); this.phi = F(); this.gap = [F(), F(), F()];
    this.r = F(); this.d = F(); this.q = F(); this.z = F(); this.diag = F();
  }
  keep(test) { // drop the water where test(x, y, z) is false, for example where a thing already is
    const x = [], b = this.box; for (let i = 0; i < this.x.length; i += 3) if (test(this.x[i] + b[0], this.x[i + 1] + b[1], this.x[i + 2] + b[2])) x.push(this.x[i], this.x[i + 1], this.x[i + 2]);
    this.x = Float64Array.from(x); this.v = new Float64Array(x.length); this.flow = new Float64Array(x.length); this.n = x.length / 3;
  }
  warm(joules) { this.T += joules / (this.n / this.rest * this.h ** 3 * this.density * 4181); }

  // How a point's value is shared among the 8 nearest faces of one direction.
  weights(a, px, py, pz) {
    const h = this.h, W = this.W, C = this.C, [nx, ny, nz] = this.dim; let gx = px / h - (a === 0 ? 0 : 0.5), gy = py / h - (a === 1 ? 0 : 0.5), gz = pz / h - (a === 2 ? 0 : 0.5);
    let i = Math.floor(gx), j = Math.floor(gy), k = Math.floor(gz), fx = gx - i, fy = gy - j, fz = gz - k, wx = 0, wy = 0, wz = 0; // w: the upper face is the tank's far wall
    if (i < 0) { i = 0; fx = 0; } else if (i >= nx - 1) { i = nx - 1; if (a === 0) wx = 1; else fx = 0; }
    if (j < 0) { j = 0; fy = 0; } else if (j >= ny - 1) { j = ny - 1; if (a === 1) wy = 1; else fy = 0; }
    if (k < 0) { k = 0; fz = 0; } else if (k >= nz - 1) { k = nz - 1; if (a === 2) wz = 1; else fz = 0; }
    const c = i * this.sx + j * this.sy + k, X = i < nx - 1 ? this.sx : 0, Y = j < ny - 1 ? this.sy : 0, Z = k < nz - 1 ? 1 : 0, ex = 1 - fx, ey = 1 - fy, ez = 1 - fz;
    W[0] = ex * ey * ez; W[1] = fx * ey * ez; W[2] = ex * fy * ez; W[3] = fx * fy * ez; W[4] = ex * ey * fz; W[5] = fx * ey * fz; W[6] = ex * fy * fz; W[7] = fx * fy * fz;
    C[0] = c; C[1] = c + X; C[2] = c + Y; C[3] = c + X + Y; C[4] = c + Z; C[5] = c + X + Z; C[6] = c + Y + Z; C[7] = c + X + Y + Z;
    if (wx) C[1] = C[3] = C[5] = C[7] = -1; if (wy) C[2] = C[3] = C[6] = C[7] = -1; if (wz) C[4] = C[5] = C[6] = C[7] = -1;
  }
  sample(a, arr) { let s = 0; for (let c = 0; c < 8; c++) if (this.C[c] >= 0) s += this.W[c] * arr[this.C[c]]; return s; }

  before(dt) { // the grid is coarse, so water moves about once per frame, or as often as its speed asks
    if (!(this.left > 0)) {
      let fast = 1; for (let i = 0; i < this.v.length; i++) fast = Math.max(fast, Math.abs(this.v[i])); const want = Math.min(1 / 60, 1.5 * this.h / fast);
      if (want < dt) { const n = Math.ceil(dt / want - 1e-6); for (let i = 0; i < n; i++) this.move(dt / n); this.left = 1; } // the engine's step is too long for fast water in small cells: split it
      else { this.left = Math.floor(want / dt + 1e-6); this.move(this.left * dt); }
    }
    this.left--; for (const b of this.things) if (b.inv) this.sim.push(b.m.body, b.force, b.twist); // the water's push is spread evenly until it next moves
  }
  move(dt) {
    const { x, v, n, h, N, vel, old, sum, dim, step, full, count, open, solid } = this, g = this.sim.world.gravity, G = [g.x, g.y, g.z], size = dim.map(d => d * h), eps = h * 1e-3;
    this.look(dt);
    for (let i = 0; i < n * 3; i += 3) { // 1. carry the water along
      const F = this.flow, X = x[i] + F[i] * dt / 2, Y = x[i + 1] + F[i + 1] * dt / 2, Z = x[i + 2] + F[i + 2] * dt / 2; // halfway point first, or waves slowly grow
      for (let k = 0; k < 3; k++) { this.weights(k, X, Y, Z); x[i + k] = Math.min(size[k] - eps, Math.max(eps, x[i + k] + this.sample(k, vel[k]) * dt)); }
      for (const b of this.things) this.eject(b, i);
    }
    full.fill(0); count.fill(0);
    for (let a = 0; a < 3; a++) { vel[a].fill(0); sum[a].fill(0); }
    for (let i = 0; i < n * 3; i += 3) { // 2. particles to grid
      const c = Math.min(dim[0] - 1, x[i] / h | 0) * step[0] + Math.min(dim[1] - 1, x[i + 1] / h | 0) * step[1] + Math.min(dim[2] - 1, x[i + 2] / h | 0); full[c] = 1; count[c]++;
      for (let a = 0; a < 3; a++) { this.weights(a, x[i], x[i + 1], x[i + 2]); for (let q = 0; q < 8; q++) if (this.C[q] >= 0) { vel[a][this.C[q]] += this.W[q] * v[i + a]; sum[a][this.C[q]] += this.W[q]; } }
    }
    for (let a = 0; a < 3; a++) for (let c = 0; c < N; c++) { if (sum[a][c] > 0) vel[a][c] /= sum[a][c]; old[a][c] = vel[a][c]; vel[a][c] += G[a] * dt; }
    for (let i = 0; i < dim[0]; i++) for (let j = 0; j < dim[1]; j++) for (let k = 0; k < dim[2]; k++) { const c = i * step[0] + j * step[1] + k; if (!i) { vel[0][c] = 0; } if (!j) vel[1][c] = 0; if (!k) vel[2][c] = 0; }
    if (this.walls) this.rub(dt); this.behind(); this.surface(); this.squeeze(dt); this.spread();
    for (let i = 0; i < n * 3; i += 3) for (let a = 0; a < 3; a++) { this.weights(a, x[i], x[i + 1], x[i + 2]); const now = this.sample(a, vel[a]), was = this.sample(a, old[a]); this.flow[i + a] = now; v[i + a] = this.blend * (v[i + a] + now - was) + (1 - this.blend) * now; }
  }
  // Friction with the tank's floor and walls. Water right next to a smooth wall follows the law of the wall:
  // u = (uf / K) ln(y uf / (0.11 nu)) in the turbulent part (smooth-wall form used by Nielsen, Xu, Wuthrich and
  // Zhang, J. Fluid Mech. 939, A21, 2022), and u = uf^2 y / nu in the thin viscous layer, whichever holds at
  // y uf / nu = 11. The wall pulls on the water with stress density x uf^2. On the side walls that stress acts on
  // the first cell. On the floor it acts on the whole column, from its average speed (the law averaged over the
  // depth, as in shallow-water models), so the answer does not depend on how thick the cells are.
  // It is applied implicitly, so it can stop the water but never turn it round. The lost motion warms the water.
  rub(dt) {
    const { vel, full, count, dim, step, h, nu, rest } = this, [nx, ny, nz] = dim, K = 0.41; let lost = 0;
    const fill = c => Math.min(1, count[c] / rest);
    const one = (a, c, o, y, d) => { // face c of direction a; o: the cell across that face; y: distance to the wall; d: layer depth
      const u = vel[a][c]; if (!u || !(full[c] || (o >= 0 && full[o]))) return;
      const U = Math.abs(u); let f = Math.sqrt(nu * U / y); // viscous layer
      if (y * f / nu > 11) { f = U * K / Math.log(y * f / (0.11 * nu)); for (let i = 0; i < 30; i++) { const g = U * K / Math.log(Math.max(1.0001, y * f / (0.11 * nu))); if (Math.abs(g - f) < 1e-9 * U) { f = g; break; } f = g; } }
      const n = u / (1 + dt * f * f / (U * d)); lost += 0.5 * (u * u - n * n) * d * h * h; vel[a][c] = n;
    };
    const layer = (c, o) => { const q = o >= 0 ? Math.max(fill(c), fill(o)) : fill(c); return Math.max(0.05, q) * h; };
    for (let a = 0; a < 3; a += 2) { if (a === 2 && this.flat) continue; // floor: the whole column of water slides on it
      for (let i = a === 0 ? 1 : 0; i < nx; i++) for (let k = a === 2 ? 1 : 0; k < nz; k++) { const c = i * step[0] + k, o = c - step[a];
        let D = 0, U = 0; for (let j = 0; j < ny; j++) { const e = c + j * step[1], q = Math.max(fill(e), fill(e - step[a])); if (!(full[e] || full[e - step[a]])) continue; D += q * h; U += vel[a][e] * q * h; }
        if (!(D > 0) || !U) continue; U /= D; const s = this.slip(Math.abs(U), D, dt);
        for (let j = 0; j < ny; j++) { const e = c + j * step[1]; if (!(full[e] || full[e - step[a]])) continue; const u = vel[a][e], n = u * s, q = Math.max(fill(e), fill(e - step[a])); lost += 0.5 * (u * u - n * n) * q * h * h * h; vel[a][e] = n; } } }
    for (const i of nx > 1 ? [0, nx - 1] : [0]) for (let j = 1; j < ny; j++) for (let k = 0; k < nz; k++) { const c = i * step[0] + j * step[1] + k; one(1, c, c - step[1], h / 2, h); if (k && !this.flat) one(2, c, c - 1, h / 2, h); } // left and right walls
    if (!this.flat) for (const k of nz > 1 ? [0, nz - 1] : [0]) for (let i = 0; i < nx; i++) for (let j = 1; j < ny; j++) { const c = i * step[0] + j * step[1] + k; one(1, c, c - step[1], h / 2, h); if (i) one(0, c, c - step[0], h / 2, h); } // front and back walls
    this.rubbed += lost * this.density; this.warm(lost * this.density);
  }
  // How much a column of water D deep, moving at U on average, keeps of its speed over dt. Turbulent: the
  // depth average of the same law, U = (uf / K) (ln(D uf / (0.11 nu)) - 1). Viscous: a film sliding on the
  // floor with a free top, U = uf^2 D / (3 nu).
  slip(U, D, dt) {
    const nu = this.nu, K = 0.41; let f = Math.sqrt(3 * nu * U / D);
    if (D * f / nu > 11) for (let i = 0; i < 40; i++) { const g = U * K / Math.max(0.1, Math.log(D * f / (0.11 * nu)) - 1); if (Math.abs(g - f) < 1e-9 * U) { f = g; break; } f = g; }
    return 1 / (1 + dt * f * f / (U * D));
  }
  // Which parts of each face are blocked by things, and how those things move.
  look(dt) {
    const { h, dim, step, open, solid, box } = this, g = this.sim.world.gravity; for (let a = 0; a < 3; a++) { open[a].fill(1); solid[a].fill(0); }
    this.things = [];
    for (const m of this.sim.made.values()) {
      if (m.dry) continue;
      const t = m.body.translation(), p = [t.x - box[0], t.y - box[1], t.z - box[2]], R = m.ball ? m.r : Math.hypot(m.size.x, m.size.y, m.size.z); if (p.some((u, k) => u + R < -h || u - R > dim[k] * h + h) || (m.fixed && !m.ball && R > 20 * h)) { if (this.wet.has(m.body.handle)) this.wet.delete(m.body.handle); continue; }
      const q = m.body.rotation(), v = m.body.linvel(), w = m.body.angvel(), k = m.fixed ? 0 : dt, s = 1;
      const b = { m, p, R, q: [q.x, q.y, q.z, q.w], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap(e => rotate([q.x, q.y, q.z, q.w], e)), v: [v.x + g.x * k * s, v.y + g.y * k * s, v.z + g.z * k * s], w: [w.x, w.y, w.z], faces: [], f: [0, 0, 0], t: [0, 0, 0], inv: m.fixed ? 0 : 1 / m.body.mass(), I: m.fixed ? null : m.body.effectiveWorldInvInertia().elements };
      const lo = p.map(u => Math.max(0, Math.floor((u - R) / h) - 1)), hi = p.map((u, k) => Math.min(dim[k] - 1, Math.ceil((u + R) / h) + 1));
      for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let l = lo[2]; l <= hi[2]; l++) for (let a = 0; a < 3; a++) {
        if (!(a === 0 ? i : a === 1 ? j : l)) continue; const x = (i + (a === 0 ? 0 : 0.5)) * h - p[0], y = (j + (a === 1 ? 0 : 0.5)) * h - p[1], z = this.flat ? 0 : (l + (a === 2 ? 0 : 0.5)) * h - p[2], D = this.deep(b, x, y, z); if (D > 0.87 * h) continue;
        let part = D < -0.87 * h ? 1 : 0; // how much of the cell-sized box round this face the thing fills
        if (!part) { const all = this.flat ? 16 : 64; for (let u = 0; u < all; u++) if (this.deep(b, x + ((u & 3) - 1.5) * h / 4, y + ((u >> 2 & 3) - 1.5) * h / 4, this.flat ? 0 : z + ((u >> 4) - 1.5) * h / 4) < 0) part++; part /= all; if (!part) continue; } const r = [x, y, z];
        const c = i * step[0] + j * step[1] + l; b.faces.push({ a, c, part, r }); open[a][c] = Math.max(0, open[a][c] - part);
      }
      this.things.push(b);
    }
  }
  // How far the point (x,y,z), measured from the middle of a thing, is outside it (negative: inside).
  depth(b, [x, y, z]) { return this.deep(b, x, y, z); }
  deep(b, x, y, z) {
    if (b.m.ball) return Math.sqrt(x * x + y * y + z * z) - b.m.r; const s = b.m.size, e = b.axes, X = Math.abs(e[0] * x + e[1] * y + e[2] * z) - s.x, Y = Math.abs(e[3] * x + e[4] * y + e[5] * z) - s.y, Z = this.flat ? -1e9 : Math.abs(e[6] * x + e[7] * y + e[8] * z) - s.z;
    if (X <= 0 && Y <= 0 && Z <= 0) return Math.max(X, Y, Z); const u = X > 0 ? X : 0, v = Y > 0 ? Y : 0, w = Z > 0 ? Z : 0; return Math.sqrt(u * u + v * v + w * w);
  }
  eject(b, i) { // water may not sit inside a solid thing
    const x = this.x[i] - b.p[0], y = this.x[i + 1] - b.p[1], z = this.flat ? 0 : this.x[i + 2] - b.p[2], R = b.R; if (x > R || x < -R || y > R || y < -R || z > R || z < -R) return; const D = this.deep(b, x, y, z); if (D >= 0) return;
    const e = this.h * 0.01, n = [this.deep(b, x + e, y, z) - D, this.deep(b, x, y + e, z) - D, this.deep(b, x, y, z + e) - D], l = Math.hypot(...n) || 1; for (let k = 0; k < 3; k++) this.x[i + k] = Math.min(this.dim[k] * this.h * 0.999, Math.max(this.h * 1e-3, this.x[i + k] - n[k] / l * D));
  }
  // Net flow out of each cell for given face speeds, and the answer of the things to pressure p.
  push(p, out, dt) { // out = A p : pressure changes water speeds and body speeds, which change the net flow
    const { N, step, full, FC, FD, FW, faces } = this; out.fill(0);
    for (let n = 0; n < faces; n++) { const c = FC[n], e = FD[n], f = FW[n] * (p[c] - p[e]); out[c] += f; out[e] -= f; }
    for (const b of this.things) { if (!b.inv || !b.faces.length) continue; const { f, t } = this.load(b, p), v = f.map(u => u * b.inv * dt), w = this.spin(b, t).map(u => u * dt);
      for (const { a, c, part, r } of b.faces) { const s = step[a], u = part * (v[a] + (a === 0 ? w[1] * r[2] - w[2] * r[1] : a === 1 ? w[2] * r[0] - w[0] * r[2] : w[0] * r[1] - w[1] * r[0])); out[c] -= u; out[c - s] += u; } }
    for (let c = 0; c < N; c++) if (!full[c]) out[c] = 0;
  }
  // A cell partly filled by a solid thing may hold no particle although it is under water. Without
  // this it would count as air, and the water would lose its pressure there.
  behind() {
    const { full, count, step, dim, N } = this, room = this.room ??= new Float64Array(N), add = []; room.fill(1);
    for (const b of this.things) for (const { a, c, part } of b.faces) { room[c] -= part / 6; room[c - step[a]] -= part / 6; }
    for (let c = 0; c < N; c++) { if (full[c] || room[c] > 0.8) continue; const up = c + step[1]; let yes = room[c] < 0.02;
      for (const a of [0, 2]) { const s = step[a]; for (const n of [this.inner(a, c, s, dim[a]) ? c - s : -1, c + s < N && this.inner(a, c + s, s, dim[a]) ? c + s : -1]) if (n >= 0 && full[n]) { const over = n + step[1]; if ((over < N && this.inner(1, over, step[1], dim[1]) && full[over]) || count[n] >= 0.6 * this.rest * room[n]) yes = true; } }
      if (this.inner(1, up, step[1], dim[1]) && up < N && full[up]) yes = true; if (yes) add.push(c); }
    for (const c of add) full[c] = 1;
  }
  // Where the surface is, to a fraction of a cell, from the distance to the nearest particle.
  surface() {
    const { phi, x, n, h, dim, step, full, gap } = this, R = 0.5 * h / Math.cbrt(this.rest) * 1.15, [nx, ny, nz] = dim; phi.fill(3 * h);
    for (let i = 0; i < n * 3; i += 3) { const a = Math.min(nx - 1, x[i] / h | 0), b = Math.min(ny - 1, x[i + 1] / h | 0), c = Math.min(nz - 1, x[i + 2] / h | 0), id = a * step[0] + b * step[1] + c; if (a && a < nx - 1 && b && b < ny - 1 && full[id - step[0]] && full[id + step[0]] && full[id - step[1]] && full[id + step[1]] && (nz === 1 || (c && c < nz - 1 && full[id - 1] && full[id + 1]))) continue; // deep water
      for (let u = Math.max(0, a - 1); u <= Math.min(nx - 1, a + 1); u++) for (let v = Math.max(0, b - 1); v <= Math.min(ny - 1, b + 1); v++) for (let w = Math.max(0, c - 1); w <= Math.min(nz - 1, c + 1); w++) { const X = (u + 0.5) * h - x[i], Y = (v + 0.5) * h - x[i + 1], Z = nz === 1 ? 0 : (w + 0.5) * h - x[i + 2], d = Math.sqrt(X * X + Y * Y + Z * Z) - R, q = u * step[0] + v * step[1] + w; if (d < phi[q]) phi[q] = d; }
    }
    for (let a = 0; a < 3; a++) { const s = step[a], g = gap[a]; g.fill(1); for (let c = 0; c < this.N; c++) if (this.inner(a, c, s, dim[a]) && full[c] !== full[c - s]) { const o = full[c] ? c - s : c; g[c] = 1 / Math.max(0.15, Math.min(1, 1 - Math.max(phi[o], 0) / h)); } }
  }
  inner(a, c, s, d) { return a === 0 ? c >= s : a === 1 ? c % this.sx >= s : c % d !== 0; }
  spin(b, t) { const e = b.I; return [e[0] * t[0] + e[1] * t[1] + e[2] * t[2], e[1] * t[0] + e[3] * t[1] + e[4] * t[2], e[2] * t[0] + e[4] * t[1] + e[5] * t[2]]; }
  load(b, p) { // force on a thing: the pressure difference across it, summed over the faces it blocks
    const A = this.h * this.h, f = [0, 0, 0], t = [0, 0, 0]; for (const { a, c, part, r } of b.faces) { const F = part * A * (p[c - this.step[a]] - p[c]); f[a] += F; const l = [0, 0, 0]; l[a] = F; const q = cross(r, l); t[0] += q[0]; t[1] += q[1]; t[2] += q[2]; } return { f, t };
  }
  squeeze(dt) { // 3. find the pressure (conjugate gradients)
    const { N, dim, step, open, vel, full, h, p, r, d, q, z, diag, count, phi } = this; r.fill(0); diag.fill(0); const k = dt / (this.density * h); this.faces = 0; this.FC ??= new Int32Array(3 * N); this.FD ??= new Int32Array(3 * N); this.FW ??= new Float64Array(3 * N);
    for (let a = 0; a < 3; a++) { const s = step[a]; for (let c = 0; c < N; c++) { if (!this.inner(a, c, s, dim[a])) continue; const w = open[a][c]; r[c] += w * vel[a][c]; r[c - s] -= w * vel[a][c]; if (!w || (!full[c] && !full[c - s])) continue; const f = w * k * this.gap[a][c]; diag[c] += f; diag[c - s] += f; this.FC[this.faces] = c; this.FD[this.faces] = c - s; this.FW[this.faces++] = f; } }
    for (const b of this.things) for (const { a, c, part, r: at } of b.faces) { const w = b.w, u = part * (b.v[a] + (a === 0 ? w[1] * at[2] - w[2] * at[1] : a === 1 ? w[2] * at[0] - w[0] * at[2] : w[0] * at[1] - w[1] * at[0])); r[c] += u; r[c - step[a]] -= u; }
    // Splashing slowly fluffs the water up. Measure how full the deep cells are and draw them all together, or apart, evenly.
    let deep = 0, held = 0; for (let c = 0; c < N; c++) if (full[c] && c % this.sx + 2 * step[1] < this.sx && count[c + step[1]] && count[c + 2 * step[1]] && this.room[c] > 0.05) { deep += this.room[c]; held += count[c]; } const swell = deep > 20 ? Math.max(-0.2, Math.min(0.2, held / deep / this.rest - 1)) * h * 4 : 0;
    let big = 0, rz = 0; for (let c = 0; c < N; c++) { if (!full[c]) { r[c] = 0; p[c] = 0; continue; } if (this.room[c] > 0.99) { const e = count[c] / this.rest - 1, off = e > 0.4 ? e - 0.4 : e < -0.4 && phi[c] > 2.9 * h ? e + 0.4 : 0; if (off) r[c] += Math.min(1, off) * h / dt * 0.1; } r[c] += swell * this.room[c]; } // badly crowded cells push outward and thin ones deep inside pull in, so the water keeps its volume. Correcting every small difference makes waves grow
    this.push(p, q, dt); for (let c = 0; c < N; c++) { r[c] = full[c] ? r[c] - q[c] : 0; z[c] = diag[c] ? r[c] / diag[c] : 0; d[c] = z[c]; rz += r[c] * z[c]; big = Math.max(big, Math.abs(r[c])); }
    const stop = 5e-3 * Math.max(9.81 * dt, big * 1e-3); let i = 0;
    for (; i < 200 && big > stop; i++) { this.push(d, q, dt); let dq = 0; for (let c = 0; c < N; c++) dq += d[c] * q[c]; if (!(dq > 0)) break; const al = rz / dq; let n = 0; big = 0; for (let c = 0; c < N; c++) { p[c] += al * d[c]; r[c] -= al * q[c]; z[c] = diag[c] ? r[c] / diag[c] : 0; n += r[c] * z[c]; big = Math.max(big, Math.abs(r[c])); } const be = n / rz; rz = n; for (let c = 0; c < N; c++) d[c] = z[c] + be * d[c]; }
    this.tries = i;
    for (let a = 0; a < 3; a++) { const s = step[a]; for (let c = 0; c < N; c++) if (this.inner(a, c, s, dim[a]) && (full[c] || full[c - s])) vel[a][c] -= k * this.gap[a][c] * (p[c] - p[c - s]); }
    for (const b of this.things) { const { f, t } = this.load(b, p); let under = 0, all = 0; for (const { a, c, part } of b.faces) if (a === 1) { all += part; if (full[c] || full[c - step[1]]) under += part; } this.wet.set(b.m.body.handle, all ? under / all : 0); b.force = f; b.twist = t; b.under = under * h ** 3;
      if (b.inv) { for (let a = 0; a < 3; a++) b.v[a] += f[a] * b.inv * dt; const w = this.spin(b, t); for (let a = 0; a < 3; a++) b.w[a] += w[a] * dt; }
      for (const { a, c, part, r } of b.faces) if (part > 0.5) { const w = b.w; vel[a][c] = b.v[a] + (a === 0 ? w[1] * r[2] - w[2] * r[1] : a === 1 ? w[2] * r[0] - w[0] * r[2] : w[0] * r[1] - w[1] * r[0]); } }
  }
  spread() { // give the dry cells next to the water a sensible speed, so the surface moves smoothly
    for (let a = 0; a < 3; a++) { const s = this.step[a], v = this.vel[a], known = this.k ??= new Uint8Array(this.N), next = this.k2 ??= new Uint8Array(this.N);
      for (let c = 0; c < this.N; c++) known[c] = !this.inner(a, c, s, this.dim[a]) || this.full[c] || this.full[c - s] ? 1 : 0;
      for (let pass = 0; pass < 2; pass++) { next.set(known); for (let c = 0; c < this.N; c++) { if (known[c]) continue; let m = 0, t = 0; for (let b = 0; b < 3; b++) { const e = this.step[b]; if (this.inner(b, c, e, this.dim[b]) && known[c - e]) { m++; t += v[c - e]; } const u = c + e; if (u < this.N && this.inner(b, u, e, this.dim[b]) && known[u]) { m++; t += v[u]; } } if (m) { v[c] = t / m; next[c] = 1; } } known.set(next); } }
  }
  level(x) { // height of the surface near x, from the floor of the tank
    const i = Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.box[0]) / this.h))); let m = 0; for (let c = i * this.sx; c < (i + 1) * this.sx; c++) m += this.count[c]; return m / this.rest / this.nz * this.h;
  }
}

// Удари між машинами: кожна — тверде тіло на площині з масою й моментом інерції, тож відлітає, крутиться й штовхає наступну.
// Однаково для машин у потоці й припаркованих. Колеса заблоковані: далі гальмує тертя об сніг.
import { surface, press } from './road.js';
import { clamp } from './noise.js';
import { FLEET } from './fleet.js';

const S = {};
export const massOf = (c) => FLEET[c.kind].mass ?? 1500, inertiaOf = (c) => { const F = FLEET[c.kind], m = F.mass ?? 1500, w = (F.half ?? 0.86) * 2; return m * (F.len * F.len + w * w) / 12 * 0.95; };
// Круги вздовж кузова
export function hull(c) { const F = FLEET[c.kind], e = F.len / 2 - 0.83, W = F.half ?? 0.86, n = Math.round(e / 0.75), s = Math.sin(c.yaw), k = Math.cos(c.yaw), out = []; for (let i = -n; i <= n; i += 2) { const o = i / n * e; out.push([c.p[0] + s * o, c.p[2] + k * o, W]); } return out; }
export function strike(c, jx, jz, vn, X, Z) { // імпульс у точці (X, Z)
  if (!c.free && vn < 0.35) return; // ледь торкнулися
  if (!c.free) { c.free = true; c.hard = 0; c.pass = null; c.w ??= 0; c.vx ??= 0; c.vz ??= 0; } const m = massOf(c), dvx = jx / m, dvz = jz / m, s = Math.sin(c.yaw), k = Math.cos(c.yaw);
  c.hard = Math.min(1, Math.max(c.hard, vn / 6)); c.still = 0; c.vx += dvx; c.vz += dvz; c.w += ((Z - c.p[2]) * jx - (X - c.p[0]) * jz) / inertiaOf(c);
  c.wr = clamp((c.wr ?? 0) - (dvx * k - dvz * s) * 0.32, -2, 2); c.wp = clamp((c.wp ?? 0) - (dvx * s + dvz * k) * 0.13, -1, 1); // кузов хитається на пружинах
  if (vn > 1.2 && c.snow > 0.25) c.snow = Math.max(0.2, c.snow - vn * 0.05); // сніг обсипається
}
// Опис для фізики гравця: круги з масою, швидкістю й обертанням
export const solids = (c) => hull(c).map(([x, z, r]) => [x, z, r, c.vx ?? 0, c.vz ?? 0, (jx, jz, vn, X, Z) => strike(c, jx, jz, vn, X, Z), { m: massOf(c), I: inertiaOf(c), c }]);
export function sway(c, dt) { c.wr = (c.wr ?? 0) - ((c.sr ?? 0) * 95 + (c.wr ?? 0) * 5.5) * dt; c.sr = clamp((c.sr ?? 0) + c.wr * dt, -0.14, 0.14); c.wp = (c.wp ?? 0) - ((c.sp ?? 0) * 120 + (c.wp ?? 0) * 6) * dt; c.sp = clamp((c.sp ?? 0) + c.wp * dt, -0.07, 0.07); }
// Рух тіла після удару; повертає швидкість
export function glide(c, dt) {
  surface(c.p[0], c.p[2], S); const sp = Math.hypot(c.vx, c.vz), mu = 2.6 + 9 * clamp(S.depth - 0.08, 0, 0.5), k = Math.min(1, mu * dt / (sp + 1e-4)); c.vx -= c.vx * k; c.vz -= c.vz * k; c.w -= Math.sign(c.w) * Math.min(Math.abs(c.w), mu * 0.75 * dt);
  c.p[0] += c.vx * dt; c.p[2] += c.vz * dt; c.yaw += c.w * dt; return sp;
}
export function settle(c, dt) { // поставити кузов на сніг і лишити слід
  const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), ax = FLEET[c.kind].ax ?? 1.3, k = 1 - Math.exp(-dt * 14), h = [[0.7, ax], [-0.7, ax], [0.7, -ax], [-0.7, -ax]].map(([x, z]) => { const X = c.p[0] + x * cs + z * sn, Z = c.p[2] - x * sn + z * cs; surface(X, Z, S); const y = S.h - S.depth * 0.7; if (S.depth > 0.05) press(X, Z, S.h - S.depth * 0.6, 1); return y; });
  c.p[1] += ((h[0] + h[1] + h[2] + h[3]) / 4 - c.p[1]) * k; c.pit = (c.pit ?? 0) + (Math.atan2(h[2] + h[3] - h[0] - h[1], 4 * ax) - (c.pit ?? 0)) * k; c.rol = (c.rol ?? 0) + (Math.atan2(h[0] + h[2] - h[1] - h[3], 2.8) - (c.rol ?? 0)) * k; c.trod = true;
}
// Зіткнення двох машин. b без маси (стовп, стіна) — круг [x, z, r]
export function collide(a, b) {
  const wall = Array.isArray(b), A = hull(a), B = wall ? [b] : hull(b); let best = null;
  for (const p of A) for (const q of B) { const dx = p[0] - q[0], dz = p[1] - q[1], d = Math.hypot(dx, dz), pen = p[2] + q[2] - d; if (pen > 0 && (!best || pen > best.pen)) best = { pen, nx: dx / (d || 1), nz: dz / (d || 1), X: q[0] + dx / (d || 1) * q[2], Z: q[1] + dz / (d || 1) * q[2] }; }
  if (!best) return 0; const { nx, nz, X, Z, pen } = best, vel = (c) => [(c.vx ?? 0) + (c.w ?? 0) * (Z - c.p[2]), (c.vz ?? 0) - (c.w ?? 0) * (X - c.p[0])], va = vel(a), vb = wall ? [0, 0] : vel(b), rx = va[0] - vb[0], rz = va[1] - vb[1], vn = rx * nx + rz * nz;
  const push = wall ? pen : pen * 0.5; a.p[0] += nx * push; a.p[2] += nz * push; if (!wall && b.free) { b.p[0] -= nx * push; b.p[2] -= nz * push; } if (vn >= 0) return 0;
  const inv = (c) => { const q = (Z - c.p[2]) * nx - (X - c.p[0]) * nz; return 1 / massOf(c) + q * q / inertiaOf(c); }, j = -vn * (1 + bounce(-vn)) / (inv(a) + (wall ? 0 : inv(b))), vt = rz * nx - rx * nz, jt = clamp(-vt * massOf(a) * 0.3, -0.35 * j, 0.35 * j), jx = nx * j - nz * jt, jz = nz * j + nx * jt;
  strike(a, jx, jz, -vn, X, Z); if (!wall) strike(b, -jx, -jz, -vn, X, Z); return -vn;
}
export const bounce = (v) => clamp(0.32 - 0.025 * v, 0.06, 0.3); // що сильніший удар, то більше гасить зім'ятий метал

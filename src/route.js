// План шляху: точки через 3 м наперед по будь-якій дорозі, з поворотами на перехрестях і вибором виїзду на кільці.
// Ним їдуть і машини в потоці, і твоя, коли їде сама. s — уздовж дороги, dir — в який бік, смуга рахується від осі праворуч.
import { Z0, Z1, RING_Z, CUT, CITY_Z, roadX, roadDX, roadY, roadU, widen, curvature, city, clean, deep, village, stopLines, ROAD_HALF } from './base.js';
import { paths, byName, ARMS, TJ, RALLY, at, gather } from './net.js';
import { clamp, lerp } from './noise.js';

const ST = 3, RING = byName['Кільце'], HW = byName['Траса'], Q = {};
export const mod = (a, n) => ((a % n) + n) % n;
// Звична швидкість потоку на головній
export function cruise(z) { let v = lerp(16 + 3 * clean(z) - 4 * deep(z), 21, clamp(widen(z) / 3, 0, 1)); v = lerp(v, 13, village(z)); v = lerp(v, 12.5, city(z)); return Math.min(v, Math.sqrt(2.1 / (Math.abs(curvature(z)) + 1e-4))); }
// Точка на осі дороги: x, z, y, l — одиничний вектор ліворуч за рухом, w — на скільки ширша половина, b — зсув внутрішньої смуги, v — швидкість
function axis(road, s, dir) {
  if (!road) { const d = roadDX(s), k = 1 / Math.hypot(1, d); return { x: roadX(s), z: s, y: roadY(s), lx: k * dir, lz: -d * k * dir, w: widen(s), b: 1.68, v: cruise(s), road, s, dir }; }
  at(road, s, 0, Q); const i = Q.i, hw = road.hw[i], solo = road.one || road.closed; return { x: Q.x, z: Q.z, y: Q.y, lx: Q.nx * dir, lz: Q.nz * dir, w: solo || road.mud[i] > 0.3 ? 0 : Math.max(0, hw - ROAD_HALF), b: solo ? 0 : hw < 3 ? 1.1 : 1.68, v: (dir > 0 ? road.vf : road.vb)[i], road, s, dir };
}
const bend = (P, a, b, v, tag) => { // плавна дуга від точки a до b (обидві вже в смузі)
  const h = (p) => [-p.lz, p.lx], A = lanePt(a), B = lanePt(b), ha = h(a), hb = h(b), D = Math.hypot(B[0] - A[0], B[1] - A[1]), L = D * 0.4, n = Math.max(3, Math.round(D * 1.12 / 2)); for (let i = 1; i < n; i++) { const t = i / n, q = 1 - t, c = [0, 1].map((k) => q * q * q * A[k] + 3 * q * q * t * (A[k] + ha[k] * L) + 3 * q * t * t * (B[k] - hb[k] * L) + t * t * t * B[k]), g = [0, 1].map((k) => 3 * q * q * ha[k] * L + 6 * q * t * (B[k] - hb[k] * L - A[k] - ha[k] * L) + 3 * t * t * hb[k] * L), l = Math.hypot(...g) || 1; P.push({ x: c[0], z: c[1], y: lerp(a.y, b.y, t), lx: g[1] / l, lz: -g[0] / l, w: 0, b: 0, v, road: t < 0.5 ? a.road : b.road, s: t < 0.5 ? a.s : b.s, dir: t < 0.5 ? a.dir : b.dir, turn: true, tag }); }
};
export const lanePt = (p, lane = 1, off = 0) => { const o = off - p.b - lane * p.w; return [p.x + p.lx * o, p.z + p.lz * o]; };
export class Route {
  // turnP — як охоче звертати на перехрестях; pick(список) — свій вибір
  constructor(road, s, dir, o = {}) { this.road = road; this.s = s; this.dir = dir; this.turnP = o.turnP ?? 0.25; this.P = [axis(road, s, dir)]; this.d = 0; this.grow(); }
  get head() { return this.P[0]; }
  grow(n = 46) { let k = 0; while (this.P.length < n && k++ < 90) this.step(); }
  step() {
    const P = this.P, last = P.at(-1); let { road, dir } = this, s = this.s + dir * ST;
    if (road?.closed && road !== RING) { this.s = mod(s, road.len); P.push(axis(road, this.s, dir)); return; }
    if (road === RING) return this.round(this.s + ST, this.pick());
    if (road?.slip) { const a = ARMS.find((q) => q.in === road || q.out === road); if (s > road.len - 1) return road === a.in ? this.round(a.si, this.pick(a.q)) : this.hop(a.road, a.s, a.dir); this.s = s; P.push(axis(road, s, 1)); return; }
    if (!road) { // головна: кільце, кінці, з'їзд на об'їзну
      if (Math.abs(s - RING_Z) < CUT) return this.ring(dir > 0 ? 0 : 2); // на місці кільця головної немає: сюди лише по колу, навіть якщо шлях починається рівно на його межі
      if (dir > 0 && s > Z1) return this.hop(byName['Північна'], 0, 1); if (dir < 0 && s < Z0) return this.hop(HW, HW.len, -1);
      const t = TJ[1]; if (this.turn(t, s)) return; this.s = s; const p = axis(null, s, dir); for (const l of stopLines()) { const q = l - 4 * dir; if ((s - q) * dir >= 0 && (s - ST * dir - q) * dir < 0) p.light = true; } P.push(p); return;
    }
    if (road === HW || road.name === 'Обʼїзна') { if (dir < 0 && s < 0) return this.ring(road === HW ? 3 : 1); }
    if (road === HW && dir > 0 && s > HW.len) return this.hop(null, Z0, 1);
    if (road.name === 'Північна' && dir < 0 && s < 0) return this.hop(null, Z1, -1);
    for (const t of TJ) { if (t.on === road && this.turn(t, s)) return; if (t.road === road && dir > 0 && s > road.len - 13) { const e = this.right === undefined ? Math.random() < 0.5 : this.right; const d = e ? 1 : -1, to = axis(t.on, t.s + d * 14, d); last.stop = [t.on ? at(t.on, t.s, 0).x : roadX(t.s), t.on ? at(t.on, t.s, 0).z : t.s]; to.w = Math.max(to.w, 0); bend(P, last, to, 4.4); this.road = t.on; this.s = t.s + d * 14; this.dir = d; P.push(axis(t.on, this.s, d)); return; } }
    if (s < 0 || s > road.len) { this.dir = -dir; this.s = clamp(s, 0, road.len); return; }
    this.s = s; P.push(axis(road, s, dir));
  }
  turn(t, s) { // повернути з головної на бічну
    const { dir } = this, a = t.s - 14 * dir; if (this.road !== t.on || (s - a) * dir < 0 || (s - ST * dir - a) * dir >= 0 || Math.random() > this.turnP) return false;
    const last = this.P.at(-1), to = axis(t.road, t.road.len - 13, -1); last.give = true; bend(this.P, last, to, 4.4); this.road = t.road; this.s = t.road.len - 13; this.dir = -1; this.P.push(to); return true;
  }
  hop(road, s, dir) { this.road = road; this.s = s; this.dir = dir; this.P.push(axis(road, s, dir)); }
  ring(q) { // в'їзд q: з'їзд, дуга кільцем, виїзд. Туди, звідки приїхав, майже ніхто не вертає. На стиках точки не ближче за метр: крок назад збивав би водія з кола
    const A = ARMS[q], P = this.P; for (let s = ST; s < A.in.len - 1; s += ST) { const p = axis(A.in, s, 1); if (s > A.in.len - 12 && s <= A.in.len - 12 + ST) p.yield = q; P.push(p); } this.round(A.si, this.pick(q));
  }
  pick(q) { const W = [[0, 0.25, 0.5, 0.25], [0.35, 0, 0.35, 0.3], [0.5, 0.2, 0, 0.3], [0.25, 0.2, 0.55, 0]][q ?? 1]; let e = 0, r = Math.random(); for (; e < 3; e++) if ((r -= W[e]) <= 0 && e !== q) break; if (e === q) e = (q + 2) % 4; return this.exit?.(q) ?? e; }
  round(s0, e) { // колом від місця s0 до виїзду e
    const B = ARMS[e], P = this.P, n = mod(B.so - s0, RING.len); for (let s = 0; s < n - 1; s += ST) { const p = axis(RING, mod(s0 + s, RING.len), 1); p.out = B.so; P.push(p); }
    for (let s = 0; s < B.out.len - 1; s += ST) P.push(axis(B.out, s, 1)); this.road = B.road; this.s = B.s; this.dir = B.dir; P.push(axis(B.road, B.s, B.dir));
  }
  // Просунутися: лишити позаду точки, які вже проїхали. Повертає частку між P[0] і P[1]
  advance(x, z) { const P = this.P; let n = 0; for (;;) { const a = P[0], b = P[1], ex = b.x - a.x, ez = b.z - a.z, t = ex * a.lz - ez * a.lx > -1e-3 ? 1 : ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez + 1e-6); if (t < 1 || n++ > 8) { this.f = clamp(t, 0, 1); break; } P.shift(); if (P.length < 34) this.grow(); } if (P.length < 40) this.grow(); return this.f; }
  // Точка за d метрів попереду в смузі
  ahead(d, lane, off = 0) { const P = this.P; let l = -this.f * Math.hypot(P[1].x - P[0].x, P[1].z - P[0].z), a = lanePt(P[0], lane, off); for (let i = 1; i < P.length; i++) { const b = lanePt(P[i], lane, off), q = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l + q >= d) { const t = (d - l) / q; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; } l += q; a = b; } return a; }
  // Найбільша швидкість зараз, щоб устигнути пригальмувати перед усім, що попереду
  limit(tempo = 1, dec = 1.7, far = 30) { const P = this.P; let v = 99, d = 0; for (let i = 0; i < Math.min(far, P.length); i++) { if (i) d += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z); const q = P[i].v * (P[i].turn ? 1 : tempo); v = Math.min(v, Math.sqrt(q * q + 2 * dec * Math.max(0, d - 2))); } return v; }
}
// Яка дорога під цією точкою і в який бік нею їхати, дивлячись уздовж yaw. all — разом із дворами й ґрунтівками
export function locate(x, z, yaw, all = false) {
  const N = gather(x, z); let b = null; for (let k = 0; k < N.n; k++) { const c = N.c[k]; if (c.over > 0 || (c.p && !all && !(c.p.long || c.p.one || c.p === RALLY.p)) || (c.p && !c.p.closed && !all && (c.s < 1 || c.s > c.p.len - 1))) continue; if (!b || c.e < b.e) b = { road: c.p, s: c.s, e: c.e, u: c.u }; }
  if (!b) return null; const a = axis(b.road, b.s, 1), f = Math.sin(yaw) * -a.lz + Math.cos(yaw) * a.lx; b.dir = b.road?.one || b.road?.closed ? 1 : f >= 0 ? 1 : -1; b.face = f * b.dir; return b;
}
// Найближча до точки дорога у всьому світі, коли поруч нічого немає
export function nearestRoad(x, z) { let b = { road: null, s: clamp(z, Z0 + 10, Z1 - 10) }, d = Math.abs(roadU(x, b.s)) + Math.abs(b.s - z); for (const p of paths) if (p.long || p === RALLY.p) for (let i = 0; i < p.n; i += 4) { const q = Math.hypot(p.X[i] - x, p.Z[i] - z); if (q < d) { d = q; b = { road: p, s: i * p.ds }; } } return b; }
export function pose(road, s, dir, lane = 1) { const a = axis(road, s, dir), [x, z] = lanePt(a, lane); return { x, z, yaw: Math.atan2(-a.lz, a.lx), y: a.y }; }
void CITY_Z;

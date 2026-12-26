// Мережа доріг, що відходять від головної: траса з тунелем, перевал із серпантином, об'їзна, північна дорога, ралійне коло,
// велике кільце та двори. Кожна — ламана через 2 м із висотою, шириною й покриттям. Кінці завжди лежать на іншій дорозі, тож тупиків немає.
// road.js питає gather(x, z): які дороги поруч; world2.js малює їх стрічками, traffic.js ними їздить.
import { Z0, Z1, RING_Z, RING_R, RING_HALF, CUT, CITY_Z, WILD_Z, roadX, roadDX, roadY, roadU, toWorldX, sideX, widen, curvature, ROAD_HALF, START_Z } from './base.js';
import { smooth, clamp, lerp, noise1 } from './noise.js';

export const DS = 2, REACH = 46;
// Вигляд дороги: hw — половина проїзної частини, bare — чистий асфальт, dry — сухий, mud — грязюка, bank — вал снігу, ice, drift,
// ext — наскільки широко насипано світ обабіч, v — звична швидкість потоку, yard — двір (без лісу й стовпів)
const KIND = {
  asphalt: { hw: 3.35, bare: 0.85, dry: 0, mud: 0, bank: 1, ice: 0.15, drift: 0.1, ext: 46, v: 20 },
  highway: { hw: 6.72, bare: 1, dry: 1, mud: 0, bank: 0.7, ice: 0, drift: 0, ext: 46, v: 31, light: 1, two: true },
  snowy: { hw: 3.35, bare: 0.2, dry: 0, mud: 0, bank: 1, ice: 0.7, drift: 0.7, ext: 46, v: 17 },
  pass: { hw: 3.9, bare: 0.45, dry: 0, mud: 0, bank: 1.1, ice: 0.35, drift: 0.15, ext: 46, v: 16 },
  mud: { hw: 4.6, bare: 0, dry: 0, mud: 1, bank: 0.55, ice: 0, drift: 0, ext: 46, v: 18 },
  link: { hw: 2.7, bare: 0, dry: 0, mud: 0.8, bank: 0.5, ice: 0, drift: 0, ext: 30, v: 9 },
  ring: { hw: RING_HALF, bare: 0.95, dry: 0.2, mud: 0, bank: 0.7, ice: 0, drift: 0, ext: 46, v: 9.5, one: true, light: 0.8 },
  slip: { hw: 2.5, bare: 0.95, dry: 0.2, mud: 0, bank: 0.7, ice: 0, drift: 0, ext: 12, v: 10, one: true, light: 0.8 },
  yard: { hw: 2.5, bare: 0.15, dry: 0, mud: 0, bank: 0.45, ice: 0.35, drift: 0, ext: 10, v: 5, yard: true },
  pad: { hw: 2.5, bare: 0.5, dry: 0, mud: 0, bank: 0.35, ice: 0, drift: 0, ext: 9, v: 4, yard: true },
  shed: { hw: 3.3, bare: 0.7, dry: 0, mud: 0, bank: 0.05, ice: 0, drift: 0, ext: 9, v: 3, yard: true },
};
const TUN = [], net = { paths: [], by: {} };
export const ringC = () => net.C;

function dense(P, closed) { // Кетмулл — Ром через контрольні точки, далі рівний крок
  const n = P.length, at = (i) => (closed ? P[(i % n + n) % n] : P[clamp(i, 0, n - 1)]), out = [];
  const segs = closed ? n : n - 1; for (let i = 0; i < segs; i++) { let p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2); if (!closed && i === 0) p0 = P.t0 ? [p1[0] * 2 - p2[0] * 0 - p1[0] - P.t0[0], p1[1] - P.t0[1]] : [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]]; if (!closed && i === segs - 1) p3 = P.t1 ? [p2[0] + P.t1[0], p2[1] + P.t1[1]] : [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
    const d = (a, b) => Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1])) + 1e-6, t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3), N = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.5);
    for (let k = 0; k < N; k++) { const t = t1 + (t2 - t1) * k / N, q = [0, 1].map((c) => { const a1 = p0[c] + (p1[c] - p0[c]) * t / t1, a2 = p1[c] + (p2[c] - p1[c]) * (t - t1) / (t2 - t1), a3 = p2[c] + (p3[c] - p2[c]) * (t - t2) / (t3 - t2), b1 = a1 + (a2 - a1) * t / t2, b2 = a2 + (a3 - a2) * (t - t1) / (t3 - t1); return b1 + (b2 - b1) * (t - t1) / (t2 - t1); }); q.push(i + k / N); out.push(q); } }
  if (!closed) out.push([...P[n - 1].slice(0, 2), n - 1]); return out;
}
const bezier = (a, ha, b, hb, k = 0.42) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) * k, p1 = [a[0] + ha[0] * L, a[1] + ha[1] * L], p2 = [b[0] - hb[0] * L, b[1] - hb[1] * L], out = []; for (let i = 0; i <= 60; i++) { const t = i / 60, s = 1 - t; out.push([0, 1].map((c) => s * s * s * a[c] + 3 * s * s * t * p1[c] + 3 * s * t * t * p2[c] + t * t * t * b[c])); } return out; };

// line: густа ламана [x, z, номер контрольної точки]; o: { kind | kinds: [[від точки, вид]], ys: висоти в точках, grade }
function add(name, line, o = {}) {
  let L = 0; const S = [0]; for (let i = 1; i < line.length; i++) S.push(L += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const n = Math.max(2, Math.round(L / DS)) + 1, ds = L / (n - 1), F = () => new Float32Array(n), p = { id: net.paths.length, name, n, ds, len: L, closed: !!o.closed, loop: o.closed, X: F(), Z: F(), Y: F(), NX: F(), NZ: F(), K: F(), knot: F(), hw: F(), bare: F(), dry: F(), mud: F(), bank: F(), ice: F(), drift: F(), ext: F(), v: F(), light: F(), tun: new Uint8Array(n), wall: F(), two: new Uint8Array(n), kind: [], ...o.tag };
  let j = 0; for (let i = 0; i < n; i++) { const s = i * ds; while (j < S.length - 2 && S[j + 1] < s) j++; const f = clamp((s - S[j]) / (S[j + 1] - S[j] || 1), 0, 1), a = line[j], b = line[j + 1]; p.X[i] = a[0] + (b[0] - a[0]) * f; p.Z[i] = a[1] + (b[1] - a[1]) * f; p.knot[i] = a[2] === undefined ? s / L : a[2] + ((b[2] < a[2] ? a[2] : b[2]) - a[2]) * f; }
  const w = (i) => (p.closed ? (i + n - 1) % (n - 1) : clamp(i, 0, n - 1));
  for (let i = 0; i < n; i++) { const a = w(i - 1), b = w(i + 1), dx = p.X[b] - p.X[a], dz = p.Z[b] - p.Z[a], l = Math.hypot(dx, dz) || 1; p.NX[i] = dz / l; p.NZ[i] = -dx / l; } // N дивиться ліворуч за рухом: u > 0 ліворуч, як і на головній
  for (let i = 0; i < n; i++) { const a = w(i - 2), b = w(i + 2), c = p.NX[a] * p.NZ[b] - p.NZ[a] * p.NX[b]; p.K[i] = -Math.asin(clamp(c, -1, 1)) / (4 * ds); } // + ліворуч
  const kinds = o.kinds ?? [[0, o.kind]], blend = 12; for (let i = 0; i < n; i++) { let k = kinds[0][1]; for (const [q, kk] of kinds) if (p.knot[i] >= q) k = kk; p.kind.push(k); }
  for (const key of ['hw', 'bare', 'dry', 'mud', 'bank', 'ice', 'drift', 'ext', 'v', 'light']) { const raw = p.kind.map((k) => KIND[k][key] ?? 0); if (kinds.length === 1) p[key].set(raw); else for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let q = -blend; q <= blend; q++) { const m = clamp(i + q, 0, n - 1); s += raw[m]; c++; } p[key][i] = s / c; } }
  p.kind.forEach((k, i) => { p.two[i] = KIND[k].two ? 1 : 0; }); p.one = !!KIND[p.kind[0]].one; p.yard = !!KIND[p.kind[0]].yard;
  // Висота: плавно між точками, потім згладжування
  if (o.ys) { const y = o.ys, m = y.length, sk = new Array(m).fill(0); for (let i = 0; i < n; i++) { const q = Math.round(p.knot[i]); if (Math.abs(p.knot[i] - q) < Math.abs(p.knot[Math.round(sk[q] / ds)] - q) || !i) sk[q] = i * ds; } sk[0] = 0; if (!p.closed) sk[m - 1] = L; if (p.closed) { sk.push(L); y.push(y[0]); }
    for (let i = 0; i < n; i++) { const s = i * ds; let k = 0; while (k < sk.length - 2 && sk[k + 1] < s) k++; p.Y[i] = lerp(y[k], y[k + 1], clamp((s - sk[k]) / (sk[k + 1] - sk[k] || 1), 0, 1)); }
    const R = Math.round((o.soft ?? 60) / ds); for (let q = 0; q < 2; q++) { const src = Float32Array.from(p.Y), C = [0]; const g = (i) => (p.closed ? src[w(i)] : i < 0 ? 2 * src[0] - src[Math.min(n - 1, -i)] : i >= n ? 2 * src[n - 1] - src[Math.max(0, 2 * (n - 1) - i)] : src[i]); for (let i = -R; i < n + R; i++) C.push(C.at(-1) + g(i)); for (let i = 0; i < n; i++) p.Y[i] = (C[i + 2 * R + 1] - C[i]) / (2 * R + 1); }
  }
  if (o.bump) for (let i = 0; i < n; i++) p.Y[i] += o.bump(i * ds, L, p, i);
  p.nc = Math.max(1, Math.round(L / 40)); p.cl = L / p.nc; // шматки для world.js
  net.paths.push(p); net.by[name] = p; return p;
}
// Місце на дорозі: s — метри від початку, u — ліворуч
export function at(p, s, u = 0, o = {}) { if (p.closed) s = ((s % p.len) + p.len) % p.len; const f = clamp(s / p.ds, 0, p.n - 1.0001), i = f | 0, t = f - i, X = p.X, Z = p.Z; let nx = p.NX[i] + (p.NX[i + 1] - p.NX[i]) * t, nz = p.NZ[i] + (p.NZ[i + 1] - p.NZ[i]) * t; const l = 1 / Math.hypot(nx, nz); nx *= l; nz *= l; o.x = X[i] + (X[i + 1] - X[i]) * t + nx * u; o.z = Z[i] + (Z[i + 1] - Z[i]) * t + nz * u; o.y = p.Y[i] + (p.Y[i + 1] - p.Y[i]) * t; o.nx = nx; o.nz = nz; o.yaw = Math.atan2(-nz, nx); o.i = i; o.t = t; return o; }
export const val = (p, key, s) => { const f = clamp(s / p.ds, 0, p.n - 1.0001), i = f | 0; return p[key][i] + (p[key][i + 1] - p[key][i]) * (f - i); };

// --- сітка пошуку: у клітинці лежать відрізки доріг, які можуть бути ближче за REACH
const CS = 32, GX = -1500, GZ = -4800, GW = 170, GH = 330; const cells = new Array(GW * GH);
function index(p) {
  const PIECE = 24; for (let a = 0; a < p.n - 1; a += PIECE) { const b = Math.min(p.n - 1, a + PIECE); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = a; i <= b; i++) { x0 = Math.min(x0, p.X[i]); x1 = Math.max(x1, p.X[i]); z0 = Math.min(z0, p.Z[i]); z1 = Math.max(z1, p.Z[i]); }
    for (let cz = Math.floor((z0 - REACH - GZ) / CS); cz <= Math.floor((z1 + REACH - GZ) / CS); cz++) for (let cx = Math.floor((x0 - REACH - GX) / CS); cx <= Math.floor((x1 + REACH - GX) / CS); cx++) { if (cx < 0 || cz < 0 || cx >= GW || cz >= GH) continue; const mx = GX + (cx + 0.5) * CS, mz = GZ + (cz + 0.5) * CS; let ok = false; for (let i = a; i <= b && !ok; i += 2) ok = Math.hypot(p.X[i] - mx, p.Z[i] - mz) < REACH + CS * 0.72 + 4; if (ok) (cells[cz * GW + cx] ??= []).push([p, a, b]); } }
}
const pool = Array.from({ length: 12 }, () => ({ p: null, s: 0, i: 0, t: 0, u: 0, d: 0, e: 0, y: 0 })); export const near = { n: 0, c: pool };
// Найближчі дороги до точки. c[0] — господар (та, чий край найближче). p === null означає головну. e — відстань до краю проїзної частини
export function gather(x, z, main = true) {
  let n = 0; const C = pool;
  if (main && z > Z0 - REACH && z < Z1 + REACH) { const u = roadU(x, z), a = Math.abs(u); if (a < 150) { let over = Math.max(Z0 - z, z - Z1, 0); if (Math.abs(z - RING_Z) < CUT) over = Math.max(over, CUT - Math.abs(z - RING_Z)); const c = C[n++]; c.p = null; c.s = z; c.u = u; c.d = over > 0 ? Math.hypot(a, over * 1.02) : a; c.e = c.d - ROAD_HALF - widen(z); c.y = roadY(z); c.over = over; } }
  const cx = Math.floor((x - GX) / CS), cz = Math.floor((z - GZ) / CS), L = cx < 0 || cz < 0 || cx >= GW || cz >= GH ? null : cells[cz * GW + cx];
  if (L) for (let q = 0; q < L.length && n < 12; q++) {
    const [p, a, b] = L[q], X = p.X, Z = p.Z; let bi = a, bd = 1e12; for (let i = a; ; i += 4) { if (i > b) i = b; const dx = X[i] - x, dz = Z[i] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = i; } if (i === b) break; }
    if (bd > (REACH + 9) * (REACH + 9)) continue; for (let i = Math.max(a, bi - 3), e = Math.min(b, bi + 3); i <= e; i++) { const dx = X[i] - x, dz = Z[i] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = i; } }
    // проєкція на сусідній відрізок
    let i = bi, t = 0; const pr = (j) => { const ex = X[j + 1] - X[j], ez = Z[j + 1] - Z[j]; return ((x - X[j]) * ex + (z - Z[j]) * ez) / (ex * ex + ez * ez); };
    if (bi < p.n - 1) t = pr(bi); if ((t <= 0 || bi === p.n - 1) && bi > 0) { const k = pr(bi - 1); if (k < 1 || bi === p.n - 1) { i = bi - 1; t = Math.min(k, 1); } else t = 0; } t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = X[i] + (X[i + 1] - X[i]) * t, pz = Z[i] + (Z[i + 1] - Z[i]) * t, nx = p.NX[i] + (p.NX[i + 1] - p.NX[i]) * t, nz = p.NZ[i] + (p.NZ[i + 1] - p.NZ[i]) * t, d = Math.hypot(x - px, z - pz); if (d > REACH) continue; const s = (i + t) * p.ds, side = (x - px) * nx + (z - pz) * nz;
    let dup = false; for (let k = 0; k < n; k++) { const c = C[k]; if (c.p === p) { let g = Math.abs(c.s - s); if (p.closed) g = Math.min(g, p.len - g); if (g < 50) { dup = true; if (d < c.d) { c.s = s; c.i = i; c.t = t; c.d = d; c.u = side < 0 ? -d : d; c.e = d - (p.hw[i] + (p.hw[i + 1] - p.hw[i]) * t); c.y = p.Y[i] + (p.Y[i + 1] - p.Y[i]) * t; } break; } } } if (dup) continue;
    const c = C[n++]; c.p = p; c.s = s; c.i = i; c.t = t; c.d = d; c.u = side < 0 ? -d : d; c.e = d - (p.hw[i] + (p.hw[i + 1] - p.hw[i]) * t); c.y = p.Y[i] + (p.Y[i + 1] - p.Y[i]) * t; c.over = 0;
  }
  for (let k = 1; k < n; k++) if (C[k].e < C[0].e) { const c = C[0]; C[0] = C[k]; C[k] = c; } near.n = n; return near;
}
// Чи є в цьому місці ще якась дорога, крім головної
export function lone(x, z) { const cx = Math.floor((x - GX) / CS), cz = Math.floor((z - GZ) / CS); return cx < 0 || cz < 0 || cx >= GW || cz >= GH || !cells[cz * GW + cx]; }
// Відстань до краю найближчої дороги, крім own (null — головна)
export function gapTo(x, z, own) { const N = gather(x, z); let m = 99; for (let k = 0; k < N.n; k++) if (N.c[k].p !== own) m = Math.min(m, N.c[k].e); return m; }

// --- земля між дорогами: гармонічне поле, натягнуте на висоти доріг, плюс кілька вершин
const FS = 40, FW = 136, FH = 264, FLD = new Float32Array(FW * FH), PEAKS = [];
function relax() {
  const fix = new Uint8Array(FW * FH), sum = new Float64Array(FW * FH), cnt = new Uint16Array(FW * FH), put = (x, z, y, r = 0) => { const a = Math.round((x - GX) / FS), b = Math.round((z - GZ) / FS), k = Math.ceil(r / FS); for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) { const c = a + i, d = b + j; if (c < 0 || d < 0 || c >= FW || d >= FH || Math.hypot(i, j) * FS > r + 1) continue; const q = d * FW + c; sum[q] += y; cnt[q]++; fix[q] = 1; } };
  for (let z = Z0 - 40; z <= Z1 + 40; z += 20) for (let u = -(Math.abs(z - WILD_Z) < 360 ? 160 : 40); u <= 161; u += 40) { if (u > 40 && Math.abs(z - WILD_Z) >= 360) break; put(toWorldX(u, z), z, roadY(z)); }
  for (const p of net.paths) for (let i = 0; i < p.n; i += 4) if (!p.tun[i]) put(p.X[i], p.Z[i], p.Y[i]);
  for (const [x, z, y, r] of PEAKS) { const a = Math.round((x - GX) / FS), b = Math.round((z - GZ) / FS), k = Math.ceil(r / FS); for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) { const q = (b + j) * FW + a + i; if (Math.hypot(i, j) * FS <= r && !cnt[q]) { sum[q] = y - Math.hypot(i, j) * 4; cnt[q] = 1; fix[q] = 1; } } }
  let mean = 0, m = 0; for (let q = 0; q < sum.length; q++) if (cnt[q]) { FLD[q] = sum[q] / cnt[q]; mean += FLD[q]; m++; } mean /= m;
  // грубо → дрібно: спершу кожна 8-ма клітинка, далі уточнюємо
  for (let q = 0; q < sum.length; q++) if (!fix[q]) FLD[q] = mean * 0.3;
  for (let it = 0; it < 420; it++) { const w = it < 380 ? 1.9 : 1.2; for (let c = 0; c < 2; c++) for (let j = 0; j < FH; j++) for (let i = (j + c) & 1; i < FW; i += 2) { const q = j * FW + i; if (fix[q]) continue; const l = FLD[i ? q - 1 : q + 1], r = FLD[i < FW - 1 ? q + 1 : q - 1], u = FLD[j ? q - FW : q + FW], d = FLD[j < FH - 1 ? q + FW : q - FW]; FLD[q] += ((l + r + u + d) / 4 - FLD[q]) * w; } }
}
export function field(x, z) { // квадратичний B-сплайн: без зламів на межах клітинок
  const a = clamp((x - GX) / FS, 1, FW - 2), b = clamp((z - GZ) / FS, 1, FH - 2), i = Math.round(a), j = Math.round(b), u = a - i, v = b - j, wx0 = 0.5 * (0.5 - u) * (0.5 - u), wx2 = 0.5 * (0.5 + u) * (0.5 + u), wx1 = 1 - wx0 - wx2, wz0 = 0.5 * (0.5 - v) * (0.5 - v), wz2 = 0.5 * (0.5 + v) * (0.5 + v), wz1 = 1 - wz0 - wz2, q = j * FW + i, F = FLD;
  return wz0 * (wx0 * F[q - FW - 1] + wx1 * F[q - FW] + wx2 * F[q - FW + 1]) + wz1 * (wx0 * F[q - 1] + wx1 * F[q] + wx2 * F[q + 1]) + wz2 * (wx0 * F[q + FW - 1] + wx1 * F[q + FW] + wx2 * F[q + FW + 1]);
}
export const fieldGrid = { x: GX, z: GZ, s: FS, w: FW, h: FH, f: FLD };

// ---------------------------------------------------------------- карта
export const GARAGES = [], RALLY = {}, ARMS = [], TJ = [], places = {};
function build() {
  const main = (z, u = 0) => [toWorldX(u, z), z], hdg = (z, d = 1) => { const k = Math.hypot(1, roadDX(z)); return [roadDX(z) / k * d, d / k]; }, C = net.C = main(RING_Z), K = hdg(RING_Z), Lx = [K[1], -K[0]]; // Lx — ліворуч від головної
  const yC = roadY(RING_Z), arm = (d, r) => [C[0] + d[0] * r, C[1] + d[1] * r];
  // Траса: ліворуч від кільця на схід, велика дуга на південь крізь тунель, підйом на перевал і серпантин униз до Мостів
  const E = arm(Lx, CUT), xs = roadX(Z0), H = [[...E, yC], [C[0] + 260, 865, 0], [600, 800, 2], [1000, 730, 4], [1700, 640, 8], [2350, 330, 12], [2820, -260, 18], [3060, -1000, 26], [3000, -1750, 34], [2960, -2150, 38], [2900, -3080, 46], [2560, -3650, 54], [1950, -3990, 66], [1330, -4020, 84], [960, -4120, 104], [560, -4330, 134], [200, -4380, 162], [-110, -4170, 188], [-120, -3830, 212], [40, -3560, 228]];
  // серпантин: коліна через кожні ~92 м углиб і ±190 м убік
  let y = 228, z = -3400; const legs = 8, W = 185; for (let k = 0; k < legs; k++) { const s = k % 2 ? 1 : -1, x = 60; H.push([x - s * -W * 0.62, z - 8, y - 5], [x + s * W, z + 6, y - 14], [x + s * (W + 24), z + 38, y - 17.5], [x + s * W, z + 70, y - 21]); z += 92; y -= 27.5; }
  H.push([60 + 40, z + 10, y - 6], [-120, z + 150, y - 17], [-60, z + 420, 2.5 + (y - 22) * 0.62], [130, z + 700, (y - 22) * 0.36 + 2], [70, z + 1050, 9], [-90, z + 1400, 5], [-30, z + 1720, 3], [xs - roadDX(Z0) * 130, Z0 - 130, roadY(Z0) + 0.5], [...main(Z0), roadY(Z0)]);
  const P = H.map((h) => [h[0], h[1]]); P.t0 = [Lx[0] * 60, Lx[1] * 60]; P.t1 = [hdg(Z0)[0] * 40, hdg(Z0)[1] * 40];
  const hw = add('Траса', dense(P), { kinds: [[0, 'asphalt'], [2.2, 'highway'], [13.4, 'asphalt'], [16, 'pass'], [20 + legs * 4 + 0.5, 'snowy']], ys: H.map((h) => h[2]), soft: 46, tag: { long: true } });
  // Тунелі: великий, майже кілометр, під Кременецьким хребтом і короткий перед перевалом
  const knotS = (p, k) => { for (let i = 0; i < p.n; i++) if (p.knot[i] >= k) return i * p.ds; return p.len; };
  for (const [a, b] of [[knotS(hw, 9) - 60, knotS(hw, 10) - 20], [knotS(hw, 16) - 150, knotS(hw, 16) + 70]].map((q) => q.map((v) => Math.round(v / hw.cl) * hw.cl))) { TUN.push({ p: hw, a, b }); for (let i = Math.ceil(a / hw.ds); i * hw.ds <= b; i++) { hw.tun[i] = 1; hw.light[i] = 2; hw.dry[i] = 1; hw.bare[i] = 1; hw.ice[i] = hw.drift[i] = 0; const q = at(hw, i * hw.ds); if (i % 10 === 0 && i * hw.ds > a + 45 && i * hw.ds < b - 45) PEAKS.push([q.x, q.z, q.y + (b - a > 500 ? 78 : 42), b - a > 500 ? 160 : 70]); } }
  PEAKS.push([-420, -3300, 262, 130], [420, -3500, 205, 90], [-380, -4250, 250, 140], [560, -4000, 175, 60]);
  places.pass = knotS(hw, 20) - 60; places.hill = knotS(hw, 20 + legs * 4) ; places.high = knotS(hw, 2.6); places.tunnel = TUN[0].a - 320;
  // Північна дорога: від кінця головної назад до траси
  const T = at(hw, knotS(hw, 5)), nN = [[...main(Z1), roadY(Z1)], [roadX(Z1) + 90 * roadDX(Z1) + 20, Z1 + 160, 2], [330, 4760, 5], [860, 4800, 9], [1380, 4420, 12], [1560, 3800, 10], [1900, 3180, 14], [1880, 2480, 11], [2160, 1850, 15], [2230, 1150, 14], [T.x - T.nx * 90, T.z - T.nz * 90, T.y + 1], [T.x, T.z, T.y]];
  { const P = nN.map((h) => [h[0], h[1]]); P.t0 = [hdg(Z1)[0] * 60, hdg(Z1)[1] * 60]; P.t1 = [T.nx * 60, T.nz * 60]; add('Північна', dense(P), { kinds: [[0, 'snowy'], [3, 'asphalt'], [5, 'snowy'], [8, 'asphalt']], ys: nN.map((h) => h[2]), tag: { long: true } }); }
  // Об'їзна: праворуч від кільця повз ралійне коло й назад на головну за містом
  const WZ = 2110, We = arm([-Lx[0], -Lx[1]], CUT), o = [[...We, yC], [C[0] - 250, 890, 0], [-470, 1010, 0], [-540, 1330, 1], [-520, 1700, 0], [-430, 1980, 1], [toWorldX(-120, WZ), WZ + 10, roadY(WZ)], [...main(WZ), roadY(WZ)]];
  { const P = o.map((h) => [h[0], h[1]]); P.t0 = [-Lx[0] * 60, -Lx[1] * 60]; P.t1 = [Lx[0] * 60, Lx[1] * 60]; add('Обʼїзна', dense(P), { kind: 'asphalt', ys: o.map((h) => h[2]), tag: { long: true } }); }
  // Ралійне коло
  const R = [[-760, 1300, 0], [-770, 1480, 1], [-730, 1620, 4], [-800, 1740, 2], [-900, 1720, 0], [-930, 1600, 1], [-880, 1500, 3], [-930, 1400, 5], [-1040, 1380, 2], [-1100, 1480, 0], [-1070, 1640, 2], [-1110, 1780, 6], [-1220, 1790, 8], [-1290, 1680, 4], [-1250, 1520, 2], [-1240, 1340, 4], [-1290, 1200, 1], [-1200, 1090, 0], [-1070, 1130, 3], [-990, 1230, 6], [-890, 1170, 3], [-830, 1100, 1], [-770, 1160, 0]];
  const JUMP = [140, 760, 1190, 1620], hop = (d) => (d < -26 || d > 16 ? 0 : d < 0 ? 1.15 * Math.pow((d + 26) / 26, 1.6) : 1.15 * (1 - smooth(0, 15, d)));
  const ral = add('Ралійне коло', dense(R.map((h) => [h[0], h[1]]), true), { closed: true, kind: 'mud', ys: R.map((h) => h[2]), soft: 26, bump: (s) => JUMP.reduce((a, j) => a + hop(s - j), 0) });
  Object.assign(RALLY, { p: ral, start: 30, jumps: JUMP });
  const west = net.by['Обʼїзна'], link = (name, a, sa, b, sb, kind, mid = []) => { const A = at(a, sa), B = at(b, sb), pts = [[A.x, A.z], ...mid, [B.x, B.z]]; return add(name, dense(pts), { kind, ys: [A.y, ...mid.map((_, i) => lerp(A.y, B.y, (i + 1) / (mid.length + 1))), B.y], soft: 8 }); }, proj = (p, x, z) => { let b = 0, d = 1e9; for (let i = 0; i < p.n; i++) { const q = Math.hypot(p.X[i] - x, p.Z[i] - z); if (q < d) { d = q; b = i; } } return b * p.ds; };
  link('До кола', west, proj(west, -540, 1330), ral, proj(ral, -760, 1300), 'link', [[-600, 1325], [-690, 1312]]); link('Від кола', ral, proj(ral, -800, 1740), west, proj(west, -480, 1850), 'link', [[-745, 1800], [-640, 1850], [-560, 1862]]);
  // Кільце: коло й вісім плавних з'їздів
  const ringPts = []; for (let k = 0; k <= 720; k++) { const a = k / 720 * Math.PI * 2; ringPts.push([C[0] + Math.sin(-a) * RING_R * -1, C[1] - Math.cos(a) * RING_R]); }
  // рух проти годинникової, якщо дивитися згори (центр ліворуч)
  { const a = ringPts[0], b = ringPts[1], h = [b[0] - a[0], b[1] - a[1]], l = h[1] * (C[0] - a[0]) - h[0] * (C[1] - a[1]); if (l < 0) ringPts.reverse(); }
  const ring = add('Кільце', ringPts, { closed: true, kind: 'ring' }); ring.Y.fill(yC); ring.round = true;
  const south = [-K[0], -K[1]], legsR = [{ z: RING_Z - CUT, dir: 1 }, { p: net.by['Обʼїзна'] }, { z: RING_Z + CUT, dir: -1 }, { p: hw }]; void south;
  legsR.forEach((g, q) => { // g: звідки під'їжджають; h — напрям до кільця
    const e = g.p ? at(g.p, 0) : null, A = g.p ? [e.x, e.z] : main(g.z), h = g.p ? [e.nz, -e.nx] : hdg(g.z, g.dir), rt = [-h[1], h[0]], ya = g.p ? e.y : roadY(g.z), rho = [A[0] - C[0], A[1] - C[1]], th = Math.atan2(rho[0], rho[1]), pt = (a) => [C[0] + Math.sin(a) * RING_R, C[1] + Math.cos(a) * RING_R], dir = (a) => { const r = [Math.sin(a), Math.cos(a)]; return [r[1], -r[0]]; }, D = 0.74; // dir: рух, коли центр ліворуч
    const turn = (() => { const a = pt(th), b = pt(th + 0.01), d = dir(th); return Math.sign((b[0] - a[0]) * d[0] + (b[1] - a[1]) * d[1]); })(), wide = g.dir === -1 ? 1.68 : 1.68, inA = [A[0] + rt[0] * wide, A[1] + rt[1] * wide], outA = [A[0] - rt[0] * wide, A[1] - rt[1] * wide], ti = th + turn * D, to = th - turn * D;
    const I = add('вʼїзд ' + q, bezier(inA, h, pt(ti), dir(ti)), { kind: 'slip' }), O = add('виїзд ' + q, bezier(pt(to), dir(to), outA, [-h[0], -h[1]]), { kind: 'slip' }); for (let i = 0; i < I.n; i++) I.Y[i] = lerp(ya, yC, smooth(0, 1, i / (I.n - 1))); for (let i = 0; i < O.n; i++) O.Y[i] = lerp(yC, ya, smooth(0, 1, i / (O.n - 1)));
    I.slip = O.slip = true; ARMS.push({ q, in: I, out: O, si: proj(ring, ...pt(ti)), so: proj(ring, ...pt(to)), road: g.p ?? null, s: g.p ? 0 : g.z, dir: g.p ? 1 : -g.dir }); }); // dir — куди їхати дорогою, коли виїхав із кільця
  // T-подібні перехрестя: де кінець однієї дороги впирається в іншу
  { const n = net.by['Північна']; TJ.push({ road: n, end: 1, on: hw, s: proj(hw, n.X[n.n - 1], n.Z[n.n - 1]) }); const w = west; TJ.push({ road: w, end: 1, on: null, s: WZ }); }
  // Двори. sl: бокова координата від краю дороги, як у sideX
  const lane = (name, pts, kind = 'yard', soft = 6) => { const q = pts.map(([s, z]) => [sideX(s, z), z]); return add(name, dense(q), { kind, ys: pts.map(([, z]) => roadY(z)), soft }); };
  // у місті за першим рядом будинків тягнеться проїзд, а в кожному третьому кварталі до нього веде арка з Соборної
  const q0 = Math.floor(CITY_Z / 40) * 40; for (const s of [-1, 1]) { const zs = [-10, -4, 2, 8].map((n) => q0 + n * 40 + (s > 0 ? 20 : 60)); for (let k = 0; k < zs.length - 1; k++) { const a = zs[k], b = zs[k + 1], pts = []; for (let z = a; z <= b + 1; z += 30) pts.push([s * 33, z]); lane(`двір ${s} ${k}`, pts); } for (const [k, z] of zs.entries()) { const p = lane(`арка ${s} ${k}`, [[s * 0.5, z], [s * 11, z], [s * 22, z], [s * 33, z]]); p.gate = true; } }
  // у селах вуличка за хатами
  for (const [c, a] of [[420, 1], [420, -1], [2330, 1], [3800, -1]]) lane(`вуличка ${c} ${a}`, [[a * 0.5, c - 78], [a * 13, c - 70], [a * 29, c - 46], [a * 32, c - 10], [a * 32, c + 30], [a * 28, c + 58], [a * 13, c + 82], [a * 0.5, c + 90]]);
  // заїзди у двори крізь ворота
  for (const [c, l] of [[420, [[-95, -1], [-18, 1], [22, -1], [118, 1]]], [2330, [[-60, -1], [10, -1], [105, 1]]], [3800, [[-90, 1], [15, 1], [70, -1]]]]) for (const [d, s] of l) { const p = lane(`подвірʼя ${c + d}`, [[s * 0.5, c + d], [s * 7, c + d], [s * 15.5, c + d]], 'pad'); p.end = true; }
  // Гаражі: у Мостах біля старту, у дворі на Соборній і біля ралійного кола
  const gar = (name, x, z, tx, tz) => { const l = Math.hypot(tx - x, tz - z); GARAGES.push({ name, x, z, yaw: Math.atan2((x - tx) / l, (z - tz) / l), fx: (tx - x) / l, fz: (tz - z) / l }); }; // yaw — куди дивиться машина, коли заїжджає; f — назовні
  { const z = START_Z + 62, s = -16.5, a = [sideX(s, z), z], b = [sideX(-0.5, z), z]; lane('до гаража', [[-0.5, z], [-9, z], [-20, z]], 'shed').end = true; gar('Мости', ...a, ...b); }
  { const z = q0 - 3 * 40 + 20, a = [sideX(45, z), z], b = [sideX(33, z), z]; lane('до гаража 2', [[33, z], [40, z], [48.5, z]], 'shed').end = true; gar('Рівне', ...a, ...b); }
  { const A = at(west, proj(west, -540, 1330) - 60), x = A.x - A.nx * 17, z = A.z - A.nz * 17; add('до гаража 3', dense([[A.x, A.z], [A.x - A.nx * 9, A.z - A.nz * 9], [A.x - A.nx * 20.5, A.z - A.nz * 20.5]]), { kind: 'shed', ys: [A.y, A.y, A.y], soft: 4 }).end = true; gar('Ралі', x, z, A.x, A.z); }
  for (const g of GARAGES) g.y = 0;
  // Звичні швидкості за кривиною: гальмувати заздалегідь
  for (const p of net.paths) { const v = p.v, lim = (i) => Math.sqrt((p.dry[i] > 0.5 ? 4.6 : p.mud[i] > 0.5 ? 3.2 : 2.3) / (Math.abs(p.K[i]) + 1e-4)); for (let i = 0; i < p.n; i++) v[i] = Math.min(v[i], lim(i)); p.vf = Float32Array.from(v); p.vb = Float32Array.from(v); const a = 1.3; for (let k = 0; k < 2; k++) { for (let i = p.n - 2; i >= 0; i--) p.vf[i] = Math.min(p.vf[i], Math.sqrt(p.vf[i + 1] ** 2 + 2 * a * p.ds)); if (p.closed) p.vf[p.n - 1] = p.vf[0]; for (let i = 1; i < p.n; i++) p.vb[i] = Math.min(p.vb[i], Math.sqrt(p.vb[i - 1] ** 2 + 2 * a * p.ds)); if (p.closed) p.vb[0] = p.vb[p.n - 1]; } }
  for (const p of net.paths) index(p); relax();
  // Розділювач посеред траси (з розривами біля перехресть) і відбійник там, де схил падає вниз
  for (const p of net.paths) { p.med = new Uint8Array(p.n); p.rail = [new Uint8Array(p.n), new Uint8Array(p.n)]; if (p !== hw) continue; for (let i = 0; i < p.n; i++) p.med[i] = p.two[i] && p.hw[i] > 6.5 && !TJ.some((t) => t.on === p && Math.abs(t.s - i * p.ds) < 34) ? 1 : 0;
    const step = 5; for (let a = 0; a < p.n; a += step) for (const e of [0, 1]) { const i = Math.min(p.n - 1, a + 2), k = p.kind[i], u = (e ? 1 : -1) * 13; if (p.tun[i] || (k !== 'pass' && k !== 'highway')) continue; const x = p.X[i] + p.NX[i] * u, z = p.Z[i] + p.NZ[i] * u; if (gapTo(x, z, p) > 9 && p.Y[i] - field(x, z) > (k === 'pass' ? 1.1 : 2.2)) for (let q = Math.max(0, a - step); q < Math.min(p.n, a + 2 * step); q++) if (!p.tun[q]) p.rail[e][q] = 1; }
    // На рівній трасі відбійники стоять місцями: зовні поворотів і відрізками по кількасот метрів, з розривами для з'їздів
    for (let a = 0; a < p.n; a++) { if (p.tun[a] || p.kind[a] !== 'highway' || p.hw[a] < 6) continue; const s = a * p.ds, k = p.K[a]; for (const e of [0, 1]) { const out = (e ? -k : k) > 0.0016, some = (s + e * 430) % 1300 < 420; if (!out && !some) continue; const u = (e ? 1 : -1) * (p.hw[a] + 1.2); if (gapTo(p.X[a] + p.NX[a] * u, p.Z[a] + p.NZ[a] * u, p) > 9) p.rail[e][a] = 1; } }
    for (const e of [0, 1]) for (let a = 0; a < p.n;) { if (!p.rail[e][a]) { a++; continue; } let b = a; while (b < p.n && p.rail[e][b]) b++; if ((b - a) * p.ds < 24) p.rail[e].fill(0, a, b); a = b; } }
}
build();
export const paths = net.paths, byName = net.by, TUNNELS = TUN;
// На скільки ця точка всередині тунелю: 0 — ні
export const inTunnel = (p, s) => !!p?.tun[Math.round(s / p.ds)];

// Стінки на дорозі: [праворуч, ліворуч, розділювач]; числа — межі u, null — нічого немає
export const railAt = (p, i) => p.hw[i] + (p.dry[i] > 0.5 && p.hw[i] > 6 ? 1.55 : 1.05); // відбійник стоїть за узбіччям
export function walls(p, s, o = [null, null, false]) { const i = clamp(Math.round(s / p.ds), 0, p.n - 1); o[0] = p.tun[i] ? -(p.hw[i] + 0.7) : p.rail[0][i] ? -railAt(p, i) : null; o[1] = p.tun[i] ? p.hw[i] + 0.7 : p.rail[1][i] ? railAt(p, i) : null; o[2] = !!p.med[i]; return o; }
export const nearestS = (p, x, z) => { let b = 0, d = 1e18; for (let i = 0; i < p.n; i++) { const q = (p.X[i] - x) ** 2 + (p.Z[i] - z) ** 2; if (q < d) { d = q; b = i; } } return b * p.ds; };

// Рівні стінки поруч із точкою (тунель, розділювач, відбійники) як площини [nx, nz, d] для фізики. Повертає найближчу дорогу
const WL = [null, null, false], NR = { p: null, s: 0, i: 0, e: 0 };
export function rails(x, z, L) { L.length = 0; const N = gather(x, z, false); for (let k = 0; k < N.n; k++) { const c = N.c[k]; if (k === 0) { NR.p = c.p; NR.s = c.s; NR.i = c.i; NR.e = c.e; } if (!c.p.rail || c.d > 13) continue; walls(c.p, c.s, WL); if (WL[0] === null && WL[1] === null && !WL[2]) continue; const q = at(c.p, c.s, 0), m = q.x * q.nx + q.z * q.nz; if (WL[0] !== null && c.u > WL[0] - 0.5) L.push([q.nx, q.nz, m + WL[0]]); if (WL[1] !== null && c.u < WL[1] + 0.5) L.push([-q.nx, -q.nz, -m - WL[1]]); if (WL[2]) L.push(c.u < 0 ? [-q.nx, -q.nz, -m + 0.28] : [q.nx, q.nz, m + 0.28]); } return N.n ? NR : null; }

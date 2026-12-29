// Поверхня світу: висота, пухкий сніг, колії, лід, грязюка в будь-якій точці. Фізика й графіка беруть усе звідси,
// тому колесо їде точно по тій колії, яку видно. Де які дороги, знають base.js (головна) і net.js (решта).
import { noise1, noise2, smooth, clamp, lerp } from './noise.js';
import { ROAD_HALF, LANE_W, WILD_Z, wild, roadY, roadU, roadDX, widen, sideU, drift, city, clean, village, iceAt } from './base.js';
import { gather, field, ringC, at } from './net.js';
export * from './base.js';

const hump = (t) => (t > -1 && t < 1 ? (1 - t * t) * (1 - t * t) : 0);
export const SUMMIT = [70, -20], RAMPS = [[-62, -70], [-88, 10], [-50, 60]];
// Вісь ґрунтівки: ліворуч через гору, праворуч понад озером
export function trailU(z, side) {
  const d = z - WILD_Z;
  return side > 0 ? 70 * smooth(-262, -140, d) * (1 - smooth(55, 165, d)) : -17 * smooth(-232, -185, d) * (1 - smooth(215, 258, d));
}
export function trailDist(u, z) { // відстань до найближчої ґрунтівки; поза нею 99
  if (wild(z) <= 0) return 99; const s = u >= 0 ? 1 : -1, d = z - WILD_Z; if (s > 0 ? d < -262 || d > 165 : d < -232 || d > 258) return 99;
  return Math.abs(trailSide(u, z, s));
}
function trailSide(u, z, s) { const t = trailU(z, s), k = trailU(z + 1, s) - t; return (u - t) / Math.sqrt(1 + k * k); }
export function trailMark(u, z) { if (trailDist(u, z) > 90) return 9; const t = trailSide(u, z, u >= 0 ? 1 : -1); return t > 9 ? 9 : t < -9 ? -9 : t; }
const riverZ = (u) => (u > 0 ? 185 + 10 * Math.sin(u * 0.05) : 185 - 62 * smooth(28, 85, -u));
const riverDist = (u, d) => { const r = riverZ(u), k = riverZ(u + 1) - r; return Math.abs(d - r) / Math.sqrt(1 + k * k); };
const levels = new Map();
export function waterY(c) { let v = levels.get(c); if (v === undefined) { v = Infinity; for (let z = c - 270; z <= c + 270; z += 6) v = Math.min(v, roadY(z)); levels.set(c, v -= 1.7); } return v; }
const shoreU = (z) => 27 + 9 * noise1(z / 37, 71);
const mount = (u, d) => 26 * hump((d + 20) / 188) * hump((u - 70) / 60);
// Чи можна тут садити дерева й ставити каміння: 0 вільно, 1 вода чи дорога
export function wildTaken(u, z) {
  const c = WILD_Z, d = z - c, a = Math.abs(u); if (trailDist(u, z) < 4.6 || riverDist(u, d) < 8) return true;
  if (u < 0) return d > -246 && d < 142 && a > shoreU(z) - 3 && a < 117; return Math.hypot(u - SUMMIT[0], d - SUMMIT[1]) < 13;
}
// Рельєф диких місць поверх звичайного узбіччя. o уже заповнено звичайною дорогою
function shapeWild(x, z, u, a, k, o) {
  const c = WILD_Z, d = z - c, base = roadY(z), L = waterY(c), td = trailDist(u, z), on = 1 - smooth(2.1, 4.9, td); let h, depth, ice = 0;
  const rough = (noise2(x * 0.045 + 3, z * 0.045) - 0.5) * 2.2 * smooth(9, 24, a) + (noise2(x * 0.21, z * 0.21) - 0.5) * 0.55 * smooth(8, 13, a) + (noise2(x * 0.45, z * 0.45) - 0.5) * 0.14;
  if (u > 0) {
    const m = on > 0 ? lerp(mount(u, d), mount(trailU(z, 1), d), on) : mount(u, d);
    h = base + m + rough * (1 - 0.8 * on); depth = 0.2 + 0.24 * noise2(x * 0.06 + 40, z * 0.06);
    // Ями навперемін під ліве й праве колесо: підвісці є що робити
    if (on > 0 && d > -105 && d < 45) h += on * 0.17 * smooth(-105, -90, d) * (1 - smooth(30, 45, d)) * Math.sin(d * 0.9 + (u > trailU(z, 1) ? 0 : 2.6));
  } else {
    const s = shoreU(z), K = smooth(-246, -208, d) * (1 - smooth(100, 142, d)), land = lerp(base - 0.1, L + 0.75, smooth(8, s - 3, a) * K) + rough * (1 - 0.8 * on) * (1 - 0.6 * K);
    const m = smooth(s, s + 7, a) * K * (1 - smooth(109, 118, a)); h = lerp(land, L, m); depth = 0.2 + 0.2 * noise2(x * 0.06 + 40, z * 0.06);
    if (m > 0.6) { const q = smooth(0.42, 0.58, noise2(x * 0.055, z * 0.055)), w = smooth(0.6, 0.95, m); ice = 0.95 * q * w; depth = lerp(depth, 0.02 + 0.11 * (1 - q), w);
      for (const [ru, rd] of RAMPS) { const l = d - rd, b = Math.abs(u - ru); if (l > -0.5 && l < 11 && b < 4) { const p = (l < 9 ? Math.pow(Math.max(0, l) / 9, 1.5) : 1 - smooth(9, 10.6, l)) * (1 - smooth(2.5, 3.4, b)); h += 1.35 * p; ice *= 1 - Math.min(1, p * 9); depth = lerp(depth, 0.03, Math.min(1, p * 9)); } } }
  }
  const rd = riverDist(u, d); if (rd < 14) { const r = (1 - smooth(3, lerp(13, 7.5, smooth(2.5, 7, td)), rd)) * smooth(6.1, 8.6, a); h = lerp(h, Math.min(h, L), r); if (rd < 3.4) { ice = Math.max(ice, 0.8 * r); depth = lerp(depth, 0.05, r); } }
  depth = lerp(depth, 0.075, on); o.trail = on;
  o.h = lerp(o.h, h, k); o.depth = lerp(o.depth, depth, k); o.ice = lerp(o.ice, ice, k);
}
const RUTS = [-2.42, -0.94, 0.94, 2.42];
export function rutMask(u, z) {
  const w = (noise1(z / 9, 3) - 0.5) * 0.28;
  let m = 0;
  for (const r of RUTS) { const d = (u - r - w) / 0.25; if (d > -3 && d < 3) m = Math.max(m, Math.exp(-d * d)); }
  return m;
}

// Пам'ять снігу: де проїхали, там сніг прим'ято або знято, а поруч насипано вал.
// Блоки по 80×80 комірок (0.16 м); cut — на скільки поверхня нижча за незайману, pack — наскільки ущільнено (0..1).
const CELL = 0.16, BN = 80, BL = CELL * BN, blocks = new Map();
let lastK = NaN, lastB;
const block = (bi, bj, make) => {
  const k = (bi + 32768) * 65536 * 16 + (bj + 524288);
  if (k === lastK && (lastB || !make)) return lastB;
  let b = blocks.get(k);
  if (!b && make) blocks.set(k, b = { cut: new Float32Array(BN * BN), pack: new Float32Array(BN * BN), scut: new Float32Array(BN * BN), spack: new Float32Array(BN * BN), x: bi * BL, z: bj * BL });
  lastK = k; lastB = b; return b;
};
const trace = { cut: 0, pack: 0 };
export function traceAt(x, z) {
  trace.cut = trace.pack = 0; if (!blocks.size) return trace;
  const gx = x / CELL - 0.5, gz = z / CELL - 0.5, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
    const ci = i + a, cj = j + b, B = block(Math.floor(ci / BN), Math.floor(cj / BN)); if (!B) continue;
    const n = (cj - B0(cj)) * BN + ci - B0(ci), w = (a ? fx : 1 - fx) * (b ? fz : 1 - fz); trace.cut += B.cut[n] * w; trace.pack += B.pack[n] * w;
  }
  return trace;
}
// Те саме, але м'яке: кожна зміна комірки розтікається на сусідні за дзвоном шириною 0,3 м. Таким слід малюється; фізика читає traceAt
const soft = { cut: 0, pack: 0 }, BELL = [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16];
export function softTrace(x, z) {
  soft.cut = soft.pack = 0; if (!blocks.size) return soft;
  const gx = x / CELL - 0.5, gz = z / CELL - 0.5, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
    const ci = i + a, cj = j + b, B = block(Math.floor(ci / BN), Math.floor(cj / BN)); if (!B) continue;
    const n = (cj - B0(cj)) * BN + ci - B0(ci), w = (a ? fx : 1 - fx) * (b ? fz : 1 - fz); soft.cut += B.scut[n] * w; soft.pack += B.spack[n] * w;
  }
  return soft;
}
// Клаптики 0,64 м, де сніг щойно змінився: перемальовуємо лише їх
const TILE = CELL * 4; let fresh = new Set(); const tile = (i, j) => (i + 65536) * 262144 + j + 65536;
export const isFresh = (x, z) => fresh.has(tile(Math.floor(x / TILE), Math.floor(z / TILE)));
export function settle(x, z, r) { for (const k of fresh) { const j = k % 262144 - 65536, i = Math.floor(k / 262144) - 65536; if (Math.abs((i + 0.5) * TILE - x) < r && Math.abs((j + 0.5) * TILE - z) < r) fresh.delete(k); } if (fresh.size > 4000) fresh.clear(); }
function spread(ci, cj, dc, dp) {
  for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const i = ci + a, j = cj + b, B = block(Math.floor(i / BN), Math.floor(j / BN), true), n = (j - B0(j)) * BN + i - B0(i), w = BELL[a + 2] * BELL[b + 2]; B.scut[n] += dc * w; if (dp) B.spack[n] += dp * w; }
  for (let b = -3; b <= 3; b += 3) for (let a = -3; a <= 3; a += 3) fresh.add(tile(Math.floor((ci + a) / 4), Math.floor((cj + b) / 4)));
}
const B0 = (c) => Math.floor(c / BN) * BN;
const virgin = { h: 0, depth: 0 };
// Вдавити сніг у точці до висоти y; повертає, скільки метрів снігу знято
export function press(x, z, y, pack) {
  const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), B = block(Math.floor(ci / BN), Math.floor(cj / BN), true), n = (cj - B0(cj)) * BN + ci - B0(ci);
  const s = untouched((ci + 0.5) * CELL, (cj + 0.5) * CELL, virgin), c = Math.min(s.h - y, s.depth * 0.94), d = c - B.cut[n];
  if (d <= 0) return 0; const dp = Math.max(0, pack - B.pack[n]); B.cut[n] = c; B.pack[n] += dp; spread(ci, cj, d, dp); return d;
}
// Насипати відкинутий сніг
export function pile(x, z, d) {
  const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), B = block(Math.floor(ci / BN), Math.floor(cj / BN), true), n = (cj - B0(cj)) * BN + ci - B0(ci);
  if (B.pack[n] < 0.3) { const c = Math.max(B.cut[n] - d, -0.22), dc = c - B.cut[n]; if (dc) { B.cut[n] = c; spread(ci, cj, dc, 0); } }
}
export function forget(x, z) { for (const [k, b] of blocks) if (Math.hypot(b.x - x, b.z - z) > 400) { blocks.delete(k); lastK = NaN; lastB = undefined; } }
export function clearTraces() { blocks.clear(); fresh.clear(); lastK = NaN; lastB = undefined; }

const out = { h: 0, depth: 0, rut: 0, ice: 0, u: 0, drift: 0 };
// Поверхня снігу: h — видима висота, depth — скільки пухкого снігу над твердим.
export function surface(x, z, o = out) {
  untouched(x, z, o); const t = traceAt(x, z);
  o.cut = t.cut; o.pack = t.pack;
  if (t.cut !== 0 || t.pack !== 0) { o.h -= t.cut; o.depth = Math.max(0, o.depth - t.cut) * (1 - 0.88 * t.pack); }
  return o;
}
// Що за дорога в точці c: усе, від чого залежить покриття. Головна рахується за z, решта лежить у таблицях net.js
const A = { bare: 0, dry: 0, mud: 0, ice: 0, dr: 0, bank: 0, ct: 0, vil: 0, ditch: 0 };
// З'їзд із кільця біля стику поволі стає тією дорогою, у яку переходить. to — таке саме місце на ній, w — наскільки вона вже вона
const BLEND = 20, to = { p: null, s: 0, i: 0, t: 0, u: 0, out: 0 }, tail = (c) => { const j = c.p?.joint; return j ? Math.abs(c.s - j.end) : 1e3; };
const onto = (c, d) => { const j = c.p.joint; to.p = j.p; to.s = j.p ? -d : j.s; return to; };
function attrs(c, z) {
  const d = tail(c); if (d >= BLEND) return kind(c, z); const w = smooth(0, BLEND, d); kind(c, z); for (const k in A) mix[k] = A[k]; kind(onto(c, d), z); for (const k in A) A[k] = lerp(A[k], mix[k], w); return A;
}
const mix = { ...A };
function kind(c, z) {
  const p = c.p; if (!p) { A.dr = drift(z); A.ct = city(z); A.bare = Math.max(A.ct, clean(z)); A.dry = A.mud = 0; A.ice = iceAt(z); A.vil = village(z); A.bank = 1 - 0.55 * A.ct; A.ditch = 1 - Math.max(A.vil * 0.8, A.ct); return A; }
  const i = c.t > 0.5 ? c.i + 1 : c.i, s = c.s; A.bare = p.bare[i]; A.dry = p.dry[i]; A.mud = p.mud[i]; A.bank = p.bank[i]; A.ct = A.vil = 0; const n = p.long ? noise1(s / 27, 11 + p.id) : 0;
  A.dr = p.drift[i] > 0 ? p.drift[i] * smooth(0.65, 0.84, n) : 0; A.ice = p.ice[i] > 0 ? p.ice[i] * smooth(0.66, 0.84, noise1(s / 31, 29 + p.id)) : 0; A.ditch = p.yard || p.one ? 0 : 1 - 0.7 * A.mud; if (p.yard) { A.ct = city(z); A.vil = village(z); A.bare = Math.max(A.bare, 0.35 * A.ct); } if (p.tun[i]) A.bank = A.ditch = 0; return A;
}
// Наскільки дві дороги йдуть навскоси: 0 — одна продовжує другу, 1 — перетинаються
const nrmX = (c, z) => (c.p ? c.p.NX[c.i] : 1 / Math.hypot(1, roadDX(z))), nrmZ = (c, z) => (c.p ? c.p.NZ[c.i] : -roadDX(z) / Math.hypot(1, roadDX(z))), askew = (a, b, z) => smooth(0.12, 0.45, Math.abs(nrmX(a, z) * nrmZ(b, z) - nrmZ(a, z) * nrmX(b, z)));
// На трасі є розчищене узбіччя; цей вал шуму належить самій дорозі
const apron = (c) => (c.p && !c.p.tun[c.i] && c.p.hw[c.i] > 5.5 ? 2 * smooth(0.3, 0.7, c.p.dry[c.i]) * smooth(5.5, 6.4, c.p.hw[c.i]) : 0), ridge = (c, z, x) => { const d = tail(c); if (d < BLEND) { const j = c.p.joint, left = j.p ? (z - j.z) * j.hx > (x - j.x) * j.hz : roadU(x, z) > 0; return lerp(noise1((j.p ? -d : z) / 6 + (left ? 50 : 0), 5 + (j.p ? j.p.id : 0)), noise1(c.s / 6 + (c.u > 0 ? 50 : 0), 5 + c.p.id), smooth(0, BLEND, d)); } const s = (c.p ? c.s : z) / 6, id = 5 + (c.p ? c.p.id : 0); if (c.out > 0 && c.u > -1 && c.u < 1) return lerp(noise1(s, id), noise1(s + 50, id), smooth(-1, 1, c.u)); return noise1(s + (c.u > 0 ? 50 : 0), id); };
const past = (c) => (c.p ? !c.p.closed && (c.s <= 0.01 || c.s >= c.p.len - 0.01) : c.over > 0);
const NARROW = [-0.78, 0.78], narrow = (u) => { let m = 0; for (const r of NARROW) { const d = (u - r) / 0.27; if (d > -3 && d < 3) m = Math.max(m, Math.exp(-d * d)); } return m; };
export function untouched(x, z, o) {
  const N = gather(x, z), n = N.n; o.trail = o.rut = o.mud = o.dry = o.bare = o.ice = o.drift = 0; o.mark = 1; o.tun = 0;
  if (!n) { const h = (noise2(x * 0.09, z * 0.09) - 0.4) * 0.9 + (noise2(x * 0.021 + 9, z * 0.021) - 0.35) * 5.5; o.h = field(x, z) + h + 0.12; o.depth = 0.45; o.u = o.s = o.e = 60; o.own = undefined; return o; }
  const C = N.c, c0 = C[0], e0 = c0.e, soft = 1 / (1.2 + 0.5 * Math.max(0, e0)); let W = 0, y = 0, bare = 0, dry = 0, mud = 0, ice = 0, dr = 0, bk = 0, ct = 0, vil = 0, dt = 0, ap = 0, rg = 0, e = e0; const q0 = n > 1 && past(c0);
  for (let k = 0; k < n; k++) {
    const c = C[k], w = k ? Math.exp((e0 - c.e) * soft) : 1; if (w < 0.02) continue; const a = attrs(c, z); W += w; y += c.y * w; bare += a.bare * w; dry += a.dry * w; mud += a.mud * w; ice += a.ice * w; dr += a.dr * w; bk += a.bank * w; ct += a.ct * w; vil += a.vil * w; dt += a.ditch * w; ap += apron(c) * w; if (e0 > -0.5 && e0 < 8) rg += ridge(c, z, x) * w;
    if (k && !q0 && !past(c)) { // кути перехресть заокруглені
      const R = c.p?.one || c0.p?.one ? 2 : c.p?.yard || c0.p?.yard ? 3.5 : 7, h = 1 - Math.abs(c.e - e0) / R; if (h > 0) e = Math.min(e, e0 - h * h * R * 0.25 * askew(c0, c, z)); if (c.e < 0.3 && e0 < 0.3) o.mark = Math.min(o.mark, smooth(-1.2, 0.3, c.e)); }
  }
  W = 1 / W; y *= W; bare *= W; dry *= W; mud *= W; ice *= W; dr *= W; bk *= W; ct *= W; vil *= W; dt *= W; ap *= W; rg *= W;
  if (ap > 0) e = Math.min(e, Math.max(-0.35, e - ap)); // на трасі є розчищене узбіччя: зачепив край і не вилетів
  const p = c0.p, u0 = c0.u, tun = p ? p.tun[c0.i] : 0, a = Math.max(0, e + ROAD_HALF), u = u0 < 0 ? -a : a, wd = p ? 0 : wild(z), wl = a > 3 ? wd : 0, us = wl > 0 ? sideU(x, z) : u, gate = wl > 0 ? 1 - wl * (1 - smooth(2.6, 4.4, trailDist(us, z))) : 1; // gate: з'їзд на ґрунтівку, валу там немає
  o.tun = tun; const K = p ? p.K[c0.i] * u0 : 0, k = tun ? 0 : Math.max(smooth(4, 24, e0) * (1 - wd), K > 0.28 ? smooth(0.28, 0.55, K) * smooth(1, 5, e0) : 0), base = k > 0 ? lerp(y, field(x, z), k) : y;
  // Почищена дорога: асфальт, місцями сіра каша й тонкий сніг біля країв; суха траса чиста від краю до краю. Плями снігу криві, не вздовж осей x і z
  const b0 = bare > 0 && a < 4.6 ? bare * (1 - 0.85 * (1 - 0.8 * ct) * (1 - dry) * smooth(0.62, 0.78, noise2(x * 0.31 + z * 0.12 + 2.2 * noise2(x * 0.17, z * 0.17 + 9), z * 0.17 - x * 0.07 + 1.4 * noise2(x * 0.23 + 5, z * 0.23)))) * (1 - smooth(2.7, 3.4, dry > 0.5 ? a - 0.3 : a)) : 0; o.bare = b0; o.dry = dry; o.mud = mud * (1 - smooth(3.3, 5, a));
  const off = tun ? 0 : smooth(ROAD_HALF - 0.25, ROAD_HALF + 0.75, a);
  let rut = 0, depth, h;
  if (a < 4.6 || tun) {
    const hw = p ? p.hw[c0.i] : ROAD_HALF + widen(z), wide = hw - ROAD_HALF, a0 = Math.abs(u0), s = p ? c0.s : z;
    rut = (p && (p.one || hw < 3.1) ? narrow(u0) : wide > 2 && !mud ? Math.max(a0 < 3.3 ? rutMask(u0, s) : 0, a0 > 3.3 ? rutMask(a0 - LANE_W, s) : 0) : rutMask(u0, s)) * (1 - 0.85 * dr) * (1 - off);
    depth = 0.075 * (1 - rut) + dr * (0.11 + 0.09 * noise2(x * 0.7, z * 0.7));
    depth *= 1 - 0.9 * Math.max(b0, dry); h = -0.06 * rut * (1 - bare) + dr * 0.1 * noise2(x * 0.45 + 7, z * 0.45) + 0.02 * (1 - 0.85 * bare) * noise2(x * 2.3, z * 2.3) - 0.005 * u * u;
    if (mud > 0) { const lump = noise2(x * 0.55, z * 0.55), fine = noise2(x * 1.9, z * 1.9); h += mud * (-0.07 * rut + 0.13 * (lump - 0.5) + 0.05 * fine); depth = lerp(depth, 0.03 + 0.09 * lump * (1 - 0.4 * rut), mud); } // розквашена ґрунтівка: горби, колії, м'яке місиво
  } else { depth = 0.2; h = -0.06; }
  if (off > 0) {
    // Вал від грейдера, далі кювет і поле/ліс
    const n1 = rg;
    const bank = gate * bk * (0.28 + 0.34 * n1) * Math.exp(-Math.pow((a - 4.15) / 0.62, 2));
    const ditch = -0.42 * gate * dt * Math.exp(-Math.pow((a - 5.9) / 1.0, 2));
    const far = smooth(5.5, 11, a) * (1 - 0.96 * ct);
    const hills = far > 0 ? far * ((noise2(x * 0.09, z * 0.09) - 0.4) * 0.9 + (noise2(x * 0.021 + 9, z * 0.021) - 0.35) * 5.5 * smooth(9, 42, a) * (1 - 0.8 * vil)) : 0;
    const lumps = (noise2(x * 0.9, z * 0.9) - 0.5) * 0.16 + (noise2(x * 2.7, z * 2.7) - 0.5) * 0.05 * (1 - 0.4 * ct);
    h = h * (1 - off) + off * (bank + ditch + hills + lumps + 0.12);
    // Тверда земля лежить під валом рівно, тож увесь вал пухкий: у нього можна врізатись і просісти
    depth = depth * (1 - off) + off * ((0.36 + 0.14 * n1) * (1 - 0.6 * ct) * (0.25 + 0.75 * gate) * (p && p.yard ? 0.75 : 1) + bank + lumps);
  }
  const C0 = ringC(), rr = Math.abs(z - C0[1]) < 24 ? Math.hypot(x - C0[0], z - C0[1]) : 99; if (rr < 23) h += 1.5 * (1 - smooth(5, 23, rr)); // пагорб на острові кільця
  o.h = base + h; o.depth = clamp(depth, 0, 1.15); o.rut = rut; o.u = u0; o.s = u; o.drift = dr; o.e = e; o.own = p; o.at = p ? c0.s : z;
  o.ice = ice * (0.35 + 0.65 * rut) * (1 - dr) * (1 - off);
  if (wl > 0 && a > 4.6) shapeWild(x, z, us, Math.abs(us), wl * smooth(5.2, 9, Math.abs(us)), o);
  o.depth = clamp(o.depth, 0, 1.15); return o;
}
export function height(x, z) { return surface(x, z, out).h; }
// Крута дуга під машиною: кільце, серпантин. side — куди вона завертає (+ ліворуч), vx, vz — куди їде. Повертає, чи є тут така;
// в o: k — кривина в напрямку руху (+ ліворуч), yaw — напрям дороги, u — скільки машина лівіше від осі, hw — півширини, loop — чи це кільце
const BQ = [{}, {}, {}];
export function bend(x, z, vx, vz, side, o) {
  const N = gather(x, z, false), sp = Math.hypot(vx, vz); o.k = 0; if (sp < 1) return false;
  for (let i = 0; i < N.n; i++) {
    const c = N.c[i], p = c.p; if (c.e > 1.6) continue; const way = vx * -p.NZ[c.i] + vz * p.NX[c.i] < 0 ? -1 : 1, a = at(p, c.s, 0, BQ[0]), b = at(p, c.s + way * (3 + sp * 0.12), 0, BQ[1]), d = at(p, c.s + way * (11 + sp * 0.12), 0, BQ[2]);
    const t = d.yaw - b.yaw, k = Math.atan2(Math.sin(t), Math.cos(t)) / 8; if (k * side <= Math.abs(o.k)) continue; o.k = k; o.yaw = way > 0 ? a.yaw : a.yaw + Math.PI; o.u = c.u * way; o.hw = p.hw[c.i]; o.loop = !!p.closed;
  }
  return o.k !== 0;
}

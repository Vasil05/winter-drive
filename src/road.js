// Опис світу як функцій від координат. Фізика й графіка беруть висоту звідси,
// тому колесо їде точно по тій колії, яку видно.
// Машина їде в бік +z, вліво = +x. u — відстань упоперек дороги від осі (метри).
import { noise1, noise2, smooth, clamp, lerp } from './noise.js';

export const ROAD_HALF = 3.35;
export const START_Z = 185;
export const VILLAGE_PERIOD = 1500;

// Вісь дороги: сума синусоїд. Повороти від плавних до R≈90 м.
const W = [[72, 0.0083, 0.4], [6.5, 0.029, 1.7], [30, 0.0046, 2.1]];
const X0 = W.reduce((s, [a, k, p]) => s + a * Math.sin(p), 0);
export function roadX(z) { let x = -X0; for (const [a, k, p] of W) x += a * Math.sin(k * z + p); return x; }
export function roadDX(z) { let d = 0; for (const [a, k, p] of W) d += a * k * Math.cos(k * z + p); return d; }
export function roadDDX(z) { let d = 0; for (const [a, k, p] of W) d -= a * k * k * Math.sin(k * z + p); return d; }
export function curvature(z) { const d = roadDX(z); return roadDDX(z) / Math.pow(1 + d * d, 1.5); }
const hill0 = (z) => 2.8 * Math.sin(z * 0.0113 + 2.2) + 0.6 * Math.sin(z * 0.041 + 1) - 2.8 * Math.sin(2.2) - 0.6 * Math.sin(1);
export function roadY(z) { return hill0(z) * (1 - 0.75 * wild(z)); }
export function roadU(x, z) { const d = roadDX(z); return (x - roadX(z)) / Math.sqrt(1 + d * d); }
// Траса на 4 смуги: на скільки ширша кожна половина дороги (0 або 3.36 м). Узбіччя, ліс і з'їзди відсуваються разом із краєм
export const LANE_W = 3.36;
export function widen(z) { const d = z - wildC(z); return z < 0 ? 0 : LANE_W * smooth(-545, -480, d) * (1 - smooth(-20, 45, d)); }
// s — відстань від осі, ніби дорога звичайна: з неї беруть вал, кювет, ліс, гору й озеро
export function sideX(s, z) { return toWorldX(s + Math.sign(s) * widen(z), z); }
export function sideU(x, z) { const u = roadU(x, z), a = Math.abs(u) - widen(z); return a > 0 ? Math.sign(u) * a : 0; }
export function laneU(z, dir, lane = 1) { const T = ringTab(z); return T ? T.at(T.u, z, dir) : dir * (1.68 + lane * widen(z)); } // dir: -1 наша смуга, 1 зустрічна; lane: 0 внутрішня, 1 зовнішня
export function toWorldX(u, z) { const d = roadDX(z); return roadX(z) + u * Math.sqrt(1 + d * d); }

// 0 — ліс, 1 — дачне селище
export function village(z) {
  const c = Math.round((z - 420) / VILLAGE_PERIOD) * VILLAGE_PERIOD + 420;
  return z < -200 ? 0 : 1 - smooth(110, 170, Math.abs(z - c));
}
// Місто 90-х: кожні 3 км, між селищами. 1 — вулиця, 0 — траса
export const CITY_Z = 1080, CITY_PERIOD = 3000;
export function city(z) { const c = Math.round((z - CITY_Z) / CITY_PERIOD) * CITY_PERIOD + CITY_Z; return z < 0 ? 0 : 1 - smooth(255, 300, Math.abs(z - c)); }
// Дикі місця: кожні 3 км ліворуч гора з ґрунтівкою через вершину, праворуч замерзле озеро, а дорогу перетинає річка
export const WILD_Z = 2650, WILD_PERIOD = 3000, WILD_HALF = 330;
export const wildC = (z) => Math.round((z - WILD_Z) / WILD_PERIOD) * WILD_PERIOD + WILD_Z;
export function wild(z) { return z < 0 ? 0 : 1 - smooth(270, WILD_HALF, Math.abs(z - wildC(z))); }
export function edge(z) { return wild(z) > 0.02 ? 124 : Math.abs(z - ringC(z)) < 70 && z > 0 ? 112 : 78; } // далі світ не насипано
// Кільце на в'їзді в місто: острів, навколо нього дві смуги одностороннього руху, з боків відходять вулиці.
// (u, t) — координати від центру: u впоперек траси, t уздовж. Їдуть проти годинникової стрілки, якщо дивитися згори
export const RING_R = 14, RING_LANE = 1.68;
export const ringC = (z) => Math.round((z - CITY_Z + 360) / CITY_PERIOD) * CITY_PERIOD + CITY_Z - 360;
const ringK = new Map(), slopeAt = (c) => { let v = ringK.get(c); if (!v) { const d = roadDX(c); ringK.set(c, v = [d, Math.hypot(1, d)]); } return v; };
export function ringUT(x, z, c = ringC(z)) { const [d, k] = slopeAt(c), u = roadU(x, z); return [u, d * u + k * (z - c)]; }
export function ringXZ(u, t, c) { const [d, k] = slopeAt(c), z = c + (t - d * u) / k; return [toWorldX(u, z), z]; }
export const ringNear = (z, r = 66) => z > 0 && Math.abs(z - ringC(z)) < r;
// Відстань до осі найближчої проїзної частини, наче дорога звичайна (край на ROAD_HALF)
function ringA(u, t) {
  const R = Math.hypot(u, t), ar = Math.abs(R - RING_R) * ROAD_HALF / 4; if (R < RING_R) return ar;
  const lim = 2.9 * (1 - smooth(17.5, 22, R)), am = Math.max(Math.min(Math.abs(u), Math.abs(t)), lim), h = Math.max(0, 1 - Math.abs(am - ar) / 3); return Math.max(0, Math.min(am, ar) - h * h * 0.75 * smooth(2.5, 4, Math.min(am, ar)));
}
export function roadGap(x, z) { if (!ringNear(z)) return Math.abs(sideU(x, z)); const [u, t] = ringUT(x, z); return ringA(u, t); }
// Шлях наскрізь через кільце для кожного напрямку: таблиця за z. u — де їхати, more — на скільки шлях довший за пряму
const TAB = new Map(), TN = 25, TS = 0.25, T0 = 18.1, T1 = RING_R * Math.SQRT1_2;
function ringTab(z) {
  if (z < 0) return null; const c = ringC(z); if (Math.abs(z - c) >= TN) return null; let T = TAB.get(c); if (T) return T;
  const [d, k] = slopeAt(c), n = TN / TS * 2 + 1, mk = (dir) => { // dir -1: їдемо вздовж +z правим боком
    const Z = [], U = [], L = []; let l = 0, p = null; for (let t = -40; t <= 40; t += 0.05) { const a = Math.abs(t), b = a >= T0 ? 0 : a > T1 ? T0 - a : Math.sqrt(RING_R * RING_R - t * t) - 1.68, u = dir * (1.68 + Math.max(0, b)), q = (t - d * u) / k; if (p) l += Math.hypot(t - p[0], u - p[1]); p = [t, u]; Z.push(q); U.push(u); L.push(l); }
    const u = new Float32Array(n), m = new Float32Array(n); let j = 0; for (let i = 0; i < n; i++) { const q = -TN + i * TS; while (Z[j + 1] < q) j++; const f = (q - Z[j]) / (Z[j + 1] - Z[j]); u[i] = U[j] + (U[j + 1] - U[j]) * f; m[i] = L[j] + (L[j + 1] - L[j]) * f - q * k; }
    const m0 = m[0]; for (let i = 0; i < n; i++) m[i] -= m0; return { u, m }; }, A = mk(-1), B = mk(1);
  T = { u: [A.u, B.u], m: [A.m, B.m], at(tab, z, dir) { const q = clamp((z - c + TN) / TS, 0, n - 1.001), i = Math.floor(q), f = q - i, v = tab[dir > 0 ? 1 : 0]; return v[i] + (v[i + 1] - v[i]) * f; } }; TAB.set(c, T); return T;
}
export function laneMore(z, dir) { const T = ringTab(z); return T ? T.at(T.m, z, dir) : z > 0 && z - ringC(z) >= TN ? ringEnd(z, dir) : 0; }
const ringEnd = (z, dir) => { if (z - ringC(z) > 200) return 0; const T = ringTab(ringC(z)), v = T.m[dir > 0 ? 1 : 0]; return v[v.length - 1]; };
export function laneSlope(z, dir) { const h = 0.2; return (toWorldX(laneU(z + h, dir, 0), z + h) - toWorldX(laneU(z - h, dir, 0), z - h)) / (2 * h); } // нахил шляху у світі, разом із поворотом траси
export function flatU(u, z) { const T = ringTab(z); if (!T) return u; const s = u < 0 ? -1 : 1, b = Math.abs(T.at(T.u, z, s)) - 1.68; return s * Math.max(0, Math.abs(u) - b); } // ніби кільця нема
export function ringCap(z, dz, v, max = 6.3) { if (!ringNear(z, 120)) return v; const d = (ringC(z) - z) * dz * slopeAt(ringC(z))[1]; return d < -17 ? v : Math.min(v, Math.sqrt(max * max + 2.6 * Math.max(0, d - 20))); }
const hump = (t) => (t > -1 && t < 1 ? (1 - t * t) * (1 - t * t) : 0);
export const SUMMIT = [70, -20], RAMPS = [[-62, -70], [-88, 10], [-50, 60]];
// Вісь ґрунтівки: ліворуч через гору, праворуч понад озером
export function trailU(z, side) {
  const d = z - wildC(z);
  return side > 0 ? 70 * smooth(-262, -140, d) * (1 - smooth(55, 165, d)) : -17 * smooth(-232, -185, d) * (1 - smooth(215, 258, d));
}
export function trailDist(u, z) { // відстань до найближчої ґрунтівки; поза нею 99
  if (wild(z) <= 0) return 99; const s = u >= 0 ? 1 : -1, d = z - wildC(z); if (s > 0 ? d < -262 || d > 165 : d < -232 || d > 258) return 99;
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
  const c = wildC(z), d = z - c, a = Math.abs(u); if (trailDist(u, z) < 4.6 || riverDist(u, d) < 8) return true;
  if (u < 0) return d > -246 && d < 142 && a > shoreU(z) - 3 && a < 117; return Math.hypot(u - SUMMIT[0], d - SUMMIT[1]) < 13;
}
// Рельєф диких місць поверх звичайного узбіччя. o уже заповнено звичайною дорогою
function shapeWild(x, z, u, a, k, o) {
  const c = wildC(z), d = z - c, base = roadY(z), L = waterY(c), td = trailDist(u, z), on = 1 - smooth(2.1, 4.9, td); let h, depth, ice = 0;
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
// Повз ліс і села дорога різна: десь чистий асфальт, десь давно не чищено
export function clean(z) { return z < 300 ? 0 : Math.max(smooth(0.6, 0.7, noise1(z / 150, 41)), 0.8 * smooth(1, 3, widen(z)), 0.92 * (1 - smooth(48, 90, Math.abs(z - ringC(z))))) * (1 - city(z)); }
export function deep(z) { return z < 300 ? 0 : smooth(0.6, 0.72, noise1(z / 130, 47)) * (1 - clean(z)) * (1 - city(z)) * (1 - 0.7 * village(z)); }
// Світлофори міста: стоп-лінії для z у межах міста, і фаза спільна для обох напрямків: 0 зелене, 1 жовте, 2 червоне
export function stopLines(z) { const c = Math.round((z - CITY_Z) / CITY_PERIOD) * CITY_PERIOD + CITY_Z, i = Math.round((c - 20) / 40); return [i * 40 + 36, (i + 4) * 40 + 36, (i - 3) * 40 + 36]; }
// Найближча зупинка попереду (автобуси їдуть уздовж +z): павільйони розставляє city.js у кварталах n = ±2, ±7
export function busStop(z) { for (let i = Math.floor((z - 34) / 40), k = 0; k < 3; k++, i++) { const s = i * 40 + 34, zc = i * 40 + 20, n = i - Math.round((Math.round((zc - CITY_Z) / CITY_PERIOD) * CITY_PERIOD + CITY_Z - 20) / 40); if (s > z && Math.abs(n) % 5 === 2 && city(zc) > 0.5) return s; } return null; }
export function signal(t) { const p = t % 34; return p < 20 ? 0 : p < 23 ? 1 : p < 33 ? 2 : 1; }
// Перемети: ділянки, де колію замело
export function drift(z) { return z < 240 ? 0 : Math.max(smooth(0.65, 0.82, noise1(z / 23, 11)) * (1 - 0.6 * village(z)) * (1 - clean(z)), 0.85 * deep(z)) * (1 - city(z)); }
// Чисте місце, щоб поставити машину: не в переметі й не на льоду
export function clearSpot(z) { for (let k = 0; k < 400; k += 2) if (drift(z + k) < 0.05 && drift(z + k + 6) < 0.05 && iceAt(z + k) < 0.1) return z + k; return z; }
export function iceAt(z) { return z < 220 ? 0 : smooth(0.68, 0.84, noise1(z / 31, 29)) * (1 - 0.75 * city(z)) * (1 - 0.9 * clean(z)); }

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
  if (!b && make) blocks.set(k, b = { cut: new Float32Array(BN * BN), pack: new Float32Array(BN * BN), z: bj * BL });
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
const B0 = (c) => Math.floor(c / BN) * BN;
const virgin = { h: 0, depth: 0 };
// Вдавити сніг у точці до висоти y; повертає, скільки метрів снігу знято
export function press(x, z, y, pack) {
  const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), B = block(Math.floor(ci / BN), Math.floor(cj / BN), true), n = (cj - B0(cj)) * BN + ci - B0(ci);
  const s = untouched((ci + 0.5) * CELL, (cj + 0.5) * CELL, virgin), c = Math.min(s.h - y, s.depth * 0.94), d = c - B.cut[n];
  if (d <= 0) return 0; B.cut[n] = c; if (pack > B.pack[n]) B.pack[n] = pack; return d;
}
// Насипати відкинутий сніг
export function pile(x, z, d) {
  const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), B = block(Math.floor(ci / BN), Math.floor(cj / BN), true), n = (cj - B0(cj)) * BN + ci - B0(ci);
  if (B.pack[n] < 0.3) B.cut[n] = Math.max(B.cut[n] - d, -0.22);
}
export function forget(z) { for (const [k, b] of blocks) if (Math.abs(b.z - z) > 400) { blocks.delete(k); lastK = NaN; lastB = undefined; } }
export function clearTraces() { blocks.clear(); lastK = NaN; lastB = undefined; }

const out = { h: 0, depth: 0, rut: 0, ice: 0, u: 0, drift: 0 };
// Поверхня снігу: h — видима висота, depth — скільки пухкого снігу над твердим.
export function surface(x, z, o = out) {
  untouched(x, z, o); const t = traceAt(x, z);
  o.cut = t.cut; o.pack = t.pack;
  if (t.cut !== 0 || t.pack !== 0) { o.h -= t.cut; o.depth = Math.max(0, o.depth - t.cut) * (1 - 0.88 * t.pack); }
  return o;
}
export function untouched(x, z, o) {
  const u0 = roadU(x, z), e = widen(z), a0 = Math.abs(u0), rg = ringNear(z) ? ringUT(x, z) : null, a = rg ? ringA(rg[0], rg[1]) : e > 0 ? (a0 < ROAD_HALF + e ? Math.min(a0, Math.max(ROAD_HALF - 0.4, a0 - e)) : a0 - e) : a0, u = u0 < 0 ? -a : a;
  const base = roadY(z);
  const dr = drift(z), ct = city(z), cb = Math.max(ct, clean(z)), wl = a > 3 ? wild(z) : 0, gate = wl > 0 ? 1 - wl * (1 - smooth(2.6, 4.4, trailDist(u, z))) : 1; o.trail = 0; // gate: з'їзд на ґрунтівку, валу там немає
  // Почищена вулиця: асфальт, місцями сіра каша й тонкий сніг біля країв
  const bare = cb > 0 && a < 4.6 ? cb * (1 - 0.85 * smooth(0.62, 0.78, noise2(x * 0.35, z * 0.16))) * (1 - smooth(2.7, 3.4, a)) : 0; o.bare = bare;
  const off = smooth(ROAD_HALF - 0.25, ROAD_HALF + 0.75, a);
  let rut = 0, depth, h;
  if (a < 4.6) {
    rut = (e > 0 ? Math.max(rutMask(u0, z) * (a0 < 3.3 ? 1 : 0), a0 > 3.3 ? rutMask(a0 - LANE_W, z) * smooth(2.4, 3.3, e) : 0) : rutMask(u, z)) * (1 - 0.85 * dr) * (1 - off);
    depth = 0.075 * (1 - rut) + dr * (0.11 + 0.09 * noise2(x * 0.7, z * 0.7));
    depth *= 1 - 0.9 * bare; h = -0.06 * rut * (1 - cb) + dr * 0.1 * noise2(x * 0.45 + 7, z * 0.45) + 0.02 * (1 - 0.85 * cb) * noise2(x * 2.3, z * 2.3) - 0.012 * u * u * 0.4;
  } else { depth = 0.2; h = -0.1; }
  if (off > 0) {
    // Вал від грейдера, далі кювет і поле/ліс
    const n = noise1(z / 6 + (u > 0 ? 50 : 0), 5);
    const bank = gate * (0.28 + 0.34 * n) * (1 - 0.55 * ct) * Math.exp(-Math.pow((a - 4.15) / 0.62, 2));
    const vil = village(z);
    const ditch = -0.42 * gate * (1 - Math.max(vil * 0.8, ct)) * Math.exp(-Math.pow((a - 5.9) / 1.0, 2));
    const far = smooth(5.5, 11, a) * (1 - 0.96 * ct);
    const hills = far * ((noise2(x * 0.09, z * 0.09) - 0.4) * 0.9 + (noise2(x * 0.021 + 9, z * 0.021) - 0.35) * 5.5 * smooth(9, 50, a) * (1 - 0.8 * vil));
    const lumps = (noise2(x * 0.9, z * 0.9) - 0.5) * 0.16 + (noise2(x * 2.7, z * 2.7) - 0.5) * 0.05 * (1 - 0.4 * ct);
    h = h * (1 - off) + off * (bank + ditch + hills + lumps + 0.12);
    // Тверда земля лежить під валом рівно, тож увесь вал пухкий: у нього можна врізатись і просісти
    depth = depth * (1 - off) + off * ((0.36 + 0.14 * n) * (1 - 0.6 * ct) * (0.25 + 0.75 * gate) + bank + lumps);
  }
  if (rg) { const R = Math.hypot(rg[0], rg[1]); if (R < 9) h += 0.55 * (1 - smooth(3, 9, R)); }
  o.h = base + h; o.depth = clamp(depth, 0, 1.15); o.rut = rut; o.u = u0; o.s = u; o.drift = dr;
  o.ice = iceAt(z) * (0.35 + 0.65 * rut) * (1 - dr) * (1 - off);
  if (wl > 0 && a > 4.6) shapeWild(x, z, u, a, wl * smooth(5.2, 9, a), o);
  o.depth = clamp(o.depth, 0, 1.15); return o;
}
export function height(x, z) { return surface(x, z, out).h; }

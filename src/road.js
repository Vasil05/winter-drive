// Опис світу як функцій від координат. Фізика й графіка беруть висоту звідси,
// тому колесо їде точно по тій колії, яку видно.
// Машина їде в бік +z, вліво = +x. u — відстань упоперек дороги від осі (метри).
import { noise1, noise2, smooth, clamp } from './noise.js';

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
export function roadY(z) { return 2.8 * Math.sin(z * 0.0113 + 2.2) + 0.6 * Math.sin(z * 0.041 + 1) - 2.8 * Math.sin(2.2) - 0.6 * Math.sin(1); }
export function roadU(x, z) { const d = roadDX(z); return (x - roadX(z)) / Math.sqrt(1 + d * d); }
export function toWorldX(u, z) { const d = roadDX(z); return roadX(z) + u * Math.sqrt(1 + d * d); }

// 0 — ліс, 1 — дачне селище
export function village(z) {
  const c = Math.round((z - 420) / VILLAGE_PERIOD) * VILLAGE_PERIOD + 420;
  return z < -200 ? 0 : 1 - smooth(110, 170, Math.abs(z - c));
}
// Місто 90-х: кожні 3 км, між селищами. 1 — вулиця, 0 — траса
export const CITY_Z = 1080, CITY_PERIOD = 3000;
export function city(z) { const c = Math.round((z - CITY_Z) / CITY_PERIOD) * CITY_PERIOD + CITY_Z; return z < 0 ? 0 : 1 - smooth(255, 300, Math.abs(z - c)); }
// Перемети: ділянки, де колію замело
export function drift(z) { return z < 240 ? 0 : smooth(0.65, 0.82, noise1(z / 23, 11)) * (1 - 0.6 * village(z)) * (1 - city(z)); }
// Чисте місце, щоб поставити машину: не в переметі й не на льоду
export function clearSpot(z) { for (let k = 0; k < 400; k += 2) if (drift(z + k) < 0.05 && drift(z + k + 6) < 0.05 && iceAt(z + k) < 0.1) return z + k; return z; }
export function iceAt(z) { return z < 220 ? 0 : smooth(0.68, 0.84, noise1(z / 31, 29)) * (1 - 0.75 * city(z)); }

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
  const u = roadU(x, z), a = Math.abs(u);
  const base = roadY(z);
  const dr = drift(z), ct = city(z);
  // Почищена вулиця: асфальт, місцями сіра каша й тонкий сніг біля країв
  const bare = ct > 0 && a < 4.6 ? ct * (1 - 0.85 * smooth(0.62, 0.78, noise2(x * 0.35, z * 0.16))) * (1 - smooth(2.7, 3.4, a)) : 0; o.bare = bare;
  const off = smooth(ROAD_HALF - 0.25, ROAD_HALF + 0.75, a);
  let rut = 0, depth, h;
  if (a < 4.6) {
    rut = rutMask(u, z) * (1 - 0.85 * dr) * (1 - off);
    depth = 0.075 * (1 - rut) + dr * (0.11 + 0.09 * noise2(x * 0.7, z * 0.7));
    depth *= 1 - 0.9 * bare; h = -0.06 * rut * (1 - ct) + dr * 0.1 * noise2(x * 0.45 + 7, z * 0.45) + 0.02 * (1 - 0.85 * ct) * noise2(x * 2.3, z * 2.3) - 0.012 * u * u * 0.4;
  } else { depth = 0.2; h = -0.1; }
  if (off > 0) {
    // Вал від грейдера, далі кювет і поле/ліс
    const n = noise1(z / 6 + (u > 0 ? 50 : 0), 5);
    const bank = (0.28 + 0.34 * n) * (1 - 0.55 * ct) * Math.exp(-Math.pow((a - 4.15) / 0.62, 2));
    const vil = village(z);
    const ditch = -0.42 * (1 - Math.max(vil * 0.8, ct)) * Math.exp(-Math.pow((a - 5.9) / 1.0, 2));
    const far = smooth(5.5, 11, a) * (1 - 0.96 * ct);
    const hills = far * ((noise2(x * 0.09, z * 0.09) - 0.4) * 0.9 + (noise2(x * 0.021 + 9, z * 0.021) - 0.35) * 5.5 * smooth(9, 50, a) * (1 - 0.8 * vil));
    const lumps = (noise2(x * 0.9, z * 0.9) - 0.5) * 0.16 + (noise2(x * 2.7, z * 2.7) - 0.5) * 0.05 * (1 - 0.4 * ct);
    h = h * (1 - off) + off * (bank + ditch + hills + lumps + 0.12);
    // Тверда земля лежить під валом рівно, тож увесь вал пухкий: у нього можна врізатись і просісти
    depth = depth * (1 - off) + off * ((0.36 + 0.14 * n) * (1 - 0.6 * ct) + bank + lumps);
  }
  o.h = base + h; o.depth = clamp(depth, 0, 1.15); o.rut = rut; o.u = u; o.drift = dr;
  o.ice = iceAt(z) * (0.35 + 0.65 * rut) * (1 - dr) * (1 - off);
  return o;
}
export function height(x, z) { return surface(x, z, out).h; }

// Головна дорога «Мости — Рівне — Обарів» як функції від z: вісь, висота, ширина, села, місто, погода на асфальті.
// Машина їде в бік +z, вліво = +x. u — відстань упоперек дороги від осі (метри). Решту доріг описує net.js.
import { noise1, smooth, clamp } from './noise.js';

export const ROAD_HALF = 3.35, START_Z = 185, Z0 = 60, Z1 = 4300; // Z0..Z1 — де головна дорога є; далі її підхоплюють дороги з net.js
// Сітка рахує цілий ряд точок з однаковим z, тому дві останні відповіді тримаємо напоготові
const memo = (f) => { const M = new Float64Array([NaN, 0, NaN, 0]); let n = 0; return (z) => { if (z === M[0]) { n = 2; return M[1]; } if (z === M[2]) { n = 0; return M[3]; } const k = n; n = 2 - k; M[k + 1] = f(z); M[k] = z; return M[k + 1]; }; };
// Вісь дороги: сума синусоїд. Повороти від плавних до R≈90 м.
const W = [[72, 0.0083, 0.4], [6.5, 0.029, 1.7], [30, 0.0046, 2.1]]; export const AXIS = W;
const X0 = W.reduce((s, [a, k, p]) => s + a * Math.sin(p), 0);
export const roadX = memo((z) => { let x = -X0; for (const [a, k, p] of W) x += a * Math.sin(k * z + p); return x; });
export const roadDX = memo((z) => { let d = 0; for (const [a, k, p] of W) d += a * k * Math.cos(k * z + p); return d; });
export function roadDDX(z) { let d = 0; for (const [a, k, p] of W) d -= a * k * k * Math.sin(k * z + p); return d; }
export function curvature(z) { const d = roadDX(z); return roadDDX(z) / Math.pow(1 + d * d, 1.5); }
const hill0 = (z) => 2.8 * Math.sin(z * 0.0113 + 2.2) + 0.6 * Math.sin(z * 0.041 + 1) - 2.8 * Math.sin(2.2) - 0.6 * Math.sin(1);
export const roadY = memo((z) => hill0(z) * (1 - 0.75 * wild(z)));
export function roadU(x, z) { const d = roadDX(z); return (x - roadX(z)) / Math.sqrt(1 + d * d); }
export function toWorldX(u, z) { const d = roadDX(z); return roadX(z) + u * Math.sqrt(1 + d * d); }
// 4 смуги: у місті (вся Соборна) і на широкій ділянці біля гори. widen — на скільки ширша кожна половина (0 або 3.36 м). Узбіччя, ліс і з'їзди відсуваються разом із краєм
export const LANE_W = 3.36;
// Соборна по кварталах: [від, до, смуг]. Квартал — 40 м, 0 — майдан. Щоб десь звузити до двох смуг, розбий рядок, наприклад [-12, -6, 4], [-6, -3, 2], [-3, 13, 4]
export const SOBORNA = [[-13, 14, 4]];
const four = (z) => { let k = 0; for (const [a, b, n] of SOBORNA) if (n > 2) { const p = CITY_Z + a * 40, q = CITY_Z + b * 40; k = Math.max(k, smooth(p - 18, p + 20, z) * (1 - smooth(q - 50, q, z))); } return k; };
export const widen = memo((z) => LANE_W * Math.max(four(z), smooth(WILD_Z - 545, WILD_Z - 480, z) * (1 - smooth(WILD_Z - 20, WILD_Z + 45, z))));
// s — відстань від осі, ніби дорога звичайна: з неї беруть вал, кювет, ліс, гору й озеро
export function sideX(s, z) { return toWorldX(s + Math.sign(s) * widen(z), z); }
export function sideU(x, z) { const u = roadU(x, z), a = Math.abs(u) - widen(z); return a > 0 ? Math.sign(u) * a : 0; }
export function laneU(z, dir, lane = 1) { return dir * (1.68 + lane * widen(z)); } // dir: -1 наша смуга, 1 зустрічна; lane: 0 внутрішня, 1 зовнішня

// 0 — ліс, 1 — дачне селище
export const VILLAGES = [[420, 'Мости'], [2330, 'Городок'], [3800, 'Обарів']];
export const villageAt = (z) => VILLAGES.reduce((a, b) => (Math.abs(b[0] - z) < Math.abs(a[0] - z) ? b : a));
export function village(z) { let v = 0; for (const [c] of VILLAGES) v = Math.max(v, 1 - smooth(110, 170, Math.abs(z - c))); return v; }
// Рівне: кілометр Соборної. 1 — вулиця, 0 — траса
export const CITY_Z = 1500;
export function city(z) { return 1 - smooth(455, 500, Math.abs(z - CITY_Z)); }
// Дике місце: ліворуч гора з ґрунтівкою через вершину, праворуч замерзле озеро, а дорогу перетинає річка
export const WILD_Z = 3150, WILD_HALF = 330;
export const wildC = () => WILD_Z;
export function wild(z) { return 1 - smooth(270, WILD_HALF, Math.abs(z - WILD_Z)); }
export function edge(z) { return wild(z) > 0.02 ? 124 : 78; } // далі від головної дороги світ насипано лише рідкою сіткою
// Кільце на в'їзді в місто: RING_R — вісь кругової проїзної частини, CUT — звідки починаються плавні з'їзди
export const RING_Z = 880, RING_R = 32, RING_HALF = 4.3, CUT = 78;
export const ringNear = (z, r = 100) => Math.abs(z - RING_Z) < r;
// Повз ліс і села дорога різна: десь чистий асфальт, десь давно не чищено
export function clean(z) { return z < 300 ? 0 : Math.max(smooth(0.6, 0.7, noise1(z / 150, 41)), 0.8 * smooth(1, 3, widen(z)), 0.92 * (1 - smooth(90, 130, Math.abs(z - RING_Z)))) * (1 - city(z)); }
export function deep(z) { return z < 300 ? 0 : smooth(0.6, 0.72, noise1(z / 130, 47)) * (1 - clean(z)) * (1 - city(z)) * (1 - 0.7 * village(z)); }
// Світлофори міста: стоп-лінії, і фаза спільна для обох напрямків: 0 зелене, 1 жовте, 2 червоне. n — номер кварталу від майдану
export const LIGHTS = [-7, -3, 0, 5, 9], blockN = (z) => Math.floor(z / 40) - Math.floor(CITY_Z / 40);
const STOP = LIGHTS.map((n) => (n + Math.floor(CITY_Z / 40)) * 40 + 36);
export function stopLines() { return STOP; }
export function signal(t) { const p = t % 34; return p < 20 ? 0 : p < 23 ? 1 : p < 33 ? 2 : 1; }
// Перемети: ділянки, де колію замело
export function drift(z) { return z < 240 ? 0 : Math.max(smooth(0.65, 0.82, noise1(z / 23, 11)) * (1 - 0.6 * village(z)) * (1 - clean(z)), 0.85 * deep(z)) * (1 - city(z)); }
export function iceAt(z) { return z < 220 ? 0 : smooth(0.68, 0.84, noise1(z / 31, 29)) * (1 - 0.75 * city(z)) * (1 - 0.9 * clean(z)); }
// Чисте місце, щоб поставити машину: не в переметі, не на льоду й не посеред кільця
export function clearSpot(z) { z = clamp(z, Z0 + 20, Z1 - 60); if (Math.abs(z - RING_Z) < CUT + 6) z = RING_Z + CUT + 8; for (let k = 0; k < 400 && z + k < Z1 - 20; k += 2) if (drift(z + k) < 0.05 && drift(z + k + 6) < 0.05 && iceAt(z + k) < 0.1) return z + k; return z; }

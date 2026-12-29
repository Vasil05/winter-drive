// Світ шматками по 40 м: спершу поруч, потім далі; позаду зникають. Головна дорога дає широкі смуги землі, решта доріг — стрічки (paths з net.js).
import * as THREE from 'three';
import { PHONE, CAST } from './phone.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surface, softTrace, isFresh, settle, CUT, height, roadDX, toWorldX, sideX, widen, wild, wildTaken, trailDist, trailMark, curvature, village, villageAt, city, ringNear, Z0, Z1 } from './road.js';
import { gather, near, paths, byName, ringC, ARMS, at, field, fieldGrid } from './net.js';
import { floorLight, spill, depthIn, daylight } from './tunnel.js';
import { Along } from './along.js';
import { rng, noise2, clamp, lerp, smooth, hash2 } from './noise.js';
import { HEAD, HEAD_GLSL } from './light.js';
import * as T from './textures.js';
import { City } from './city.js';
import { groundMaterial } from './ground.js';
import { pane } from './walls.js';
import { PROP, SNOW, block, paint, propMaterial } from './props.js';
import { Wild } from './wild.js';
import { Ring } from './ring.js';
import { Patch } from './patch.js';

const LEN = 40;
export const NAMES = ['Мости', 'Городок', 'Обарів'];
// Поперечні точки сітки: густо на дорозі, рідко в лісі
const US = (() => { const a = []; for (let u = 0; u < 5.6; u += 0.115) a.push(u); for (let u = 5.75; u < 8.4; u += 0.19) a.push(u); let s = 0.3; for (let u = 8.6; u < 80; u += s) { a.push(u); s = Math.min(u < 34 ? 2.2 : 6, s * 1.13); } a.push(82, 93, 106, 122); return [...a.slice(1).reverse().map((v) => -v), ...a]; })();
// Дикі місця: там їздять по всій ширині, тож і поза дорогою крок не більший за метр
const UW = (() => { const a = US.filter((u) => u >= 0 && u < 8.4); let s = 0.3; for (let u = 8.6; u < 126; u += s) { a.push(u); s = Math.min(1.02, s * 1.13); } a.push(127, 137, 149, 164); return [...a.slice(1).reverse().map((v) => -v), ...a]; })();
const NEAR = 11;
// Стрічки інших доріг: UR — їздять по снігу (густо), UH — чиста широка траса, UF — далекий вигляд
const both = (a) => [...a.slice(1).reverse().map((v) => -v), ...a], grow = (a, s, k, m, end) => { for (let u = a.at(-1) + s; u < end; u += s) { a.push(u); s = Math.min(m, s * k); } a.push(end); return a; };
// Далі за край смуги EDGE сітка ще три стовпчики спускається до рідкої землі вдалині: поле не обривається уступом
const EDGE = 46, HEM = [55, 65, 79], hem = (a) => a.concat(HEM);
const UR = both(hem(grow(grow(US.filter((u) => u >= 0 && u < 8.4), 0.3, 1.16, 2.2, 32), 2.6, 1.3, 5, EDGE))), UH = both(hem(grow(grow(Array.from({ length: 41 }, (_, i) => i * 0.24), 0.35, 1.22, 2.2, 32), 2.6, 1.3, 5, EDGE))), UF = both(hem([0, 1.7, 3.3, 4.2, 5.2, 6.6, 7.6, 8.8, 11, 15, 20, 27, 36, EDGE]));
// Висота такої облямівки: t — 0 на краю, 1 наприкінці; f — чи там уже інша дорога
const hang = (x, z, h, t, f) => (h + (field(x, z) - h) * Math.min(1, 1.5 * t)) - (t > 0.99 ? 6.5 : 0.8 * t) - 9 * f;
const sideTrail = (u, z) => { const a = Math.abs(u) - widen(z); return a > 0 ? Math.sign(u) * a : 0; };
// Чи зайнято місце іншою дорогою: дерево там не стане
export function taken(x, z, own, s, gap) { const N = gather(x, z); for (let k = 0; k < N.n; k++) { const c = N.c[k]; let me = c.p === own; if (me && own) { let g = Math.abs(c.s - s); if (own.closed) g = Math.min(g, own.len - g); me = g < 26; } if (me) { if (c.e < 0.8) return true; } else if (c.e < gap || c.e < N.c[0].e + 0.01 && k === 0) return true; } return false; }
const covered = (x, z) => { const N = gather(x, z); if (!N.n) return false; const c = N.c[0]; return !c.p?.tun[c.i] && c.d < 80; };
// Сітки доріг перекривають одна одну. У кожній точці видно ту, чий край найближче, решта пірнає під неї. Щоб не лишалося ям, сітка пірнає
// лише там, де чужа справді є (cover) і де вона вже ближча з запасом на власний крок gap: тоді трикутники господаря ніколи не втоплено.
// Перевіряє node tools/test-ground.mjs
const side = (c) => { const p = c.p, K = p.K[c.i], r = p.tun[c.i] ? p.hw[c.i] + 1.35 : p.ext[c.i]; return (K * c.u > 0 ? Math.min(r, 0.97 / Math.abs(K)) : r) - c.d; }; // скільки сітки ще є вбік від точки
// Дороги, що продовжують цю за її кінцем: на такому стику земля не уривається
const away = (p, i) => { const k = i ? i - 1 : 1, x = p.X[k] - p.X[i], z = p.Z[k] - p.Z[i], l = Math.hypot(x, z); return [x / l, z / l]; }; // напрям від кінця i вглиб дороги
const ties = (p) => p.ties ??= [0, p.n - 1].map((i) => paths.filter((q) => q !== p && !q.closed && [0, q.n - 1].some((k) => { if (Math.hypot(q.X[k] - p.X[i], q.Z[k] - p.Z[i]) > 6) return false; const a = away(p, i), b = away(q, k); return a[0] * b[0] + a[1] * b[1] < -0.9; })));
const cover = (c, z) => { const p = c.p; if (!p) return Math.min((wild(z) > 0 ? 126 : 81) - Math.abs(c.u), z - 14, 4346 - z); if (c.out > 0) return -c.out; const m = side(c); if (p.closed) return m; const tail = c.s > p.len / 2, q = tail ? p.len - c.s : c.s; if (q > 9 || q >= m) return Math.min(m, q); let on = q; for (const t of ties(p)[+tail]) for (let k = 0; k < near.n; k++) if (near.c[k].p === t) on = Math.max(on, side(near.c[k])); return Math.min(m, on); };
// 0 — точка моя, 1 — чужа. own — моя дорога (null — головна), s — моє місце на ній, e — відстань до мого краю поперек дороги
function foreign(x, z, own, s, gap, e = 1e3) {
  const N = gather(x, z); let mine = e, other = 1e3; for (let k = 0; k < N.n; k++) { const c = N.c[k]; let me = c.p === own; if (me && own) { let g = Math.abs(c.s - s); if (own.closed) g = Math.min(g, own.len - g); me = g < 26; } if (me) mine = Math.min(mine, c.e + Math.min(0.8, c.over)); else if (c.e < other && cover(c, z) > gap) other = c.e; }
  if (other > 900) return 0; const d = mine - other, m = 2 * gap + 0.2; return d <= 0 ? 0 : d < m ? 0.05 * d / m : 0.05 + 0.95 * clamp((d - m) / 2.5, 0, 1); // поки сітки ще йдуть поруч, чужа вже на кілька сантиметрів вища, щоб не миготіли латками
}
// Світло ліхтарів траси, запечене в сніг: залежить від місця, а не від того, чия тут сітка. Кличемо одразу після foreign, near ще про цю точку.
// На кільці світять самі стовпи (ring.js): світло густішає під кожним і м'яко згасає в поле та вздовж з'їздів, без жодної межі
let posts; const ringGlow = (x, z) => { if (!posts) { const r = byName['Кільце']; posts = Array.from({ length: 8 }, (_, k) => at(r, r.len * (k + 0.5) / 8, 3.6)); } const [cx, cz] = ringC(), R = Math.hypot(x - cx, z - cz); if (R > 110) return 0; let v = 0; for (const q of posts) v += Math.pow(1 + ((q.x - x) ** 2 + (q.z - z) ** 2) / 115, -1.75); return 0.95 * (1 - Math.exp(-0.75 * v)) * (1 - smooth(60, 110, R)); };
const lit = (x, z) => { let v = ringGlow(x, z); for (let k = 0; k < near.n; k++) { const c = near.c[k], p = c.p, l = p ? p.light[c.i] : 0; if (!(l > 0) || l > 1.5) continue; const q = c.s / p.cl, w = l * (p.slip ? 1 : 0.2 + 0.8 * Math.exp(-(((q - Math.floor(q) - 0.5) * p.cl / 13) ** 2))) * Math.exp(-((Math.max(0, c.d - p.hw[c.i] * 0.6) / 7) ** 2)); v = p.slip ? 1 - (1 - v) * (1 - w) : Math.max(v, w); } return v; };
// Стик кільця з дорогою притрушено снігом: язики переметів поперек асфальту. Лише вигляд, кермуванню вони не заважають
const dusty = (s, x, z) => { const b = s.bare * (1 + (s.dry ?? 0)), v = b > 0 ? powder(x, z, s.rut) : 0; return s.drift + 0.12 * v - b * (1 - v); };
const powder = (x, z, rut) => { const [cx, cz] = ringC(); if (Math.abs(Math.hypot(x - cx, z - cz) - CUT) > 26) return 0; let v = 0; for (const a of ARMS) { const j = a.in.joint, dx = x - j.x, dz = z - j.z, t = dx * j.hx + dz * j.hz, u = dx * j.hz - dz * j.hx; if (Math.abs(t) > 14 || Math.abs(u) > 9) continue; const n = noise2(t * 0.55 + u * 0.16 + a.q * 9, u * 0.21), f = noise2(t * 1.7 + 5, u * 1.1 + a.q * 5); v = Math.max(v, Math.exp(-((t / 6.5) ** 2)) * smooth(0.3, 0.62, n * 0.75 + f * 0.25 + 0.2 * Math.exp(-((t / 2.2) ** 2)))); } return v * (1 - 0.45 * rut); };
// Крок сітки в кожному стовпчику: st — між рядами
const steps = new Map(), gaps = (U, st) => { const k = U.length + '_' + U[0] + '_' + U[1] + '_' + st; let g = steps.get(k); if (!g) steps.set(k, g = U.map((u, i) => Math.hypot(st, Math.max(u - (U[i - 1] ?? u), (U[i + 1] ?? u) - u)))); return g; };

export function retro(mat, k) { // світловідбивна плівка: світить туди, звідки прийшло світло
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, HEAD);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wq = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
      wq = instanceMatrix * wq;
      #endif
      vWp = (modelMatrix * wq).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;' + HEAD_GLSL)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * min(headlight(vWp) * ${k.toFixed(2)}, vec3(5.0));`);
  };
  mat.customProgramCacheKey = () => 'retro' + k; return mat;
}
const box = (w, h, d, x, y, z, c = 0xffffff, rz = 0, kind) => block(w, h, d, x, y, z, c, kind, rz);

function house(seed) {
  const r = rng(seed), w = 5.5 + r() * 3, d = 6 + r() * 4, h = 2.7 + r() * 0.7, rise = w * (0.36 + r() * 0.16);
  const [color, skin] = [[0x7f6a55, PROP.planks], [0x64785c, PROP.siding], [0x8c8274, PROP.planks], [0x587084, PROP.siding], [0x9a8a58, PROP.siding]][seed % 5], TRIM = 0xb9bcb6, wall = [], snow = [], panes = [], r2 = rng(seed + 50), add = (w, h, d, x, y, z, c, k, rz) => wall.push(box(w, h, d, x, y, z, c, rz, k)); r();
  for (const e of [-1, 1]) { add(w, h, 0.12, 0, h / 2, e * d / 2, color, skin); add(0.12, h, d, e * w / 2, h / 2, 0, color, skin); for (const q of [-1, 1]) add(0.17, h, 0.17, e * w / 2, h / 2, q * d / 2, TRIM, PROP.siding); }
  const sh = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, rise)]);
  for (const s of [-1, 1]) wall.push(paint(new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: false }).translate(0, h, s * d / 2 - 0.05), color, PROP.planks));
  add(w + 0.3, 0.6, d + 0.3, 0, 0.05, 0, 0x6a665e, PROP.concrete);
  const a = Math.atan2(rise, w / 2), sl = Math.hypot(rise, w / 2) + 0.55;
  for (const s of [-1, 1]) {
    const cx = s * (w / 4 + 0.17), cy = h + rise / 2 - 0.12;
    add(sl, 0.1, d + 0.9, cx, cy, 0, 0x4a4038, PROP.wood, -s * a);
    // шапка снігу на даху з м'яким нерівним краєм
    const g = new THREE.BoxGeometry(sl + 0.14, 0.34, d + 1.06, 12, 2, 22), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), e = Math.min(1, (sl / 2 + 0.07 - Math.abs(x)) / 0.35, (d / 2 + 0.53 - Math.abs(z)) / 0.35); if (y > 0) p.setY(i, y * (0.45 + 0.55 * Math.sqrt(Math.max(0, e))) + (noise2(x * 1.7 + seed * 9, z * 1.7) - 0.5) * 0.12); if (Math.abs(y) < 0.01) p.setX(i, x * 1.006); }
    g.rotateZ(-s * a); g.translate(cx + s * Math.sin(a) * 0.19, cy + Math.cos(a) * 0.2, 0); g.computeVertexNormals(); snow.push(paint(g, SNOW));
  }
  add(0.55, 1.5, 0.55, w * 0.2, h + rise * 0.75 + 0.35, d * 0.15, 0x74483a, PROP.brick); snow.push(box(0.66, 0.16, 0.66, w * 0.2, h + rise * 0.75 + 1.17, d * 0.15, SNOW));
  const win = (x, y, z, ry, on) => { panes.push(pane('double', 0, 0, r2, { w: 0.95, h: 1.2, lit: on, I: 1.0 + r2() * 0.5 }).rotateY(ry).translate(x, y, z)); const side = ry % Math.PI !== 0; for (const [a, b, p, q] of [[1.13, 0.09, 0, 0.64], [1.13, 0.09, 0, -0.64], [0.09, 1.28, 0.52, 0], [0.09, 1.28, -0.52, 0]]) add(side ? 0.06 : a, b, side ? a : 0.06, x + (side ? 0 : p), y + q, z + (side ? p : 0), TRIM, PROP.siding); snow.push(ry % Math.PI ? box(0.16, 0.08, 1.05, x, y - 0.63, z) : box(1.05, 0.08, 0.16, x, y - 0.63, z)); };
  for (const s of [-1, 1]) { for (const k of [-0.25, 0.25]) win(s * (w / 2 + 0.07), h * 0.55, d * k, s * Math.PI / 2, r() < 0.62); win(-w * 0.2, h * 0.55, s * (d / 2 + 0.07), s > 0 ? 0 : Math.PI, r() < 0.5); if (r() < 0.6) win(0, h + rise * 0.32, s * (d / 2 + 0.07), s > 0 ? 0 : Math.PI, r() < 0.4); }
  add(0.95, 2.05, 0.08, w * 0.24, 1.2, d / 2 + 0.07, 0x5a3a26, PROP.planks); snow.push(box(1.8, 0.2, 1.3, w * 0.24, 2.62, d / 2 + 0.6, SNOW)); add(1.7, 0.08, 1.2, w * 0.24, 2.48, d / 2 + 0.6, 0x4a4038, PROP.wood);
  for (const s of [-0.75, 0.75]) add(0.09, 2.4, 0.09, w * 0.24 + s, 1.25, d / 2 + 1.1, 0x6b5a48, PROP.wood);
  return { w, d, wall: mergeGeometries([...wall, ...snow]), panes: mergeGeometries(panes) };
}

const norm = (t, n, k, out, m) => { // нормаль вершини сітки за сусідами вздовж і впоперек; D — наскільки їх утоплено під чужу сітку, на світло це не впливає
  const { X, Y, Z, D, nu } = t, a = n - (k ? 1 : 0), b = n + (k < nu - 1 ? 1 : 0), e = t.off && (k <= t.k0 || k >= t.k1) ? t.step : 1, c = Math.max(k, n - e * nu), d = Math.min(X.length - nu + k, n + e * nu), ux = X[b] - X[a], uy = Y[b] + D[b] - Y[a] - D[a], uz = Z[b] - Z[a], vx = X[d] - X[c], vy = Y[d] + D[d] - Y[c] - D[c], vz = Z[d] - Z[c]; let x = vy * uz - vz * uy, y = vz * ux - vx * uz, z = vx * uy - vy * ux; const l = (y < 0 ? -1 : 1) / (Math.hypot(x, y, z) || 1); out[m] = x * l; out[m + 1] = y * l || 1; out[m + 2] = z * l; };
export class World {
  constructor(scene, trees, q) {
    this.scene = scene; this.q = q; this.job = null; this.near0 = null; this.trees = trees; this.chunks = new Map(); this.lamps = [];
    this.snow = groundMaterial();
    const lam = (o) => new THREE.MeshLambertMaterial(o);
    this.mPlain = propMaterial();
    this.houses = [1, 2, 3, 4, 5].map(house);
    // Паркан
    const f = []; for (let i = 0; i < 12; i++) { const hh = 1.15 + (i * 7 % 5) * 0.02; f.push(box(0.105, hh, 0.025, 0, hh / 2, -1.1 + i * 0.2, 0x7d6b55)); }
    const pk = f.map((g) => g); pk.push(box(0.05, 0.08, 2.4, 0.04, 0.35, 0, 0x5d5040), box(0.05, 0.08, 2.4, 0.04, 0.92, 0, 0x5d5040), box(0.12, 1.4, 0.12, 0.05, 0.6, -1.2, 0x4a4036));
    const cap = []; for (let i = 0; i < 12; i++) cap.push(box(0.10, 0.075, 0.14, 0, 1.185 + (i * 7 % 5) * 0.02, -1.1 + i * 0.2, SNOW)); cap.push(box(0.19, 0.14, 0.19, 0.05, 1.36, -1.2, SNOW));
    this.fence = mergeGeometries([...pk, ...cap]);
    // Стовп, ліхтар, віха
    const cyl = (a, b, h, y, c, s = 8) => paint(new THREE.CylinderGeometry(a, b, h, s).translate(0, y, 0), c);
    this.pole = mergeGeometries([cyl(0.09, 0.14, 8.6, 3.9, 0x4a4038), box(1.7, 0.1, 0.1, 0, 7.6, 0, 0x4a4038), ...[-0.75, 0, 0.75].map((x) => cyl(0.035, 0.045, 0.14, 7.72, 0x9aa79a, 6).translate(x, 0, 0)), box(1.7, 0.05, 0.12, 0, 7.67, 0, SNOW)]);
    this.arm = mergeGeometries([box(1.7, 0.06, 0.06, -0.85, 6.6, 0, 0x555a5e, -0.12), box(0.55, 0.1, 0.24, -1.75, 6.72, 0, 0x777c80)]);
    this.lampHead = box(0.4, 0.03, 0.17, -1.75, 6.655, 0); this.mLamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5.2, 1.9) }); this.mLampC = new THREE.MeshBasicMaterial({ color: new THREE.Color(6.6, 7.6, 9.2) });
    this.post = mergeGeometries([box(0.12, 1.25, 0.09, 0, 0.45, 0, 0xd6dade), box(0.125, 0.24, 0.095, 0, 0.83, 0, 0x101214), box(0.14, 0.07, 0.11, 0, 1.11, 0, SNOW)]);
    this.reflector = box(0.07, 0.15, 0.11, 0, 0.83, 0); this.mRefl = retro(new THREE.MeshLambertMaterial({ color: 0xffb27a }), 0.55); this.mReflW = retro(new THREE.MeshLambertMaterial({ color: 0xffffff }), 0.55);
    this.signPole = cyl(0.035, 0.035, 3, 1.2, 0x8a8f94, 6); this.mSign = {};
    for (const k of ['left', 'right', 'slip']) this.mSign[k] = this.signMat(T.signTex(k));
    this.nameMat = NAMES.map((n) => this.signMat(T.signTex('name', n)));
    this.town = new City(); this.wilds = new Wild(); this.ring = new Ring(this.town);
    this.wireM = lam({ color: 0x20242a }); this.along = new Along(this); this.main = new Map(); this.far = null; this.patch = new Patch(scene, this.snow, q.fine ?? 0);
  }
  signMat(t) { return retro(new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide }), 0.06); }
  // Скільки тримати навколо: попереду далі, позаду й збоку ближче
  update(x, z, force = false, fx = 0, fz = 1) { const now = performance.now() / 1000; this.town.tick(now % 1000); this.wilds.tick(now % 1000); this.px = x; this.pz = z; this.fx = fx; this.fz = fz;
    const Q = this.q, A = Q.ahead * LEN, LONG = PHONE ? 215 : A * 0.9, SIDE = PHONE ? 170 : A * 0.7, B = Math.max(70, Q.behind * LEN), rank = (cx, cz, r) => { const dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz), c = (dx * fx + dz * fz) / (d + 1); return (d - r) / (d < 90 ? 1 : B / A + (1 - B / A) * (0.5 + 0.5 * c)); }, aside = (cx, cz) => 0.6 * Math.abs((cx - x) * fz - (cz - z) * fx); // у черзі спершу те, що просто перед машиною, а не збоку
    if (force || !this.want || Math.hypot(x - this.wx, z - this.wz) > 6 || fx * this.wfx + fz * this.wfz < 0.94) { this.wx = x; this.wz = z; this.wfx = fx; this.wfz = fz; const W = []; // список бажаного: [ключ, черга]
      for (let i = Math.floor(Math.max(Z0 - 40, z - A) / LEN); i <= Math.floor(Math.min(Z1 + 39, z + A) / LEN); i++) { const cz = i * LEN + 20, r = rank(toWorldX(0, cz), cz, 0); if (r < A) W.push([i, r, r + aside(toWorldX(0, cz), cz)]); }
      for (const p of paths) for (let k = 0; k < p.nc; k++) { const m = Math.round((k + 0.5) * p.cl / p.ds), dx = p.X[m] - x, dz = p.Z[m] - z; if (dx > A || dx < -A || dz > A || dz < -A) continue; const r = p.tun[m] ? Math.min(rank(p.X[m], p.Z[m], 0), Math.max(Math.hypot(dx, dz), PHONE ? 0 : A * 0.4)) : rank(p.X[m], p.Z[m], 0), lim = p.dry[m] > 0.5 ? A : Math.min(A, p.long ? LONG : SIDE); if (r < lim) W.push([p.id * 1000 + k + 10000, r + (p.yard ? 25 : 0), r + (p.yard ? 25 : 0) + aside(p.X[m], p.Z[m])]); }
      W.sort((a, b) => a[2] - b[2]); this.want = W; const keep = new Set(W.map((w) => w[0])); for (const [k, c] of this.chunks) if (!keep.has(k) && rank(c.cx, c.cz, 45) > (c.p && !(c.p.dry[c.m] > 0.5) ? LONG : A)) { this.dispose(c); this.chunks.delete(k); } this.near0 = null; this.ground(x, z); }
    let ms = 2.5 - Math.min(1.3, this.patch.spent); const t = performance.now(), run = () => { let s; do s = this.job.it.next(); while (!s.done && performance.now() - t < ms); return s.done ? s.value : null; };
    if (force) { this.job = null; for (const [k, r] of this.want) { if (!this.chunks.has(k) && !PHONE && r > 240) continue; if (!this.chunks.has(k)) this.chunks.set(k, this.build(k)); const c = this.chunks.get(k); if (c.p && !c.fine && r < 75) { let q; const it = this.refine(c); do q = it.next(); while (!q.done); } } this.near0 = null; }
    else { // нове будується шматочками по 2,5 мс на кадр, щоб не було ривків. Спершу те, що під колесами
      // Час на густу сітку біля машини (patch.js) береться з тих самих 2,5 мс
      // На великій швидкості цього мало, і дорога з'являлася б на очах: що ближче найближча порожнеча, то більше часу на кадр
      const gap = this.want.find(([k]) => !this.chunks.has(k)); if (gap) ms += (PHONE ? 2.5 : 5) * clamp((0.85 - gap[1] / A) / 0.4, 0, 1); if (!PHONE) ms *= clamp((t - (this.seen ?? t)) / 16.7, 1, 2); this.seen = t; // рідші кадри будують більше, тож швидкість будови не залежить від частоти кадрів
      if (this.job && this.job.c && !this.chunks.has(this.job.k)) this.job = null;
      if (!this.job) for (const [k, r] of this.want) { const c = this.chunks.get(k); if (!c) { this.job = { k, it: this.steps(k) }; break; } if (c.p && !c.fine && r < (PHONE ? 105 : 150)) { this.job = { k, c, it: this.refine(c) }; break; } }
      if (this.job) { const v = run(); if (v) { if (!this.job.c) this.chunks.set(this.job.k, v); this.job = null; this.near0 = null; } } }
    this.detail();
  }
  // Земля вдалині: рідка сітка під стрічками, щоб схили й гори не висіли в порожнечі
  ground(x, z) { const G = fieldGrid, n = 25, ci = Math.round((x - G.x) / G.s), cj = Math.round((z - G.z) / G.s); if (this.gi === ci && this.gj === cj) return; this.gi = ci; this.gj = cj;
    if (!this.far) { const g = new THREE.BufferGeometry(), I = []; for (const a of ['position', 'normal']) g.setAttribute(a, new THREE.BufferAttribute(new Float32Array(n * n * 3), 3)); for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); } g.setIndex(I); this.far = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xaab4c0 })); this.far.frustumCulled = false; this.scene.add(this.far); }
    const P = this.far.geometry.attributes.position, M = this.far.geometry.attributes.normal, h = (n - 1) / 2; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const X = G.x + (ci + i - h) * G.s, Z = G.z + (cj + j - h) * G.s, y = field(X, Z), dx = (field(X + 20, Z) - field(X - 20, Z)) / 40, dz = (field(X, Z + 20) - field(X, Z - 20)) / 40, l = 1 / Math.hypot(dx, 1, dz); let c = 0; for (const [a, b] of [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]]) if (covered(X + a, Z + b)) c = 1; P.setXYZ(j * n + i, X, y - (c ? 5 + 20 * (1 - l) : 0.4), Z); M.setXYZ(j * n + i, -dx * l, l, -dz * l); }
    // Під дорогами рідка сітка мусить лежати нижче полотна (і в тунелі), інакше схил лягає просто на асфальт
    const R = G.s * 1.45, x0 = G.x + (ci - h) * G.s, z0 = G.z + (cj - h) * G.s, W = (n - 1) * G.s; for (const p of paths) { const st = Math.max(1, Math.round(9 / p.ds)); for (let k = 0; k < p.n; k += st) { const X = p.X[k] - x0, Z = p.Z[k] - z0; if (X < -R || Z < -R || X > W + R || Z > W + R) continue; const y = p.Y[k] - 3; for (let j = Math.max(0, Math.ceil((Z - R) / G.s)); j <= Math.min(n - 1, (Z + R) / G.s); j++) for (let i = Math.max(0, Math.ceil((X - R) / G.s)); i <= Math.min(n - 1, (X + R) / G.s); i++) { const d = Math.hypot(i * G.s - X, j * G.s - Z); if (d < R && P.getY(j * n + i) > y) P.setY(j * n + i, y); } } }
    P.needsUpdate = M.needsUpdate = true; }
  mirror(on) { for (const c of this.chunks.values()) for (const m of c.group.children) { if (m.userData.full) m.visible = !on; if (m.userData.ghost) { m.userData.seen = on; m.count = on ? m.instanceMatrix.count : 0; } } if (!on) { this.near0 = null; this.detail(); } } // у дзеркалі вистачає силуетів
  detail() { // далекі відрізки: рідша сітка снігу й без тіней, усе одно губляться в темряві. На заході тінь від дерева тягнеться на сотню метрів, тож тіні кидає все, що в колі CAST
    const [X, Z, R] = CAST.value; if (this.near0 && this.dusk === R > 0) return; this.near0 = true; this.dusk = R > 0;
    for (const c of this.chunks.values()) { const dx = c.cx - this.px, dz = c.cz - this.pz, f = dx * this.fx + dz * this.fz, far = Math.hypot(dx, dz) > (f > 0 ? 112 : 72) * (PHONE ? 0.7 : 1), dim = R > 0 ? Math.hypot(c.cx - X, c.cz - Z) > R + 70 : far; if (!c.p) c.ter.geo.setIndex(!far && c.ter.own || this.index(c.ter.rows, c.ter.nu, far, c.ter.k0, c.ter.k1, c.ter.step)); for (const m of c.group.children) { m.userData.sh ??= m.castShadow; m.castShadow = m.userData.sh && !dim; if (m.userData.full) m.visible = !far; if (m.userData.ghost) m.userData.seen = far; } }
  }
  index(rows, nu, far, k0 = 0, k1 = nu - 1, step = 1) { // спільні для всіх відрізків
    const k = (far ? 'far' : 'full') + nu + '_' + rows + '_' + step; if (this[k]) return this[k];
    if (!far && step > 1) { const I = [], q = (j, j2, n) => { const a = j * nu + n, b = j2 * nu + n; I.push(a, b, a + 1, a + 1, b, b + 1); }; for (let j = 0; j < rows - 1; j++) for (let n = k0; n < k1; n++) q(j, j + 1, n); for (let j = 0; j < rows - 1; j += step) for (let n = 0; n < nu - 1; n++) if (n < k0 || n >= k1) q(j, j + step, n); return this[k] = new THREE.BufferAttribute(new Uint32Array(I), 1); } const J = [], K = [], idx = [], sj = far ? 4 : 1, sk = far ? 2 : 1; for (let j = 0; j < rows; j += sj) J.push(j); for (let n = 0; n < nu; n += sk) K.push(n); if (J.at(-1) !== rows - 1) J.push(rows - 1); if (K.at(-1) !== nu - 1) K.push(nu - 1);
    for (let j = 0; j < J.length - 1; j++) for (let n = 0; n < K.length - 1; n++) { const a = J[j] * nu + K[n], b = J[j + 1] * nu + K[n], c = J[j] * nu + K[n + 1], d = J[j + 1] * nu + K[n + 1]; idx.push(a, b, c, c, b, d); }
    return this[k] = new THREE.BufferAttribute(new Uint32Array(idx), 1);
  }
  near(x, z) { // перешкоди поруч для фізики
    const o = []; for (const c of this.chunks.values()) if (Math.abs(c.cx - x) < 72 && Math.abs(c.cz - z) < 72 || !c.p && Math.abs(c.cz - z) < 40) for (const q of c.obs) if (Math.abs(q[0] - x) < 34 && Math.abs(q[1] - z) < 34) o.push(q); return o;
  }
  scrap(T) { const own = T.own; this.patch.forget(T); T.geo.setIndex(own ?? null); /* решта індексів спільні */ T.geo.dispose(); }
  dispose(c) { this.scene.remove(c.group); this.scrap(c.ter); c.own.forEach((g) => g.dispose()); c.group.traverse((o) => o.isInstancedMesh && o.dispose()); this.lamps = this.lamps.filter((l) => l.c !== c); }
  build(k) { const it = this.steps(k); let s; do s = it.next(); while (!s.done); this.near0 = null; return s.value; }
  *steps(k) {
    const c = { group: new THREE.Group(), obs: [], wood: [], walls: [], own: [], key: k }, g = c.group;
    if (k >= 10000) { // шматок стрічки
      const p = c.p = paths[Math.floor(k / 1000) - 10], i = c.i = k % 1000; c.s0 = i * p.cl; c.m = Math.round((i + 0.5) * p.cl / p.ds); c.cx = p.X[c.m]; c.cz = p.Z[c.m];
      yield* this.ribbon(c, false); yield; yield* this.along.build(c, rng(k * 7919 + 13));
    } else { const z0 = k * LEN, r = rng(k * 7919 + 13); c.cz = z0 + 20; c.cx = toWorldX(0, c.cz); c.p = null; yield* this.terrain(c, z0); yield; this.forest(c, z0, r); yield; this.props(c, k, z0, r); yield; }
    g.matrixAutoUpdate = false; g.traverse((o) => { if (o !== g) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
    this.scene.add(g); g.updateMatrixWorld(true); return c;
  }
  *refine(c) { const old = c.ter, mesh = c.mesh; yield* this.ribbon(c, true); c.group.remove(mesh); this.scrap(old); c.own = c.own.filter((g) => g !== old.geo); c.mesh.updateMatrix(); c.mesh.matrixAutoUpdate = false; c.mesh.updateMatrixWorld(true); c.fine = true; return c; }
  // Стрічка дороги: ряди поперек осі. Де землею володіє інша дорога, ця сітка пірнає під неї
  *ribbon(c, fine) {
    const p = c.p, m = c.m, dry = p.dry[m] > 0.5, ext = p.tun[m] ? p.hw[m] + 1.35 : p.ext[m]; let U = fine ? (dry ? UH : UR) : UF; if (p.yard || p.slip) U = U.filter((u) => Math.abs(u) < ext * 0.97); else if (p.tun[m]) U = U.filter((u) => Math.abs(u) < ext - 0.1); if (ext < EDGE) U = [-ext, ...U.filter((u) => Math.abs(u) < ext - 0.15), ext];
    const s00 = Math.floor(c.s0 / 40) * 40, dens = fine ? (dry ? 1.2 : p.bare[m] > 0.8 ? this.q.rows * 0.6 : this.q.rows * 0.85) : 0.26, rows = Math.max(3, Math.round(p.cl * dens) + 1), st = p.cl / (rows - 1), nu = U.length, R = rows + 2, X = new Float32Array(R * nu), Y = new Float32Array(R * nu), H = new Float32Array(R * nu), D = new Float32Array(R * nu), Z = new Float32Array(R * nu), S = new Float32Array(rows * nu * 4), P = new Float32Array(rows * nu * 4), M = new Float32Array(rows * nu * 4), gap = gaps(U, st), o = {}, q = {};
    for (let j = 0; j < R; j++) { if (j % 3 === 2) yield; const s = c.s0 + (j - 1) * st, sc = p.closed ? s : clamp(s, 0, p.len); at(p, sc, 0, q); if (sc !== s) { q.x -= q.nz * (s - sc); q.z += q.nx * (s - sc); } const i = q.i, K = p.K[i], w = p.hw[i], lim = 0.97 / (Math.abs(K) + 1e-4), nx = q.nx, nz = q.nz, x0 = q.x, z0 = q.z, scale = w < 3.1 ? 3.35 / w : p.round ? 3.35 / w : 1, wide = w > 5.5 ? w - 3.35 : 0, tube = p.light[i] > 1.5;
      for (let k = 0; k < nu; k++) { const u = K > 0 ? Math.min(U[k], lim) : Math.max(U[k], -lim), x = x0 + nx * u, z = z0 + nz * u, n = j * nu + k; surface(x, z, o); let h = o.h + (o.cut ?? 0); const f = foreign(x, z, p, sc, gap[k], Math.abs(u) - w), glow = tube ? 0 : lit(x, z); let d = f ? f * (0.9 + Math.min(3, Math.abs(u) * 0.05)) : 0; if (ext < EDGE && !p.tun[i] && (k === 0 || k === nu - 1)) d += 0.35; if (Math.abs(u) > EDGE) d = h - hang(x, z, h, (Math.abs(u) - EDGE) / (HEM[2] - EDGE), f); h -= d; D[n] = d;
        X[n] = x; Z[n] = z; H[n] = h; Y[n] = h - softTrace(x, z).cut; if (j > 0 && j <= rows) { const v = ((j - 1) * nu + k) * 4; S[v] = o.rut; S[v + 1] = Math.max(o.pack, o.cut * 1.6); S[v + 2] = o.ice; S[v + 3] = dusty(o, x, z); P[v] = u * scale; P[v + 1] = s - s00; P[v + 2] = wide; P[v + 3] = tube ? 9 + K * 300 : 9; M[v] = tube ? 1.15 + floorLight(p, sc, u, w) : Math.max(glow, spill(p, sc, u)); if (tube) { S[v] = S[v + 1] = S[v + 2] = 0; S[v + 3] = p.med[i] ? -1.3 : lerp(-0.12, -1.3, smooth(-1, 9, depthIn({ p, s: sc, e: 0 }))); } M[v + 1] = o.mud; M[v + 2] = p.yard || p.one || p.mud[i] > 0.3 ? 0 : o.mark; M[v + 3] = tube ? 2 * daylight(p, sc) : Math.abs(o.s); } } }
    yield; this.mesh(c, { X, Y, Z, H, D, U, rows, nu, st, k0: 0, k1: nu - 1, step: 1, fine, dug: fine && !dry }, S, P, M);
  }
  mesh(c, t, S, P, M) { // нормалі й буфери, однакові для головної дороги і стрічок
    const { X, Y, Z, rows, nu } = t, pos = new Float32Array(rows * nu * 3), nor = new Float32Array(rows * nu * 3); for (let j = 0; j < rows; j++) for (let k = 0; k < nu; k++) { const n = (j + 1) * nu + k, m = (j * nu + k) * 3; pos[m] = X[n] - c.cx; pos[m + 1] = Y[n]; pos[m + 2] = Z[n] - c.cz; norm(t, n, k, nor, m); }
    // Довжина по поверхні впоперек: на схилах і валах візерунок не тягнеться
    const H = t.H, L = new Float32Array(rows * nu), mid = nu >> 1; for (let j = 0; j < rows; j++) for (const d of [1, -1]) for (let k = mid + d, l = 0; k >= 0 && k < nu; k += d) { const n = (j + 1) * nu + k, a = n - d; l += Math.hypot(X[n] - X[a], H[n] - H[a], Z[n] - Z[a]); L[j * nu + k] = l * d; }
    const geo = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['aS', S, 4], ['aP', P, 4], ['aM', M, 4], ['aL', L, 1]]) geo.setAttribute(k, new THREE.BufferAttribute(a, n)); const full = this.index(rows, nu, false, t.k0, t.k1, t.step); geo.setIndex(full);
    const m = new THREE.Mesh(geo, this.snow); m.position.set(c.cx, 0, c.cz); m.receiveShadow = true; c.group.add(m); c.own.push(geo); c.ter = { ...t, geo, full }; c.mesh = m;
  }
  *terrain(c, z0) {
    const off = wild(z0) > 0 || wild(z0 + LEN) > 0, U = off ? UW : US, rows = LEN * this.q.rows + 1, st = LEN / (rows - 1), nu = U.length, R = rows + 2, step = off ? Math.max(2, Math.round(this.q.rows)) : 1, k0 = off ? U.findIndex((u) => u > -NEAR) : 0, k1 = nu - 1 - k0, OY = off ? new Float32Array(((rows - 1) / step + 3) * nu) : null;
    const X = new Float32Array(R * nu), Y = new Float32Array(R * nu), Z = new Float32Array(R * nu), S = new Float32Array(rows * nu * 4), P = new Float32Array(rows * nu * 4), M = new Float32Array(rows * nu * 4), H = new Float32Array(R * nu), D = new Float32Array(R * nu), gap = gaps(U, st), gapO = off ? gaps(U, st * step) : gap, OD = off ? new Float32Array(OY.length) : null, o = {};
    const put = (m, s, z, k, w, l, X0) => { m *= 4; M[m] = l; S[m] = s.rut; S[m + 1] = Math.max(s.pack, s.cut * 1.6); S[m + 2] = s.ice; S[m + 3] = dusty(s, X0, z); P[m] = U[k]; P[m + 1] = w; P[m + 2] = widen(z); P[m + 3] = off ? trailMark(sideTrail(U[k], z), z) : 9; M[m + 1] = s.mud; M[m + 2] = s.mark; M[m + 3] = Math.abs(s.s); };
    const E = off ? 127 : 82, last = U[nu - 1] - E, sinkY = (x, z, g, u) => { const f = foreign(x, z, null, z, g); return f ? f * (1.1 + Math.min(1.4, Math.abs(u) * 0.03)) : 0; };
    for (let j = 0; j < R; j++) { if (j % 4 === 3) yield; const z = z0 + (j - 1) * st; for (let k = k0 + (off ? 1 : 0); k <= k1 - (off ? 1 : 0); k++) {
      const x = toWorldX(U[k], z), s = surface(x, z, o), n = j * nu + k; X[n] = x; Z[n] = z; const f = s.h; D[n] = sinkY(x, z, gap[k], U[k]); if (j > 0 && j <= rows) put((j - 1) * nu + k, s, z, k, (j - 1) * st, lit(x, z), x); if (Math.abs(U[k]) > E) { H[n] = Y[n] = hang(x, z, f, (Math.abs(U[k]) - E) / last, D[n] > 0.3 ? 1 : 0); D[n] = f - H[n]; continue; } H[n] = f + s.cut - D[n]; Y[n] = H[n] - softTrace(x, z).cut;
    } }
    if (off) { // далі від дороги рахуємо кожен step-й рядок, решта лягає між ними
      const n0 = (rows - 1) / step; for (let q = -1; q <= n0 + 1; q++) { if (q % 3 === 2) yield; const j = 1 + q * step, z = z0 + (j - 1) * st; for (let k = 0; k < nu; k++) { if (k >= k0 && k <= k1 && k !== k0 && k !== k1) continue; const x = toWorldX(U[k], z), s = surface(x, z, o), n = (q + 1) * nu + k; OD[n] = sinkY(x, z, gapO[k], U[k]); OY[n] = s.h + s.cut - OD[n]; if (Math.abs(U[k]) > E) { OY[n] = hang(x, z, s.h, (Math.abs(U[k]) - E) / last, OD[n] > 0.3 ? 1 : 0); OD[n] = s.h - OY[n]; } if (q >= 0 && q <= n0) { const l = lit(x, z); surface(x, z, o); put((j - 1) * nu + k, o, z, k, (j - 1) * st, l, x); } } }
      for (let j = 0; j < R; j++) { const f = (j - 1) / step, q = Math.floor(f), t = f - q, a = (q + 1) * nu, b = Math.min(q + 2, n0 + 2) * nu, z = z0 + (j - 1) * st; for (let k = 0; k < nu; k++) { if (k > k0 && k < k1) continue; const n = j * nu + k; H[n] = Y[n] = OY[a + k] + (OY[b + k] - OY[a + k]) * t; D[n] = OD[a + k] + (OD[b + k] - OD[a + k]) * t; X[n] = toWorldX(U[k], z); Z[n] = z; if ((k === k0 || k === k1) && t > 0 && j > 0 && j <= rows) for (let v = 0; v < 4; v++) { const m0 = (q * step * nu + k) * 4 + v, m1 = ((q + 1) * step * nu + k) * 4 + v, m2 = ((j - 1) * nu + k) * 4 + v; for (const B of [S, P, M]) B[m2] = B[m0] + (B[m1] - B[m0]) * t; } } }
    }
    yield; this.mesh(c, { X, Y, Z, H, D, U, rows, nu, st, k0, k1, step, off, dug: true }, S, P, M);
  }
  // Перемальовує сніг навколо машини там, де його щойно прим'яли
  imprint(px, pz, reach = 3.6) {
    for (const c of this.chunks.values()) {
      const T = c.ter; if (!T.dug || Math.hypot(c.cx - px, c.cz - pz) > (c.p ? 72 : 85) || (!c.p && Math.abs(c.cz - pz) > 20 + reach)) continue; const { X, Y, Z, H, geo, rows, nu, k0, k1, step } = T, pos = geo.attributes.position, nor = geo.attributes.normal, S = geo.attributes.aS, mid = nu >> 1, a = step > 1 ? k0 + 2 : 0, b = step > 1 ? k1 - 2 : nu - 1; let j0 = 1e9, j1 = -1, ka = 1e9, kb = -1;
      for (let j = 0; j < rows + 2; j++) { const q = j * nu, m = q + mid, ux = X[m + 1] - X[m], uz = Z[m + 1] - Z[m], l = Math.hypot(ux, uz) || 1; if (Math.abs((px - X[m]) * uz - (pz - Z[m]) * ux) / l > reach) continue; const at0 = ((px - X[m]) * ux + (pz - Z[m]) * uz) / l; if (Math.abs(at0) > 130) continue;
        for (let k = a; k <= b; k++) { const n = q + k; if (Math.abs(X[n] - px) > reach || Math.abs(Z[n] - pz) > reach || !isFresh(X[n], Z[n])) continue; const t = softTrace(X[n], Z[n]), y = H[n] - t.cut; if (j > 0 && j <= rows) S.array[((j - 1) * nu + k) * 4 + 1] = Math.max(t.pack, t.cut * 1.6); if (Math.abs(y - Y[n]) > 1e-4) { Y[n] = y; j0 = Math.min(j0, j); j1 = Math.max(j1, j); ka = Math.min(ka, k); kb = Math.max(kb, k); } } }
      if (j1 < 0) continue; const r0 = Math.max(1, j0 - 1), r1 = Math.min(rows, j1 + 1);
      for (let j = r0; j <= r1; j++) for (let k = Math.max(0, ka - 1); k <= Math.min(nu - 1, kb + 1); k++) { const n = j * nu + k, m = (n - nu) * 3; pos.array[m + 1] = Y[n]; norm(T, n, k, nor.array, m); }
      for (const A of [pos, nor, S]) { const a = (r0 - 1) * nu * A.itemSize, b = r1 * nu * A.itemSize, u = A.updateRanges[0]; if (u) { const e = Math.max(b, u.start + u.count); u.start = Math.min(a, u.start); u.count = e - u.start; } else A.addUpdateRange(a, b - a); A.needsUpdate = true; } // слід чужої машини не скасовує нашого, якщо обидва в одному кадрі
    }
    this.patch.imprint(px, pz, reach + 1.2); settle(px, pz, reach);
  }
  inst(c, geo, mat, list, shadow = true) {
    if (!list.length) return; const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = shadow; m.receiveShadow = shadow; m.renderOrder = 1; c.group.add(m); return m; // ліс після землі: у прозорих гілок дорогий кожен піксель
  }
  forest(c, z0, r) {
    const L = {}, M = (x, y, z, s, ry, tx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tx, ry, tx * 0.6)), new THREE.Vector3(s, s * (0.92 + r() * 0.2), s));
    const put = (k, u, z, s, lean) => { const x = sideX(u, z); (L[k] ??= []).push(M(x, height(x, z) - (k === 'grass' ? 0.24 : 0.12), z, s, r() * 6.3, lean)); return x; };
    const bush = wild(z0 + 20) > 0.5; // дикі місця рідші: між деревами треба проїхати
    for (let k = 0; k < (bush ? this.q.trees * 0.62 : this.q.trees); k++) {
      const z = z0 + r() * LEN, side = r() < 0.5 ? -1 : 1, v = village(z), a = 7.6 + (bush ? r() * 113 : Math.pow(r(), 1.5) * 66);
      if (city(z) > 0.2 && (a < 9.6 || r() > 0.05 || a > 10.6)) continue;
      if (v > 0.3 && a < 40) { if (r() > 0.05 || a < 13) continue; }
      if (wild(z) > 0 && (wildTaken(side * a, z) || (bush && a > 14 && a < 100 && noise2(a * side / 26 + 5, z / 26) < 0.42))) continue;
      if (taken(sideX(side * a, z), z, null, z, 5.5)) continue;
      const u = side * a, x0 = sideX(u, z), birchy = noise2(x0 / 60, z / 60) > 0.63, q = r();
      if (side > 0 && a < 8.8) continue; // просіка під лінією
      let kind = birchy && q < 0.65 ? 'birch' : q < 0.5 ? 'spruceA' : q < 0.85 ? 'spruceB' : 'spruceC';
      const s = 0.72 + r() * 0.62; if (a > (bush ? 104 : 19)) kind += 'Far';
      const x = put(kind, u, z, s, (r() - 0.5) * 0.07); if (a < 60 || bush) c.obs.push([x, z, kind.startsWith('birch') ? 0.16 : 0.2 * s]);
    }
    for (let k = 0; k < 26; k++) { const z = z0 + r() * LEN, s = r() < 0.5 ? -1 : 1; if (city(z) > 0.2 || trailDist(s * 6, z) < 4 || ringNear(z, 80)) continue; const a = 4.7 + r() * r() * 9; if (taken(sideX(s * a, z), z, null, z, 1.5)) continue; put(r() < 0.72 ? 'grass' : 'bush', s * a, z, 0.6 + r() * 0.7, (r() - 0.5) * 0.4); }
    this.plant(c, L);
  }
  plant(c, L) {
    for (const k in L) if (/^(spruce|birch)/.test(k)) for (const m of L[k]) c.wood.push([m.elements[12], m.elements[14], m.elements[5] * (k[0] === 'b' ? 0.6 : 1) * 190 / this.q.trees]); // від дерев відлунює (place.js)
    // Зблизька справжні дерева, а тінь кидає їхній легкий силует; далі 80 м той самий силует стає видимим деревом
    for (const k in L) { const solo = !this.trees[k + 'Far']; for (const [g, m] of this.trees[k].parts) { const q = this.inst(c, g, m, L[k], solo && k === 'bush'); if (!solo) { q.userData.full = true; q.receiveShadow = true; } }
      if (!solo) { const [g, m] = this.trees[k + 'Far'].parts[0], q = this.inst(c, g, m, L[k], true), n = q.count; q.computeBoundingSphere(); q.userData.ghost = true; if (!PHONE) q.customDepthMaterial = this.trees[k + 'Far'].depth; q.onBeforeShadow = () => { q.count = n; }; q.onAfterShadow = q.onBeforeRender = () => { q.count = q.userData.seen ? n : 0; }; } }
  }
  props(c, i, z0, r) {
    const g = c.group, mesh = (geo, mat, x, y, z, ry = 0, sh = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = sh; g.add(m); return m; };
    const yaw = (z) => Math.atan(roadDX(z)), v = village(z0 + 20);
    const urban = city(z0 + 20) > 0.5; if (urban) return this.town.build(this, c, i, z0, r);
    // Лінія електропередач
    const pz = z0 + 20, top = (z) => { const x = sideX(7.6, z); return [x, height(x, z), z]; }, a = top(pz), b = top(pz + LEN), ya = yaw(pz), yb = yaw(pz + LEN);
    if (pz < Z1 - 60 && pz > Z0 + 40 && !ringNear(pz + 20, 100)) { mesh(this.pole, this.mPlain, ...a, ya); c.obs.push([a[0], a[2], 0.16]);
    for (const o of [-0.75, 0, 0.75]) {
      const A = new THREE.Vector3(a[0] + Math.cos(ya) * o, a[1] + 7.8, a[2] - Math.sin(ya) * o), B = new THREE.Vector3(b[0] + Math.cos(yb) * o, b[1] + 7.8, b[2] - Math.sin(yb) * o), pts = [];
      for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(A.clone().lerp(B, t).add(new THREE.Vector3(0, -3.2 * t * (1 - t), 0))); }
      const wg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.014, 3); c.own.push(wg); const w = new THREE.Mesh(wg, this.wireM); g.add(w);
    } }
    if (v > 0.5) { mesh(this.arm, this.mPlain, ...a, ya); mesh(this.lampHead, this.mLamp, ...a, ya, false); this.lamps.push({ c, x: a[0] - Math.cos(ya) * 1.75, y: a[1] + 6.5, z: a[2] + Math.sin(ya) * 1.75 }); }
    // Поодинокі ліхтарі серед лісу: то холодний, то теплий, між ними темрява. Деякі давно перегоріли
    else if (i % 2 === 0 && wild(z0 + 20) < 0.2 && pz < Z1 - 60 && pz > Z0 + 40 && !ringNear(pz + 20, 110) && city(z0 + 60) < 0.2 && city(z0 - 40) < 0.2 && hash2(i, 77) > 0.12) { const cool = i % 4 === 0; mesh(this.arm, this.mPlain, ...a, ya); mesh(this.lampHead, cool ? this.mLampC : this.mLamp, ...a, ya, false); this.lamps.push({ c, x: a[0] - Math.cos(ya) * 1.75, y: a[1] + 6.5, z: a[2] + Math.sin(ya) * 1.75, cool, lone: true }); }
    // Віхи зі світловідбивачами
    if (v < 0.5) for (const pz2 of [z0 + 6, z0 + 26]) for (const s of [-1, 1]) { if (trailDist(s * 4.55, pz2) < 4.6 || taken(sideX(s * 4.55, pz2), pz2, null, pz2, 1.5)) continue; const x = sideX(s * 4.55, pz2), y = height(x, pz2) - 0.1, ry = yaw(pz2); const t = (hash2(i, s + pz2) - 0.5) * 0.16; for (const [q, m] of [[this.post, this.mPlain], [this.reflector, s > 0 ? this.mReflW : this.mRefl]]) mesh(q, m, x, y, pz2, ry).rotation.z = t; }
    const sign = (geo, mat, u, z, h, back) => { const x = sideX(u, z), y = height(x, z), ry = yaw(z) + (back ? 0 : Math.PI); mesh(this.signPole, this.mPlain, x, y, z); const m = mesh(geo, mat, x, y + h, z, ry); m.position.add(new THREE.Vector3(Math.sin(ry) * 0.05, 0, Math.cos(ry) * 0.05)); c.obs.push([x, z, 0.06]); };
    this.gTri ??= new THREE.PlaneGeometry(0.95, 0.95); this.gName ??= new THREE.PlaneGeometry(1.7, 0.58);
    // Попередження перед крутим поворотом. Біля кільця дорога ширша, і знак опинився б на асфальті
    for (let z = z0 + 5; z < z0 + LEN; z += 5) { const k = curvature(z + 45), k0 = curvature(z + 40); if (Math.abs(k) > 0.0088 && Math.abs(k0) <= 0.0088 && village(z) < 0.2 && !ringNear(z, 100)) sign(this.gTri, this.mSign[k > 0 ? 'left' : 'right'], -5.0, z, 2.35); }
    if (i % 17 === 9 && v < 0.2) sign(this.gTri, this.mSign.slip, -5.0, z0 + 31, 2.35);
    for (let z = z0; z < z0 + LEN; z += 1) if (village(z) > 0.15 && village(z - 1) <= 0.15) sign(this.gName, this.nameMat[NAMES.indexOf(villageAt(z)[1])], -5.3, z, 2.2);
    if (i === 22) this.ring.build(this, c);
    if (ringNear(z0 + 20, 70)) return;
    if (wild(z0 + 20) > 0) this.wilds.build(this, c, z0, r, sign);
    if (v < 0.35) return;
    // Паркани й дачі
    const panels = []; for (const s of [-1, 1]) for (let z = z0 + 1.2; z < z0 + LEN; z += 2.4) { if (village(z) < 0.5 || hash2(Math.floor(z / 13), s + 5) < 0.22) continue; const u = s * 9.6, x = toWorldX(u, z); if (taken(x, z, null, z, 1.3) || taken(toWorldX(u, z + 1.2), z + 1.2, null, z, 1.1)) continue; const z2 = z + 1.2, x2 = toWorldX(u, z2), z1 = z - 1.2, x1 = toWorldX(u, z1), h1 = height(x1, z1), h2 = height(x2, z2); const d = new THREE.Vector3(x2 - x1, h2 - h1, z2 - z1), l = d.length(); panels.push(new THREE.Matrix4().compose(new THREE.Vector3(x, (h1 + h2) / 2 - 0.1, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.asin(d.y / l), Math.atan2(d.x, d.z), (r() - 0.5) * 0.12, 'YXZ')), new THREE.Vector3(s, 1, l / 2.4))); for (const q of [-0.8, 0, 0.8]) c.obs.push([x + d.x * q / 2.4, z + d.z * q / 2.4, 0.42]); }
    this.inst(c, this.fence, this.mPlain, panels);
    for (const s of [-1, 1]) for (const oz of [10, 30]) {
      if (r() < 0.12 || village(z0 + oz) < 0.6) continue;
      const h = this.houses[Math.floor(r() * 5)], z = z0 + oz + (r() - 0.5) * 4, u = s * (17 + r() * 5), x = toWorldX(u, z); if (taken(x, z, null, z, h.d / 2 + 1.6)) continue; const ry = yaw(z) + [0, Math.PI / 2, Math.PI, -Math.PI / 2][Math.floor(r() * 4)] + (r() - 0.5) * 0.2, y = height(x, z) - 0.05;
      c.walls.push([x, z, 0.25]); mesh(h.wall, this.mPlain, x, y, z, ry); mesh(h.panes, this.town.win, x, y, z, ry, false);
      for (let q = -1; q <= 1; q += 0.25) for (const [px, pzz] of [[q * h.w / 2, h.d / 2], [q * h.w / 2, -h.d / 2], [h.w / 2, q * h.d / 2], [-h.w / 2, q * h.d / 2]]) c.obs.push([x + Math.cos(ry) * px + Math.sin(ry) * pzz, z - Math.sin(ry) * px + Math.cos(ry) * pzz, 0.6]);
    }
  }
}

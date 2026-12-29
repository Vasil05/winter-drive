// Машина з готової 3D-моделі: оживляє кермо, колеса, стрілки, дзеркала, ліхтарі, двірники.
// Координати моделі: +z вперед, +x вліво, як у фізиці. Назви деталей спільні для обох моделей.
import * as THREE from 'three';
import { fitCabin } from './cabin.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { lerp } from './noise.js';
import { PHONE } from './phone.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GRIME_GLSL, soilNoise } from './grime.js';
import { loadImage, get, BUMP, VER } from './layers.js';
import { Glass, wiper, A0, A1, DROP } from './glass.js';
import { gloss, FLAKES } from './paint.js';
import { bakeAO } from './ao.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), DEG = Math.PI / 180;
const curve = (pts) => (x) => { for (let i = 1; i < pts.length; i++) if (x <= pts[i][0] || i === pts.length - 1) { const [a, b] = [pts[i - 1], pts[i]]; return (b[1] + (a[1] - b[1]) * Math.max(0, Math.min(1, (b[0] - x) / (b[0] - a[0])))) * DEG; } return 0; };
// pipes — вихлопні труби: [вліво, висота від центру мас, де кінчається], по одному запису на кожен отвір: з них іде пара й вогник
// turn — де в моделі повороти, спереду й ззаду: [x від, x до, y від, y до], x від середини машини
// lens — у скільки разів яскравіше червоне скло задніх ліхтарів, коли в моделі лампи за ним не видно
// lampMap — лампи сфотографовані на текстурі: світяться за малюнком, а не суцільною плямою
// drop і old прибирають двірники самої моделі: вони лежать нерухомо, а наші рухаються. drop — назви деталей, old — [y від, z від, z до]: цілі шматки гуми й пластику в цій смузі під склом
export const MODELS = {
  bmw: { url: 'cars/bmw-m5-e28.glb', turn: [[0.56, 0.76, 0.195, 0.28], [0.47, 0.79, 0.505, 0.59]], drop: /hooda_plastic2/, old: [0.73, 0.85, 1.14], eye: [0.35, 1.075, -0.10], pitch: -0.10, glow: [1.0, 0.42, 0.10],
    lamps: [0.61, 0.47, 2.2], tail: [0, 0.3, -3.1], pipes: [[-0.08, -0.28, -2.43], [-0.15, -0.28, -2.43]], wipers: [[-0.52, 0.60], [0.10, 0.56]],
    speed: curve([[0, 0], [10, 0], [20, 9], [280, 268]]), tach: curve([[0, 0], [1, 26], [3, 79], [6, 163], [8, 221]]) },
  audi: { url: 'cars/audi-s4-b5.glb', turnK: 5, turn: [[0.68, 0.87, 0.42, 0.59], [0.49, 0.7, 0.625, 0.7]], drop: /lod0_body_plastic2/, old: [0.77, 0.93, 1.15], eye: [0.35, 1.075, -0.10], pitch: -0.10, glow: [1.0, 0.10, 0.05],
    lamps: [0.57, 0.50, 2.16], tail: [0, 0.3, -3.0], pipes: [[0.45, -0.27, -2.37], [0.375, -0.27, -2.37]], wipers: [[-0.50, 0.56], [0.10, 0.52]],
    speed: curve([[0, 0], [280, 270]]), tach: curve([[0, 0], [0.2, 1], [1, 29], [4, 133], [7, 232], [8, 262]]) },
  e34: { url: 'cars/bmw-m5-e34.glb', turn: [[0.65, 0.76, 0.36, 0.52], [0.6, 0.82, 0.665, 0.74]], drop: /weatherstrip/, old: [0.74, 0.78, 0.99], eye: [0.36, 1.07, -0.16], pitch: -0.10, glow: [1.0, 0.42, 0.10], paint: 0x7d0a0c,
    lamps: [0.58, 0.44, 2.12], tail: [0, 0.3, -3.1], pipes: [[0.63, -0.205, -2.51], [0.545, -0.205, -2.51]], wipers: [[-0.52, 0.58], [0.10, 0.54]],
    speed: curve([[0, 0], [10, 0], [20, 6], [100, 79], [240, 216], [260, 233], [300, 273]]), tach: curve([[0, 0], [1, 24], [3, 75], [4, 104], [8, 216]]) },
  rs2: { url: 'cars/audi-rs2.glb', turn: [[0.575, 0.76, 0.27, 0.36], [0.65, 0.77, 0.555, 0.65]], drop: /weatherstrip/, old: [0.72, 0.89, 1.15], eye: [0.31, 1.045, -0.15], pitch: -0.10, glow: [1.0, 0.10, 0.05], paint: 0x0a2f86,
    lamps: [0.55, 0.50, 2.13], tail: [0, 0.3, -2.9], pipes: [[0.465, -0.32, -2.44], [0.385, -0.325, -2.46]], wipers: [[-0.50, 0.54], [0.10, 0.50]],
    speed: curve([[0, 0], [20, 0], [160, 132], [260, 232], [300, 268]]), tach: curve([[0, 0], [1, 22], [3, 84], [5, 150], [6, 179], [7, 213], [7.5, 230]]) },
  s1: { url: 'cars/audi-quattro-s1.glb', turn: [[0.5, 0.75, 0.25, 0.35], [0.58, 0.77, 0.56, 0.68]], drop: /weatherstrip/, old: [0.68, 0.50, 0.72], eye: [0.30, 0.95, -0.30], pitch: -0.09, glow: [1.0, 0.35, 0.08], paint: 0xffffff,
    lamps: [0.6, 0.42, 1.9], tail: [0, 0.3, -2.7], pipes: [[-0.17, -0.165, -1.99]], wipers: [[-0.48, 0.5], [0.08, 0.46]],
    speed: curve([[0, 0], [20, 0], [50, 24], [150, 112], [200, 156], [300, 236], [350, 277]]), tach: curve([[0, 0], [9, 270]]) },
  a8: { url: 'cars/audi-a8-d2.glb', turn: [[0.71, 0.9, 0.56, 0.7], [0.68, 0.9, 0.64, 0.81]], cabin: [0.79, 1.1, 1.0, -1.6], seats: [-0.25, 0.1], fit: fitCabin, drop: /$^/, old: [0.875, 0.98, 1.18], eye: [0.43, 1.13, -0.13], pitch: -0.10, glow: [1.0, 0.12, 0.05], paint: 0x10131a, turnFrom: -130,
    lamps: [0.58, 0.63, 2.28], tail: [0, 0.4, -3.2], pipes: [[0.438, -0.265, -2.55], [0.372, -0.265, -2.55]], wipers: [[-0.55, 0.6], [0.10, 0.56]],
    speed: curve([[0, 0], [20, 28], [80, 108], [100, 129], [120, 145], [200, 209], [260, 258]]), tach: curve([[0, 0], [0.2, 0.5], [1, 28], [7, 231], [8, 260]]) },
  e39: { url: 'cars/bmw-m5-e39.glb', turn: [[0.65, 0.83, 0.36, 0.51], [0.42, 0.78, 0.66, 0.74]], lens: 4, drop: /weatherstrip/, old: [0.69, 0.88, 1.15], eye: [0.37, 1.09, -0.13], pitch: -0.10, glow: [1.0, 0.42, 0.10], paint: 0x0a1433,
    lamps: [0.5, 0.43, 2.2], tail: [0, 0.3, -3.1], pipes: [[0.46, -0.28, -2.5], [0.39, -0.28, -2.5], [-0.39, -0.28, -2.5], [-0.46, -0.28, -2.5]], wipers: [[-0.54, 0.62], [0.10, 0.57]],
    speed: curve([[0, 0], [300, 260]]), tach: curve([[0, 0], [1, 22], [4, 112], [7, 208], [8, 239]]) },
  r34: { url: 'cars/nissan-skyline-r34.glb', turn: [[0.56, 0.7, 0.4, 0.49], [0.385, 0.545, 0.725, 0.88]], cabin: [0.74, 1.12, 0.95, -1.55], drop: /$^/, eye: [-0.36, 1.10, -0.13], pitch: -0.10, glow: [1.0, 0.6, 0.3], paint: 0x6a6d56,
    lamps: [0.6, 0.62, 2.12], tail: [0, 0.35, -3.0], pipes: [[0.442, -0.23, -2.35], [0.35, -0.23, -2.35]], wipers: [[-0.52, 0.56], [0.08, 0.52]],
    speed: curve([[0, 0], [300, 252]]), tach: curve([[0, 0], [3, 36], [10, 252]]) },
  s22b: { url: 'cars/subaru-impreza-22b.glb', turn: [[0.56, 0.8, 0.37, 0.46], [0.49, 0.75, 0.625, 0.715]], lampMap: true, cabin: [0.74, 1.24, 0.92, -1.5], drop: /$^/, eye: [-0.32, 1.07, -0.20], pitch: -0.10, glow: [1.0, 0.72, 0.5], paint: 0x003a9c,
    lamps: [0.5, 0.58, 2.1], tail: [0, 0.35, -2.9], pipes: [[0.352, -0.24, -2.16]], wipers: [[-0.50, 0.54], [0.08, 0.50]],
    speed: curve([[0, 0], [260, 258]]), tach: curve([[0, 0], [9, 264]]) },
  mark2: { url: 'cars/toyota-mark-ii.glb', turn: [[0.683, 0.82, 0.478, 0.6], [0.643, 0.79, 0.545, 0.675]], lampMap: true, cabin: [0.75, 1.2, 0.9, -1.72], drop: /$^/, eye: [-0.37, 1.02, -0.25], pitch: -0.07, glow: [1.0, 0.86, 0.62], paint: 0xe6e6e2,
    lamps: [0.5, 0.54, 2.12], tail: [0, 0.35, -3.05], pipes: [[0.45, -0.3, -2.63], [0.375, -0.3, -2.63]], wipers: [[-0.52, 0.56], [0.08, 0.52]],
    speed: curve([[0, 0], [260, 253]]), tach: curve([[0, 0], [9, 237.6]]) },
  e36: { url: 'cars/bmw-m3-e36.glb', turn: [[0.655, 0.775, 0.34, 0.472], [0.53, 0.72, 0.603, 0.655]], lens: 4, drop: /weatherstrip/, old: [0.685, 0.79, 1.02], eye: [0.35, 0.935, -0.13], pitch: -0.08, glow: [1.0, 0.42, 0.10], paint: 0x00224a,
    lamps: [0.5, 0.41, 2.1], tail: [0, 0.3, -2.9], pipes: [[0.578, -0.18, -2.24], [0.494, -0.18, -2.24]], wipers: [[-0.50, 0.55], [0.10, 0.51]],
    speed: curve([[0, 0], [10, 1], [20, 5], [40, 21.5], [60, 38], [80, 53.5], [100, 69], [120, 86.5], [140, 104.5], [160, 122], [180, 139], [200, 156], [220, 176], [240, 195], [260, 214], [280, 230]]), tach: curve([[0, 0], [1, 25], [2, 52], [3, 80], [4, 110], [5, 139], [6, 170], [7, 203], [8, 233]]) },
  p911: { url: 'cars/porsche-911-rs.glb', turn: [[9, 9, 9, 9], [9, 9, 9, 9]], fit: fitCabin, drop: /$^/, eye: [0.36, 1.08, -0.13], pitch: -0.10, glow: [1.0, 0.9, 0.7], paint: 0xc9b30c, turnFrom: -120,
    lamps: [0.6, 0.62, 1.86], tail: [0, 0.4, -2.8], wipers: [[-0.48, 0.5], [0.08, 0.48]],
    speed: curve([[0, 0], [300, 240]]), tach: curve([[0, 0], [8, 240]]) },
};
// Кольори кузова. null — як у моделі
export const COLORS = [['Заводський', null], ['Білий', 0xe9e9e4], ['Срібний', 0x8d9299], ['Графіт', 0x23262b], ['Чорний', 0x07080a], ['Червоний', 0x9c0d0f], ['Вишневий', 0x3d060c], ['Помаранчевий', 0xb8430a], ['Жовтий', 0xc9a106], ['Зелений', 0x0d3a20], ['Мʼятний', 0x4f9d86], ['Блакитний', 0x3d7fae], ['Синій', 0x0b2a82], ['Фіолетовий', 0x35155c], ['Бежевий', 0x9a8a68], ['Рожевий', 0xb8557c]];
const hexColor = (h) => new THREE.Color(h);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), cache = {};
// Деякі хостинги не віддають .glb: тоді беремо ту саму модель текстом (base64) з .glb.json
async function fetchModel(url) {
  const b0 = await get(url).catch(() => null); if (b0) return b0.arrayBuffer();
  const r = await fetch(url + '.json' + VER); if (!r.ok) throw new Error('не завантажилась модель машини'); const s = atob((await r.json()).glb), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b.buffer;
}
export const loadModel = (url) => load(url);
export const fetchCar = (k) => load(MODELS[k].url); // почати завантаження наперед
const load = (url) => cache[url] ??= fetchModel(url).then((b) => loader.parseAsync(b, '')).catch((e) => { delete cache[url]; throw e; });

function bake(mesh) { // геометрія у координатах моделі, однаковий набір атрибутів
  const s = mesh.geometry, g = new THREE.BufferGeometry(), n = s.attributes.position.count, v = V3(), N = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const P = new Float32Array(n * 3), Q = new Float32Array(n * 3), U = new Float32Array(n * 2), { position: p, normal: q, uv } = s.attributes;
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).toArray(P, i * 3); v.fromBufferAttribute(q, i).applyMatrix3(N).normalize().toArray(Q, i * 3); if (uv) { U[i * 2] = uv.getX(i); U[i * 2 + 1] = uv.getY(i); } }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setIndex(s.index ? Array.from(s.index.array) : [...Array(n).keys()]); return g;
}
function outline(p) { // лобове скло: висота й півширина внизу та вгорі
  let y0 = 9, y1 = -9; for (let i = 0; i < p.count; i++) { y0 = Math.min(y0, p.getY(i)); y1 = Math.max(y1, p.getY(i)); }
  const wide = (a, b) => { let w = 0; for (let i = 0; i < p.count; i++) { const f = (p.getY(i) - y0) / (y1 - y0); if (f >= a && f <= b) w = Math.max(w, Math.abs(p.getX(i))); } return w; };
  return { y0, y1, w0: wide(0, 0.3), w1: wide(0.75, 1) };
}
function pick(g, test) { // лише трикутники, чий центр проходить перевірку
  const p = g.attributes.position, I = g.index.array, out = []; for (let i = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], c = I[i + 2]; if (test((p.getX(a) + p.getX(b) + p.getX(c)) / 3, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3, (p.getY(a) + p.getY(b) + p.getY(c)) / 3)) out.push(a, b, c); }
  if (!out.length) return null; const r = g.clone(); r.setIndex(out); return r.toNonIndexed();
}
// Віддзеркалена щітка: трикутники обходимо навпаки, інакше вона видна зсередини
function flip(g, s) { if (s < 0) for (const k in g.attributes) { const { array: a, itemSize: n } = g.attributes[k]; for (let i = 0; i < a.length; i += 3 * n) for (let q = 0; q < n; q++) [a[i + n + q], a[i + 2 * n + q]] = [a[i + 2 * n + q], a[i + n + q]]; } return g; }
function thinAxis(g) { // нормаль до плоскої деталі: напрямок найменшого розкиду точок
  const p = g.attributes.position, c = V3(), v = V3(), n = p.count; for (let i = 0; i < n; i++) c.add(v.fromBufferAttribute(p, i)); c.multiplyScalar(1 / n);
  let best = null, bv = Infinity; for (let a = -0.2; a <= 1.4; a += 0.01) { const d = V3(0, Math.sin(a), -Math.cos(a)); let s = 0; for (let i = 0; i < n; i += 3) s += v.fromBufferAttribute(p, i).sub(c).dot(d) ** 2; if (s < bv) { bv = s; best = d; } }
  return best; // дивиться на водія
}
// Цілі шматки сітки (зі спільними вершинами): за номером вершини дає межі її шматка [x0, y0, z0, x1, y1, z1]
function shells(g) {
  const p = g.attributes.position, I = g.index ? g.index.array : Uint32Array.from({ length: p.count }, (_, i) => i), ids = new Map(), up = [], at = new Uint32Array(p.count);
  for (let i = 0; i < p.count; i++) { const k = `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`; if (!ids.has(k)) { ids.set(k, up.length); up.push(up.length); } at[i] = ids.get(k); }
  const top = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }; for (let i = 0; i < I.length; i += 3) { const a = top(at[I[i]]); up[top(at[I[i + 1]])] = a; up[top(at[I[i + 2]])] = a; }
  const box = new Map(); for (const v of I) { const k = top(at[v]), b = box.get(k) ?? box.set(k, [9, 9, 9, -9, -9, -9]).get(k); [p.getX(v), p.getY(v), p.getZ(v)].forEach((q, j) => { b[j] = Math.min(b[j], q); b[j + 3] = Math.max(b[j + 3], q); }); }
  return (v) => box.get(top(at[v]));
}
// Прибирає двірники моделі: шматки, що цілком лежать у смузі під лобовим склом
function unwipe(g, [y, za, zb]) {
  const box = shells(g), I = g.index.array, keep = []; for (let i = 0; i < I.length; i += 3) { const [x0, y0, z0, x1, , z1] = box(I[i]); if (!(y0 > y && z0 > za && z1 < zb && x1 - x0 < 0.75 && Math.abs(x0 + x1) < 1.4)) keep.push(I[i], I[i + 1], I[i + 2]); }
  g.setIndex(keep); return keep.length > 0;
}
// Спинки й підголівники передніх сидінь (цілі шматки між z0 і z1) окремими сітками: із салону вони лізуть просто в очі, тож там їх ховаємо
function unseat(model, z0, z1) {
  const out = [], L = []; model.traverse((m) => { if (m.isMesh && /rubber_trim|dash_plastic/.test(m.material.name)) L.push(m); });
  for (const m of L) {
    const g = m.geometry, box = shells(g), I = g.index ? g.index.array : [...Array(g.attributes.position.count).keys()];
    const seat = (v) => { const [x0, y0, a, x1, y1, b] = box(v), x = Math.abs(x0 + x1) / 2; return a > z0 && b < z1 && y0 > 0.38 && y1 < 1.22 && x > 0.2 && x < 0.6 && x1 - x0 > 0.2; };
    const keep = [], cut = []; for (let i = 0; i < I.length; i += 3) (seat(I[i]) ? cut : keep).push(I[i], I[i + 1], I[i + 2]); if (!cut.length) continue;
    const q = m.clone(false); q.geometry = g.clone(); q.geometry.setIndex(cut); g.setIndex(keep); m.parent.add(q); out.push(q);
  }
  return out;
}
const center = (g) => { g.computeBoundingBox(); return g.boundingBox.getCenter(V3()); };
// Точки деталі посередині між краями з 24 боків, у площині u, v: так центр знаходиться й у коліс із непарними спицями
function middle(P, c, u, v) { const o = V3(), q = V3(), d = V3(); for (let k = 0; k < 24; k++) { d.copy(u).multiplyScalar(Math.cos(k * Math.PI / 24)).addScaledVector(v, Math.sin(k * Math.PI / 24)); let lo = 9, hi = -9; for (const p of P) { const x = q.copy(p).sub(c).dot(d); lo = Math.min(lo, x); hi = Math.max(hi, x); } o.addScaledVector(d, (lo + hi) / 24); } return o; }
const points = (g) => { const p = g.attributes.position; return Array.from({ length: p.count }, (_, i) => V3().fromBufferAttribute(p, i)); };
// Вісь колеса: напрямок, уздовж якого шина найвужча. У низьких машин колеса в моделі завалені всередину (розвал), і крутитися вони мусять довкола цієї осі, а не довкола рівної
function wheelAxis(P) {
  const w = (a) => { let lo = 9, hi = -9; for (const p of P) { const x = p.dot(a); lo = Math.min(lo, x); hi = Math.max(hi, x); } return hi - lo; }; let ax = V3(1, 0, 0), best = w(ax);
  for (const st of [0.02, 0.005, 0.00125, 0.0003]) for (let go = true; go;) { go = false; for (const [y, z] of [[st, 0], [-st, 0], [0, st], [0, -st]]) { const a = V3(1, ax.y / ax.x + y, ax.z / ax.x + z).normalize(), q = w(a); if (q < best - 1e-6) { best = q; ax = a; go = true; } } }
  return Math.hypot(ax.y, ax.z) > 0.002 ? ax : V3(1, 0, 0);
}
// Вісь керма рахуємо з самого обода: це точки, найдальші від осі серед усіх частин керма. Центр беремо посередині обода з 24 боків, нахил за його площиною, далі уточнюємо
function rimAxis(l) {
  const P = l.flatMap(points), flat = (L) => thinAxis(new THREE.BufferGeometry().setFromPoints(L)), q = V3(), c = new THREE.Box3().setFromPoints(P).getCenter(V3()); let ax = flat(P);
  for (let n = 0; n < 5; n++) { const u = V3(1, 0, 0), v = V3().crossVectors(ax, u);
    c.add(middle(P, c, u, v)); const r = P.map((p) => q.copy(p).sub(c).addScaledVector(ax, -q.dot(ax)).length()), R = r.reduce((a, b) => Math.max(a, b), 0); ax = flat(P.filter((_, i) => r[i] > R * 0.86)); }
  return [c, ax];
}

const GRAIN = [0, 1, 2].map(() => ({ value: null }));
export async function loadCabin(size = 512) { await Promise.all(GRAIN.map(async (g, i) => { g.value = await loadImage(`textures/cabin-${i}.webp`, { size }); })); }
export class Car {
  constructor(renderer, mirrorSize) {
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); // root — центр мас, body — рівень землі
    this.mount = new THREE.Group(); this.body.add(this.mount); // координати моделі
    this.tail = new THREE.PointLight(0xff1a08, 1); /* що в ньому distance й decay, пояснює light.js */ this.cabin = new THREE.PointLight(0xff8a3c, 0.15, 1.9, 2); this.bounce = new THREE.PointLight(0xffc98a, 0.05, 2.8, 2); this.mount.add(this.tail, this.cabin, this.bounce);
    this.wiper = 1; this.ph = 0; this.eye = V3(); this.parts = {}; this.wheels = [];
    // Відблиски на лаку й хромі: темне небо, сніг унизу, теплий відсвіт фар попереду
    const s = new THREE.Scene(), box = (c, k, x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); };
    box(0x9fb4d8, 0.05, 0, 0, 0, 40, 40, 40); box(0xbfd0ea, 0.12, -9, 14, 10, 12, 0.5, 12); box(0x8f9db4, 0.07, 0, -4, 0, 38, 0.5, 38); box(0xffb45a, 0.5, 0, -2.8, 15, 14, 1.2, 4); for (let i = 0; i < 14; i++) box(0x05070a, 1, Math.cos(i * 0.449) * 16, 2, Math.sin(i * 0.449) * 16, 4, 14, 4);
    const pm = new THREE.PMREMGenerator(renderer); this.envRT = pm.fromScene(s, 0.03); if (!PHONE) this.envRT2 = pm.fromScene(s, 0.03); this.env = this.envRT.texture; pm.dispose(); // нічна панорама; другу копію sunset.js змішує з іншими порами доби
    this.mirrorRT = mirrorSize ? new THREE.WebGLRenderTarget(mirrorSize, mirrorSize >> 1, { type: THREE.HalfFloatType, samples: 2 }) : null;
    this.mirrorCam = new THREE.PerspectiveCamera(52, 2, 0.3, 250);
    this.mU = { tM: { value: this.mirrorRT?.texture ?? null }, uVP: { value: new THREE.Matrix4() }, uCamP: { value: V3() }, uOn: { value: mirrorSize ? 1 : 0 } };
    this.pane = new Glass(renderer, mirrorSize ? 1024 : 512); this.lit = new THREE.Color(); this.road = new THREE.Color(); this.lamps = []; this.hit = 0;
    this.soilU = { uSoil: { value: new THREE.Vector2(0.04, 0.08) }, uCab: { value: new THREE.Vector4(0, 0, 0, 0) } }; // uCab: де в моделі салон, там снігу немає
    this.turnU = { uRev: { value: 0 }, uTurn: { value: 0 }, uTurnF: { value: new THREE.Vector4() }, uTurnR: { value: new THREE.Vector4() }, uTurnK: { value: 1 } }; this.hazard = this.flash = false; this.blinkT = 0;
    this.glowU = { uGlow: { value: new THREE.Color() }, uDash: { value: 2.0 } };
    this.dome = new THREE.PointLight(new THREE.Color(1, 0.78, 0.5), 0, 3.2, 1.6); this.dome.position.set(0, 1.18, 0.1); this.mount.add(this.dome); this.domeOn = false;
  }
  async load(key, spec) {
    const C = MODELS[key], file = await load(C.url), gltf = C.fit ? C.fit(key, file) : file; if (this.model) this.model.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }), this.mount.remove(this.model);
    const M = this.model = new THREE.Group(); this.mount.add(M); this.cfg = C; this.key = key; this.hand = C.eye[0] < 0 ? -1 : 1; /* праве кермо: скло зі щітками віддзеркалене */ this.turnU.uTurnF.value.set(...C.turn[0]); this.turnU.uTurnR.value.set(...C.turn[1]); this.turnU.uTurnK.value = C.turnK ?? 1; this.soilU.uCab.value.set(...(C.cabin ?? [0, 0, 0, 0])); this.mats = {}; this.mRev = this.mLens = this.mTail = null; this.wheels = [0, 1, 2, 3].map(() => { const hub = new THREE.Group(), lean = new THREE.Group(), spin = new THREE.Group(); hub.add(lean); lean.add(spin); hub.spin = spin; M.add(hub); return hub; });
    gltf.scene.updateMatrixWorld(true);
    const stat = {}, wheel = [0, 1, 2, 3].map(() => ({ spin: {}, fix: {} })), dyn = { steer: {}, speed: {}, tach: {} }, tyre = [], put = (o, m, g) => (o[m.name] ??= { m, l: [] }).l.push(g);
    let glassF = null, glassM; const mirrors = [];
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return; const n = o.name + ' ' + (o.parent?.name ?? ''), g = bake(o), m = o.material;
      if (/glassF/.test(n)) { glassF = glassF ? mergeGeometries([glassF, g]) : g; glassM = m; return; }
      if (/^mirror(Left|Right|Middle)/.test(m.name)) { mirrors.push([m.name, g]); return; }
      if (C.drop.test(n)) return; // двірники моделі лежать нерухомо, їх замінюють наші
      if (/steering_wheel/.test(n)) return put(dyn.steer, m, g);
      if (/speed_min/.test(n)) return put(dyn.speed, m, g); if (/tach_min/.test(n)) return put(dyn.tach, m, g);
      if (/wheel_wheel_tire|wheel_rim|rotor|caliper/i.test(n)) { const fix = /caliper/i.test(n); for (let i = 0; i < 4; i++) { const t = pick(g, (x, z) => (x > 0) === (i % 2 === 0) && (z > 0) === (i < 2)); if (t) { put(wheel[i][fix ? 'fix' : 'spin'], m, t); if (m.name === 'tire') tyre[i] = t; } } return; }
      if (C.old && /lod0_/.test(n) && /^(plastic2|rubber_trim|chrome_2)$/.test(m.name) && !unwipe(g, C.old)) return;
      put(stat, m, g);
    });
    const add = (parent, set, off = null) => { const r = []; for (const k in set) { const l = set[k].l, mix = l.some((x) => !x.index), g = l.length > 1 ? mergeGeometries(mix ? l.map((x) => (x.index ? x.toNonIndexed() : x)) : l) : l[0]; if (off) g.translate(-off.x, -off.y, -off.z); const q = new THREE.Mesh(g, this.mat(set[k].m)); q.layers.set(1); g.setAttribute('aO', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1)); q.renderOrder = q.material.transparent ? 3 : -1; /* салон першим: закрите ним не малюється */ parent.add(q); r.push(q); } return r; };
    const fixed = add(M, stat).filter((q) => !q.material.transparent); bakeAO(fixed.map((q) => q.geometry), fixed.filter((q) => q.material.defines.CABIN !== undefined).map((q) => q.geometry));
    this.hubs = tyre.map(center); this.r = (tyre[0].boundingBox.max.y - tyre[0].boundingBox.min.y) / 2;
    wheel.forEach((w, i) => {
      const h = this.hubs[i], lean = this.wheels[i].spin.parent.quaternion.setFromUnitVectors(V3(1, 0, 0), wheelAxis(points(tyre[i]))), inv = lean.clone().invert(), O = V3(), Y = V3(0, 1, 0), Z = V3(0, 0, 1), size = V3();
      for (const k in w.spin) for (const g of w.spin[k].l) { g.translate(-h.x, -h.y, -h.z); g.applyQuaternion(inv); g.computeBoundingBox(); g.boundingBox.getSize(size); if (Math.min(size.y, size.z) < 0.17) continue; const o = middle(points(g), O, Y, Z); if (o.length() < 0.02) g.translate(-o.x, -o.y, -o.z); } // диск, шина й гальмо мають один центр
      add(this.wheels[i].spin, w.spin); add(this.wheels[i], w.fix, h);
    });
    // Кермо обертається навколо власної осі
    const pivot = (set, main, hub, ax = thinAxis(main)) => { const G = new THREE.Group(), spin = new THREE.Group(), c = hub ?? center(main.clone()); G.position.copy(c); G.quaternion.setFromUnitVectors(V3(0, 0, 1), ax); const inv = G.quaternion.clone().invert(); for (const k in set) for (const q of set[k].l) { q.translate(-c.x, -c.y, -c.z); q.applyQuaternion(inv); } add(spin, set); G.add(spin); M.add(G); return spin; };
    this.steerG = pivot(dyn.steer, null, ...rimAxis(Object.values(dyn.steer).flatMap((s) => s.l)));
    const dial = (set) => { const cap = Object.values(set).filter((s) => s.m.name !== 'gauge_needle').flatMap((s) => s.l), hub = mergeGeometries(cap.length ? cap : Object.values(set).flatMap((s) => s.l)); if (cap.length) return pivot(set, hub, center(hub));
      const P = hub.attributes.position, m = V3(), q = V3(), c = center(hub), e = c.clone(); for (let i = 0; i < P.count; i++) m.addScaledVector(q.fromBufferAttribute(P, i), 1 / P.count); const d = m.clone().sub(c).normalize(); let far = -1; for (let i = 0; i < P.count; i++) far = Math.max(far, q.fromBufferAttribute(P, i).sub(c).dot(d)); return pivot(set, hub, e.addScaledVector(d, far * 0.8)); }; // у стрілки без ковпачка вісь там, де густіше вершин
    this.nSpeed = dial(dyn.speed); this.nTach = dial(dyn.tach); this.vS = this.vT = 0;
    // Дзеркала
    const eye = this.eye.fromArray(C.eye); this.mirrors = mirrors.map(([n, g]) => { const c = center(g), side = /Left/.test(n) ? 1 : /Right/.test(n) ? -1 : 0, want = V3(side * 0.16, side ? -0.03 : -0.02, -1).normalize(), N = eye.clone().sub(c).normalize().add(want).normalize(); const m = new THREE.ShaderMaterial({ uniforms: { ...this.mU, uN: { value: N }, uRot: { value: new THREE.Matrix3() } },
      vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 w; uniform sampler2D tM; uniform mat4 uVP; uniform vec3 uN; uniform mat3 uRot; uniform float uOn; void main(){ vec3 d = reflect(normalize(w - cameraPosition), normalize(uRot * uN)); vec4 q = uVP * vec4(d, 0.0); vec2 uv = q.xy / q.w * 0.5 + 0.5; vec3 c = vec3(0.008, 0.011, 0.018); if (uOn > 0.5 && q.w > 0.0 && uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) c = texture2D(tM, uv).rgb * 0.8; gl_FragColor = vec4(c, 1.0); }` }); const q = new THREE.Mesh(g, m); q.layers.set(1); M.add(q); return q; });
    this.makeGlass(glassF, C, glassM); { const b = new THREE.Box3(), v = V3(), L = []; let top = 0; this.beamAt = null; M.traverse((o) => { if (o.isMesh && o.material.name === 'head_light') { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) if (v.fromBufferAttribute(p, i).x > 0.3) top = Math.max(top, v.y), L.push(v.clone()); } }); for (const q of L) if (q.y > top - 0.165) b.expandByPoint(q); if (!b.isEmpty()) this.beamAt = [b.min.x * 0.35 + b.max.x * 0.65, (b.min.y + b.max.y) / 2, b.max.z]; }
    { const v = V3(); this.turnAt = [1.9, -2]; M.traverse((o) => { if (!o.isMesh || !/^(detail_glass_\w+|lights_glass|lens_\w+)$/.test(o.material.name)) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const f = v.z > 0 ? 0 : 1, b = C.turn[f], x = Math.abs(v.x); if (x > b[0] && x < b[1] && v.y > b[2] && v.y < b[3]) this.turnAt[f] = f ? Math.min(this.turnAt[f], v.z) : Math.max(this.turnAt[f], v.z); } }); }
    // Де в моделі задні ліхтарі: середина скла габаритів, поворотів і заднього ходу [від середини машини, висота, вздовж]. Звідси йде світло на сніг
    { const spot = (re, to = 9) => { const v = V3(), s = [0, 0, 9]; let n = 0; M.traverse((o) => { if (!o.isMesh || !re.test(o.material.name)) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (v.z > -1 || Math.abs(v.x) < 0.3 || Math.abs(v.x) > to) continue; n++; s[0] += Math.abs(v.x); s[1] += v.y; s[2] = Math.min(s[2], v.z); } }); return n ? [s[0] / n, s[1] / n, s[2]] : null; };
      const t = spot(/^tail_light_lod0$/) ?? spot(/^(detail_glass_red|lens_red|lights_glass)$/) ?? [0.6, C.tail[1] + 0.3, C.tail[2] + 0.75], r = C.turn[1]; this.rear = { tail: t, turn: r[0] < 2 ? [(r[0] + r[1]) / 2, (r[2] + r[3]) / 2, this.turnAt[1]] : t, rev: spot(/^reverse_light_lod0$/) ?? spot(/^lens_clear$/, 0.46) ?? t }; }
    // Посадка: колеса моделі збігаються з колесами фізики
    const zf = (this.hubs[0].z + this.hubs[1].z) / 2; this.mount.position.set(0, this.r - this.hubs[0].y, spec.a - zf); this.room.back = 0.2 - (spec.half?.[1] ?? 2.2) - this.mount.position.z;
    this.cabin.position.set(0.34 * this.hand, 0.90, 0.20); this.bounce.position.set(0, 1.45, 1.7); this.cabin.color.setRGB(...C.glow).lerp(new THREE.Color(1, 0.75, 0.5), 0.45);
    M.traverse((o) => { o.castShadow = false; if (o.isMesh) { o.receiveShadow = !PHONE; o.frustumCulled = false; } }); this.casts = undefined; return this; // тінь на машині буває лише від сонця, на світанку й заході
  }
  mat(src) {
    const n = src.name; if (this.mats[n]) return this.mats[n]; const C = this.cfg, lac = n === 'body' || n === 'body_2', m = new THREE[lac ? 'MeshPhysicalMaterial' : 'MeshStandardMaterial']({ name: n, color: src.color, map: src.map, roughness: Math.max(0.12, src.roughness), metalness: src.metalness, transparent: src.transparent, opacity: src.opacity, depthWrite: !src.transparent, side: src.side, envMap: this.env, envMapIntensity: 1 }); m.defines = { ...m.defines, CAR: '' };
    if (/^(body|body_2|plastic2|rubber_trim|bottom|tire|rim|material|material_48|outer_rim|inner_rim|tail_light_lod0|lights_glass|detail_glass_red|head_light|trim_\w+|lens_\w+|plate)$/.test(n)) this.soil(m, /tire|^(outer_|inner_)?rim$|material/.test(n));
    const kind = m.userData.kind = lac ? 'paint' : /^(window|glass|black_glass|detail_glass_\w+|lights_glass|lens_\w+|trim_gloss|trim_carbon)$/.test(n) ? 'glass' : /^(chrome\w*|textured_reflector|reflector|reflector_cp|emblem)$/.test(n) ? 'chrome' : /^(material|material_48|material_54|rim|inner_rim|outer_rim|rotor)$/.test(n) ? 'rim' : /^(plastic2|rubber_trim|rubber|grille\w*)$/.test(n) ? 'trim' : null; if (kind) this.live(m, kind);
    if (/^(detail_glass_\w+|lights_glass|lens_\w+|textured_reflector|reflector)$/.test(n)) this.signal(m);
    if (m.map) m.map.anisotropy = 8;
    const glow = (k, c = C.glow) => { m.emissive.setRGB(...c); m.emissiveMap = m.map; m.emissiveIntensity = k; };
    if (/^(window|glass)$/.test(n)) { m.color.setRGB(0.01, 0.012, 0.014); m.opacity = 0.16; m.roughness = 0.05; }
    if (/^(chrome|material|chrome_2|textured_reflector|reflector|reflector_cp)$/.test(n)) { m.metalness = Math.max(m.metalness, 0.85); m.roughness = Math.max(0.16, Math.min(0.35, m.roughness)); }
    if (lac) { m.roughness = 0.42; m.metalness = 0.3; m.clearcoat = 1; m.clearcoatRoughness = 0.05; if (m.color.r + m.color.g + m.color.b < 0.05) m.color.setRGB(0.012, 0.013, 0.016); }
    if (n.startsWith('gauge_emissive')) glow(2.3); if (n.startsWith('display')) { glow(1.6, [1, 1, 1]); m.color.setRGB(0, 0, 0); m.roughness = 1; m.envMapIntensity = 0; } // екран світить сам: чужі фари ззаду його не вибілюють
      if (n === 'ambient') glow(0.5, [0.08, 0.3, 1]); if (n === 'gauge_needle') { m.emissive.setRGB(1, 0.16, 0.03); m.emissiveIntensity = 1.1; }
    if (n === 'digital_gauge') { m.emissive.setRGB(0.5, 0.03, 0.01); m.emissiveIntensity = 0.12; }
    if (n === 'badge' || n === 'emblem') m.emissiveIntensity = 0;
    if (n === 'lens_clear') { m.color.setRGB(0.6, 0.62, 0.65); m.transparent = true; m.depthWrite = false; m.opacity = 0.16; m.roughness = 0.05; }
    if (n === 'head_light') { m.emissive.setRGB(1, 0.72, 0.36); m.emissiveMap = C.lampMap ? m.map : null; m.emissiveIntensity = 9; this.mHead = m; }
    if (n === 'tail_light_lod0') { m.emissive.setRGB(1, 0.03, 0.01); if (C.lampMap) m.emissiveMap = m.map; m.emissiveIntensity = 2; this.mTail = m; }
    if (n === 'detail_glass_red' || n === 'lights_glass' || n === 'lens_red') { m.emissive.setRGB(1, 0.05, 0.02); m.emissiveMap = m.map; m.emissiveIntensity = 0.3; this.mLens = m; }
    if (n === 'reverse_light_lod0') { m.emissive.setRGB(1, 0.72, 0.36); m.emissiveIntensity = 0; /* той самий відтінок, що в передніх фар */ this.mRev = m; }
    if (/chrome|metal/.test(n)) m.envMapIntensity = 0.55; if (/cloth|headliner|mottled|leather|plastic|rubber|solid/.test(n)) m.envMapIntensity = 0.45;
    // Салон: тканина, шкіра чи пластик; вид зерна, сторона плитки в метрах, глибина рельєфу, найтемніший колір (чорне з моделі зовсім не ловить світла)
    const g = /cloth|headliner|floor|belt/.test(n) ? [1, 0.17, 0.9, 0.034] : /leather/.test(n) ? [0, 0.15, 0.85, 0.030] : /plastic(?!2)|mottled|console|^dash|^interior$|^solid$|^misc$|^trim_(tex|box|cap|misc)/.test(n) ? [2, 0.11, 0.8, 0.024] : null; if (g) this.grain(m, ...g);
    if (/plastic|mottled|badge|misc|leather|console|^solid$/.test(n) && m.map && !/^bump_leather/.test(n)) this.backlit(m);
    return this.mats[n] = m;
  }
  // Повороти: скло й відбивач лампи в межах turn спалахують бурштиновим
  signal(m) {
    const was = m.onBeforeCompile, key = m.customProgramCacheKey, U = this.turnU; m.customProgramCacheKey = () => key.call(m) + 'turn' + (m.name === 'lens_clear');
    m.onBeforeCompile = (s) => { was.call(m, s); Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTp = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTp; uniform float uTurn, uTurnK, uRev; uniform vec4 uTurnF, uTurnR;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${m.name === 'lens_clear' ? '\n if (uRev > 0.5 && vTp.z < 0.0 && abs(vTp.x) < 0.46) totalEmissiveRadiance += vec3(1.0, 0.72, 0.36) * 1.6 / clamp(diffuseColor.a, 0.12, 1.0);' : ''}
      if (uTurn > 0.002) { vec4 b = vTp.z > 0.0 ? uTurnF : uTurnR; vec2 p = vec2(abs(vTp.x), vTp.y), c = (b.xz + b.yw) * 0.5; if (all(greaterThan(p, b.xz)) && all(lessThan(p, b.yw))) { float r = length(p - c); totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(1.0, 0.27, 0.012) * (1.6 + 9.0 * exp(-r * r * 700.0)) * (vTp.z > 0.0 ? uTurnK : 1.0) / clamp(diffuseColor.a, 0.12, 1.0), uTurn); } }`); };
  }
  // Відблиски вулиці поверх решти: під брудом і снігом їх немає
  live(m, kind) {
    const was = m.onBeforeCompile, key = m.customProgramCacheKey, dirty = m.defines.SOIL !== undefined; m.customProgramCacheKey = () => key.call(m) + kind + dirty;
    m.onBeforeCompile = (s) => { was.call(m, s); if (kind === 'paint') s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n ' + FLAKES).replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.clearcoat *= 1.0 - max(gr.x, gr.y);'); gloss(s, kind, dirty ? 'max(gr.x, gr.y) * 1.15' : '0.0'); };
  }
  // Зерно шкіри, пластику й тканини: size — сторона плитки в метрах, k — глибина, low — найтемніший колір. Тут же м'які тіні з ao.js
  grain(m, kind, size, k, low) {
    const U = { tGrain: GRAIN[kind], tSoil: soilNoise() }, was = m.onBeforeCompile, key = m.customProgramCacheKey; m.defines = { ...m.defines, CABIN: '' }; m.customProgramCacheKey = () => key.call(m) + ['grain', kind, size, k].join();
    m.onBeforeCompile = (s) => { was.call(m, s); Object.assign(s.uniforms, U);
      if (!s.vertexShader.includes('vMp')) { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMp, vMn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMp = position; vMn = normal;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMp, vMn; uniform sampler2D tSoil;'); }
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aO; varying float vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = aO;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vO; uniform sampler2D tGrain; vec3 gg; vec2 gu;').replace('void main() {', BUMP + '\nvoid main() {')
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n { vec3 f = abs(vMn); gu = (f.y > f.x && f.y > f.z ? vMp.xz : f.x > f.z ? vMp.zy : vMp.xy) / ${size.toFixed(3)}; gg = texture2D(tGrain, gu).rgb; float worn = texture2D(tSoil, gu * ${(size * 1.3).toFixed(3)}).r; diffuseColor.rgb = max(diffuseColor.rgb, vec3(1.04, 1.0, 0.94) * ${low.toFixed(3)}) * mix(1.0, gg.b * 2.0, 0.9) * (0.86 + 0.28 * worn); roughnessFactor = clamp(roughnessFactor * (0.84 + 0.30 * worn) + 0.35 * (0.5 - gg.b), 0.22, 1.0); }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n normal = bumped(normal, (gg.xy * 2.0 - 1.0) * ${k.toFixed(2)} * (1.0 - smoothstep(0.02, 0.35, length(fwidth(gu)))), gu);`)
        .replace('#include <aomap_fragment>', '{ float o = vO * vO * (1.6 - 0.6 * vO); reflectedLight.directDiffuse *= o; reflectedLight.directSpecular *= o; reflectedLight.indirectDiffuse *= vO; reflectedLight.indirectSpecular *= o; }'); };
  }
  // Підсвітка кнопок: білі значки й написи на темних деталях панелі світяться кольором приладів, кольорові — своїм
  backlit(m) {
    const was = m.onBeforeCompile, key = m.customProgramCacheKey, U = this.glowU; U.uGlow.value.setRGB(...this.cfg.glow); m.customProgramCacheKey = () => key.call(m) + 'lit';
    m.onBeforeCompile = (s) => { was.call(m, s); Object.assign(s.uniforms, U); if (!s.vertexShader.includes('vMp')) { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMp = position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMp;'); }
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uGlow; uniform float uDash;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (vMp.z > 0.12 && vMp.z < 1.15 && vMp.y > 0.42 && vMp.y < 1.03 && abs(vMp.x) < 0.8) { vec3 tx = texture2D(map, vMapUv).rgb; float hi = max(tx.r, max(tx.g, tx.b)), lo = min(tx.r, min(tx.g, tx.b)); totalEmissiveRadiance += uDash * (mix(uGlow, vec3(1.0, 0.8, 0.6), 0.25) * smoothstep(0.07, 0.45, lo) + tx * smoothstep(0.12, 0.5, hi - lo) * 0.8); }`); };
  }
  // Налиплий сніг і сіра каша: формули в grime.js. На колесах лише бруд, бо сніг із них злітає
  soil(m, wheel) {
    const U = this.soilU; m.defines = { ...m.defines, SOIL: '' }; m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U, { tSoil: soilNoise() }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMp, vMn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMp = position; vMn = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMp, vMn; uniform vec2 uSoil; uniform vec4 uCab; vec2 gr;').replace('void main() {', GRIME_GLSL + '\nvoid main() {').replace('#include <color_fragment>', `#include <color_fragment>\n gr = ${wheel ? 'vec2(0.0, uSoil.y * (0.35 + 0.9 * texture2D(tSoil, vMp.zy * 2.7).r * texture2D(tSoil, vMp.yz * 9.0).g))' : 'grime(vMp, normalize(vMn), uSoil.x, uSoil.y)'}; if (abs(vMp.x) < uCab.x && vMp.z > uCab.w && (vMp.y < uCab.y && vMp.z < uCab.z || vMp.y < uCab.y - 0.35 && vMp.z < uCab.z + 0.45)) { gr *= 0.0; snowH = 0.0; } diffuseColor.rgb = grimeColor(diffuseColor.rgb, gr);`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = grimeBump(normal, snowH * 0.007);').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.92, max(gr.x, gr.y));').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= 1.0 - max(gr.x, gr.y);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= 1.0 - 0.6 * max(gr.x, gr.y);'); };
    m.customProgramCacheKey = () => 'soil' + wheel;
  }
  // Сніг нападає на стоянці й у замет, на ходу його здуває; бруд росте з кілометрами, найшвидше на мокрому асфальті
  weather(dt, veh, snowing) {
    this.snowing = snowing;
    const v = this.soilU.uSoil.value, sp = Math.hypot(veh.v[0], veh.v[2]), rest = Math.max(0, 0.04 + 0.3 * snowing - 0.4 * Math.min(1, sp / 20)); let bare = 0; for (const w of veh.wheels) bare += (w.bare ?? 0) / 4;
    v.x += (rest - v.x) * dt * (rest > v.x ? 0.012 * (0.4 + snowing) : 0.02 + sp * 0.0012); v.x = Math.min(0.6, v.x + Math.min(1.5, veh.plow) * dt * 0.2); v.y = Math.min(0.3, v.y + sp * dt / (bare > 0.5 ? 9000 : 16000)); // бруд лише трохи притрушує низ, кузов завжди видно
  }
  clean() { this.soilU.uSoil.value.set(0, 0); this.pane.clear(); }
  get dirty() { const v = this.soilU.uSoil.value; return Math.max(v.x, v.y); }
  makeGlass(g, C, src) {
    // Межі беремо з самого скла, а не з таблиці: так сніг доходить до країв у кожній машині
    const p = g.attributes.position, G = outline(p), uv = new Float32Array(p.count * 2), test = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), rc = new THREE.Raycaster();
    // Точка на склі за (вправо, висота): промінь із салону вперед. Для правого керма S = −1, тож «вправо» стає «вліво»
    const S = this.hand, hit = (gx, y) => { rc.set(V3(-gx * S, y, -0.4), V3(0, 0, 1)); const h = rc.intersectObject(test)[0]; return h ? h.point.z : null; };
    const zb = hit(0, G.y0 + 0.02), zt = hit(0, G.y1 - 0.02), k = Math.hypot(zb - zt, G.y1 - G.y0 - 0.04) / (G.y1 - G.y0 - 0.04), L = (G.y1 - G.y0) * k, blades = C.wipers.map(([gx, len]) => [gx, Math.min(len + 0.07, L + DROP - 0.03, G.w0 - gx)]); const low = (x) => { let y = G.y0; while (y < G.y1 && hit(x, y) == null) y += 0.004; return (y - G.y0) * k; }, mid = low(0); this.pane.fit({ ...G, len: L, low: [mid, (mid - low(0.5)) / 0.25] }, blades);
    // Повітря салону: сюди сніг не пускаємо. Низ скла вигнутий, тож беремо найнижчу й найвищу точку посередині, де воно є
    { let a = null, b = null; for (let y = G.y0; y <= G.y1; y += 0.01) { const z = hit(0, y); if (z != null) { a ??= [y, z]; b = [y, z]; } } this.room = { zb: a[1] + 0.02, slope: (b[1] - a[1]) / (b[0] - a[0]), y0: a[0], top: G.y1 + 0.14, wide: G.w0 + 0.1, back: -2 }; }
    for (let i = 0; i < p.count; i++) { uv[i * 2] = -p.getX(i) * S; uv[i * 2 + 1] = (p.getY(i) - G.y0) * k; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.glass = new THREE.Mesh(g, this.pane.show); this.glass.layers.set(1); this.glass.renderOrder = 5; this.model.add(this.glass);
    // Ззовні те саме скло прозоре й блищить, як решта шибок: сніжинки й розводи на ньому видно лише із салону
    this.outer = new THREE.Mesh(g, this.mat(src)); this.outer.layers.set(1); this.outer.renderOrder = 3; this.model.add(this.outer);
    this.seats = C.seats ? unseat(this.model, ...C.seats) : [];
    // Сітка поверхні скла для щіток
    const nx = 25, ny = 15, Z = [], q = 3; for (let j = 0; j < ny; j++) { const row = []; for (let i = 0; i < nx; i++) row.push(hit((i / (nx - 1) * 2 - 1) * 0.72, G.y0 + 0.012 + j / (ny - 1) * (G.y1 - G.y0 - 0.024))); Z.push(row); }
    // Де скла вже немає (вигнутий низ, кути), продовжуємо його нахил по тому самому стовпчику: інакше важіль провалюється в салон
    for (let i = 0; i < nx; i++) { const ok = Z.map((r, j) => (r[i] == null ? -1 : j)).filter((j) => j >= 0); if (ok.length <= q) continue; const a = ok[0], b = ok.at(-1), za = Z[a][i], zb = Z[b][i], da = (Z[ok[q]][i] - za) / (ok[q] - a), db = (zb - Z[ok.at(-1 - q)][i]) / (b - ok.at(-1 - q)); for (let j = 0; j < ny; j++) Z[j][i] ??= j < a ? za + da * (j - a) : j > b ? zb + db * (j - b) : lerp(za, zb, (j - a) / (b - a)); }
    for (const row of Z) { for (let i = 1; i < nx; i++) row[i] ??= row[i - 1]; for (let i = nx - 2; i >= 0; i--) row[i] ??= row[i + 1]; }
    this.surf = (gx, gy, o) => { const a = Math.min(nx - 1.001, Math.max(0, (gx / 0.72 + 1) / 2 * (nx - 1))), y = G.y0 + gy / k, b = Math.min(ny - 1.001, (y - G.y0 - 0.012) / (G.y1 - G.y0 - 0.024) * (ny - 1)), i = a | 0, j = Math.max(0, b | 0), u = a - i, v = b - j; return o.set(-gx * S, y, (Z[j][i] * (1 - u) + Z[j][i + 1] * u) * (1 - v) + (Z[j + 1][i] * (1 - u) + Z[j + 1][i + 1] * u) * v); };
    this.gN = V3(0, zb - zt, G.y1 - G.y0).normalize(); // назовні зі скла
    const steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35, envMap: this.env, envMapIntensity: 1.6 }); steel.defines = { ...steel.defines, CAR: '' };
    this.blades = blades.map(([gx, len]) => { const g = flip(wiper(len), S), n = g.attributes.position.count, q = new THREE.Mesh(g, steel); g.userData = { p: g.attributes.position.array.slice(), n: g.attributes.normal.array.slice() }; g.attributes.position.setUsage(THREE.DynamicDrawUsage); g.attributes.normal.setUsage(THREE.DynamicDrawUsage); q.layers.set(1); q.renderOrder = 4; this.model.add(q); return { q, gx, len, n }; });
  }
  sweep(ang) { // кладе щітку на скло: кожна деталь повторює його кривину
    const c = Math.cos(ang), s = Math.sin(ang), P = V3(), N = this.gN, A = V3(), B = V3(), T = V3();
    for (const b of this.blades) { const g = b.q.geometry, { p, n } = g.userData, a = g.attributes.position.array, m = g.attributes.normal.array; this.surf(b.gx + c * b.len * 0.3, s * b.len * 0.3, A); this.surf(b.gx + c * b.len * 0.9, s * b.len * 0.9, B); B.sub(A).normalize(); T.crossVectors(N, B).normalize().multiplyScalar(this.hand);
      for (let i = 0; i < b.n * 3; i += 3) { const x = p[i], h = p[i + 1], r = p[i + 2]; this.surf(b.gx + c * r + s * x, s * r - c * x, P); a[i] = P.x + N.x * h; a[i + 1] = P.y + N.y * h; a[i + 2] = P.z + N.z * h; const u = n[i], v = n[i + 1], w = n[i + 2]; m[i] = T.x * u + N.x * v + B.x * w; m[i + 1] = T.y * u + N.y * v + B.y * w; m[i + 2] = T.z * u + N.z * v + B.z * w; }
      g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; }
  }
  // Перефарбувати кузов: hex або null, тобто як у моделі
  paint(hex) { const c = this.cfg?.paint; for (const n of ['body', 'body_2']) { const m = this.mats?.[n]; if (!m) continue; m.userData.own ??= m.color.clone(); const h = hex ?? c; if (h == null) m.color.copy(m.userData.own); else m.color.copy(hexColor(h)); } }
  setInside(b) { this.isIn = b; if (this.glass) { this.glass.visible = b; this.outer.visible = !b; for (const w of this.blades) w.q.visible = b; } for (const m of this.seats ?? []) m.visible = !b; }
  shine(out, live = false) { this.shone = [out, live]; for (const k in this.mats) { const m = this.mats[k]; m.userData.env ??= m.envMapIntensity; m.envMapIntensity = m.userData.env * (out ? lerp(live ? 4 : 5.5, live ? 0.55 : 1, this.day ?? 0) : lerp(1, 0.6, this.day ?? 0)); } } // зовні кузов ловить більше нічного неба, щоб силует читався; удень справжнього неба досить
  // Тінь від сонця: кузов, колеса й усе непрозоре. Від фар машина тіні не дає, бо вони світять із неї самої
  cast(on) { if (this.casts === on || !this.model) return; this.casts = on; this.model.traverse((o) => { if (o.isMesh) o.castShadow = on && !o.material.transparent && !o.material.isShaderMaterial; }); }
  renderMirror(renderer, scene) { // вид назад один раз, його бачать усі три дзеркала
    if (!this.mirrorRT) return; const c = this.mirrorCam; c.position.set(0, 1.0, -2.0); this.mount.localToWorld(c.position); c.quaternion.copy(this.root.quaternion); // камера дивиться в -z, тобто назад
    c.updateMatrixWorld(); const a = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(this.mirrorRT); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = a;
    const r = new THREE.Matrix4().extractRotation(c.matrixWorldInverse); this.mU.uVP.value.multiplyMatrices(c.projectionMatrix, r); this.mU.uVP.value.elements[14] = 0; this.mU.uVP.value.elements[12] = this.mU.uVP.value.elements[13] = this.mU.uVP.value.elements[15] = 0;
  }
  update(dt, t, veh, lit) {
    this.root.position.fromArray(veh.p); this.root.quaternion.fromArray(veh.q); this.body.position.y = -veh.spec.cg; if (!this.model) return;
    if (this.wiper || this.ph > 0) { this.ph += dt / (this.wiper === 2 ? 1.05 : 1.5); if (this.ph >= 1) this.ph = this.wiper ? this.ph % 1 : 0; }
    const angle = A0 + (A1 - A0) * (0.5 - 0.5 * Math.cos(this.ph * 6.28318)); if (this.isIn) this.sweep(angle);
    // Світло на снігу скла: відсвіт фар від дороги й ліхтарі, повз які їдемо
    this.lit.setRGB(0.050, 0.039, 0.026).multiplyScalar(lit ? 1 : 0.12); this.road.setRGB(0.20, 0.145, 0.08).multiplyScalar(lit ? 1 : 0.1); this.lit.r += 0.006; this.lit.g += 0.008; this.lit.b += 0.012; if (this.sky) for (const [i, n] of ['r', 'g', 'b'].entries()) { this.lit[n] += this.sky[i] * 0.62; this.road[n] += this.sky[i] * 0.42; } // удень сніг на склі світлий від неба
    for (const l of this.lamps) { const x = l.position.x - veh.p[0], y = l.position.y - veh.p[1], z = l.position.z - veh.p[2], k = l.intensity * 0.016 * (0.4 + 0.6 * Math.max(0, (x * veh.F[0] + z * veh.F[2]) / (Math.hypot(x, y, z) + 0.1))) / (6 + x * x + y * y + z * z); for (const n of ['r', 'g', 'b']) { this.lit[n] += l.color[n] * k; this.road[n] += l.color[n] * k * 1.4; } }
    const fresh = veh.plow > 0.55 && veh.speed > 3 && (this.hitT = (this.hitT ?? 0) - dt) < 0 ? Math.min(1, veh.plow * 0.42) : 0; if (fresh) this.hitT = 0.9;
    this.pane.update(dt, { angle, snowing: this.snowing ?? 0.7, speed: Math.abs(veh.speed), hit: fresh, lit: this.lit, road: this.road });
    this.dome.intensity += ((this.domeOn ? 2.6 : 0) - this.dome.intensity) * (1 - Math.exp(-dt * 7));
    this.steerG.rotation.z = veh.steer * 14; // вісь дивиться на водія: + проти годинникової, тобто вліво
    const k = 1 - Math.exp(-dt * 12); this.vS += (Math.abs(veh.speed) * 3.6 * 1.03 - this.vS) * k; this.vT += (veh.rpm / 1000 - this.vT) * k; this.nSpeed.rotation.z = -this.cfg.speed(this.vS) - (this.cfg.turnFrom ?? 0) * DEG; this.nTach.rotation.z = -this.cfg.tach(this.vT) - (this.cfg.turnFrom ?? 0) * DEG;
    veh.wheels.forEach((w, i) => { const o = this.wheels[i], h = this.hubs[i]; o.position.set(h.x, h.y + (veh.spec.strut ?? 0.2) - (w.hub ?? 0.2), h.z); o.rotation.y = w.steer; o.spin.rotation.x = w.rot; });
    // Аварійка: реле клацає двічі за 0,72 с, нитка лампи розжарюється й гасне не миттю
    this.blinkT = this.hazard ? this.blinkT + dt : 0; this.flash = this.hazard && this.blinkT % 0.72 < 0.38; const T = this.turnU.uTurn; T.value += ((this.flash ? 1 : 0) - T.value) * (1 - Math.exp(-dt * 28));
    const br = veh.brake > 0.02, rev = veh.gear === 0; if (this.mTail) this.mTail.emissiveIntensity = br ? 10 : 2.2; if (this.mLens) this.mLens.emissiveIntensity = (br ? 1.6 : 0.35) * (this.cfg.lens ?? 1); if (this.mRev) this.mRev.emissiveIntensity = rev ? 2.6 : 0; this.turnU.uRev.value = rev && !this.mRev ? 1 : 0; /* де окремої лампи немає (A8), світиться прозоре скло */ if (this.mHead) this.mHead.emissiveIntensity = lit ? 9 : 0;
    // Усе заднє світло складається в одну подвійну лампу: колір і місце беремо від того, що зараз горить і наскільки сильно
    { const L = this.tail, P = L.position.set(0, 0, 0), Z = this.rear, c = L.color.setRGB(0, 0, 0); let sum = 0, half = 0; const mix = (k, r, g, b, x, y, z, w) => { if (k < 0.01) return; c.r += r * k; c.g += g * k; c.b += b * k; P.x += x * k; P.y += y * k; P.z += z * k; half += w * k; sum += k; };
      this.stop = (this.stop ?? 0) + ((br ? 1 : 0) - (this.stop ?? 0)) * (1 - Math.exp(-dt * 30)); mix(2.6 + 7.4 * this.stop, 1, 0.055, 0.025, 0, Z.tail[1], Z.tail[2], Z.tail[0]);
      if (rev) mix(4.5, 0.95, 0.78, 0.26, 0, Z.rev[1], Z.rev[2], Z.rev[0]); /* разом із червоним габаритом виходить відтінок передніх фар */ mix(9 * T.value, 1, 0.34, 0.03, 0, Z.turn[1], Z.turn[2], Z.turn[0]);
      if (this.fire > 0) { const E = this.cfg.pipes ?? [[0, -0.27, -2.2]], m = this.mount.position, x = E.map((e) => e[0]), a = Math.min(...x), b = Math.max(...x); mix(14 * this.fire, 1, 0.42, 0.08, (a + b) / 2, E[0][1] + veh.spec.cg - m.y + 0.1, E[0][2] - m.z - 0.1, (b - a) / 2); } // спалах із труби
      P.multiplyScalar(1 / sum); L.decay = half / sum; L.distance = Math.atan2(veh.F[0], veh.F[2]); }
    this.bounce.intensity = lit ? 0.14 : 0.01;
    const R = new THREE.Matrix3().setFromMatrix4(this.mount.matrixWorld); for (const m of this.mirrors) m.material.uniforms.uRot.value.copy(R);
  }
}

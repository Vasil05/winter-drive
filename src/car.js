// Машина з готової 3D-моделі: оживляє кермо, колеса, стрілки, дзеркала, ліхтарі, двірники.
// Координати моделі: +z вперед, +x вліво, як у фізиці. Назви деталей спільні для обох моделей.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GRIME_GLSL, soilNoise } from './grime.js';
import { loadImage, BUMP } from './layers.js';
import { fitJeep } from './jeep.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), DEG = Math.PI / 180;
const curve = (pts) => (x) => { for (let i = 1; i < pts.length; i++) if (x <= pts[i][0] || i === pts.length - 1) { const [a, b] = [pts[i - 1], pts[i]]; return (b[1] + (a[1] - b[1]) * Math.max(0, Math.min(1, (b[0] - x) / (b[0] - a[0])))) * DEG; } return 0; };
export const MODELS = {
  bmw: { url: 'cars/bmw-m5-e28.glb', drop: /hooda_plastic2|body_chrome_2/, eye: [0.35, 1.075, -0.10], pitch: -0.10, glow: [1.0, 0.42, 0.10],
    lamps: [0.61, 0.47, 2.2], tail: [0, 0.3, -3.1], glass: { y0: 0.77, y1: 1.19, w0: 0.70, w1: 0.565 }, wipers: [[-0.52, 0.60], [0.10, 0.56]],
    speed: curve([[20, 0], [140, 135], [280, 270]]), tach: curve([[0, 0], [8, 230]]) },
  audi: { url: 'cars/audi-s4-b5.glb', drop: /lod0_body_plastic2/, eye: [0.35, 1.075, -0.10], pitch: -0.10, glow: [1.0, 0.10, 0.05],
    lamps: [0.57, 0.50, 2.16], tail: [0, 0.3, -3.0], glass: { y0: 0.82, y1: 1.14, w0: 0.65, w1: 0.545 }, wipers: [[-0.50, 0.56], [0.10, 0.52]],
    speed: curve([[0, 0], [257, 265]]), tach: curve([[0, 0], [1, 28], [7, 242]]) },
  // У джипів нуль на шкалі вниз-ліворуч, а стрілка намальована вгору: звідси turnFrom
  defender: { url: 'cars/defender.glb', fit: fitJeep, drop: /$^/, eye: [0.42, 1.605, -0.66], pitch: -0.10, glow: [0.55, 0.95, 0.5], turnFrom: -125,
    lamps: [0.545, 0.89, 1.42], tail: [0, 0.6, -3.1], glass: { y0: 1.41, y1: 1.77, w0: 0.69, w1: 0.67 }, wipers: [[-0.62, 0.36], [-0.02, 0.36]],
    speed: curve([[0, 0], [140, 250]]), tach: curve([[0, 0], [6, 240]]) },
  bokaroo: { url: 'cars/bokaroo.glb', fit: fitJeep, drop: /$^/, eye: [0.385, 1.5, -0.24], pitch: -0.10, glow: [0.35, 0.8, 1.0], turnFrom: -125,
    lamps: [0.67, 1.01, 2.12], tail: [0, 0.6, -2.9], glass: { y0: 1.36, y1: 1.77, w0: 0.71, w1: 0.66 }, wipers: [[-0.6, 0.4], [0.02, 0.4]],
    speed: curve([[0, 0], [140, 250]]), tach: curve([[0, 0], [6, 240]]) },
  e34: { url: 'cars/bmw-m5-e34.glb', drop: /$^/, eye: [0.36, 1.07, -0.16], pitch: -0.10, glow: [1.0, 0.42, 0.10], paint: 0x7d0a0c,
    lamps: [0.58, 0.44, 2.12], tail: [0, 0.3, -3.1], glass: { y0: 0.80, y1: 1.15, w0: 0.68, w1: 0.545 }, wipers: [[-0.52, 0.58], [0.10, 0.54]],
    speed: curve([[0, 0], [280, 270]]), tach: curve([[0, 0], [8, 240]]) },
  rs2: { url: 'cars/audi-rs2.glb', drop: /$^/, eye: [0.31, 1.045, -0.15], pitch: -0.10, glow: [1.0, 0.10, 0.05], paint: 0x0a2f86,
    lamps: [0.55, 0.50, 2.13], tail: [0, 0.3, -2.9], glass: { y0: 0.80, y1: 1.12, w0: 0.62, w1: 0.50 }, wipers: [[-0.50, 0.54], [0.10, 0.50]],
    speed: curve([[0, 0], [300, 270]]), tach: curve([[0, 0], [8, 240]]) },
  s1: { url: 'cars/audi-quattro-s1.glb', drop: /$^/, eye: [0.30, 0.95, -0.30], pitch: -0.09, glow: [1.0, 0.35, 0.08], paint: 0xffffff,
    lamps: [0.6, 0.42, 1.9], tail: [0, 0.3, -2.7], glass: { y0: 0.73, y1: 1.0, w0: 0.65, w1: 0.55 }, wipers: [[-0.48, 0.5], [0.08, 0.46]],
    speed: curve([[0, 0], [260, 260]]), tach: curve([[0, 0], [9, 250]]) },
  a8: { url: 'cars/audi-a8-d2.glb', cabin: [0.79, 1.1, 1.0, -1.6], seats: [-0.25, 0.1], fit: fitJeep, drop: /$^/, eye: [0.43, 1.13, -0.13], pitch: -0.10, glow: [1.0, 0.12, 0.05], paint: 0x10131a, turnFrom: -120,
    lamps: [0.58, 0.63, 2.28], tail: [0, 0.4, -3.2], glass: { y0: 0.90, y1: 1.27, w0: 0.72, w1: 0.58 }, wipers: [[-0.55, 0.6], [0.10, 0.56]],
    speed: curve([[0, 0], [260, 240]]), tach: curve([[0, 0], [8, 240]]) },
  p911: { url: 'cars/porsche-911-rs.glb', fit: fitJeep, drop: /$^/, eye: [0.36, 1.08, -0.13], pitch: -0.10, glow: [1.0, 0.9, 0.7], paint: 0xc9b30c, turnFrom: -120,
    lamps: [0.6, 0.62, 1.86], tail: [0, 0.4, -2.8], glass: { y0: 0.89, y1: 1.23, w0: 0.62, w1: 0.50 }, wipers: [[-0.48, 0.5], [0.08, 0.48]],
    speed: curve([[0, 0], [300, 240]]), tach: curve([[0, 0], [8, 240]]) },
};
// Кольори кузова з 90-х. null — як у моделі
export const COLORS = [['Заводський', null], ['Білий', 0xe9e9e4], ['Срібний', 0x8d9299], ['Графіт', 0x23262b], ['Чорний', 0x07080a], ['Червоний', 0x9c0d0f], ['Вишневий', 0x3d060c], ['Помаранчевий', 0xb8430a], ['Жовтий', 0xc9a106], ['Зелений', 0x0d3a20], ['Мʼятний', 0x4f9d86], ['Блакитний', 0x3d7fae], ['Синій', 0x0b2a82], ['Фіолетовий', 0x35155c], ['Бежевий', 0x9a8a68], ['Рожевий', 0xb8557c]];
const hexColor = (h) => new THREE.Color(h);
const loader = new GLTFLoader(), cache = {};
// Деякі хостинги не віддають .glb: тоді беремо ту саму модель текстом (base64) з .glb.json
async function fetchModel(url) {
  let r = await fetch(url).catch(() => null); if (r?.ok) return r.arrayBuffer();
  r = await fetch(url + '.json'); if (!r.ok) throw new Error('не завантажилась модель машини'); const s = atob((await r.json()).glb), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b.buffer;
}
export const loadModel = (url) => load(url);
const load = (url) => cache[url] ??= fetchModel(url).then((b) => loader.parseAsync(b, '')).catch((e) => { delete cache[url]; throw e; });

function bake(mesh) { // геометрія у координатах моделі, однаковий набір атрибутів
  const s = mesh.geometry, g = new THREE.BufferGeometry(), n = s.attributes.position.count, v = V3(), N = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const P = new Float32Array(n * 3), Q = new Float32Array(n * 3), U = new Float32Array(n * 2), { position: p, normal: q, uv } = s.attributes;
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).toArray(P, i * 3); v.fromBufferAttribute(q, i).applyMatrix3(N).normalize().toArray(Q, i * 3); if (uv) { U[i * 2] = uv.getX(i); U[i * 2 + 1] = uv.getY(i); } }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setIndex(s.index ? Array.from(s.index.array) : [...Array(n).keys()]); return g;
}
function pick(g, test) { // лише трикутники, чий центр проходить перевірку
  const p = g.attributes.position, I = g.index.array, out = []; for (let i = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], c = I[i + 2]; if (test((p.getX(a) + p.getX(b) + p.getX(c)) / 3, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3, (p.getY(a) + p.getY(b) + p.getY(c)) / 3)) out.push(a, b, c); }
  if (!out.length) return null; const r = g.clone(); r.setIndex(out); return r.toNonIndexed();
}
function thinAxis(g) { // нормаль до плоскої деталі: напрямок найменшого розкиду точок
  const p = g.attributes.position, c = V3(), v = V3(), n = p.count; for (let i = 0; i < n; i++) c.add(v.fromBufferAttribute(p, i)); c.multiplyScalar(1 / n);
  let best = null, bv = Infinity; for (let a = -0.2; a <= 1.4; a += 0.01) { const d = V3(0, Math.sin(a), -Math.cos(a)); let s = 0; for (let i = 0; i < n; i += 3) s += v.fromBufferAttribute(p, i).sub(c).dot(d) ** 2; if (s < bv) { bv = s; best = d; } }
  return best; // дивиться на водія
}
// Спинки й підголівники передніх сидінь (цілі шматки між z0 і z1) окремими сітками: із салону вони лізуть просто в очі, тож там їх ховаємо
function unseat(model, z0, z1) {
  const out = [], L = []; model.traverse((m) => { if (m.isMesh && /rubber_trim|dash_plastic/.test(m.material.name)) L.push(m); });
  for (const m of L) {
    const g = m.geometry, p = g.attributes.position, I = g.index ? g.index.array : Uint32Array.from({ length: p.count }, (_, i) => i), ids = new Map(), up = [], at = new Uint32Array(p.count);
    for (let i = 0; i < p.count; i++) { const k = `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`; if (!ids.has(k)) { ids.set(k, up.length); up.push(up.length); } at[i] = ids.get(k); }
    const top = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }; for (let i = 0; i < I.length; i += 3) { const a = top(at[I[i]]); up[top(at[I[i + 1]])] = a; up[top(at[I[i + 2]])] = a; }
    const box = new Map(); for (const v of I) { const k = top(at[v]), b = box.get(k) ?? box.set(k, [9, 9, 9, -9, -9, -9]).get(k); [p.getX(v), p.getY(v), p.getZ(v)].forEach((q, j) => { b[j] = Math.min(b[j], q); b[j + 3] = Math.max(b[j + 3], q); }); }
    const seat = (v) => { const [x0, y0, a, x1, y1, b] = box.get(top(at[v])), x = Math.abs(x0 + x1) / 2; return a > z0 && b < z1 && y0 > 0.38 && y1 < 1.22 && x > 0.2 && x < 0.6 && x1 - x0 > 0.2; };
    const keep = [], cut = []; for (let i = 0; i < I.length; i += 3) (seat(I[i]) ? cut : keep).push(I[i], I[i + 1], I[i + 2]); if (!cut.length) continue;
    const q = m.clone(false); q.geometry = g.clone(); q.geometry.setIndex(cut); g.setIndex(keep); m.parent.add(q); out.push(q);
  }
  return out;
}
const center = (g) => { g.computeBoundingBox(); return g.boundingBox.getCenter(V3()); };

const GLASS_FS = `varying vec2 g; varying vec3 vN; uniform vec2 uHit; uniform float uT, uPh, uIdle, uFirst, uPer, uSnow, uSp, uLen; uniform vec4 uW; uniform vec4 uG; uniform vec3 uLit;
  const float A0 = 0.05, A1 = 1.60;
  vec4 h4(vec2 p){ vec4 q = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h4(i).x, h4(i+vec2(1,0)).x, f.x), mix(h4(i+vec2(0,1)).x, h4(i+vec2(1,1)).x, f.x), f.y); }
  float since(vec2 piv, float len, inout float rr){ vec2 d = g - piv; float r = length(d), a = atan(d.y, d.x); if (r > len || r < 0.05 || a < A0 || a > A1) return 1e3; rr = r;
    float f = acos(1.0 - 2.0 * (a - A0) / (A1 - A0)) / 6.28318; float s = min(fract(uPh - f), fract(uPh + f)) * uPer; if (uFirst > 0.5 ? uPh < f : true) s += uIdle; return s; }
  void main(){
    float rr = 0.0; float s = min(since(vec2(uW.x, 0.0), uW.y, rr), since(vec2(uW.z, 0.0), uW.w, rr));
    float a = 0.0;
    for (int k = 0; k < 4; k++) { float sc = k == 0 ? 46.0 : k == 1 ? 74.0 : k == 2 ? 112.0 : 160.0; vec2 p = g * sc + float(k) * 17.3 + 50.0, id = floor(p); vec4 r = h4(id + float(k) * 31.0);
      float P = 5.0 + r.x * 6.0, tt = uT / P + r.y, age = fract(tt) * P; vec4 r2 = h4(id + floor(tt) * 7.0); if (r2.w > uSnow * (s > 50.0 ? 0.42 : 0.5 + 0.012 * uSp)) continue;
      if (age > min(s, 1e2)) continue; vec2 c = fract(p) - 0.5 - (r2.xy - 0.5) * 0.62; float an = atan(c.y, c.x), R = (0.13 + 0.2 * r2.z) * (0.82 + 0.18 * cos(an * 6.0 + r2.x * 6.0)) * (s > 50.0 ? 1.25 : 1.0 - 0.45 * smoothstep(1.0, 6.0, age));
      float d = 1.0 - smoothstep(R * 0.45, R, length(c)); float melt = s > 50.0 ? 0.0 : smoothstep(0.4, 4.0, age); a = max(a, d * mix(0.85, 0.3, melt)); }
    // намерзлий сніг там, куди двірник не дістає
    float edge = min(min(g.y + 0.02, uLen - g.y), mix(uG.x, uG.y, g.y / uLen) - abs(g.x));
    float cake = smoothstep(0.0, 0.09, edge); float f = n(g * 26.0) * 0.5 + n(g * 63.0) * 0.3 + n(g * 150.0) * 0.2;
    if (s > 50.0) a = max(a, smoothstep(cake * 0.72 + 0.26, cake * 0.72 + 0.46, f + 0.12) * 0.9);
    float idle = clamp(uIdle / 45.0, 0.0, 0.85); if (s <= 1e2) a = max(a, smoothstep(1.0 - idle, 1.12 - idle, f + 0.1) * 0.85 * step(3.0, uIdle));
    // щойно засипало снігом із замету: тримається, доки не змете щітка
    if (uHit.y < s) a = max(a, smoothstep(1.0 - uHit.x, 1.2 - uHit.x, f + 0.12) * 0.95);
    float film = s < 50.0 ? exp(-s * 3.0) * (0.5 + 0.5 * sin(rr * 420.0)) * 0.05 : 0.0;
    gl_FragColor = vec4(uLit * (0.65 + 0.5 * f), clamp(a * 0.9 + film, 0.0, 0.95)); }`;

const GRAIN = [0, 1].map(() => ({ value: null }));
export async function loadCabin(size = 512) { await Promise.all(GRAIN.map(async (g, i) => { g.value = await loadImage(`textures/cabin-${i}.webp`, { size }); })); }
export class Car {
  constructor(renderer, mirrorSize) {
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); // root — центр мас, body — рівень землі
    this.mount = new THREE.Group(); this.body.add(this.mount); // координати моделі
    this.tail = new THREE.PointLight(0xff1a08, 1.5, 14, 2); this.cabin = new THREE.PointLight(0xff8a3c, 0.11, 1.9, 2); this.bounce = new THREE.PointLight(0xffc98a, 0.05, 2.8, 2); this.mount.add(this.tail, this.cabin, this.bounce);
    this.wiper = 1; this.ph = 0; this.idle = 0; this.first = 0; this.eye = V3(); this.parts = {}; this.wheels = [];
    // Відблиски на лаку й хромі: темне небо, сніг унизу, теплий відсвіт фар попереду
    const s = new THREE.Scene(), box = (c, k, x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); };
    box(0x9fb4d8, 0.05, 0, 0, 0, 40, 40, 40); box(0xbfd0ea, 0.12, -9, 14, 10, 12, 0.5, 12); box(0x8f9db4, 0.07, 0, -4, 0, 38, 0.5, 38); box(0xffb45a, 0.5, 0, -2.8, 15, 14, 1.2, 4); for (let i = 0; i < 14; i++) box(0x05070a, 1, Math.cos(i * 0.449) * 16, 2, Math.sin(i * 0.449) * 16, 4, 14, 4);
    const pm = new THREE.PMREMGenerator(renderer); this.env = pm.fromScene(s, 0.03).texture; pm.dispose();
    this.mirrorRT = mirrorSize ? new THREE.WebGLRenderTarget(mirrorSize, mirrorSize >> 1, { type: THREE.HalfFloatType, samples: 2 }) : null;
    this.mirrorCam = new THREE.PerspectiveCamera(52, 2, 0.3, 250);
    this.mU = { tM: { value: this.mirrorRT?.texture ?? null }, uVP: { value: new THREE.Matrix4() }, uCamP: { value: V3() }, uOn: { value: mirrorSize ? 1 : 0 } };
    this.glassU = { uT: { value: 0 }, uPh: { value: 0 }, uIdle: { value: 0 }, uFirst: { value: 0 }, uPer: { value: 1.5 }, uLit: { value: new THREE.Color() }, uSnow: { value: 1 }, uSp: { value: 0 }, uLen: { value: 1 }, uW: { value: new THREE.Vector4() }, uG: { value: new THREE.Vector4() }, uHit: { value: new THREE.Vector2(0, 1e3) } };
    this.soilU = { uSoil: { value: new THREE.Vector2(0.1, 0.03) }, uCab: { value: new THREE.Vector4(0, 0, 0, 0) } }; // uCab: де в моделі салон, там снігу немає
    this.dome = new THREE.PointLight(new THREE.Color(1, 0.78, 0.5), 0, 3.2, 1.6); this.dome.position.set(0, 1.18, 0.1); this.mount.add(this.dome); this.domeOn = false;
  }
  async load(key, spec) {
    const C = MODELS[key], file = await load(C.url), gltf = C.fit ? C.fit(key, file) : file; if (this.model) this.model.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }), this.mount.remove(this.model);
    const M = this.model = new THREE.Group(); this.mount.add(M); this.cfg = C; this.key = key; this.soilU.uCab.value.set(...(C.cabin ?? [0, 0, 0, 0])); this.mats = {}; this.wheels = [0, 1, 2, 3].map(() => { const hub = new THREE.Group(), spin = new THREE.Group(); hub.add(spin); hub.spin = spin; M.add(hub); return hub; });
    gltf.scene.updateMatrixWorld(true);
    const stat = {}, wheel = [0, 1, 2, 3].map(() => ({ spin: {}, fix: {} })), dyn = { steer: {}, speed: {}, tach: {} }, tyre = [], put = (o, m, g) => (o[m.name] ??= { m, l: [] }).l.push(g);
    let glassF = null; const mirrors = [];
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return; const n = o.name + ' ' + (o.parent?.name ?? ''), g = bake(o), m = o.material;
      if (/glassF/.test(n)) { glassF = glassF ? mergeGeometries([glassF, g]) : g; return; }
      if (/^mirror(Left|Right|Middle)/.test(m.name)) { mirrors.push([m.name, g]); return; }
      if (C.drop.test(n)) return; // двірники моделі лежать нерухомо, їх замінюють наші
      if (/steering_wheel/.test(n)) return put(dyn.steer, m, g);
      if (/speed_min/.test(n)) return put(dyn.speed, m, g); if (/tach_min/.test(n)) return put(dyn.tach, m, g);
      if (/wheel_wheel_tire|wheel_rim|rotor|caliper/i.test(n)) { const fix = /caliper/i.test(n); for (let i = 0; i < 4; i++) { const t = pick(g, (x, z) => (x > 0) === (i % 2 === 0) && (z > 0) === (i < 2)); if (t) { put(wheel[i][fix ? 'fix' : 'spin'], m, t); if (m.name === 'tire') tyre[i] = t; } } return; }
      if (key === 'bmw' && /lod0_body_/.test(n) && m.name !== 'body') { const P = pick(g, (x, z, y) => Math.abs(x) > 0.68 || z < 0.86 || z > 1.25 || y > 0.86 || y < 0.7); if (P) put(stat, m, P); return; } // там само лежать двірники BMW
      put(stat, m, g);
    });
    const add = (parent, set, off = null) => { const r = []; for (const k in set) { const l = set[k].l, mix = l.some((x) => !x.index), g = l.length > 1 ? mergeGeometries(mix ? l.map((x) => (x.index ? x.toNonIndexed() : x)) : l) : l[0]; if (off) g.translate(-off.x, -off.y, -off.z); const q = new THREE.Mesh(g, this.mat(set[k].m)); q.layers.set(1); q.renderOrder = q.material.transparent ? 3 : -1; /* салон першим: закрите ним не малюється */ parent.add(q); r.push(q); } return r; };
    add(M, stat);
    this.hubs = tyre.map(center); this.r = (tyre[0].boundingBox.max.y - tyre[0].boundingBox.min.y) / 2;
    wheel.forEach((w, i) => { add(this.wheels[i].spin, w.spin, this.hubs[i]); add(this.wheels[i], w.fix, this.hubs[i]); });
    // Кермо обертається навколо власної осі
    const pivot = (set, main, hub) => { const G = new THREE.Group(), spin = new THREE.Group(), g = main.clone(), c = hub ?? center(g), ax = thinAxis(main); G.position.copy(c); G.quaternion.setFromUnitVectors(V3(0, 0, 1), ax); const inv = G.quaternion.clone().invert(); for (const k in set) for (const q of set[k].l) { q.translate(-c.x, -c.y, -c.z); q.applyQuaternion(inv); } add(spin, set); G.add(spin); M.add(G); return spin; };
    const st = Object.values(dyn.steer), rim = mergeGeometries((dyn.steer.bump_leather ?? dyn.steer.bump_leather3 ?? st[0]).l.map((g) => (g.index ? g : g))); this.steerG = pivot(dyn.steer, rim);
    const dial = (set) => { const cap = Object.values(set).filter((s) => s.m.name !== 'gauge_needle').flatMap((s) => s.l), hub = mergeGeometries(cap.length ? cap : Object.values(set).flatMap((s) => s.l)); if (cap.length) return pivot(set, hub, center(hub));
      const P = hub.attributes.position, m = V3(), q = V3(), c = center(hub), e = c.clone(); for (let i = 0; i < P.count; i++) m.addScaledVector(q.fromBufferAttribute(P, i), 1 / P.count); const d = m.clone().sub(c).normalize(); let far = -1; for (let i = 0; i < P.count; i++) far = Math.max(far, q.fromBufferAttribute(P, i).sub(c).dot(d)); return pivot(set, hub, e.addScaledVector(d, far * 0.8)); }; // у стрілки без ковпачка вісь там, де густіше вершин
    this.nSpeed = dial(dyn.speed); this.nTach = dial(dyn.tach); this.vS = this.vT = 0;
    // Дзеркала
    const eye = this.eye.fromArray(C.eye); this.mirrors = mirrors.map(([n, g]) => { const c = center(g), side = /Left/.test(n) ? 1 : /Right/.test(n) ? -1 : 0, want = V3(side * 0.16, side ? -0.03 : -0.02, -1).normalize(), N = eye.clone().sub(c).normalize().add(want).normalize(); const m = new THREE.ShaderMaterial({ uniforms: { ...this.mU, uN: { value: N }, uRot: { value: new THREE.Matrix3() } },
      vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 w; uniform sampler2D tM; uniform mat4 uVP; uniform vec3 uN; uniform mat3 uRot; uniform float uOn; void main(){ vec3 d = reflect(normalize(w - cameraPosition), normalize(uRot * uN)); vec4 q = uVP * vec4(d, 0.0); vec2 uv = q.xy / q.w * 0.5 + 0.5; vec3 c = vec3(0.008, 0.011, 0.018); if (uOn > 0.5 && q.w > 0.0 && uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) c = texture2D(tM, uv).rgb * 0.8; gl_FragColor = vec4(c, 1.0); }` }); const q = new THREE.Mesh(g, m); q.layers.set(1); M.add(q); return q; });
    this.makeGlass(glassF, C);
    // Посадка: колеса моделі збігаються з колесами фізики
    const zf = (this.hubs[0].z + this.hubs[1].z) / 2; this.mount.position.set(0, this.r - this.hubs[0].y, spec.a - zf);
    this.tail.position.fromArray(C.tail); this.cabin.position.set(0.34, 0.90, 0.20); this.bounce.position.set(0, 1.45, 1.7); this.cabin.color.setRGB(...C.glow).lerp(new THREE.Color(1, 0.75, 0.5), 0.45);
    M.traverse((o) => { o.castShadow = false; if (o.isMesh) { o.receiveShadow = false; o.frustumCulled = false; } }); return this;
  }
  mat(src) {
    const n = src.name; if (this.mats[n]) return this.mats[n]; const C = this.cfg, m = new THREE.MeshStandardMaterial({ name: n, color: src.color, map: src.map, roughness: Math.max(0.12, src.roughness), metalness: src.metalness, transparent: src.transparent, opacity: src.opacity, depthWrite: !src.transparent, side: src.side, envMap: this.env, envMapIntensity: 1 }); m.defines = { ...m.defines, CAR: '' };
    if (/^(body|body_2|plastic2|rubber_trim|bottom|tire|rim|material|material_48|outer_rim|inner_rim|tail_light_lod0|lights_glass|detail_glass_red|head_light|trim_\w+|lens_\w+|plate)$/.test(n)) this.soil(m, /tire|^(outer_|inner_)?rim$|material/.test(n));
    if (m.map) m.map.anisotropy = 8;
    const glow = (k, c = C.glow) => { m.emissive.setRGB(...c); m.emissiveMap = m.map; m.emissiveIntensity = k; };
    if (/^(window|glass)$/.test(n)) { m.color.setRGB(0.01, 0.012, 0.014); m.opacity = 0.16; m.roughness = 0.05; }
    if (/^(chrome|material|chrome_2|textured_reflector|reflector|reflector_cp)$/.test(n)) { m.metalness = Math.max(m.metalness, 0.85); m.roughness = Math.max(0.16, Math.min(0.35, m.roughness)); }
    if (n === 'body' || n === 'body_2') { m.roughness = 0.3; if (m.color.r + m.color.g + m.color.b < 0.05) m.color.setRGB(0.012, 0.013, 0.016); }
    if (n.startsWith('gauge_emissive')) glow(0.75); if (n === 'gauge_needle') { m.emissive.setRGB(1, 0.16, 0.03); m.emissiveIntensity = 0.55; }
    if (n === 'digital_gauge') { m.emissive.setRGB(0.5, 0.03, 0.01); m.emissiveIntensity = 0.12; }
    if (n === 'badge' || n === 'emblem') m.emissiveIntensity = 0;
    if (n === 'lens_clear') { m.color.setRGB(0.6, 0.62, 0.65); m.transparent = true; m.depthWrite = false; m.opacity = 0.16; m.roughness = 0.05; }
    if (n === 'head_light') { m.emissive.setRGB(1, 0.72, 0.36); m.emissiveMap = null; m.emissiveIntensity = 9; this.mHead = m; }
    if (n === 'tail_light_lod0') { m.emissive.setRGB(1, 0.03, 0.01); m.emissiveIntensity = 2; this.mTail = m; }
    if (n === 'detail_glass_red' || n === 'lights_glass' || n === 'lens_red') { m.emissive.setRGB(1, 0.05, 0.02); m.emissiveMap = m.map; m.emissiveIntensity = 0.3; this.mLens = m; }
    if (n === 'reverse_light_lod0') { m.emissive.setRGB(1, 0.9, 0.75); m.emissiveIntensity = 0; this.mRev = m; }
    if (/chrome|metal/.test(n)) m.envMapIntensity = 0.55; if (/cloth|headliner|mottled|leather|plastic|rubber|solid/.test(n)) m.envMapIntensity = 0.45;
    const g = /cloth|headliner|floor|belt/.test(n) ? [1, 0.20, 0.9] : /leather/.test(n) ? [0, 0.34, 1.0] : /plastic(?!2)|mottled|console|^dash|^interior$|^solid$|^trim_(tex|box|cap|misc)/.test(n) ? [0, 0.15, 0.55] : null; if (g) this.grain(m, ...g);
    return this.mats[n] = m;
  }
  // Зерно шкіри, пластику й тканини з фотосканів: size — сторона плитки в метрах, k — глибина
  grain(m, kind, size, k) {
    const U = { tGrain: GRAIN[kind], tSoil: soilNoise() }, was = m.onBeforeCompile; m.customProgramCacheKey = () => ['grain', size, k, was.toString().length].join();
    m.onBeforeCompile = (s) => { was.call(m, s); Object.assign(s.uniforms, U);
      if (!s.vertexShader.includes('vMp')) { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMp, vMn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMp = position; vMn = normal;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMp, vMn; uniform sampler2D tSoil;'); }
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tGrain; vec3 gg; vec2 gu;').replace('void main() {', BUMP + '\nvoid main() {')
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n { vec3 f = abs(vMn); gu = (f.y > f.x && f.y > f.z ? vMp.xz : f.x > f.z ? vMp.zy : vMp.xy) / ${size.toFixed(3)}; gg = texture2D(tGrain, gu).rgb; float worn = texture2D(tSoil, gu * ${(size * 1.7).toFixed(3)}).r; diffuseColor.rgb *= mix(1.0, gg.b * 2.0, ${(0.8 * k).toFixed(2)}) * (0.88 + 0.24 * worn); roughnessFactor = clamp(roughnessFactor * (0.80 + 0.40 * worn), 0.05, 1.0); }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n normal = bumped(normal, (gg.xy * 2.0 - 1.0) * ${k.toFixed(2)}, gu);`); };
  }
  // Налиплий сніг і сіра каша: формули в grime.js. На колесах лише бруд, бо сніг із них злітає
  soil(m, wheel) {
    const U = this.soilU; m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U, { tSoil: soilNoise() }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMp, vMn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMp = position; vMn = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMp, vMn; uniform vec2 uSoil; uniform vec4 uCab; vec2 gr;').replace('void main() {', GRIME_GLSL + '\nvoid main() {').replace('#include <color_fragment>', `#include <color_fragment>\n gr = ${wheel ? 'vec2(0.0, uSoil.y * (0.35 + 0.9 * texture2D(tSoil, vMp.zy * 2.7).r * texture2D(tSoil, vMp.yz * 9.0).g))' : 'grime(vMp, normalize(vMn), uSoil.x, uSoil.y)'}; if (abs(vMp.x) < uCab.x && vMp.z > uCab.w && (vMp.y < uCab.y && vMp.z < uCab.z || vMp.y < uCab.y - 0.35 && vMp.z < uCab.z + 0.45)) { gr *= 0.0; snowH = 0.0; } diffuseColor.rgb = grimeColor(diffuseColor.rgb, gr);`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = grimeBump(normal, snowH * 0.007);').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.92, max(gr.x, gr.y));').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= 1.0 - max(gr.x, gr.y);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= 1.0 - 0.6 * max(gr.x, gr.y);'); };
    m.customProgramCacheKey = () => 'soil' + wheel;
  }
  // Сніг нападає на стоянці й у замет, на ходу його здуває; бруд росте з кілометрами, найшвидше на мокрому асфальті
  weather(dt, veh, snowing) {
    const v = this.soilU.uSoil.value, sp = Math.hypot(veh.v[0], veh.v[2]), rest = 0.1 + 0.3 * snowing - 0.3 * Math.min(1, sp / 24); let bare = 0; for (const w of veh.wheels) bare += (w.bare ?? 0) / 4;
    v.x += (rest - v.x) * dt * (rest > v.x ? 0.012 * (0.4 + snowing) : 0.02 + sp * 0.0012); v.x = Math.min(0.6, v.x + Math.min(1.5, veh.plow) * dt * 0.2); v.y = Math.min(0.3, v.y + sp * dt / (bare > 0.5 ? 9000 : 16000)); // бруд лише трохи притрушує низ, кузов завжди видно
  }
  clean() { this.soilU.uSoil.value.set(0, 0); }
  get dirty() { const v = this.soilU.uSoil.value; return Math.max(v.x, v.y); }
  makeGlass(g, C) {
    const G = C.glass, U = this.glassU, p = g.attributes.position, uv = new Float32Array(p.count * 2), test = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), rc = new THREE.Raycaster();
    // Точка на склі за (вправо, висота): промінь із салону вперед
    const hit = (gx, y) => { rc.set(V3(-gx, y, -0.4), V3(0, 0, 1)); const h = rc.intersectObject(test)[0]; return h ? h.point.z : null; };
    const zb = hit(0, G.y0 + 0.02), zt = hit(0, G.y1 - 0.02), k = Math.hypot(zb - zt, G.y1 - G.y0 - 0.04) / (G.y1 - G.y0 - 0.04), L = (G.y1 - G.y0) * k; U.uLen.value = L; U.uG.value.set(G.w0, G.w1, 0, 0); U.uW.value.set(C.wipers[0][0], C.wipers[0][1], C.wipers[1][0], C.wipers[1][1]);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = -p.getX(i); uv[i * 2 + 1] = (p.getY(i) - G.y0) * k; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, uniforms: U, vertexShader: 'varying vec2 g; void main(){ g = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: GLASS_FS.replace('varying vec3 vN;', '') });
    this.glass = new THREE.Mesh(g, m); this.glass.layers.set(1); this.glass.renderOrder = 5; this.model.add(this.glass);
    this.seats = C.seats ? unseat(this.model, ...C.seats) : [];
    // Сітка поверхні скла для щіток
    const nx = 25, ny = 15, Z = []; for (let j = 0; j < ny; j++) { const row = []; for (let i = 0; i < nx; i++) row.push(hit((i / (nx - 1) * 2 - 1) * 0.72, G.y0 + 0.012 + j / (ny - 1) * (G.y1 - G.y0 - 0.024))); for (let i = 1; i < nx; i++) row[i] ??= row[i - 1]; for (let i = nx - 2; i >= 0; i--) row[i] ??= row[i + 1]; Z.push(row); }
    this.surf = (gx, gy, o) => { const a = Math.min(nx - 1.001, Math.max(0, (gx / 0.72 + 1) / 2 * (nx - 1))), y = G.y0 + gy / k, b = Math.min(ny - 1.001, Math.max(0, (y - G.y0 - 0.012) / (G.y1 - G.y0 - 0.024) * (ny - 1))), i = a | 0, j = b | 0, u = a - i, v = b - j; return o.set(-gx, y, (Z[j][i] * (1 - u) + Z[j][i + 1] * u) * (1 - v) + (Z[j + 1][i] * (1 - u) + Z[j + 1][i + 1] * u) * v); };
    this.gN = V3(0, zb - zt, G.y1 - G.y0).normalize(); // назовні зі скла
    const rub = new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.6, side: THREE.DoubleSide });
    this.blades = C.wipers.map(([gx, len]) => { const seg = 14, geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((seg + 1) * 4 * 2 * 3), 3)); const I = []; for (const o of [0, (seg + 1) * 4]) for (let s = 0; s < seg; s++) for (let e = 0; e < 4; e++) { const a = o + s * 4 + e, b = o + s * 4 + (e + 1) % 4; I.push(a, b, a + 4, b, b + 4, a + 4); } geo.setIndex(I); const q = new THREE.Mesh(geo, rub); q.layers.set(1); this.model.add(q); return { q, gx, len, seg }; });
  }
  sweep(ang) { // будує щітку й важіль уздовж кривини скла
    const c = Math.cos(ang), s = Math.sin(ang), P = V3(), N = this.gN;
    for (const b of this.blades) { const a = b.q.geometry.attributes.position; let i = 0; const T = V3(s, c * 0.5, 0).normalize();
      for (const [r0, r1, w, h0, h1] of [[0.13, 0.99, 0.007, 0.002, 0.016], [0.0, 0.62, 0.010, 0.018, 0.028]]) for (let k = 0; k <= b.seg; k++) { const r = (r0 + (r1 - r0) * k / b.seg) * b.len; this.surf(b.gx + c * r, s * r, P); for (const [x, h] of [[-w, h0], [w, h0], [w * 0.5, h1], [-w * 0.5, h1]]) a.setXYZ(i++, P.x + T.x * x + N.x * h, P.y + T.y * x + N.y * h, P.z + N.z * h); }
      a.needsUpdate = true; b.q.geometry.computeVertexNormals(); }
  }
  // Перефарбувати кузов: hex або null, тобто як у моделі
  paint(hex) { const c = this.cfg?.paint; for (const n of ['body', 'body_2']) { const m = this.mats?.[n]; if (!m) continue; m.userData.own ??= m.color.clone(); const h = hex ?? c; if (h == null) m.color.copy(m.userData.own); else m.color.copy(hexColor(h)); } }
  setInside(b) { this.isIn = b; if (this.glass) this.glass.visible = b; for (const m of this.seats ?? []) m.visible = !b; }
  shine(out) { for (const k in this.mats) { const m = this.mats[k]; m.userData.env ??= m.envMapIntensity; m.envMapIntensity = m.userData.env * (out ? 5.5 : 1); } } // зовні кузов ловить більше нічного неба, щоб силует читався
  renderMirror(renderer, scene) { // вид назад один раз, його бачать усі три дзеркала
    if (!this.mirrorRT) return; const c = this.mirrorCam; c.position.set(0, 1.0, -2.0); this.mount.localToWorld(c.position); c.quaternion.copy(this.root.quaternion); // камера дивиться в -z, тобто назад
    c.updateMatrixWorld(); const a = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(this.mirrorRT); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = a;
    const r = new THREE.Matrix4().extractRotation(c.matrixWorldInverse); this.mU.uVP.value.multiplyMatrices(c.projectionMatrix, r); this.mU.uVP.value.elements[14] = 0; this.mU.uVP.value.elements[12] = this.mU.uVP.value.elements[13] = this.mU.uVP.value.elements[15] = 0;
  }
  update(dt, t, veh, lit) {
    this.root.position.fromArray(veh.p); this.root.quaternion.fromArray(veh.q); this.body.position.y = -veh.spec.cg; if (!this.model) return;
    const U = this.glassU, P = U.uPer.value = this.wiper === 2 ? 1.05 : 1.5;
    if (this.wiper || this.ph > 0) { const o = this.ph; this.ph += dt / P; if (this.ph >= 1) { this.ph = this.wiper ? this.ph % 1 : 0; this.first = 0; this.idle = 0; } else if (o === 0) this.first = this.idle > 0 ? 1 : 0; } else this.idle += dt;
    this.sweep(0.05 + 1.55 * (0.5 - 0.5 * Math.cos(this.ph * 6.28318)));
    U.uPh.value = this.ph; U.uIdle.value = this.idle; U.uFirst.value = this.first; U.uT.value = t; U.uSp.value = Math.min(20, Math.abs(veh.speed)); U.uLit.value.setRGB(0.042, 0.033, 0.022).multiplyScalar(lit ? 1 : 0.2);
    const H = U.uHit.value; H.y += dt; H.x = Math.max(0, H.x - dt * 0.025); if (veh.plow > 0.55 && veh.speed > 3) { const k = Math.min(1, veh.plow * 0.42); if (k > H.x * 0.6 || H.y > 0.5) { H.x = Math.max(H.x * 0.7, k); H.y = 0; } }
    this.dome.intensity += ((this.domeOn ? 0.75 : 0) - this.dome.intensity) * (1 - Math.exp(-dt * 7));
    this.steerG.rotation.z = veh.steer * 14; // вісь дивиться на водія: + проти годинникової, тобто вліво
    const k = 1 - Math.exp(-dt * 12); this.vS += (Math.abs(veh.speed) * 3.6 * 1.03 - this.vS) * k; this.vT += (veh.rpm / 1000 - this.vT) * k; this.nSpeed.rotation.z = -this.cfg.speed(this.vS) - (this.cfg.turnFrom ?? 0) * DEG; this.nTach.rotation.z = -this.cfg.tach(this.vT) - (this.cfg.turnFrom ?? 0) * DEG;
    veh.wheels.forEach((w, i) => { const o = this.wheels[i], h = this.hubs[i]; o.position.set(h.x, h.y + (veh.spec.strut ?? 0.2) - (w.hub ?? 0.2), h.z); o.rotation.y = w.steer; o.spin.rotation.x = w.rot; });
    const br = veh.brake > 0.02, rev = veh.gear === 0; if (this.mTail) this.mTail.emissiveIntensity = br ? 10 : 2.2; if (this.mLens) this.mLens.emissiveIntensity = br ? 1.6 : 0.35; if (this.mRev) this.mRev.emissiveIntensity = rev ? 6 : 0; if (this.mHead) this.mHead.emissiveIntensity = lit ? 9 : 0;
    this.tail.color.setRGB(1, rev ? 0.75 : 0.07, rev ? 0.55 : 0.03); this.tail.intensity = rev ? 9 : br ? 5 : 1.1; this.bounce.intensity = lit ? 0.14 : 0.01;
    const R = new THREE.Matrix3().setFromMatrix4(this.mount.matrixWorld); for (const m of this.mirrors) m.material.uniforms.uRot.value.copy(R);
  }
}

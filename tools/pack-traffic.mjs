// Робить із моделі гравця машину для потоку: три рівні детальності, салон, водій і запечені м'які тіні.
//   EYE="0.35,1.07,-0.1" node pack-traffic.mjs вхід.glb вихід.glb
// EYE — очі водія (як у CARS, src/car.js); SEATS=1 — у моделі немає крісел, поставити прості.
// Потрібно: npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp three three-mesh-bvh
// Колір кожної вершини береться з текстури, вид поверхні лягає в _KIND: 0 матове, 1 фарба, 2 скло, 3 хром, 4 фара, 5 задній ліхтар,
// 6 поворот, 7 диск, 8 салон, 9 водій; +10 — деталь колеса, вона крутиться. _AO — скільки неба видно з точки.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptSimplifier as S, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import sharp from 'sharp';

const [, , src, dst] = process.argv, EYE = (process.env.EYE ?? '0.35,1.07,-0.1').split(',').map(Number);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder }), doc = await io.read(src); await S.ready;

// Похибка в міліметрах: [фарба, скло й ліхтарі, решта, колеса, салон] і вага нормалей: чим більша, тим рівніші відблиски
const LOD = {
  near: { mm: [0.9, 1.5, 6, 3.5, 9], nw: 0.03 },
  mid: { mm: [5, 7, 17, 13, 26], nw: 0.03 },
  far: { mm: [16, 14, 34, 26, 0], nw: 0.02 },
};
const slot = (k) => (k > 9.5 ? 3 : k === 1 ? 0 : k === 2 || k >= 4 && k <= 6 ? 1 : k >= 8 ? 4 : 2);

const EXT = /lod0|cockpit_(hood|mirror|glass|a_pillar)|wheel_/i, SKIP = /_misc|caliper|frame|defrost|exhaust(?!.*chrome)|badge(?<!stripe_badge)|stitching/i;
const CABIN = /cockpit_(interior|seat|steering|inner|wood|console)/i, CABSKIP = /gauge|glass|badge|stitching|mirror|digital|reflector|tail_light|solid|metal|rubber/i;
const kindOf = (n) => (/window/.test(n) ? 2 : /head_light/.test(n) ? 4 : /tail_light|glass_red/.test(n) ? 5 : /amber/.test(n) ? 6 : /lights_glass/.test(n) ? -1 : /^body/.test(n) ? 1 : /mirror|chrome|reflector|trim_steel/.test(n) ? 3 : /(^|_)rim|^material/.test(n) ? 7 : 0);

const groups = {}, tex = new Map(), tires = [];
const group = (k) => groups[k] ??= { pos: [], nor: [], col: [], idx: [] };
const srgb = (x) => Math.pow(x / 255, 2.2);

for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue;
  const nm = node.getName() + ' ' + (node.getParentNode()?.getName() ?? ''), cabin = CABIN.test(nm), M = new THREE.Matrix4().fromArray(node.getWorldMatrix()), NM = new THREE.Matrix3().getNormalMatrix(M);
  if (cabin ? CABSKIP.test(nm) : !EXT.test(nm) || SKIP.test(nm)) continue;
  for (const p of mesh.listPrimitives()) {
    const m = p.getMaterial(), n = m?.getName() ?? '';
    if (/^glass$|glass_clear|lens_clear|bottom/.test(n) || cabin && CABSKIP.test(n)) continue;
    const wheel = /wheel_/i.test(nm) && !cabin, base = cabin ? 8 : kindOf(n), P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), I = p.getIndices(), f = m?.getBaseColorFactor() ?? [1, 1, 1, 1], t = m?.getBaseColorTexture();
    let img = null; if (t) { if (!tex.has(t)) tex.set(t, await sharp(Buffer.from(t.getImage())).ensureAlpha().blur(/glass|light/.test(n) ? 9 : 0.5).raw().toBuffer({ resolveWithObject: true })); img = tex.get(t); }
    const sample = (u) => { if (!img || !U) return [...f]; const { width: W, height: H } = img.info, w = (x) => x - Math.floor(x), o = (Math.min(H - 1, w(u[1]) * H | 0) * W + Math.min(W - 1, w(u[0]) * W | 0)) * 4; return [0, 1, 2].map((j) => f[j] * srgb(img.data[o + j])).concat(img.data[o + 3] / 255); };
    const pos = [], nor = [], uv = [], v = new THREE.Vector3(), e = [];
    for (let i = 0; i < P.getCount(); i++) { pos.push(v.fromArray(P.getElement(i, e)).applyMatrix4(M).toArray()); nor.push(v.fromArray(N.getElement(i, e)).applyMatrix3(NM).normalize().toArray()); uv.push(U ? U.getElement(i, []) : [0, 0]); }
    if (n === 'tire') for (const q of pos) tires.push(q);
    const maps = {}, count = I ? I.getCount() : P.getCount();
    for (let i = 0; i < count; i += 3) {
      const T = [0, 1, 2].map((j) => (I ? I.getScalar(i + j) : i + j)); if (cabin && T.reduce((s, x) => s + pos[x][1], 0) / 3 < 0.42) continue; // нижче за скло салону не видно
      let k = base; if (/undercarriage|trim_floor/.test(n)) k = 0;
      const mid = img && (k === -1 || /emblem/.test(n)) ? sample([0, 1].map((q) => T.reduce((s, x) => s + uv[x][q], 0) / 3)) : null; if (/emblem/.test(n) && mid?.[3] < 0.5) continue;
      if (k === -1) { if (pos[T[0]][2] < 0) k = 5; else if (mid && mid[2] < mid[0] * 0.4) k = 6; else continue; } // скло ззаду світить тим яскравіше, чим воно червоніше; прозоре спереду викидаємо, під ним є відбивач
      if (wheel) k += 10;
      const g = group(k), map = maps[k] ??= new Map();
      for (const x of T) {
        let id = map.get(x); if (id === undefined) {
          id = g.pos.length / 3; map.set(x, id); g.pos.push(...pos[x]); g.nor.push(...nor[x]); let c = sample(uv[x]).slice(0, 3); const q = k % 10;
          if (n === 'tire') c = [0.018, 0.018, 0.02]; else if (/undercarriage|trim_floor/.test(n)) c = [0.02, 0.02, 0.021]; else if (q === 1) c = [1, 1, 1]; else if (q === 2) c = [0.01, 0.013, 0.017]; else if (q === 3) c = [0.42, 0.43, 0.45]; else if (q === 4) c = [0.4, 0.4, 0.42];
          else if (q === 5) { const h = Math.max(...c, 0.02); c = !img || /glass_red/.test(n) ? [0.36, 0.012, 0.01] : c.map((x) => x / h * 0.38); } else if (q === 6) c = [0.5, 0.13, 0.01]; else if (q === 7) c = /black/.test(n) ? [0.02, 0.02, 0.02] : [0.4, 0.41, 0.42];
          g.col.push(...c);
        }
        g.idx.push(id);
      }
    }
  }
}
const y0 = Math.min(...tires.map((q) => q[1])), zs = tires.map((q) => q[2]).sort((a, b) => a - b), zc = (zs[0] + zs[zs.length - 1]) / 2; // колеса на землю, середина між осями в нуль
for (const g of Object.values(groups)) for (let i = 0; i < g.pos.length; i += 3) { g.pos[i + 1] -= y0; g.pos[i + 2] -= zc; }

// Водій і крісла: гладкі еліпсоїди. Уночі за склом цього досить, щоб машина не здавалася порожньою
function blob(k, c, r, color, rot = 0, seg = 12) {
  const q = new THREE.SphereGeometry(1, seg, Math.ceil(seg * 0.7)).scale(...r).rotateX(rot).translate(...c), g = group(k), b = g.pos.length / 3; g.pos.push(...q.attributes.position.array); g.nor.push(...q.attributes.normal.array); for (let i = 0; i < q.attributes.position.count; i++) g.col.push(...color); for (const i of q.index.array) g.idx.push(b + i);
}
const [ex, ey] = EYE, ez = EYE[2] - 0.1, coat = [0.028, 0.032, 0.045], skin = [0.20, 0.115, 0.078], hat = [0.03, 0.03, 0.035];
blob(9, [ex, ey - 0.01, ez], [0.078, 0.115, 0.098], skin); blob(9, [ex, ey - 0.025, ez + 0.098], [0.013, 0.024, 0.018], skin, 0.2, 6); blob(9, [ex, ey - 0.085, ez + 0.03], [0.062, 0.05, 0.068], [0.05, 0.035, 0.028]); for (const s of [-1, 1]) blob(9, [ex + s * 0.03, ey + 0.008, ez + 0.086], [0.014, 0.008, 0.01], [0.01, 0.01, 0.01], 0, 6); blob(9, [ex, ey + 0.062, ez - 0.012], [0.09, 0.075, 0.108], hat); blob(9, [ex, ey - 0.14, ez - 0.03], [0.075, 0.06, 0.08], [0.09, 0.02, 0.02]);
blob(9, [ex, ey - 0.40, ez - 0.06], [0.20, 0.27, 0.13], coat, -0.15); for (const s of [-1, 1]) { blob(9, [ex + s * 0.21, ey - 0.33, ez + 0.02], [0.065, 0.17, 0.075], coat, -0.55, 10); blob(9, [ex + s * 0.18, ey - 0.42, ez + 0.23], [0.05, 0.05, 0.17], coat, 0.25, 10); }
if (process.env.SEATS) { const dark = [0.022, 0.021, 0.02]; for (const x of [ex, -ex]) { blob(8, [x, ey - 0.42, ez - 0.20], [0.25, 0.37, 0.085], dark, -0.2); blob(8, [x, ey - 0.02, ez - 0.25], [0.13, 0.09, 0.05], dark, -0.2); blob(8, [x, ey - 0.72, ez + 0.08], [0.25, 0.1, 0.27], dark); } blob(8, [0, ey - 0.42, ez - 1.0], [0.62, 0.3, 0.1], dark, -0.25); }

function simplify(k, g, L) { // спершу зварюємо однакові вершини, щоб поверхня спрощувалась як суцільна
  const pos = new Float32Array(g.pos), key = new Map(), cab = k === 8 || k === 9; let W = [];
  for (const v of g.idx) { const s = [0, 1, 2].map((q) => pos[v * 3 + q].toFixed(4)).join() + '|' + [0, 1, 2].map((q) => g.nor[v * 3 + q].toFixed(1)); if (!key.has(s)) key.set(s, v); W.push(key.get(s)); }
  // двобічні стінки: лишаємо одну сторону, ту, що назовні (у салоні потрібні обидві)
  const seen = new Map(), P3 = (v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], pid = new Map(), id = (v) => { const s = P3(v).map((x) => x.toFixed(4)).join(); if (!pid.has(s)) pid.set(s, pid.size); return pid.get(s); };
  for (let t = 0; t < W.length; t += 3) { const [a, b, c] = [W[t], W[t + 1], W[t + 2]]; if (a === b || b === c || a === c) continue; const A = P3(a), B = P3(b), C = P3(c), e = B.map((x, i) => x - A[i]), f = C.map((x, i) => x - A[i]), out = (e[1] * f[2] - e[2] * f[1]) * A[0] + (e[2] * f[0] - e[0] * f[2]) * (A[1] - 0.6) + (e[0] * f[1] - e[1] * f[0]) * A[2] * 0.4, s = cab ? t : [id(a), id(b), id(c)].sort((x, y) => x - y).join(), o = seen.get(s); if (!o || o.out < out) seen.set(s, { out, v: [a, b, c] }); }
  W = new Uint32Array([...seen.values()].flatMap((x) => x.v)); const n = pos.length / 3, at = new Float32Array(n * 6); for (let i = 0; i < n; i++) at.set([...g.nor.slice(i * 3, i * 3 + 3), ...g.col.slice(i * 3, i * 3 + 3)], i * 6);
  let mm = L.mm[slot(k)]; if (k === 3 && L === LOD.near) mm = 2.5; if (k === 9) mm = L === LOD.near ? 1.5 : 9; const ext = S.getScale(pos, 3), nw = L.nw;
  const [r] = S.simplifyWithAttributes(W, pos, 3, at, 6, [nw, nw, nw, nw * 2, nw * 2, nw * 2], null, 0, mm / 1000 / ext, L === LOD.near && slot(k) < 2 ? ['Prune'] : ['Prune', 'Permissive']); return { r, pos };
}

const out = new Document(), buf = out.createBuffer(), scene = out.createScene(), report = [];
const acc = (type, arr, norm = false) => out.createAccessor().setType(type).setArray(arr).setNormalized(norm).setBuffer(buf);
const DIRS = []; for (let i = 0; i < 64; i++) { const y = 1 - (i + 0.5) / 32, r = Math.sqrt(1 - y * y), a = i * 2.39996; DIRS.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
for (const [name, L] of Object.entries(LOD)) {
  const far = name === 'far', A = { p: [], n: [], c: [], k: [] }, I = { body: [], glass: [] }, map = new Map();
  const put = (g, pos, k, x, n) => { const key = [k, x, ...n.map((q) => q.toFixed(1))].join(); let id = map.get(key); if (id === undefined) { id = A.k.length; map.set(key, id); A.p.push(pos[x * 3], pos[x * 3 + 1], pos[x * 3 + 2]); A.n.push(...n); A.c.push(...g.col.slice(x * 3, x * 3 + 3)); A.k.push(k); } return id; };
  for (const [ks, g] of Object.entries(groups)) {
    const k = +ks; if (far && (k === 8 || k === 9)) continue; const { r, pos } = simplify(k, g, L), I0 = I[k === 2 && !far ? 'glass' : 'body'];
    for (let t = 0; t < r.length; t += 3) { // нормалі лишаємо справжні, крім зламів понад 45°
      const v = [r[t], r[t + 1], r[t + 2]], e = (a, b) => [0, 1, 2].map((q) => pos[b * 3 + q] - pos[a * 3 + q]), a = e(v[0], v[1]), b = e(v[0], v[2]), f = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...f); if (l < 1e-9) continue;
      for (const x of v) { let n = g.nor.slice(x * 3, x * 3 + 3); if ((n[0] * f[0] + n[1] * f[1] + n[2] * f[2]) / l < 0.7) n = f.map((q) => q / l); I0.push(put(g, pos, k, x, n)); }
    }
  }
  { // темний виворіт кузова: крізь скло й арки не просвічує вулиця
    const g = { ...groups[1], col: groups[1].pos.map(() => 0.012) }, { r, pos } = simplify(1, groups[1], LOD.far); for (let t = 0; t < r.length; t += 3) for (const x of [r[t], r[t + 2], r[t + 1]]) I.body.push(put(g, pos, 8.5, x, g.nor.slice(x * 3, x * 3 + 3).map((q) => -q)));
  }
  const nv = A.k.length; if (nv > 65535) throw new Error('забагато вершин');
  // М'які тіні: скільки променів вільно йде з точки на 0.7 м; земля теж затуляє
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(A.p), 3)); geo.setIndex([...I.body, ...I.glass].filter((_, i, all) => { const t = i - i % 3; return A.k[all[t]] !== 8.5 && !(A.k[all[t]] === 2); }));
  const bvh = new MeshBVH(geo), ray = new THREE.Ray(), AO = new Float32Array(nv), nn = new THREE.Vector3();
  for (let i = 0; i < nv; i++) { nn.fromArray(A.n, i * 3); ray.origin.fromArray(A.p, i * 3).addScaledVector(nn, 0.006); let s = 0, w = 0; for (const d of DIRS) { const c = d.dot(nn); if (c < 0.08) continue; w += c; ray.direction.copy(d); const h = bvh.raycastFirst(ray, THREE.DoubleSide, 0, 0.7), dist = Math.min(h ? h.distance : 9, d.y < -0.05 ? ray.origin.y / -d.y : 9); s += c * Math.min(1, (dist / 0.7) ** 0.7); } AO[i] = w ? s / w : 1; }
  { // колесо крутиться, тож тінь на ньому має бути однакова по колу
    const ring = {}, key = (i) => { const f = A.p[i * 3 + 2] > 0, z = (f ? 1 : -1) * wheelZ, y = wheelY; return [Math.sign(A.p[i * 3]), f, A.k[i], Math.round(Math.hypot(A.p[i * 3 + 1] - y, A.p[i * 3 + 2] - z) / 0.03), Math.round(A.p[i * 3] / 0.03)].join(); };
    const w = []; for (let i = 0; i < nv; i++) if (A.k[i] > 9.5) w.push(i); const fz = w.filter((i) => A.p[i * 3 + 2] > 0).map((i) => A.p[i * 3 + 2]), wheelZ = (Math.min(...fz) + Math.max(...fz)) / 2, wheelY = (Math.max(...fz) - Math.min(...fz)) / 2;
    for (const i of w) { const r = ring[key(i)] ??= [0, 0]; r[0] += AO[i]; r[1]++; } for (const i of w) { const r = ring[key(i)]; AO[i] = r[0] / r[1]; }
  }
  const at = { POSITION: acc('VEC3', new Float32Array(A.p)), NORMAL: acc('VEC3', new Int8Array(A.n.map((x) => Math.round(x * 127))), true), COLOR_0: acc('VEC4', new Uint8Array(A.c.flatMap((x, i) => (i % 3 === 2 ? [Math.round(Math.min(1, x) * 255), 255] : [Math.round(Math.min(1, x) * 255)]))), true), _KIND: acc('VEC2', new Uint8Array(A.k.flatMap((k, i) => [Math.floor(k), Math.round(AO[i] * 255)]))) };
  for (const [part, idx] of Object.entries(I)) { if (!idx.length) continue; const pr = out.createPrimitive().setIndices(acc('SCALAR', new Uint16Array(idx))); for (const s in at) pr.setAttribute(s, at[s]); const nm = name + (part === 'glass' ? 'Glass' : ''); scene.addChild(out.createNode(nm).setMesh(out.createMesh(nm).addPrimitive(pr))); report.push(`${nm} ${idx.length / 3}`); }
}
await MeshoptEncoder.ready; await out.transform(reorder({ encoder: MeshoptEncoder })); out.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(dst, out); console.log(dst, report.join(', '));

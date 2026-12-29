// Тунелі: бетонне склепіння з панелей, уступ із трубою й кабелями, ряди ламп, портали. Світло ламп пораховано наперед і записано у вершинах (bake),
// тож нерухомим стінам і дорозі воно нічого не коштує. По кузову й салону лампи пробігають по-справжньому: три найближчі світять живими (lampsNear).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { at, TUNNELS } from './net.js';
import { clamp, smooth } from './noise.js';
import { canvas, ctex } from './textures.js';
import { PROP, SNOW, block, paint, propMaterial, stripAs } from './props.js';
import { PHONE } from './phone.js';

export const STEP = 10, H = 6.25; // лампи стоять що 10 м (номер лампи × 10 = метри дороги) на висоті H
const LEN = 1.7, BASE = 3.1, RISE = 3.75, OUT = 0.62, COLOR = [1, 0.76, 0.46]; // пів довжини лампи; де починається склепіння і наскільки воно вище; глибина уступу
export const rowAt = (hw) => (hw + 0.7) * 0.42; // на скільки ряди ламп відступають від осі
const vault = (R, u) => BASE + RISE * Math.sqrt(Math.max(0, 1 - (u / R) ** 2));

// Скільки світла від обох рядів ламп падає в точку (u, y) перерізу з нормаллю (nu, ny) на метрі s
export function bake(u, y, nu, ny, s, row) {
  let e = 0; const f = ((s / STEP + 0.5) % 1 + 1) % 1 * STEP - STEP / 2;
  for (const r of [-row, row]) for (let k = -3; k <= 3; k++) for (const q of [-0.8, 0, 0.8]) { const dx = r - u, dy = H - y, dz = k * STEP + q * LEN - f, d = dx * dx + dy * dy + dz * dz + 0.05, l = Math.sqrt(d), down = dy / l; e += Math.max(0.045, 0.1 + 0.9 * down) * (down < -0.2 ? 0.5 : 1) * Math.max(0, (nu * dx + ny * dy) / l) / d; }
  return e * 4.0 + 0.19 + 0.05 * ny * (y < 1 ? 1 : 0);
}
const SPAN = 16, cache = {}, table = (row, u, y, nu, ny) => { const k = [row, u, y, nu, ny].map((v) => Math.round(v * 50)).join(); return (cache[k] ??= Float32Array.from({ length: SPAN + 1 }, (_, i) => bake(u, y, nu, ny, i * STEP / SPAN, row))); };
const lookup = (T, s) => { const f = ((s / STEP) % 1 + 1) % 1 * SPAN, i = Math.min(SPAN - 1, Math.floor(f)); return T[i] + (T[i + 1] - T[i]) * (f - i); };
const mouth = (T, s) => { const d = Math.min(s - T.a, T.b - s); return 0.42 + 0.58 * smooth(-1, 9, d); }; // біля порталу ламп удвічі менше: далі надворі їх немає
export const tunnelAt = (p, s, pad = 0) => TUNNELS.find((t) => t.p === p && s > t.a - pad && s < t.b + pad);
export const floorLight = (p, s, u, hw) => { const T = tunnelAt(p, s, 1); return T ? lookup(table(Math.round(rowAt(hw) * 5) / 5, Math.round(Math.abs(u) * 2) / 2, 0, 0, 1), s) * mouth(T, s) : 1; };
export const daylight = (p, s) => { const T = tunnelAt(p, s, 1); return T ? 0.8 * Math.exp(-Math.max(0, s - T.a, 0) / 6) + 0.8 * Math.exp(-Math.max(0, T.b - s) / 6) : 1; }; // скільки неба видно з-під склепіння: біля порталу майже все
export const spill = (p, s, u) => { const T = tunnelAt(p, s, 26); return T ? 0.62 * Math.exp(-Math.max(T.a - s, s - T.b, 0) / 6.5) * (1 - smooth(6, 13, Math.abs(u))) : 0; }; // світло, що виходить із порталу на сніг

// Живе світло для машин і салону: найближчі лампи з плавним згасанням. Далі як 15 м лампа не світить, тож їх ніколи не більше трьох
export function lampsNear(near, u, out) {
  out.length = 0; const T = near && near.e < 9 && tunnelAt(near.p, near.s, 14); if (!T) return 0; const row = rowAt(near.p.hw[near.i]);
  for (let k = Math.ceil((near.s - 15) / STEP); k * STEP < near.s + 15; k++) { const s = k * STEP; if (s < T.a + 1.5 || s > T.b - 1.5) continue; const q = at(near.p, s, clamp(u, -row, row)); out.push({ x: q.x, y: q.y + H - 0.25, z: q.z, k: 1 - smooth(8.5, 14.8, Math.abs(s - near.s)) }); }
  return smooth(-34, -8, Math.min(near.s - T.a, T.b - near.s));
}

export const depthIn = (near) => { const T = near?.p && near.e < 9 && tunnelAt(near.p, near.s); return T ? Math.min(near.s - T.a, T.b - near.s) : -1; }; // скільки метрів до ближчого порталу
// Камера ззаду не заходить у стіну й у склепіння
export function keepIn(near, v) {
  const T = near && near.e < 9 && tunnelAt(near.p, near.s, 14); if (!T) return; let q = at(near.p, near.s), s = near.s - (v.x - q.x) * q.nz + (v.z - q.z) * q.nx; if (s < T.a - 0.4 || s > T.b + 0.4) return;
  q = at(near.p, s); const W = near.p.hw[q.i] + 0.7, u = (v.x - q.x) * q.nx + (v.z - q.z) * q.nz, m = W - 0.3 + OUT * smooth(0.95, 1.5, v.y - q.y), c = clamp(u, -m, m); v.x += (c - u) * q.nx; v.z += (c - u) * q.nz; v.y = Math.min(v.y, q.y + vault(W + OUT, c) - 0.5);
}

const GLSL = /* glsl */`
// Дзеркальне відбиття рядів ламп у мокрому асфальті й гладкій стіні. u, y, s: де точка в тунелі; R: куди пішов відбитий промінь (упоперек, вгору, уздовж);
// K — кривина дороги; sg — нерівність: рівне віддає лампи смугами, шорстке розтягує їх уздовж погляду
float lampMirror(float u, float y, float s, vec3 R, float K, float sg, float row) {
  if (R.y < 0.004) return 0.0; float h = ${H.toFixed(2)} - y, t = min(h / R.y, 260.0), ds = R.z * t, uu = u + R.x * t - 0.5 * K * ds * ds, w = 2.0 * sg * h, el = min(w / (R.y * R.y), 90.0) / max(length(R.xz), 1e-3);
  float su = length(vec3(0.17, w, el * R.x)), ss = length(vec3(0.12, w, el * R.z)), d = max(abs(fract((s + ds) * ${(1 / STEP).toFixed(2)} + 0.5) - 0.5) * ${STEP.toFixed(1)} - ${LEN.toFixed(1)}, 0.0);
  float a = mix(exp(-d * d / (ss * ss)) * min(1.0, 2.0 * ${LEN.toFixed(1)} / (1.77 * ss)), ${(LEN * 2 / STEP).toFixed(3)}, smoothstep(1.2, 4.5, ss)), b0 = uu - row, b1 = uu + row; return a * (exp(-b0 * b0 / (su * su)) + exp(-b1 * b1 / (su * su))) * min(1.0, 0.158 / su) * exp(-t * 0.006); }`;
// Дорога в тунелі (ground.js): волога, але чиста, у ній видно лампи. vPP.w несе кривину, vM.x — світло
export const ROAD_GLSL = GLSL + /* glsl */`
vec3 tunR; float tunK, tunS, tubeK;`;
export const ROAD_LIGHT = /* glsl */`if (tubeK > 0.01) { float row = (vPP.z > 0.1 ? 6.72 + 0.7 : 4.35) * 0.42, F = 0.03 + 0.97 * pow(1.0 - clamp(tunR.y, 0.0, 1.0), 5.0); F *= 2.2 * tunS; float K = (vPP.w - 9.0) / 300.0;
  reflectedLight.indirectSpecular += tubeK * F * (vec3(12.0, 8.6, 4.6) * lampMirror(vPP.x, 0.0, vPP.y, tunR, K, tunK, row) + vec3(0.11, 0.083, 0.05)); }`;

const LINING = /* glsl */`
      if (vT.y > 0.5) { vec2 q = vMe * 2.0; float px = max(fwidth(q.x), 1e-4), py = max(fwidth(q.y), 1e-4), id = floor(q.x / 5.0 + 0.5), J = abs(q.x - id * 5.0), hs = fract(sin(id * 12.989 + step(0.0, vT.z) * 37.7) * 43758.5), wall = step(0.97, vT.w);
        vec4 sk = texture2D(tNz, vec2(q.x * 0.225, q.y * 0.02 + hs)), sp = texture2D(tNz, q * vec2(0.075, 0.09)), sf = texture2D(tNz, q * vec2(0.5, 0.41));
        c *= 0.84 + 0.30 * hs; float coat = wall * (1.0 - smoothstep(${(BASE - 0.32).toFixed(2)}, ${(BASE - 0.28).toFixed(2)}, vT.w)) * (0.42 + 0.58 * smoothstep(0.24, 0.44, sf.r * 0.55 + sp.g * 0.5)); // знизу стіну колись побілили, місцями воно обсипалось
        c = mix(c * 0.92, vec3(0.50, 0.485, 0.43) * (0.62 + 0.38 * dot(c, vec3(1.7))), coat * 0.78);
        c *= 1.0 - 0.42 * wall * smoothstep(1.75, 0.95, vT.w + (sp.r - 0.5) * 1.1); c *= 1.0 - 0.36 * smoothstep(4.6, 6.6, vT.w + (sp.b - 0.5) * 1.6); // бризки знизу й кіптява вгорі
        float leak = smoothstep(0.60, 0.80, sk.r * 0.75 + 0.34 * exp(-J * 1.5) + (sp.a - 0.5) * 0.35) * smoothstep(6.6, 5.0, vT.w); c = mix(c, c * vec3(0.40, 0.385, 0.36), leak * 0.85); // патьоки, найчастіше зі швів
        float salt = smoothstep(0.66, 0.84, sk.g * 0.7 + 0.30 * exp(-J * 3.0)) * wall; c = mix(c, vec3(0.62, 0.60, 0.55), salt * 0.30);
        float seam = (1.0 - smoothstep(0.018, 0.018 + px * 1.2, J)) * min(1.0, 0.036 / px); c *= 1.0 - 0.72 * seam; gT *= 1.0 - 0.5 * coat; gT.x += sign(q.x - id * 5.0) * smoothstep(0.075, 0.03, J) * smoothstep(0.01, 0.03, J) * 0.9;
        ${PHONE ? '' : 'float hl = wall * (1.0 - smoothstep(4.9, 5.2, vT.w)), hr = length(vec2(abs(fract(q.x / 1.25) - 0.5) * 1.25, abs(fract(q.y / 1.2 + 0.2) - 0.5) * 1.2)); c *= 1.0 - 0.62 * hl * (1.0 - smoothstep(0.028, 0.034 + px, hr)) * min(1.0, 0.04 / px); // отвори від опалубки'}
        sheen = wall * (0.35 * coat + 0.65 * leak + 0.12); }`;
// lamp — світло ламп береться з вершин; out — портал: він надворі, тож має небо, сонце й сніг зверху
const material = (out) => propMaterial({ side: THREE.DoubleSide, glow: !out, extra: [out ? 'portal' : 'tunnel', (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aT; varying vec4 vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = aT;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vT; float sheen = 0.0;${PHONE || out ? '' : GLSL}`);
  if (out) { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * vec3(${COLOR.join()}) * vT.x;`); return; }
  s.fragmentShader = s.fragmentShader.replace('#define AMBK uTod[ 5 ].z', '#define AMBK mix( uTod[ 5 ].z, 0.62, clamp( vT.y - 1.0, 0.0, 1.0 ) )').replace('diffuseColor.rgb = c;', LINING + '\n diffuseColor.rgb = c;')
    .replace(/totalEmissiveRadiance \+= diffuseColor\.rgb \* vec3\(0\.62[^;]+;/, `vec3 nW = inverseTransformDirection(normal, viewMatrix), nF = inverseTransformDirection(flatN, viewMatrix);
      totalEmissiveRadiance += diffuseColor.rgb * vec3(${COLOR.join()}) * vT.x * clamp(1.0 + 1.6 * (nW.y - nF.y), 0.45, 1.6);
      ${PHONE ? '' : `if (sheen > 0.02 && abs(nF.y) < 0.5) { float e = vT.z < 0.0 ? -1.0 : 1.0; vec3 tS = normalize(vec3(nF.z, 0.0, -nF.x)) * e, tU = normalize(vec3(nF.x, 0.0, nF.z)) * -e, V = normalize(vPw - cameraPosition), R = reflect(V, normalize(mix(nF, nW, 0.35))); if (dot(V, nF) > 0.0) { tS = -tS; }
        float F = 0.03 + 0.97 * pow(1.0 - clamp(abs(dot(V, nF)), 0.0, 1.0), 5.0); totalEmissiveRadiance += sheen * F * 0.5 * vec3(7.0, 5.0, 2.7) * lampMirror(vT.z, vT.w, vMe.x * 2.0, vec3(dot(R, tU), R.y, dot(R, tS)), 0.0, 0.07, 3.1); }`}`);
}] });

// Збирає трикутники з нормалями, фарбою й світлом. aT: світло; від 1 — бетонна оббивка, понад 1 — скільки до неї доходить неба з порталу; де це в перерізі (u, y)
class Bag {
  constructor() { for (const k of ['P', 'N', 'C', 'M', 'K', 'T']) this[k] = []; }
  put(p, n, m, t, S) { this.P.push(...p); this.N.push(...n); this.C.push(S.c.r, S.c.g, S.c.b); this.M.push(...m); this.K.push(S.k); this.T.push(...t); }
  geo(own) { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', 'P', 3], ['normal', 'N', 3], ['color', 'C', 3], ['met', 'M', 2], ['kind', 'K', 1], ['aT', 'T', 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(this[a], n)); own?.push(g); return g; }
}
const FULL = !PHONE, half = (W) => { // правий бік перерізу знизу вгору: [u, y, матеріал відрізка, чи злам]
  const R = W + OUT, n = FULL ? 7 : 4, o = [[W, -0.35, 1, 1], [W, 0.2, 1, 1], [W + 0.13, 0.9, 1, 1], [R, 0.95, 1, 1], [R, BASE, 1, 0]]; for (let k = 1; k <= n; k++) { const a = k / n * Math.PI / 2; o.push([R * Math.cos(a), BASE + RISE * Math.sin(a), 1, 0]); } o[o.length - 1][0] = 0; return o; };
const CON = stripAs(0x86827a, PROP.concrete), PLINTH = stripAs(0x7b776f, PROP.concrete);
const flat2 = (a, b, o) => { const x = b[1] - a[1], y = a[0] - b[0], l = Math.hypot(x, y) || 1; return [x / l * o, y / l * o]; };

export class Tunnel {
  constructor(along) {
    this.A = along; this.mat = material(false); this.mOut = material(true); this.lamp = new THREE.MeshBasicMaterial({ vertexColors: true });
    // Таблички: вихід, SOS, стрілка й хрест над смугами, смугаста розмітка порталу
    this.signs = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1), map: ctex(canvas(640, 128, (g) => {
      const box = (i, c) => { g.fillStyle = c; g.fillRect(i * 128, 0, 128, 128); }, man = (x, y, k) => { g.save(); g.translate(x, y); g.scale(k, k); g.fillStyle = g.strokeStyle = '#eafff2'; g.lineWidth = 9; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.arc(8, -34, 8, 0, 7); g.fill(); for (const L of [[[2, -20], [-6, 4]], [[2, -18], [18, -8], [28, -16]], [[0, -18], [-14, -14], [-20, -2]], [[-6, 4], [10, 14], [6, 34]], [[-6, 4], [-14, 20], [-32, 22]]]) { g.beginPath(); L.forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](a, b)); g.stroke(); } g.restore(); };
      box(0, '#0a7a3c'); man(74, 70, 1.15); g.beginPath(); g.moveTo(8, 64); g.lineTo(30, 42); g.lineTo(30, 86); g.fill(); g.fillRect(26, 57, 18, 14);
      box(1, '#c8461a'); g.fillStyle = '#fff'; g.font = '800 54px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SOS', 192, 68);
      box(2, '#07090a'); box(3, '#07090a'); const dots = (i, on, c) => { g.fillStyle = c; for (let a = 0; a < 15; a++) for (let b = 0; b < 15; b++) if (on(a - 7, b - 7)) { g.beginPath(); g.arc(i * 128 + 8 + a * 8, 8 + b * 8, 3.1, 0, 7); g.fill(); } };
      dots(2, (x, y) => (Math.abs(x) <= 1 && y > -7 && y < 4) || (y >= 0 && y < 7 && Math.abs(Math.abs(x) - (6 - y)) < 1.2), '#4dff88'); dots(3, (x, y) => Math.abs(Math.abs(x) - Math.abs(y)) < 1.2 && Math.abs(x) < 7, '#ff3a26');
      box(4, '#e9e7df'); g.save(); g.beginPath(); g.rect(512, 0, 128, 128); g.clip(); g.fillStyle = '#17181a'; for (let k = -1; k < 3; k++) { g.beginPath(); g.moveTo(512, k * 64 + 32); g.lineTo(640, k * 64 - 32); g.lineTo(640, k * 64); g.lineTo(512, k * 64 + 64); g.fill(); } g.restore(); })) });
    this.signs.vertexColors = true; this.gate = {}; this.fanG = null;
  }
  // Стрічка вздовж шматка дороги: prof — [u, y], нормалі злито там, де злам не позначено. lit — чи рахувати світло в самій точці
  sweep(B, c, prof, S, { rows, lining = 0, lit = null, a = 0, b = c.p.cl, sag = null, smoothN = false } = {}) {
    const p = c.p, W = p.hw[c.m] + 0.7, row = Math.round(rowAt(p.hw[c.m]) * 5) / 5, T = this.T, q = {}, o = Math.floor(c.s0 / 40) * 40, n = prof.length, seg = [], w = [0]; void W;
    for (let k = 0; k < n - 1; k++) { seg.push(flat2(prof[k], prof[k + 1], 1)); w.push(w[k] + Math.hypot(prof[k + 1][0] - prof[k][0], prof[k + 1][1] - prof[k][1])); }
    const nor = (k, i) => { const s = seg[k], z = seg[i ? k + 1 : k - 1], cut = prof[k + i]; if (!z || (!smoothN && cut[3])) return s; const x = s[0] + z[0], y = s[1] + z[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    const R = []; for (let j = 0; j <= rows; j++) { const s = c.s0 + a + (b - a) * j / rows; at(p, s, 0, q); R.push([s, q.x - c.cx, q.y + (sag ? sag(s) : 0), q.z - c.cz, q.nx, q.nz, mouth(T, s), lining ? lining + daylight(p, s) : 0]); }
    for (let k = 0; k < n - 1; k++) { const ends = [0, 1].map((i) => { const [u, y] = prof[k + i], [nu, ny] = nor(k, i); return { u, y, nu, ny, v: w[k + i] / 2, E: table(row, lit ? lit[0] : u, lit ? lit[1] : y, lit ? lit[2] ?? nu : nu, lit ? lit[3] ?? ny : ny) }; });
      for (let j = 0; j < rows; j++) for (const [r, i] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) { const [s, x, y, z, nx, nz, m, day] = R[j + r], e = ends[i]; B.put([x + nx * e.u, y + e.y, z + nz * e.u], [nx * e.nu, e.ny, nz * e.nu], [(s - o) / 2, e.v], [lookup(e.E, s) * m, day, e.u, e.y], S); } }
  }
  // Готова річ (props.js) на місці s, u, y
  place(B, c, g, s, u, y, turn = 0, lit = null) {
    const q = at(c.p, s, u), yaw = q.yaw + turn, cs = Math.cos(yaw), sn = Math.sin(yaw), A = g.attributes, row = Math.round(rowAt(c.p.hw[c.m]) * 5) / 5, m = mouth(this.T, s), dx = q.x - c.cx, dz = q.z - c.cz, C = Math.cos(turn), Z = Math.sin(turn);
    for (let i = 0; i < A.position.count; i++) { const x = A.position.getX(i), h = A.position.getY(i), z = A.position.getZ(i), nx = A.normal.getX(i), ny = A.normal.getY(i), nz = A.normal.getZ(i), nu = nx * C + nz * Z, uu = u + x * C + z * Z; B.P.push(dx + x * cs + z * sn, q.y + y + h, dz - x * sn + z * cs); B.N.push(nx * cs + nz * sn, ny, -nx * sn + nz * cs); B.C.push(A.color.getX(i), A.color.getY(i), A.color.getZ(i)); B.M.push(A.met.getX(i), A.met.getY(i)); B.K.push(A.kind.getX(i)); const e = lit ?? lookup(table(row, Math.round(uu * 2) / 2, Math.round((y + h) * 2) / 2, Math.round(nu), Math.round(ny)), s) * m; B.T.push(e, 0, uu, y + h); }
  }
  glowBox(L, c, s, u, y, w, h, d, col) { const q = at(c.p, s, u), g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.rotateY(q.yaw); g.translate(q.x - c.cx, q.y + y, q.z - c.cz); g.deleteAttribute('uv'); g.deleteAttribute('normal'); const n = g.attributes.position.count, C = new Float32Array(n * 3); for (let i = 0; i < n; i++) C.set(col, i * 3); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); L.push(g); }
  // Табличка i з атласу: face — куди дивиться (0 — назустріч тому, хто їде до більших s; ±π/2 — на дорогу зі стіни)
  sign(L, c, i, s, u, y, w, h, face, k, rep = 1) { const q = at(c.p, s, u), g = new THREE.PlaneGeometry(w, h).toNonIndexed(), uv = g.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setXY(j, (i + 0.02 + 0.96 * uv.getX(j)) / 5, uv.getY(j) * rep); g.rotateY(q.yaw + Math.PI + face); g.translate(q.x - c.cx, q.y + y, q.z - c.cz); g.deleteAttribute('normal'); const n = g.attributes.position.count; g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(k), 3)); L.push(g); }
  build(c) {
    const p = c.p, hw = p.hw[c.m], W = hw + 0.7, R = W + OUT, s0 = c.s0, s1 = s0 + p.cl, mid = (s0 + s1) / 2, T = this.T = TUNNELS.find((t) => t.p === p && mid > t.a && mid < t.b), row = rowAt(hw), B = new Bag(), G = [], Z = [], rows = FULL ? 24 : 12, add = (g, mat) => { c.own.push(g); return this.A.strip(c, g, mat); };
    const right = half(W), prof = [...right.map(([u, y, k, e]) => [-u, y, k, e]), ...right.slice(0, -1).reverse()]; this.sweep(B, c, prof, CON, { rows, lining: 1 });
    // розділювач
    if (p.med[c.m]) this.sweep(B, c, [[-0.3, -0.1, 0, 1], [-0.28, 0.16, 0, 1], [-0.12, 0.42, 0, 1], [-0.09, 0.88, 0, 1], [0.09, 0.88, 0, 1], [0.12, 0.42, 0, 1], [0.28, 0.16, 0, 1], [0.3, -0.1, 0, 1]], PLINTH, { rows: rows / 2 });
    // Труба пожежного водогону праворуч, ліворуч тонша; кабелі на стінах, короб між лампами
    const tube = (u, y, r, col, kind, n = FULL ? 8 : 5, o = {}) => { const P = []; for (let k = 0; k <= n; k++) { const a = -k / n * Math.PI * 2; P.push([u + Math.cos(a) * r, y + Math.sin(a) * r]); } this.sweep(B, c, P, stripAs(col, kind), { rows: rows / 2, lit: [u, y, u > 0 ? -0.75 : 0.75, 0.5], smoothN: true, ...o }); };
    tube(-(R - 0.2), 1.3, 0.105, 0x9c2418, PROP.metal); tube(R - 0.17, 1.24, 0.07, 0x84888b, PROP.steel); if (FULL) tube(R - 0.12, 1.46, 0.035, 0x5f6468, PROP.steel, 5);
    const drop = (s) => -0.035 * Math.abs(Math.sin(Math.PI * s / 2.5)) ** 0.8; // кабелі провисають між скобами
    for (const e of [-1, 1]) for (let k = 0; k < (FULL ? 4 : 1); k++) tube(e * (R - 0.055), 2.34 + k * 0.085, FULL ? [0.036, 0.028, 0.036, 0.022][k] : 0.06, [0x1b1c1e, 0x26221d, 0x17181a, 0x3a1d16][k], PROP.plain, FULL ? 4 : 3, { rows: FULL ? 32 : 8, sag: FULL ? drop : null });
    if (FULL) for (const e of [-1, 1]) { const u = e * (row + 0.42), y = vault(R, u) - 0.05; this.sweep(B, c, [[u - 0.05, y, 0, 1], [u - 0.05, y - 0.06, 0, 1], [u + 0.05, y - 0.06, 0, 1], [u + 0.05, y, 0, 1]], stripAs(0x7c8084, PROP.steel), { rows: 8 }); }
    // Лампи: корпус на підвісах і світна смуга
    this.body ??= mergeGeometries([block(0.36, 0.09, LEN * 2 + 0.16, 0, 0.09, 0, 0x5f6366, PROP.steel), ...(FULL ? [-1.2, 1.2].map((z) => block(0.04, 0.5, 0.04, 0, 0.36, z, 0x4b4f52, PROP.plain)) : [])]);
    for (let k = Math.ceil(s0 / STEP); k * STEP < s1; k++) for (const e of [-1, 1]) { const s = k * STEP; if (s < T.a + 1.5 || s > T.b - 1.5) continue; this.place(B, c, this.body, s, e * row, H, 0, 0.35); this.glowBox(G, c, s, e * row, H + 0.02, 0.24, 0.07, LEN * 2, [7, 5, 2.7]); }
    // Скоби труб і кабелів, вогники на уступі, таблички
    if (FULL) { this.grip ??= mergeGeometries([block(0.34, 0.05, 0.05, -0.17, -0.14, 0, 0x4b4f52, PROP.steel), block(0.05, 0.36, 0.06, -0.025, 0, 0, 0x4b4f52, PROP.steel), paint(new THREE.CylinderGeometry(0.135, 0.135, 0.07, 10).rotateX(Math.PI / 2).translate(-0.2, 0.02, 0), 0x7d1f15, PROP.metal)]); this.clip ??= block(0.1, 0.44, 0.05, -0.05, 0, 0, 0x54585b, PROP.steel);
      for (let k = Math.ceil(s0 / 2.5); k * 2.5 < s1; k++) { const s = k * 2.5; for (const e of [-1, 1]) this.place(B, c, this.clip, s, e * R, 2.47, e < 0 ? Math.PI : 0); if (k % 2 === 0) this.place(B, c, this.grip, s, -R, 1.28, Math.PI); } }
    for (let k = Math.ceil(s0 / 20); k * 20 < s1; k++) for (const e of [-1, 1]) this.glowBox(G, c, k * 20, e * (W + 0.16), 0.985, 0.1, 0.05, 0.16, [2.6, 1.6, 0.35]);
    const n = Math.round((s0 - T.a) / p.cl); { const s = s0 + p.cl * 0.62, e = n % 2 ? 1 : -1; this.sign(Z, c, 0, s, e * (R - 0.03), 1.86, 0.62, 0.62, e * Math.PI / 2, 1.5); }
    if (n % 3 === 1) { this.sos ??= mergeGeometries([block(0.42, 1.25, 0.9, -0.21, 0.62, 0, 0xb8401a, PROP.metal), block(0.03, 1.0, 0.7, -0.43, 0.6, 0, 0x8d3014, PROP.metal)]); const s = s0 + p.cl * 0.3; this.place(B, c, this.sos, s, R, 0.94, 0); this.sign(Z, c, 1, s, R - 0.25, 2.5 + 0.02, 0.5, 0.5, 0, 1.7); this.sign(Z, c, 1, s, R - 0.25, 2.52, 0.5, 0.5, Math.PI, 1.7); }
    // Вентилятори під склепінням
    if (n % 3 === 2 && T.b - T.a > 400) { this.fan ??= mergeGeometries([paint(new THREE.CylinderGeometry(0.46, 0.46, 3.2, FULL ? 16 : 9, 1, true).rotateX(Math.PI / 2), 0x8b9094, PROP.steel), paint(new THREE.CylinderGeometry(0.42, 0.3, 0.5, FULL ? 16 : 9, 1, true).rotateX(Math.PI / 2).translate(0, 0, 1.36), 0x2c2f31, PROP.steel), paint(new THREE.CylinderGeometry(0.3, 0.42, 0.5, FULL ? 16 : 9, 1, true).rotateX(Math.PI / 2).translate(0, 0, -1.36), 0x2c2f31, PROP.steel), paint(new THREE.CircleGeometry(0.44, 12), 0x141516, PROP.plain), ...[-1.1, 1.1].map((z) => block(0.7, 0.5, 0.06, 0, 0.5, z, 0x5a5e61, PROP.steel))]); for (const e of [-0.62, 0.62]) this.place(B, c, this.fan, mid + 5, e, 5.75, 0, null); }
    // Світлофори над смугами одразу за порталом: своя смуга відкрита, зустрічна закрита
    for (const [s, d] of [[T.a + 6, 1], [T.b - 6, -1]]) if (s >= s0 && s < s1) for (const u of p.med[c.m] ? [-5.05, -1.75, 1.75, 5.05] : [-hw / 2, hw / 2]) { const own = u * d < 0; this.box ??= block(0.72, 0.72, 0.16, 0, 0, 0, 0x202325, PROP.plain); this.place(B, c, this.box, s, u, 5.35, 0, 0.3); for (const f of [0, Math.PI]) this.sign(Z, c, own === (f === 0) === (d > 0) ? 2 : 3, s + (f ? 0.09 : -0.09), u, 5.35, 0.64, 0.64, f, 2.6); this.place(B, c, this.rod ??= block(0.05, 0.9, 0.05, 0, 0.45, 0, 0x4b4f52, PROP.plain), s, u, 5.7, 0, 0.3); }
    add(B.geo(), this.mat); add(mergeGeometries(G), this.lamp);
    for (const [s, d] of [[T.a, 1], [T.b, -1]]) if (Math.abs(mid - s) < p.cl * 0.6) { this.portal(c, s, d, W); for (const e of [-1, 1]) this.sign(Z, c, 4, s - d * 0.83, e * (W + 0.32), 1.5, 0.5, 2.1, d > 0 ? 0 : Math.PI, 0.3, 2); }
    add(mergeGeometries(Z), this.signs);
  }
  // Портал: чоло з бетону, що розходиться від арки, виступний обід, карниз зі снігом і крила, які тримають схил. Освітлене зсередини тунелю й двома прожекторами
  portal(c, s, d, W) {
    const R = W + OUT, key = Math.round(W * 10), g = this.gate[key] ??= this.makeGate(W, R); const m = this.A.mesh(c, g.wall, this.mOut, s, 0, 0, d > 0 ? Math.PI : 0); m.castShadow = true; this.A.mesh(c, g.glow, this.lamp, s, 0, 0, d > 0 ? Math.PI : 0, false);
  }
  makeGate(W, R) {
    const B = new Bag(), TOP = 9.1, side = R + 2.6, far = side + 9.5, S = stripAs(0x8d8980, PROP.concrete), D = stripAs(0x7d7970, PROP.concrete), F = 0.55; // далі +z — назустріч тому, хто під'їжджає
    const arch = []; for (const [u, y] of half(W)) arch.push([u, y]); const line = [...arch.map(([u, y]) => [-u, y]), ...arch.slice(0, -1).reverse()]; // обрис отвору зліва направо
    const wash = (u, y) => { let e = 0; for (const x of [-R * 0.62, R * 0.62]) { const dx = u - x, dy = TOP - 0.5 - y; e += 1.5 * Math.exp(-dx * dx / (3.2 + 1.6 * Math.max(0, dy))) * Math.max(0, Math.min(1, dy * 2 + 0.2)) / (1 + dy * dy * 0.10); } return e; };
    const spillAt = (u, y) => { let m = 1e9; for (const [a, b] of line) m = Math.min(m, Math.hypot(u - a, y - b)); return 0.55 * Math.exp(-m / 0.8); }, tri = (pts, n, st = S, k = 1) => { for (const [x, y, z, e] of pts) B.put([x, y, z], n, Math.abs(n[2]) > 0.7 ? [x / 2, y / 2] : Math.abs(n[1]) > 0.7 ? [x / 2, z / 2] : [z / 2, y / 2], [(e ?? wash(x, y) + spillAt(x, y)) * k, 0, x, y], st); };
    const quad = (a, b, e, f, n, st, k) => tri([a, b, e, e, b, f], n, st, k);
    // чоло: від обрису арки до прямокутника, п'ятьма поясами, щоб світло лягало плавно
    const out = line.map(([u, y]) => { if (y < 0) return [Math.sign(u) * side, y]; const cy = 2.2, dx = u, dy = Math.max(0, y - cy), k = Math.min(side / Math.max(1e-3, Math.abs(dx)), dy > 0 ? (TOP - cy) / dy : 1e9); return [clamp(dx * k, -side, side), dy > 0 ? Math.min(TOP, cy + dy * k) : y]; });
    // кути прямокутника додаємо окремо: найближчу точку пояса тягнемо просто в кут
    for (const e of [-1, 1]) { let bi = 0, bd = 1e9; out.forEach(([u, y], i) => { const q = Math.hypot(u - e * side, y - TOP); if (q < bd) { bd = q; bi = i; } }); out[bi] = [e * side, TOP]; }
    const N = 6, P = (i, k) => { const f = k / N; return [line[i][0] + (out[i][0] - line[i][0]) * f, line[i][1] + (out[i][1] - line[i][1]) * f, F]; };
    for (let i = 0; i < line.length - 1; i++) for (let k = 0; k < N; k++) quad(P(i, k), P(i, k + 1), P(i + 1, k), P(i + 1, k + 1), [0, 0, 1]);
    // обід довкола арки
    const ring = 0.42, z1 = F + 0.34, inn = line, ext = line.map(([u, y]) => { const a = y > BASE ? Math.atan2(y - BASE, u) : u < 0 ? Math.PI : 0; return [u + Math.cos(a) * ring, y + (y > BASE ? Math.sin(a) * ring : 0)]; });
    for (let i = 0; i < line.length - 1; i++) { const a = inn[i], b = inn[i + 1], e = ext[i], f = ext[i + 1], nx = (e[0] - a[0]) / ring, ny = (e[1] - a[1]) / ring; quad([...a, z1], [...e, z1], [...b, z1], [...f, z1], [0, 0, 1], D, 1.3); quad([...e, z1], [...e, F], [...f, z1], [...f, F], [nx, ny, 0], D, 1); quad([...a, z1, 0.75], [...a, -0.3, 0.75], [...b, z1, 0.75], [...b, -0.3, 0.75], [-nx, -ny, 0], D, 1); }
    // крила: верх спускається разом зі схилом
    const M = 7; for (const e of [-1, 1]) for (let i = 0; i < M; i++) for (let k = 0; k < 4; k++) { const X = (q) => e * (side + (far - side) * q / M), Y = (q, r) => { const t = TOP - 0.9 - (TOP - 0.9 - 3.4) * q / M; return -4 + (t + 4) * r / 4; }, z = (q) => F - 0.25 + q / M * 2.4; quad([X(i), Y(i, k), z(i)], [X(i), Y(i, k + 1), z(i)], [X(i + 1), Y(i + 1, k), z(i + 1)], [X(i + 1), Y(i + 1, k + 1), z(i + 1)], [-e * 0.24, 0, 0.97], S); if (k === 3) { const y0 = Y(i, 4), y1 = Y(i + 1, 4); quad([X(i), y0, z(i), 0], [X(i), y0, z(i) - 0.8, 0], [X(i + 1), y1, z(i + 1), 0], [X(i + 1), y1, z(i + 1) - 0.8, 0], [0, 1, 0], S); } }
    for (const e of [-1, 1]) { quad([e * side, -4, F], [e * side, TOP, F], [e * side, -4, -1.6], [e * side, TOP, -1.6], [e, 0, 0]); quad([e * side, -4, F], [e * (W + 0.1), -4, F], [e * side, 0, F], [e * (W + 0.1), 0, F], [0, 0, 1]); }
    const solid = [block(side * 2 + 0.7, 0.42, 2.6, 0, TOP + 0.16, -0.35, 0x8d8980, PROP.concrete), block(side * 2 + 0.7, 0.34, 2.6, 0, TOP + 0.52, -0.35, SNOW), ...[-1, 1].flatMap((e) => [...Array.from({ length: 6 }, (_, i) => { const q = (i + 0.5) / 6; return block(9.5 / 6 + 0.12, 0.3, 1.1, e * (side + 9.5 * q), TOP - 0.9 - (TOP - 4.3) * q + 0.24, F - 0.5 + q * 2.4, SNOW, 0, -e * 0.5); }), block(0.5, 0.2, 0.34, e * R * 0.62, TOP - 0.34, F + 0.36, 0x3b3e41, PROP.steel)])];
    const X = new Bag(); for (const g of solid) { const A = g.attributes; for (let i = 0; i < A.position.count; i++) { X.P.push(A.position.getX(i), A.position.getY(i), A.position.getZ(i)); X.N.push(A.normal.getX(i), A.normal.getY(i), A.normal.getZ(i)); X.C.push(A.color.getX(i), A.color.getY(i), A.color.getZ(i)); X.M.push(A.met.getX(i), A.met.getY(i)); X.K.push(A.kind.getX(i)); X.T.push(A.normal.getZ(i) > 0.5 ? 0.25 : 0, 0, 0, 0); } }
    const glow = mergeGeometries([-1, 1].map((e) => { const q = new THREE.BoxGeometry(0.42, 0.05, 0.22).toNonIndexed().translate(e * R * 0.62, TOP - 0.45, F + 0.38); q.deleteAttribute('uv'); q.deleteAttribute('normal'); q.setAttribute('color', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 3).map((_, i) => [8, 5.6, 3][i % 3]), 3)); return q; }));
    return { wall: mergeGeometries([B.geo(), X.geo()]), glow };
  }
}

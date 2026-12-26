// Дрібні речі вздовж доріг: паркани, дачі, стовпи, відбійники, щити. Дошки, метал, бетон і сніг на них із фотосканів (textures/prop-*.webp, tools/bake-walls.py).
// Усе малює один матеріал: який шар і де його метри, записано у вершинах, тож різне дерево й метал лишаються одним викликом малювання.
import * as THREE from 'three';
import { loadLayers, flat } from './layers.js';
import { noise } from './walls.js';
import { noise2 } from './noise.js';

export const PROP = { snow: 0, siding: 1, planks: 2, wood: 3, concrete: 4, metal: 5, steel: 6, tile: 7, brick: 8, plain: -1 };
const SIZE = [1.4, 1.0, 2.0, 0.6, 2.0, 1.1, 1.8, 2.0, 1.5]; // метрів у плитці
// Середній колір шару: фарбу ділимо на нього, щоб річ вийшла саме того кольору
const MEAN = [[214, 220, 228], [149, 149, 146], [118, 104, 90], [124, 114, 104], [135, 131, 123], [176, 170, 163], [158, 160, 162], [168, 166, 158], [125, 76, 60]].map(([r, g, b]) => new THREE.Color(`rgb(${r},${g},${b})`));
const U = { tP: { value: null }, tPn: { value: null }, tNz: { value: null } };
export async function loadProps(size = 512, aniso = 8) { [U.tP.value, U.tPn.value] = await loadLayers('prop', SIZE.length, size, aniso); }

// З чого річ, видно з її кольору: холодне біле — сніг, буре — дерево, тепле сіре — бетон, холодне сіре — метал
const kindOf = (c) => { const { r, g, b } = c.getRGB({}, THREE.SRGBColorSpace), l = (r + g + b) / 3; return l > 0.85 && b - r > 0.038 ? 0 : l < 0.12 ? -1 : r - b > 0.18 * r && g > 0.6 * r ? 3 : Math.abs(r - b) < 0.16 * r && Math.abs(g - (r + b) / 2) < 0.06 ? (r > b + 0.01 ? 4 : 6) : 5; };
let count = 0;
// Фарба, шар і метри для кожної вершини. grain — вздовж якої осі йдуть волокна (0 x, 1 y, 2 z), без нього вздовж найдовшої
export function paint(g, color, kind, grain) {
  if (g.index) g = g.toNonIndexed(); const c = new THREE.Color(color), L = kind ?? kindOf(c), p = g.attributes.position, q = g.attributes.normal, n = p.count, C = new Float32Array(n * 3), M = new Float32Array(n * 2), K = new Float32Array(n).fill(L);
  if (L >= 0) { const m = MEAN[L], v = L ? 0.86 + 0.28 * ((++count * 0.618) % 1) : 1; c.setRGB(c.r / m.r * v, c.g / m.g * v, c.b / m.b * v); }
  if (grain === undefined) { g.computeBoundingBox(); const s = g.boundingBox.getSize(new THREE.Vector3()).toArray(); grain = s.indexOf(Math.max(...s)); }
  const S = SIZE[Math.max(0, L)], o = [(count * 0.377) % 1, (count * 0.731) % 1], wood = L === 3 || L === 2;
  for (let i = 0; i < n; i += 3) { let x = 0, y = 0, z = 0; for (let j = i; j < i + 3; j++) { x += Math.abs(q.getX(j)); y += Math.abs(q.getY(j)); z += Math.abs(q.getZ(j)); }
    const ax = y > x && y > z ? 1 : x > z ? 0 : 2, turn = wood && (ax ? grain === 0 : grain === 2);
    for (let j = i; j < i + 3; j++) { const a = ax ? p.getX(j) : p.getZ(j), b = ax === 1 ? p.getZ(j) : p.getY(j); M.set(turn ? [b / S + o[0], a / S + o[1]] : [a / S + (L === 1 ? 0 : o[0]), b / S + (L === 1 ? 0 : o[1])], j * 2); c.toArray(C, j * 3); } }
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('met', new THREE.BufferAttribute(M, 2)); g.setAttribute('kind', new THREE.BufferAttribute(K, 1)); return g;
}
export const SNOW = 0xdfe8f2;
// Брусок. Білий стає подушкою снігу: пухкий верх, м'які нерівні краї
export function block(w, h, d, x, y, z, c, kind, rz = 0) {
  if (c !== SNOW) { const g = new THREE.BoxGeometry(w, h, d); if (rz) g.rotateZ(rz); return paint(g.translate(x, y, z), c, kind); }
  const n = (v) => Math.max(2, Math.min(12, Math.round(v / 0.3))), g = new THREE.BoxGeometry(w, h, d, n(w), 1, n(d)), p = g.attributes.position, R = Math.min(w, d) / 2, r = Math.min(R, Math.max(0.05, h * 1.2)), f = Math.min(0.5, 0.1 / h);
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Z = p.getZ(i), e = Math.min(1, Math.max(0, Math.min(w / 2 - Math.abs(X), d / 2 - Math.abs(Z)) / r)), k = 1 + (noise2(x * 5 + X * 2.3 + z, z * 5 + Z * 2.3 + y) - 0.5) * 0.7; if (p.getY(i) > 0) p.setXYZ(i, X * (e < 0.01 ? 0.9 : 1), -h / 2 + h * k * (0.42 + 0.58 * Math.sqrt(1 - (1 - e) ** 2)), Z * (e < 0.01 ? 0.9 : 1)); else p.setY(i, -h / 2 - Math.min(0.03, h * 0.3) * (1 - e) * f); }
  if (rz) g.rotateZ(rz); g.translate(x, y, z); return paint(softened(g), c, 0);
}
// Спільні нормалі для вершин, що стоять в одному місці
function softened(g) { const p = g.attributes.position, I = g.index.array, N = new Map(), q = (v) => Math.round(v * 1000), key = (i) => `${q(p.getX(i))},${q(p.getY(i))},${q(p.getZ(i))}`, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < I.length; i += 3) { a.fromBufferAttribute(p, I[i]); b.fromBufferAttribute(p, I[i + 1]).sub(a); c.fromBufferAttribute(p, I[i + 2]).sub(a); b.cross(c); for (let j = i; j < i + 3; j++) { const k = key(I[j]); if (N.has(k)) N.get(k).add(b); else N.set(k, b.clone()); } }
  for (let i = 0; i < p.count; i++) { const n = N.get(key(i)); if (n) { a.copy(n).normalize(); g.attributes.normal.setXYZ(i, a.x, a.y, a.z); } } return g; }
// Те саме для стрічок: колір і шар рядка, метри вже відомі
export const strip = (color) => { const c = new THREE.Color(color), k = kindOf(c); return stripAs(color, k); };
export const stripAs = (color, k) => { const c = new THREE.Color(color), m = MEAN[k]; return k < 0 ? { c, k, s: 1 } : { c: c.setRGB(c.r / m.r, c.g / m.g, c.b / m.b), k, s: SIZE[k] }; };

const cache = {};
// glow — як у тунелі: світло всюди однакове
export function propMaterial({ side = THREE.FrontSide, glow = false } = {}) {
  const key = 'prop' + side + glow; if (cache[key]) return cache[key];
  U.tNz.value ??= noise(); U.tP.value ??= flat(() => [160, 154, 144, 255], SIZE.length); U.tPn.value ??= flat(() => [128, 128, 128, 255], SIZE.length);
  const m = cache[key] = new THREE.MeshLambertMaterial({ vertexColors: true, side }); m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 met; attribute float kind; varying vec2 vMe; flat varying float vKd; varying vec3 vPw, vPn;').replace('#include <project_vertex>', /* glsl */`#include <project_vertex>
      { vec4 w = vec4(transformed, 1.0); vec3 n = objectNormal; vec3 o = vec3(0.0);
      #ifdef USE_INSTANCING
        w = instanceMatrix * w; n = mat3(instanceMatrix) * n; o = instanceMatrix[3].xyz;
      #endif
      vPw = (modelMatrix * w).xyz; vPn = mat3(modelMatrix) * n; vMe = met + (kind > 3.5 && kind < 4.5 || kind > 0.5 && kind < 1.5 ? vec2(0.0) : fract(o.xz * 0.37)); vKd = kind; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      precision highp sampler2DArray; uniform sampler2DArray tP, tPn; uniform sampler2D tNz; varying vec2 vMe; flat varying float vKd; varying vec3 vPw, vPn; vec2 gT = vec2(0.0); float gS = 0.0;`)
      .replace('void main() {', /* glsl */`vec3 bent(vec3 n, vec2 t, vec2 uv){ vec3 p = -vViewPosition, q0 = dFdx(p), q1 = dFdy(p); vec2 s0 = dFdx(uv), s1 = dFdy(uv); vec3 a = cross(q1, n), b = cross(n, q0); vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max(dot(T, T), dot(B, B)); float k = d == 0.0 ? 0.0 : inversesqrt(d); return normalize(T * (t.x * k) + B * (t.y * k) + n * sqrt(max(0.05, 1.0 - dot(t, t)))); }
void main() {`)
      .replace('#include <color_fragment>', /* glsl */`
      vec3 c = vColor.rgb; vec4 nz = texture2D(tNz, vec2(vPw.x + vPw.z, vPw.y * 0.35 + vPw.z * 0.6) * 0.21), nf = texture2D(tNz, vec2(vPw.x - vPw.z, vPw.y + vPw.z * 0.7) * 0.83);
      if (vKd > -0.5) { vec3 nh = texture(tPn, vec3(vMe, vKd)).rgb; c *= texture(tP, vec3(vMe, vKd)).rgb; gT = nh.xy * 2.0 - 1.0; c *= vKd < 0.5 ? 1.0 : (0.74 + 0.42 * nz.r) * (0.80 + 0.20 * smoothstep(0.1, 0.5, nh.z)); }
      if (vKd < -0.5 || vKd > 0.5) { // сніг лягає на все, що дивиться вгору, і прилипає до стін
        float up = normalize(vPn).y; gS = smoothstep(0.52, 0.78, up + (nf.a - 0.5) * 0.5); gS = max(gS, smoothstep(0.66, 0.92, nz.a * 0.45 + nf.r * 0.55) * 0.34 * step(-0.3, up)); c = mix(c, vec3(0.70, 0.76, 0.84), gS); gT *= 1.0 - gS * 0.8; }
      diffuseColor.rgb = c;`)
      .replace('#include <normal_fragment_maps>', 'vec3 flatN = normal; if (vKd > -0.5) normal = bent(normal, gT, vMe);');
    if (glow) s.fragmentShader = s.fragmentShader.replace('gS = smoothstep(0.52, 0.78, up + (nf.a - 0.5) * 0.5); gS = max(gS, smoothstep(0.66, 0.92, nz.a * 0.45 + nf.r * 0.55) * 0.34 * step(-0.3, up));', '')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.62, 0.5, 0.33) * clamp(1.0 + 1.5 * (inverseTransformDirection(normal, viewMatrix).y - inverseTransformDirection(flatN, viewMatrix).y), 0.4, 1.7);');
  };
  return m;
}

// Матеріали міста: стіни з десяти шарів (textures/wall-*.webp, робить tools/bake-walls.py) і вікна зі справжньою глибиною кімнат.
// Одна сітка стін = один виклик малювання: який шар, наскільки пошарпаний і чи є шви панелей, записано у вершинах.
import * as THREE from 'three';
import { hash2, rng } from './noise.js';
import { CITY_Z, AXIS, widen } from './base.js';

export const WALL = { silicate: 0, brick: 1, oldBrick: 2, plaster: 3, tile: 4, gravel: 5, concrete: 6, metal: 7, slate: 8, oldSilicate: 9, plain: -1 };
const COUNT = 10, TILE = [2.6, 2.4];
// Середній колір шару (sRGB): фарбу 0xRRGGBB ділимо на нього, щоб стіна вийшла саме того кольору
const MEAN = [[161, 157, 148], [125, 76, 60], [101, 67, 54], [198, 193, 184], [168, 166, 158], [120, 114, 106], [135, 131, 123], [186, 177, 169], [122, 122, 117], [127, 119, 107]].map(([r, g, b]) => new THREE.Color(`rgb(${r},${g},${b})`));

const array = (data, n, layers, srgb) => { const t = new THREE.DataArrayTexture(data, n, n, layers); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
const flat = (a, layers) => { const d = new Uint8Array(4 * layers); for (let i = 0; i < layers; i++) d.set(a(i), i * 4); return array(d, 1, layers, false); };
const U = { // спільні для всіх стін і вікон
  tA: { value: null }, tN: { value: null }, tNoise: { value: null }, tMask: { value: null }, uTown: { value: 1 },
  uLive: { value: [] },
};
const I0 = Math.floor((CITY_Z - 520) / 40), NL = 28; // квартали, де є ліхтарі
for (let k = 0; k < NL; k++) U.uLive.value.push(new THREE.Vector4(...[-1, 1].map((s) => (hash2(I0 + k, s + 3) < 0.13 ? 0 : 1)), widen((I0 + k) * 40 + 8), widen((I0 + k) * 40 + 28)));

// Картинки шарів. Якщо якась не прийшла, стіна лишається рівною, а гра працює далі
export async function loadWalls(size = 1024, aniso = 8) {
  const n = size, A = new Uint8Array(n * n * 4 * COUNT), B = new Uint8Array(n * n * 4 * COUNT), c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true });
  const one = async (url, out, k, def) => {
    try { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); const im = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); g.clearRect(0, 0, n, n); g.save(); g.translate(0, n); g.scale(1, -1); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, n, n); g.restore(); out.set(g.getImageData(0, 0, n, n).data, k * n * n * 4); im.close(); }
    catch (e) { console.warn(e); for (let i = k * n * n * 4; i < (k + 1) * n * n * 4; i += 4) out.set(def, i); }
  };
  await Promise.all(Array.from({ length: COUNT }, (_, k) => [one(`textures/wall-${k}.webp`, A, k, [160, 154, 144, 255]), one(`textures/wall-${k}-n.webp`, B, k, [128, 128, 128, 255])]).flat());
  U.tA.value = array(A, n, COUNT, true); U.tN.value = array(B, n, COUNT, false); U.tA.value.anisotropy = aniso; U.tN.value.anisotropy = Math.min(aniso, 4);
}
// Плями, патьоки, вицвітання: чотири незалежні безшовні шуми в одній картинці
function noiseTex(n = 256) {
  const d = new Uint8Array(n * n * 4), f = (x, y, p, s) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), h = (q, w) => hash2((q % p + p) % p + s * 97, (w % p + p) % p); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
  for (let c = 0; c < 4; c++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0, w = 0.5, s = 0; for (let o = 0; o < 5; o++) { const p = 8 << o; v += w * f(x / n * p, y / n * p, p, c * 7 + o); s += w; w *= 0.55; } d[(y * n + x) * 4 + c] = Math.max(0, Math.min(255, ((v / s - 0.5) * 1.9 + 0.5) * 255)); }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// ---- світло ліхтарів. Стоять уздовж дороги через рівні кроки, тож кожна точка стіни сама знає найближчі
const V_HEAD = /* glsl */`
varying vec3 vWp, vWn, vRoad; varying float vHy; `;
const V_MAIN = /* glsl */`
vec4 wP = modelMatrix * vec4(transformed, 1.0); vWp = wP.xyz; vWn = mat3(modelMatrix) * objectNormal; vHy = position.y;
{ float z = wP.z, d = ${roadDXglsl()}; float n = sqrt(1.0 + d * d), u = (wP.x - (${roadXglsl()})) / n; vRoad = vec3(u, z + u * d / n, d); }`;
function roadXglsl() { return AXIS.map(([a, k, p]) => `${a.toFixed(3)} * (sin(${k.toFixed(6)} * z + ${p.toFixed(4)}) - ${Math.sin(p).toFixed(7)})`).join(' + '); } // та сама вісь, що й roadX у base.js
function roadDXglsl() { return AXIS.map(([a, k, p]) => `${(a * k).toFixed(7)} * cos(${k.toFixed(6)} * z + ${p.toFixed(4)})`).join(' + '); }
const F_LIGHT = /* glsl */`
varying vec3 vWp, vWn, vRoad; varying float vHy; uniform sampler2D tNoise; uniform vec4 uLive[${NL}]; uniform float uTown;
vec3 lampAt(float u, float z, float y){ float n = sqrt(1.0 + vRoad.z * vRoad.z); vec3 T = vec3(vRoad.z, 0.0, 1.0) / n, R = vec3(1.0, 0.0, -vRoad.z) / n; return R * (u - vRoad.x) + T * (z - vRoad.y) * n + vec3(0.0, y - vHy, 0.0); }
// Натрієвий ліхтар: світить униз, угору йде лише слабкий відсвіт
float sodium(vec3 l, vec3 n, float I){ float d2 = dot(l, l), d = sqrt(d2); vec3 L = l / d; float hood = mix(0.13, 1.0, smoothstep(-0.45, 0.4, L.y)); return I * hood * (max(dot(n, L), 0.0) * 0.92 + 0.08) / (d2 + 6.0); }
vec4 live(float k){ int i = int(k) - ${I0}; return i < 0 || i >= ${NL} ? vec4(0.0) : uLive[i]; }
vec3 street(vec3 n){
  float a = floor((vRoad.y - 8.0) / 40.0 + 0.5), b = floor((vRoad.y - 28.0) / 40.0 + 0.5); vec4 A = live(a), B = live(b); float s = sign(vRoad.x);
  float e = A.x * sodium(lampAt(-3.0 - A.z, a * 40.0 + 8.0, 8.3), n, 560.0) + B.y * sodium(lampAt(3.0 + B.w, b * 40.0 + 28.0, 8.3), n, 560.0);
  float yd = sodium(lampAt(s * (29.4 + A.z), a * 40.0 + 8.0, 4.1), n, 70.0) * step(24.0, abs(vRoad.x) - A.z) * step(0.5, A.x + A.y);
  vec3 sky = mix(vec3(0.075, 0.076, 0.090), vec3(0.20, 0.14, 0.09), 0.5 - 0.5 * n.y); // небо над містом і відсвіт від снігу внизу
  return (e * vec3(1.0, 0.56, 0.21) + yd * vec3(1.0, 0.70, 0.38) + sky * (1.0 + 1.6 * exp(-max(vHy, 0.0) * 0.22))) * uTown;
}`;
// Те саме світло на снігу й асфальті. Ближчі ліхтарі світять справжніми лампами гри (main.js, pool), дальші рахує ця функція, тож вулиця освітлена до кінця
export const POOL = { value: new THREE.Vector2() };
export function streetGround(s) {
  for (const k of ['tNoise', 'uLive', 'uTown']) s.uniforms[k] = U[k]; s.uniforms.uPool = POOL; U.tNoise.value ??= noiseTex();
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + V_HEAD).replace('#include <project_vertex>', '#include <project_vertex>\n' + V_MAIN);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + F_LIGHT + /* glsl */`
uniform vec2 uPool;
float cityAt(float z){ return 1.0 - smoothstep(455.0, 500.0, abs(z - ${CITY_Z.toFixed(1)})); }
void farLamp(vec3 l, vec3 n, vec3 V, float wet, float on, inout vec3 dif, inout vec3 spec){
  float far = on * smoothstep(32.0, 48.0, distance(vWp.xz + l.xz, uPool)) * smoothstep(19.5, 11.0, abs(dot(l, vec3(vRoad.z, 0.0, 1.0)) / sqrt(1.0 + vRoad.z * vRoad.z))); if (far <= 0.0) return; float d2 = dot(l, l); vec3 L = l / sqrt(d2), c = vec3(1.0, 0.55, 0.2) * far;
  dif += c * 170.0 * max(dot(n, L), 0.0) / d2; vec3 H = normalize(L + V); spec += c * wet * 170.0 / (d2 + 30.0) * (0.04 + 0.96 * pow(1.0 - max(dot(H, V), 0.0), 5.0)) * 9.0 * pow(max(H.y, 0.0), 420.0); }
void streetFar(vec3 n, vec3 V, float wet, out vec3 dif, out vec3 spec){
  dif = spec = vec3(0.0); if (cityAt(vRoad.y) < 0.01 || abs(vRoad.x) > 48.0) return;
  float a = floor((vRoad.y - 8.0) / 40.0 + 0.5), b = floor((vRoad.y - 28.0) / 40.0 + 0.5); vec4 A = live(a), B = live(b); float in1 = step(abs(a * 40.0 + 20.0 - ${CITY_Z.toFixed(1)}), 477.0), in2 = step(abs(b * 40.0 + 20.0 - ${CITY_Z.toFixed(1)}), 477.0);
  farLamp(lampAt(-3.0 - A.z, a * 40.0 + 8.0, 8.3), n, V, wet, A.x * in1, dif, spec); farLamp(lampAt(3.0 + B.w, b * 40.0 + 28.0, 8.3), n, V, wet, B.y * in2, dif, spec);
}`);
}
const wire = (m, s, vh, vm, fh, map) => {
  for (const k in U) s.uniforms[k] = U[k];
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + V_HEAD + vh).replace('#include <project_vertex>', '#include <project_vertex>\n' + V_MAIN + vm);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + F_LIGHT + fh); for (const [a, b] of map) { if (!s.fragmentShader.includes(a)) console.warn('walls.js: немає ' + a); s.fragmentShader = s.fragmentShader.replace(a, b); }
};
const FRAME = /* glsl */`
vec3 bumped(vec3 n, vec2 t, vec2 uv){ vec3 p = -vViewPosition, q0 = dFdx(p), q1 = dFdy(p); vec2 s0 = dFdx(uv), s1 = dFdy(uv); vec3 a = cross(q1, n), b = cross(n, q0); vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max(dot(T, T), dot(B, B)); float k = d == 0.0 ? 0.0 : inversesqrt(d); return normalize(T * (t.x * k) + B * (t.y * k) + n * sqrt(max(0.05, 1.0 - dot(t, t)))); }`;

export function wallMaterial(flood = false) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true }); m.defines = { WALL: '' }; if (flood) m.defines.FLOOD = '';
  U.tNoise.value ??= noiseTex(); U.tA.value ??= flat(() => [160, 154, 144, 255], COUNT); U.tN.value ??= flat(() => [128, 128, 128, 255], COUNT);
  m.customProgramCacheKey = () => 'wall' + flood;
  m.onBeforeCompile = (s) => wire(m, s, 'attribute vec2 met; attribute vec4 mat; varying vec2 vM; flat varying vec4 vMat; ', 'vM = met; vMat = mat;', /* glsl */`
    precision highp sampler2DArray; uniform sampler2DArray tA, tN; varying vec2 vM; flat varying vec4 vMat; vec2 gN = vec2(0.0); float gSnow = 0.0;
    float hs(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`, [
    ['void main() {', FRAME + '\nvoid main() {'],
    ['#include <color_fragment>', /* glsl */`
    vec3 tint = vColor.rgb; int L = int(floor(vMat.x + 0.5));
    if (L < 0) diffuseColor.rgb *= tint; else {
      float wear = vMat.y, seed = vMat.w; vec2 uv = vM / vec2(${TILE[0].toFixed(1)}, ${TILE[1].toFixed(1)}) + floor(vec2(seed * 7.0, seed * 3.0)), w1 = vWp.xz * 0.013;
      vec2 big = vM * 0.043 + seed * vec2(0.37, 0.71) + w1.x + w1.y, mid = vM * 0.19 + seed * 0.53; vec4 n1 = texture2D(tNoise, big), n2 = texture2D(tNoise, mid);
      vec3 a = texture(tA, vec3(uv, float(L))).rgb; vec3 nh = texture(tN, vec3(uv, float(L))).rgb; vec3 c = a * tint; vec2 t = nh.xy * 2.0 - 1.0;
      // що під верхнім шаром: під тиньком стара цегла, під плиткою й крихтою бетон, свіжий мур місцями вивітрений
      int K = L == 0 ? 9 : L == 1 ? 2 : L == 3 ? 2 : L == 4 || L == 5 ? 6 : L; float w = 0.0;
      if (K != L && wear > 0.12) {
        float low = exp(-max(vM.y - 0.4, 0.0) * 0.55), f = n1.r * 0.62 + n2.r * 0.38 + low * 0.10 * wear + (nh.z - 0.5) * 0.05, cut = L == 3 ? mix(0.90, 0.67, wear) : L >= 4 ? mix(0.93, 0.70, wear) : mix(0.90, 0.44, wear), soft = L == 3 ? 0.012 : L >= 4 ? 0.02 : 0.10;
        w = smoothstep(cut - soft, cut + soft, f);
        if (w > 0.0) { vec3 a2 = texture(tA, vec3(uv, float(K))).rgb, n3 = texture(tN, vec3(uv, float(K))).rgb; w = clamp(w + (n3.z - 0.5) * w * (1.0 - w) * 2.0, 0.0, 1.0); c = mix(c, a2 * (L < 3 ? tint : vec3(1.35)), w); t = mix(t, n3.xy * 2.0 - 1.0, w); }
        if (L >= 3) { float g = texture2D(tNoise, big + vec2(0.0, 0.0011)).r * 0.62 + texture2D(tNoise, mid + vec2(0.0, 0.005)).r * 0.38 - (n1.r * 0.62 + n2.r * 0.38), rim = w * (1.0 - w) * 4.0; t.y += clamp(g * 22.0, -0.6, 0.6) * rim; c *= 1.0 - 0.45 * rim * step(g, 0.0); float halo = smoothstep(cut - 0.07, cut, f) * (1.0 - w); c *= 1.0 - 0.18 * halo; }
      }
      if (L == 1 || L == 2 || (K == 2 && w > 0.5)) c *= vec3(0.84, 0.97, 1.0); // натрієве світло й так червонить цеглу
      if (L == 7) { c = mix(tint * vec3(0.49, 0.44, 0.40), c, clamp(wear * 1.7, 0.0, 1.0)); t *= clamp(wear * 1.5, 0.15, 1.0); }
      if (vMat.z > 0.5) { // великі панелі: шви з розчином, кожна панель трохи іншого відтінку
        vec2 p = vec2(vM.x / 3.0, (vM.y - 1.1) / vMat.z), id = floor(p), q = (fract(p) - 0.5) * vec2(3.0, vMat.z), e = vec2(1.5, vMat.z * 0.5) - abs(q); float d = min(e.x, e.y) + (n2.b - 0.5) * 0.014;
        c *= 0.88 + 0.24 * hs(id + seed); float smear = 1.0 - smoothstep(0.030, 0.046, d + (n2.g - 0.5) * 0.05), gap = 1.0 - smoothstep(0.006, 0.013, d); vec3 mort = mix(vec3(0.20, 0.19, 0.175), vec3(0.055, 0.052, 0.05), step(0.62, hs(id * 1.7 + 3.0 + seed)));
        c = mix(c, mort * (0.85 + 0.3 * n2.r), smear * 0.92); c *= 1.0 - 0.7 * gap; t *= 1.0 - 0.6 * smear; vec2 sg = e.x < e.y ? vec2(sign(q.x), 0.0) : vec2(0.0, sign(q.y)); t += sg * (1.0 - smoothstep(0.010, 0.026, d)) * 0.4; }
      // патьоки, сирість знизу, вицвітання
      float run = texture2D(tNoise, vec2(vM.x * 0.31 + seed, vM.y * 0.021 + seed * 0.3)).g, damp = smoothstep(1.5 * n2.g + 0.9, 0.0, vM.y) * (L == 7 ? 0.3 : 1.0);
      c *= 1.0 - (0.08 + 0.34 * wear) * smoothstep(0.55, 0.95, run); c *= 0.90 + 0.22 * n1.b; c *= 1.0 - 0.34 * damp;
      // іній і сніг, що прилип
      float up = normalize(vWn).y, stick = smoothstep(0.76, 0.98, n2.a * 0.7 + 0.3 * nh.z + 0.42 * exp(-max(vM.y, 0.0) * 1.9)) * 0.5; if (abs(up) < 0.5) c = mix(c, vec3(0.62, 0.67, 0.74), stick * (L == 7 ? 0.4 : 1.0));
      gSnow = smoothstep(0.55, 0.8, up + (n2.r - 0.5) * 0.3); c = mix(c, vec3(0.74, 0.80, 0.88), gSnow); gN = t * (1.0 - gSnow * 0.8); diffuseColor.rgb = c;
      #ifdef FLOOD
        if (L == 3 && gSnow < 0.5) diffuseColor.rgb = mix(c, tint * vec3(0.545, 0.520, 0.470) * (0.93 + 0.14 * n1.b) * (1.0 - 0.3 * damp), 0.55); // під прожектором плями тиньку виглядали б шпалерами
      #endif
    }`],
    ['#include <normal_fragment_maps>', 'if (vMat.x > -0.5) normal = bumped(normal, gN, vM);'],
    ['#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
    { vec3 nw = inverseTransformDirection(normal, viewMatrix); vec3 e = street(nw);
    #ifdef FLOOD
      vec3 fr = normalize(vec3(vWn.x, 0.0, vWn.z) + 1e-4); float sc = 0.5 + 0.5 * cos(vM.x * 1.257); sc = mix(sc * sc, 0.55, smoothstep(1.0, 11.0, vHy)); e += vec3(1.0, 0.76, 0.50) * ((0.35 + 2.3 * sc) * exp(-max(vHy, 0.0) * 0.10) + 0.08) * max(dot(nw, normalize(fr * 0.75 + vec3(0.0, -0.66, 0.0))), 0.0) * step(abs(vWn.y), 0.9);
    #endif
    reflectedLight.directDiffuse += diffuseColor.rgb * e * 0.3183; }`]]);
  return m;
}

// ---- вікна. Атлас 8 × 8 клітинок: рами, штори, фіранки; решту (кімнату за склом, лампу, відблиски) рахує шейдер
export const PANE = { triple: [0, 16, 1.95, 1.5], double: [16, 16, 1.4, 1.5], door: [32, 8, 2.15, 2.2], stair: [40, 4, 1.35, 1.0], small: [44, 4, 0.8, 1.4], loggia: [48, 8, 2.7, 1.4], shop: [56, 4, 3, 2.4], arch: [60, 2, 1.3, 4], tall: [62, 2, 2.4, 3.6] };
function paneAtlas() {
  const S = 256, W = S * 8, mk = () => { const c = document.createElement('canvas'); c.width = c.height = W; return c; }, A = mk(), B = mk(), a = A.getContext('2d'), b = B.getContext('2d', { willReadFrequently: true });
  // a — колір, b — маска: R пропускає світло крізь тканину, G чисте скло, B скло взагалі (для відблисків)
  a.fillStyle = '#d5d2c8'; a.fillRect(0, 0, W, W); b.fillStyle = '#000'; b.fillRect(0, 0, W, W);
  const r = rng(404);
  const cellAt = (n, w, h, draw) => { const k = [S / w, S / h]; for (const g of [a, b]) { g.save(); g.beginPath(); g.rect((n % 8) * S, Math.floor(n / 8) * S, S, S); g.clip(); g.translate((n % 8) * S, Math.floor(n / 8) * S); g.scale(k[0], k[1]); } draw(w, h); a.restore(); b.restore(); };
  const R = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const wood = () => { const k = r(), old = r(); return k < 0.62 ? [`hsl(${40 + r() * 16},${8 + r() * 10}%,${66 + r() * 16}%)`, old] : k < 0.8 ? [`hsl(24,${38 + r() * 14}%,${22 + r() * 10}%)`, old] : k < 0.92 ? [`hsl(198,${18 + r() * 14}%,${42 + r() * 12}%)`, old] : ['hsl(48,8%,86%)', 0.05]; };
  const bar = (x, y, w, h, [c, old]) => { // брусок рами: світлий край, тінь, облізла фарба
    R(b, '#000', x, y, w, h); R(a, c, x, y, w, h); const v = h > w; R(a, 'rgba(255,255,255,.22)', x, y, v ? 0.010 : w, v ? h : 0.010); R(a, 'rgba(0,0,0,.38)', v ? x + w - 0.012 : x, v ? y : y + h - 0.012, v ? 0.012 : w, v ? h : 0.012);
    for (let n = 0; n < (w + h) * 26 * old; n++) { const l = 0.01 + r() * 0.07, s = 0.004 + r() * 0.014; R(a, r() < 0.6 ? 'rgba(92,74,56,.75)' : 'rgba(40,34,28,.55)', x + r() * w, y + r() * h, v ? s : l, v ? l : s); } };
  const glass = (x, y, w, h, o = {}) => { // шибка: темне скло, потім штори за ним
    R(a, '#070a0e', x, y, w, h); R(b, '#00f', x, y, w, h); if (!o.shut) R(b, 'rgb(0,255,255)', x, y, w, h);
    const cl = o.cloth; if (cl) { const cloth = (x0, x1, y0, y1, sheer) => { a.save(); b.save(); for (const g of [a, b]) { g.beginPath(); g.rect(x, y, w, h); g.clip(); } let u = x0; while (u < x1) { const s = 0.018 + r() * 0.05, k = 0.55 + r() * 0.45, [H, Sa, Li] = cl; R(a, `hsla(${H},${Sa}%,${Li * 0.36 * k}%,${sheer ? 0.45 : 1})`, u, y0, s + 0.002, y1 - y0); R(b, sheer ? `rgba(${200 * k},${115},255,1)` : `rgb(${(88 + 100 * (Li / 100)) * k},0,255)`, u, y0, s + 0.002, y1 - y0); u += s; } a.restore(); b.restore(); }; const X = o.X, Wd = o.W; for (const [f, t, sh, y0, y1] of o.parts) cloth(X + f * Wd, X + t * Wd, y + h * y0, y + h * y1, sh); }
    // іній по кутах і бруд
    for (const cx of [0, 1]) { const q = a.createRadialGradient(x + cx * w, y + h, 0, x + cx * w, y + h, Math.min(w, h) * (0.3 + 0.35 * r())); q.addColorStop(0, 'rgba(190,205,220,.42)'); q.addColorStop(1, 'rgba(190,205,220,0)'); R(a, q, x, y, w, h); }
    if (!o.clean && r() < 0.08) { R(a, '#6f6a5c', x, y, w, h); R(b, '#000', x, y, w, h); if (r() < 0.6) R(a, 'rgba(40,30,20,.5)', x, y + h * 0.5, w, 0.01); } // забито фанерою
  };
  const cloth = () => [[36, 42, 74], [20, 50, 46], [350, 40, 44], [140, 22, 46], [48, 30, 84], [210, 26, 50], [30, 12, 88], [90, 16, 62]][Math.floor(r() * 8)];
  const drape = () => { const k = r(), e = 0.16 + r() * 0.16; return k < 0.32 ? [[0, 1, true, 0, 1], [0, e, false, 0, 1], [1 - e, 1, false, 0, 1]] : k < 0.5 ? [[0, 1, false, 0, 1]] : k < 0.68 ? [[0, 1, true, 0, 1]] : k < 0.86 ? [[0, e, false, 0, 1], [1 - e, 1, false, 0, 1]] : [[0, 1, true, 0.35, 1]]; };
  const plants = (x, y, w) => { for (let n = 0; n < 3; n++) if (r() < 0.45) { const u = x + (0.12 + 0.76 * r()) * w, q = 0.07 + r() * 0.05; R(a, '#241208', u - q / 2, y - 0.12, q, 0.12); R(b, '#00f', u - q / 2, y - 0.12, q, 0.12); for (let m = 0; m < 14; m++) { const g = (c) => (c.beginPath(), c.ellipse(u + (r() - 0.5) * 0.24, y - 0.14 - r() * 0.24, 0.018 + r() * 0.03, 0.03 + r() * 0.05, r() * 3, 0, 7), c.fill()); a.fillStyle = `hsl(${95 + r() * 30},30%,${6 + r() * 7}%)`; b.fillStyle = '#00f'; g(a); g(b); } } };
  const sash = (x, y, w, h, F, o, vent) => { glass(x, y, w, h, o); const t = 0.055; bar(x, y, t, h, F); bar(x + w - t, y, t, h, F); bar(x, y, w, t, F); bar(x, y + h - t, w, t, F); if (vent) bar(x, y + h * 0.3, w, 0.045, F); };
  const win = (w, h, cuts, vent, bars) => { const F = wood(), t = 0.06, o = { cloth: r() < 0.9 ? cloth() : null, parts: drape(), X: t, W: w - 2 * t }; let x = t; cuts.forEach((c, i) => { const q = (w - 2 * t) * c; sash(x, t, q, h - 2 * t, F, o, vent === i); x += q; }); if (r() < 0.6) plants(t, h - t - 0.05, w - 2 * t); bar(0, 0, w, t, F); bar(0, h - t, w, t, F); bar(0, 0, t, h, F); bar(w - t, 0, t, h, F);
    if (bars) { const c = '#1d1b19'; for (let u = 0.08; u < w; u += 0.14) { R(a, c, u, 0, 0.014, h); R(b, '#000', u, 0, 0.014, h); } for (const v of [0.12, h - 0.14]) { R(a, c, 0, v, w, 0.02); R(b, '#000', 0, v, w, 0.02); } a.lineWidth = b.lineWidth = 0.014; a.strokeStyle = c; b.strokeStyle = '#000'; for (const g of [a, b]) for (let k = 0; k < 7; k++) { const q = Math.PI * k / 6; g.beginPath(); g.moveTo(w / 2, h - 0.14); g.lineTo(w / 2 + Math.cos(q) * w, h - 0.14 - Math.sin(q) * h); g.stroke(); } } };
  const [T, D, B2, ST, SM, LG, SH, AR, TL] = Object.values(PANE);
  for (let k = 0; k < 16; k++) { cellAt(T[0] + k, T[2], T[3], (w, h) => win(w, h, k % 3 ? [0.34, 0.33, 0.33] : [0.5, 0.25, 0.25], k % 2 ? 2 : 0, k > 11)); cellAt(D[0] + k, D[2], D[3], (w, h) => win(w, h, k % 4 ? [0.5, 0.5] : [0.64, 0.36], 1, k > 11)); }
  for (let k = 0; k < 8; k++) { // балконний блок: вікно й двері; під вікном фарбований простінок
    cellAt(B2[0] + k, B2[2], B2[3], (w, h) => { const F = wood(), o = { cloth: cloth(), parts: drape(), X: 0, W: w }, side = k % 2, dw = 0.72, wx = side ? 0 : dw, dx = side ? w - dw : 0; R(a, '#a7a296', 0, 0, w, h); R(a, 'rgba(60,50,40,.3)', wx, h - 0.7, w - dw, 0.05); sash(wx, 0, w - dw, h - 0.72, F, o, true); bar(wx, h - 0.74, w - dw, 0.07, F); sash(dx, 0, dw, h - 0.75, F, o, true); R(a, F[0], dx, h - 0.78, dw, 0.78); R(b, '#000', dx, h - 0.78, dw, 0.78); R(a, 'rgba(0,0,0,.25)', dx + 0.1, h - 0.66, dw - 0.2, 0.02); R(a, 'rgba(0,0,0,.25)', dx + 0.1, h - 0.14, dw - 0.2, 0.02); bar(side ? dx : dx + dw - 0.05, 0, 0.06, h, F); });
    cellAt(LG[0] + k, LG[2], LG[3], (w, h) => { const F = k % 3 === 0 ? ['#8d9194', 0.3] : wood(), n = 3 + k % 3, o = { cloth: r() < 0.55 ? cloth() : null, parts: drape(), X: 0, W: w }; for (let i = 0; i < n; i++) sash(i * w / n, 0, w / n, h, F, o, k % 2 ? i === 1 : false); }); }
  for (let k = 0; k < 4; k++) {
    cellAt(ST[0] + k, ST[2], ST[3], (w, h) => { const F = [`hsl(${30 + r() * 20},16%,${42 + r() * 20}%)`, 0.9], n = 2 + k % 2; for (let i = 0; i < n; i++) sash(i * w / n, 0, w / n, h, F, {}, false); });
    cellAt(SM[0] + k, SM[2], SM[3], (w, h) => win(w, h, [1], 0, k > 2));
    cellAt(SH[0] + k, SH[2], SH[3], (w, h) => { glass(0, 0, w, h, { clean: true }); const F = [k % 2 ? '#7d8183' : '#5d4a36', 0.5]; bar(0, 0, w, 0.07, F); bar(0, h - 0.12, w, 0.12, F); bar(0, 0, 0.05, h, F); bar(w - 0.05, 0, 0.05, h, F); bar(w / 2 - 0.03, 0, 0.06, h, F); bar(0, 0.55, w, 0.05, F); if (k === 3) for (const [g, c] of [[a, '#24211d'], [b, '#000']]) { g.strokeStyle = c; g.lineWidth = 0.025; for (let u = -h; u < w; u += 0.3) { g.beginPath(); g.moveTo(u, 0); g.lineTo(u + h, h); g.moveTo(u + h, 0); g.lineTo(u, h); g.stroke(); } } }); }
  for (let k = 0; k < 2; k++) { // високі вікна театру, собору, костелу
    cellAt(AR[0] + k, AR[2], AR[3], (w, h) => { glass(0, 0, w, h, { clean: true }); R(b, 'rgb(150,90,255)', 0, 0, w, h); const F = [k ? '#3a332c' : '#cfc8b6', 0.3], n = k ? 4 : 2, m = k ? 11 : 6; for (let i = 0; i <= n; i++) bar(Math.min(w - 0.04, i * w / n - (i ? 0.02 : 0)), 0, 0.04, h, F); for (let i = 0; i <= m; i++) bar(0, Math.min(h - 0.04, i * h / m), w, 0.04, F); });
    cellAt(TL[0] + k, TL[2], TL[3], (w, h) => { glass(0, 0, w, h, k ? { cloth: [28, 45, 60], parts: [[0, 0.2, false, 0, 1], [0.8, 1, false, 0, 1], [0, 1, true, 0, 0.5]], X: 0, W: w, clean: true } : { clean: true }); const F = ['#c9c2b0', 0.35]; for (let i = 0; i <= 3; i++) bar(Math.min(w - 0.07, i * (w - 0.07) / 3), 0, 0.07, h, F); for (const v of [0, 0.3, 0.68]) bar(0, v * h, w, 0.06, F); bar(0, h - 0.07, w, 0.07, F); });
  }
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  U.tMask.value = tex(B, false); return tex(A, true);
}
// Колір світла за вікном: лампочка, люстра, телевізор, абажур
const LIT = [[1.0, 0.62, 0.27], [1.0, 0.70, 0.36], [1.0, 0.80, 0.52], [1.0, 0.56, 0.22], [0.50, 0.68, 1.15], [1.05, 0.42, 0.20], [0.84, 0.95, 0.72]];
// Одне вікно в площині z = 0 із центром у (x, y): геометрія для спільної сітки вікон
export function pane(kind, x, y, r, o = {}) {
  const [c0, n, W, H] = PANE[kind], w = o.w ?? W, h = o.h ?? H, c = c0 + (o.v ?? Math.floor(r() * (kind === 'shop' ? 3 : n))) % n, on = o.lit ?? r() < 0.38, k = r(), col = kind === 'stair' ? LIT[k < 0.7 ? 1 : 6] : ['shop', 'arch', 'tall'].includes(kind) ? LIT[1 + (k < 0.6 ? 1 : 0)] : LIT[k < 0.36 ? 0 : k < 0.58 ? 1 : k < 0.74 ? 2 : k < 0.84 ? 3 : k < 0.93 ? 4 : 5], I = on ? 1.7 * (o.I ?? 0.5 + r() * 0.6) : 0;
  return dress(o.geo ?? new THREE.PlaneGeometry(w, h).translate(x, y, 0), c, [w, h], [x - w / 2, y - h / 2], o.room ?? [Math.max(3, w + 0.9), Math.max(2.55, h + 1.1)], o.sill ?? (kind === 'door' || kind === 'shop' ? 0.05 : 0.85), col.map((v) => v * I), kind === 'stair' ? 1 + r() * 0.99 : kind === 'shop' ? 2 + r() * 0.99 : kind === 'arch' || kind === 'tall' ? 3 + r() * 0.99 : r() * 0.99);
}
function dress(g, c, [w, h], [x0, y0], [rw, rh], sill, lit, seed) {
  if (g.index) g = g.toNonIndexed(); const p = g.attributes.position, n = p.count, uv = new Float32Array(n * 2), room = new Float32Array(n * 4), L = new Float32Array(n * 4), e = 0.012;
  for (let i = 0; i < n; i++) { const u = (p.getX(i) - x0) / w, v = (p.getY(i) - y0) / h; uv.set([(c % 8 + e + u * (1 - 2 * e)) / 8, 1 - (Math.floor(c / 8) + 1 - e - v * (1 - 2 * e)) / 8], i * 2); room.set([(rw - w) / 2 + u * w, sill + v * h, rw, rh], i * 4); L.set([...lit, seed], i * 4); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('room', new THREE.BufferAttribute(room, 4)); g.setAttribute('lit', new THREE.BufferAttribute(L, 4)); return g;
}
export function paneMaterial() {
  const m = new THREE.MeshLambertMaterial({ map: paneAtlas() }); m.defines = { WALL: '' }; m.customProgramCacheKey = () => 'pane';
  m.onBeforeCompile = (s) => wire(m, s, 'attribute vec4 room, lit; varying vec4 vRoom; flat varying vec4 vLit; varying vec3 vIn; ', /* glsl */`
    vRoom = room; vLit = lit; { vec3 N = normalize(vWn), T = normalize(cross(vec3(0.0, 1.0, 0.0), N)), d = vWp - cameraPosition; vIn = vec3(dot(d, T), d.y, -dot(d, N)); }`, /* glsl */`
    uniform sampler2D tMask; varying vec4 vRoom; flat varying vec4 vLit; varying vec3 vIn;
    vec3 room(){ // коробка кімнати за склом: шпалери, підлога, стеля, шафа, лампа під стелею
      float s = fract(vLit.w), kind = floor(vLit.w); vec3 B = vec3(vRoom.zw, kind > 2.5 ? 9.0 : kind > 1.5 ? (vRoom.z < 2.6 ? 0.4 : 6.0) : 3.6), o = vec3(vRoom.xy, 0.0), d = normalize(vIn); d.z = max(d.z, 0.02);
      vec3 t3 = (mix(vec3(0.0), B, step(0.0, d)) - o) / (d + vec3(1e-5) * sign(d + 1e-6)); float t = min(t3.x, min(t3.y, t3.z)); vec3 p = o + d * t; vec3 q = fract(vec3(s * 7.31, s * 13.7, s * 29.3));
      vec3 wall = mix(vec3(0.62, 0.50, 0.36), vec3(0.50, 0.56, 0.44), step(0.55, q.x)); wall = mix(wall, vec3(0.64, 0.42, 0.38), step(0.82, q.x)); float wx = t == t3.x ? p.z : p.x; wall *= 0.90 + 0.10 * step(0.5, fract(wx * (3.0 + 5.0 * q.y)));
      if (kind > 0.5 && kind < 1.5) wall = p.y < 1.45 ? vec3(0.16, 0.34, 0.33) : vec3(0.70, 0.68, 0.62); if (kind > 1.5 && kind < 2.5) { wall = vec3(0.60, 0.55, 0.44); float sh = p.y * 2.3; if (p.y < 1.95 && p.y > 0.25) { float gx = floor(wx * 9.0 + floor(sh) * 3.7), fx = fract(wx * 9.0 + floor(sh) * 3.7), h1 = fract(sin(gx * 12.9 + floor(sh) * 78.2 + s * 40.0) * 4375.5), h2 = fract(h1 * 97.3), top = 0.35 + 0.45 * h2; wall = vec3(0.20, 0.13, 0.08); if (h1 > 0.12 && fract(sh) > 0.08 && fract(sh) < top && abs(fx - 0.5) < 0.28 + 0.18 * h2) { wall = mix(vec3(0.55, 0.50, 0.42), 0.5 + 0.5 * cos(6.28 * (floor(h1 * 5.0) * 0.19 + vec3(0.0, 0.33, 0.6))), 0.45) * (0.35 + 0.45 * h2) * (1.0 - 1.1 * abs(fx - 0.42)); if (fract(sh) > top * 0.35 && fract(sh) < top * 0.65) wall = mix(wall, vec3(0.7, 0.66, 0.56), 0.6); } if (fract(sh) < 0.08) wall = vec3(0.34, 0.22, 0.12); } } if (kind > 2.5) wall = vec3(0.66, 0.55, 0.38);
      vec3 c = t == t3.y ? (d.y > 0.0 ? vec3(0.78, 0.76, 0.70) : vec3(0.30, 0.19, 0.11)) : wall;
      if (kind < 0.5 && t == t3.z && p.y < 1.55 + 0.5 * q.y && abs(p.x - B.x * (0.25 + 0.5 * q.z)) < 0.75) c = vec3(0.17, 0.09, 0.05) * (0.8 + 0.4 * step(0.5, fract(p.x * 1.4))); // шафа-стінка
      vec3 l = vec3(B.x * 0.5, B.y - 0.42, B.z * 0.45), v = l - p; float e = 0.17 * B.x * B.y / (0.55 + dot(v, v)) + (kind > 1.5 ? 0.42 : 0.16); vec3 h = l - o; float near = length(h - d * max(dot(h, d), 0.0)); // саму лампу видно як яскраву пляму
      return c * e + vec3(1.0, 0.92, 0.78) * (kind > 1.5 ? 0.0 : 5.0 * smoothstep(0.17, 0.09, near) * step(dot(h, d), t + 0.4)); }`, [
    ['#include <emissivemap_fragment>', /* glsl */`vec3 mk = texture2D(tMask, vMapUv).rgb;
    { vec3 e = vec3(0.0); if (vLit.r > 0.01) { if (mk.g > 0.02) e += room() * mk.g; e += (vLit.w > 3.0 ? vec3(0.42, 0.29, 0.16) : vec3(1.0)) * mk.r * 0.62 * (0.25 + normalize(diffuseColor.rgb + 0.02) * 1.15) * (0.62 + 0.38 * smoothstep(0.4, 2.2, vRoom.y)); e *= vLit.rgb; }
      // скло: чим гостріший погляд, тим сильніше відбиває вулицю
      vec3 N = normalize(vWn), I = normalize(vWp - cameraPosition); float pn = floor(vRoom.x * 1.6) + floor(vLit.w * 97.0); N = normalize(N + 0.022 * vec3(sin(pn * 3.1 + vRoom.y * 2.3), sin(pn * 5.3 + vRoom.x * 3.0), sin(pn * 1.7))); vec3 rr = reflect(I, N); float F = 0.05 + 0.95 * pow(1.0 - clamp(-dot(I, N), 0.0, 1.0), 5.0);
      float a = floor((vRoad.y - 8.0) / 40.0 + 0.5), b = floor((vRoad.y - 28.0) / 40.0 + 0.5); vec4 A = live(a), Bq = live(b); vec3 la = normalize(lampAt(-3.0 - A.z, a * 40.0 + 8.0, 8.3)), lb = normalize(lampAt(3.0 + Bq.w, b * 40.0 + 28.0, 8.3));
      vec3 env = mix(vec3(0.20, 0.125, 0.06), vec3(0.030, 0.031, 0.040), smoothstep(-0.05, 0.32, rr.y)) * (0.55 + 0.9 * texture2D(tNoise, rr.xz * 0.35 + vWp.xz * 0.004).r); env += vec3(1.0, 0.56, 0.21) * (A.x * pow(max(dot(rr, la), 0.0), 900.0) + Bq.y * pow(max(dot(rr, lb), 0.0), 900.0)) * 26.0;
      totalEmissiveRadiance += e + env * F * mk.b * uTown; }`],
    ['#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
    reflectedLight.directDiffuse += diffuseColor.rgb * street(inverseTransformDirection(normal, viewMatrix)) * 0.3183;`]]);
  return m;
}

// ---- геометрія: кожній вершині даємо метри, фарбу й шар. Позиції локальні, +z до вулиці, y від землі
export function solid(g, layer, color = null, wear = 0.4, { panel = 0, seed = 0, shift = 0, grid = null } = {}) {
  if (g.index) g = g.toNonIndexed(); const p = g.attributes.position, q = g.attributes.normal, n = p.count, met = new Float32Array(n * 2), col = new Float32Array(n * 3), mat = new Float32Array(n * 4), c = new THREE.Color(1, 1, 1);
  if (color !== null) { c.set(color); if (layer >= 0) { const m = MEAN[layer]; c.setRGB(c.r / m.r, c.g / m.g, c.b / m.b); } }
  for (let i = 0; i < n; i += 3) { let x = 0, y = 0, z = 0; for (let j = 0; j < 3; j++) { x += Math.abs(q.getX(i + j)); y += Math.abs(q.getY(i + j)); z += Math.abs(q.getZ(i + j)); } // проєкція вздовж головної осі трикутника
    for (let j = i; j < i + 3; j++) { const X = p.getX(j), Y = p.getY(j), Z = p.getZ(j); met.set(grid ? [X + shift, Y] : y > x && y > z ? [X + shift, Z] : x > z ? [Z + shift, Y] : [X + shift, Y], j * 2); c.toArray(col, j * 3); mat.set([layer, wear, panel, seed], j * 4); } }
  g.deleteAttribute('uv'); g.setAttribute('met', new THREE.BufferAttribute(met, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('mat', new THREE.BufferAttribute(mat, 4)); return g;
}

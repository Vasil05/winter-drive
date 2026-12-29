import * as THREE from 'three';
import { rng } from './noise.js';
import { PHONE, CAST } from './phone.js';
import { loadCut, loadImage } from './layers.js';

// Гілки не затуляють камеру: тануть біля самого ока і в конусі між камерою та машиною. uEye — камера, uAim — машина (або точка просто перед камерою, коли вид із салону)
export const CLEAR = { uEye: { value: new THREE.Vector3() }, uAim: { value: new THREE.Vector3(0, 0, 0.01) } };
const CLEAR_GLSL = `uniform vec3 uEye, uAim; varying vec3 vFw;
  float unhide(){ vec3 a = uAim - uEye, p = vFw - uEye; float L = dot(a, a), t = clamp(dot(p, a) / L, 0.0, 1.0), R = L < 1.0 ? 1.0 : mix(1.0, 2.5, t); return max(smoothstep(R * 0.7, R * 1.2, length(p - a * t)), L < 1.0 ? 0.0 : smoothstep(0.8, 0.97, t)); }`;
function clearing(s) {
  Object.assign(s.uniforms, CLEAR); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + CLEAR_GLSL);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFw;').replace('#include <project_vertex>', `#include <project_vertex>
    { vec4 q = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
    q = instanceMatrix * q;
    #endif
    vFw = (modelMatrix * q).xyz; }`);
}
class Geo {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  v(p, n, u, v, c) { this.p.push(...p); this.n.push(...n); this.uv.push(u, v); this.c.push(c, c, c); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g;
  }
}
function tube(G, pts, seg, vScale) {
  let prev = null, len = 0;
  pts.forEach(([x, y, z, r], k) => {
    if (k) len += Math.hypot(x - pts[k - 1][0], y - pts[k - 1][1], z - pts[k - 1][2]);
    const row = [];
    for (let s = 0; s <= seg; s++) { const a = s / seg * 6.2832; row.push(G.v([x + Math.cos(a) * r, y, z + Math.sin(a) * r], [Math.cos(a), 0, Math.sin(a)], s / seg, len * vScale, 1)); }
    if (prev) for (let s = 0; s < seg; s++) G.quad(prev[s], row[s], row[s + 1], prev[s + 1]);
    prev = row;
  });
}
const norm = (x, y, z) => { const l = 1 / Math.hypot(x, y, z); return [x * l, y * l, z * l]; };
// Лапа ялинки: зверху карта зі снігом (верхня половина картинки), під нею гола хвоя, що звисає
function spruce(seed, H, whorls, per) {
  const r = rng(seed), wood = new Geo(), leaf = new Geo();
  tube(wood, [[0, -0.6, 0, H * 0.017], [0, H * 0.5, 0, H * 0.01], [0, H * 0.97, 0, 0.012]], 7, 0.8);
  for (let k = 0; k < whorls; k++) {
    const t = k / (whorls - 1), y = H * (0.09 + 0.88 * Math.pow(t, 0.92)), n = Math.max(4, Math.round(per * (1 - t * 0.35)));
    for (let j = 0; j < n; j++) {
      const a = (j + (k % 2) * 0.5) / n * 6.2832 + (r() - 0.5) * 0.5, L = (H * 0.225 * Math.pow(1 - t, 0.78) + 0.22) * (0.72 + r() * 0.42), roll = (r() - 0.5) * 0.5, flip = r() < 0.5 ? 1 : -1;
      const ca = Math.cos(a), sa = Math.sin(a), droop = (0.42 - t * 0.55 + (r() - 0.5) * 0.18), y0 = y + (r() - 0.5) * 0.2, W = L * 0.40, sag = 0.10 + r() * 0.12;
      const pt = (s, w, d = 0) => { const q = s * L; return [ca * q - sa * w, y0 - droop * q * (0.35 + 0.65 * s) + sag * L * s * s * s - Math.abs(w) * (0.20 + 0.25 * s) + w * roll - d, sa * q + ca * w]; };
      const nn = (w) => norm(ca * 0.42 - sa * w, 0.85, sa * 0.42 + ca * w), A = (s) => 0.30 + 0.70 * s;
      const S = [0, 0.36, 0.7, 1], rows = S.map((s) => [-1, 0, 1].map((w) => leaf.v(pt(s, w * W), nn(w * 0.6), s, 0.75 + w * flip * 0.25, A(s))));
      for (let s = 0; s < 3; s++) for (let w = 0; w < 2; w++) leaf.quad(rows[s][w], rows[s + 1][w], rows[s + 1][w + 1], rows[s][w + 1]);
      // спід і звисле гілля: темніша хвоя без снігу, трохи вужча й навскіс
      for (const e of [-1, 1]) { const u = S.map((s) => [leaf.v(pt(s, 0, 0.02), nn(0), s, 0.25, A(s) * 0.62), leaf.v(pt(s, e * W * 0.55, W * (0.34 + 0.22 * s)), nn(e * 0.5), s, 0.25 + e * 0.24, A(s) * 0.46)]); for (let s = 0; s < 3; s++) leaf.quad(u[s][0], u[s + 1][0], u[s + 1][1], u[s][1]); }
    }
  }
  return { wood: wood.build(), leaf: leaf.build(), H };
}
function birch(seed, H) {
  const r = rng(seed), wood = new Geo(), leaf = new Geo(), pts = []; let x = 0, z = 0;
  for (let k = 0; k <= 7; k++) { const t = k / 7; pts.push([x, -0.5 + t * (H + 0.5), z, 0.135 * Math.pow(1 - t, 0.8) + 0.012]); x += (r() - 0.5) * 0.36; z += (r() - 0.5) * 0.36; }
  tube(wood, pts, 7, 0.4);
  for (let k = 0; k < 24; k++) {
    const t = 0.3 + 0.68 * k / 24, i = Math.min(6, Math.floor(t * 7)), f = t * 7 - i, a = k * 2.4 + r(), L = (1 - t) * H * 0.3 + 0.8;
    const o = [0, 1, 2].map((c) => pts[i][c] + (pts[i + 1][c] - pts[i][c]) * f), ca = Math.cos(a), sa = Math.sin(a), up = 0.75;
    const e = [o[0] + ca * L * 0.7, o[1] + L * up, o[2] + sa * L * 0.7];
    tube(wood, [[...o, 0.035 * (1.2 - t)], [...e, 0.008]], 4, 0.4);
    for (const s of [0, 1]) { // дві схрещені площини з гілочками
      const wx = s ? -sa : ca * 0.5, wz = s ? ca : sa * 0.5, wy = s ? 0 : -0.75, W = L * 0.62, d = [ca * 0.7, up, sa * 0.7], n = norm(ca, 0.5, sa);
      const P = (q, w) => [o[0] + d[0] * L * q * 1.55 + wx * W * w, o[1] + d[1] * L * q * 1.55 + wy * W * w - q * q * 0.3, o[2] + d[2] * L * q * 1.55 + wz * W * w];
      leaf.quad(leaf.v(P(0.1, -1), n, 0, 0, 1), leaf.v(P(0.1, 1), n, 1, 0, 1), leaf.v(P(1, 1), n, 1, 1, 1), leaf.v(P(1, -1), n, 0, 1, 1));
    }
  }
  return { wood: wood.build(), leaf: leaf.build(), H };
}
function cross(w, h, n, lean = 0) {
  const G = new Geo();
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI, c = Math.cos(a), s = Math.sin(a), nn = norm(-s * 0.4, 0.8, c * 0.4);
    G.quad(G.v([-c * w / 2, 0, -s * w / 2], nn, 0, 0, 0.7), G.v([c * w / 2, 0, s * w / 2], nn, 1, 0, 0.7), G.v([c * w / 2 + lean, h, s * w / 2], nn, 1, 1, 1), G.v([-c * w / 2 + lean, h, -s * w / 2], nn, 0, 1, 1));
  }
  return G.build();
}
// Нормаль листя не перевертаємо на звороті: інакше половина крони чорна. flat — плоский знімок дерева: його нормалі повні, а не поправка до вершинних
export function foliage([map, nrm], o = {}, flat = false, shoot = false) {
  const m = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.4, vertexColors: true, alphaToCoverage: true, ...o }); m.userData.nrm = nrm;
  m.onBeforeCompile = (s) => {
    s.uniforms.tNrm = { value: nrm }; if (!flat && !shoot) clearing(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tNrm;')
      // далекі мип-рівні розмивають хвою, і крона рідшає: повертаємо щільність
      .replace('#include <alphatest_fragment>', '{ vec2 q = vMapUv * vec2(textureSize(map, 0)); vec2 a = dFdx(q), b = dFdy(q); diffuseColor.a *= 1.0 + 0.22 * max(0.0, 0.5 * log2(max(dot(a, a), dot(b, b)))); }' + (flat || shoot ? '' : '\n diffuseColor.a *= unhide();') + '\n#include <alphatest_fragment>')
      .replace('#include <normal_fragment_begin>', `vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;
      { vec2 t = texture2D(tNrm, vMapUv).xy * 2.0 - 1.0; vec3 p = -vViewPosition, q0 = dFdx(p), q1 = dFdy(p); vec2 s0 = dFdx(vMapUv), s1 = dFdy(vMapUv); float d = s0.x * s1.y - s1.x * s0.y, sg = d < 0.0 ? -1.0 : 1.0;
        vec3 T = (q0 * s1.y - q1 * s0.y) * sg, B = (q1 * s0.x - q0 * s1.x) * sg; T *= inversesqrt(max(dot(T, T), 1e-20)); B *= inversesqrt(max(dot(B, B), 1e-20));
        ${flat ? 'vec3 F = normalize(cross(q0, q1)); normal = normalize(T * t.x + B * t.y + F * sqrt(max(0.05, 1.0 - dot(t, t))) + normal * 0.25);' : 'normal = normalize(normal * sqrt(max(0.15, 1.0 - dot(t, t))) + (T * t.x + B * t.y) * 0.85);'} }`);
    if (shoot) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = normal * 0.5 + 0.5;');
  };
  m.customProgramCacheKey = () => 'foliage' + flat + shoot; return m;
}
// Силует для карти тіней. На заході дерево на краю кола CAST виростає від землі, тож його довга тінь підповзає плавно, а не вискакує
function shade() {
  const m = new THREE.MeshDepthMaterial(); m.onBeforeCompile = (s) => { s.uniforms.uCast = CAST;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uCast;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n if (uCast.z > 0.0) transformed.y *= 1.0 - smoothstep(uCast.z - 40.0, uCast.z, distance(instanceMatrix[3].xz, uCast.xy));\n#endif'); };
  m.customProgramCacheKey = () => 'shade'; return m;
}
// Кора з рельєфом; з одного боку до неї прилип сніг
function barkMat(map, normalMap, v = 1) {
  map.repeat.set(1, v); normalMap.repeat.set(1, v); const m = new THREE.MeshLambertMaterial({ map, normalMap, vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSide;').replace('#include <begin_vertex>', `#include <begin_vertex>
      { mat3 q = mat3(modelMatrix);
      #ifdef USE_INSTANCING
      q = q * mat3(instanceMatrix);
      #endif
      vec3 n = normalize(q * normal); vSide = vec2(dot(n, normalize(vec3(-0.5, 0.35, -0.8))), position.y); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSide;').replace('#include <color_fragment>', `#include <color_fragment>
      { float g = dot(diffuseColor.rgb, vec3(2.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.75, 0.82), smoothstep(0.35, 0.75, vSide.x + 0.35 * sin(vSide.y * 5.0 + sin(vSide.y * 17.0)) * 0.6 + (g - 0.3) * 0.25 + 0.5 * exp(-max(vSide.y, 0.0) * 3.0))); }`);
  };
  { const was = m.onBeforeCompile; m.onBeforeCompile = (s) => { was(s); clearing(s); s.fragmentShader = s.fragmentShader.replace('void main() {', 'void main() {\n if (unhide() < 0.02 + 0.96 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;'); }; }
  m.customProgramCacheKey = () => 'bark'; return m;
}
export async function makeTrees(renderer, q) {
  const an = q.an ?? (q.msaa ? 8 : 2), n = q.tex * 2, img = (k, o) => loadImage(`textures/${k}.webp`, { size: n, aniso: an, ...o });
  const [bo, bi, bu, gr, b0, b0n, b1c, b1n] = await Promise.all([loadCut('bough', n * 2, n * 2, an), loadCut('birch', n, n, an), loadCut('bush', n, n, an), loadCut('grass', n / 2, n / 2, an), img('bark-0', { srgb: true }), img('bark-0-n', { normal: true }), img('bark-1', { srgb: true }), img('bark-1-n', { normal: true })]);
  const br = foliage(bo), tw = foliage(bi), bushM = foliage(bu), grassM = foliage(gr);
  const b1 = barkMat(b0, b0n), b2 = barkMat(b1c, b1n);
  const part = (t, w, l) => ({ H: t.H, parts: [[t.wood, w], [t.leaf, l]] });
  const kinds = {
    spruceA: part(spruce(1, 13, 21, 7), b1, br), spruceB: part(spruce(2, 9, 16, 7), b1, br), spruceC: part(spruce(4, 4.2, 10, 6), b1, br),
    birch: part(birch(3, 11), b2, tw),
    bush: { H: 1.5, parts: [[cross(1.7, 1.5, 3), bushM]] }, grass: { H: 0.8, parts: [[cross(0.75, 0.75, 3), grassM]] },
  };
  for (const k of ['spruceA', 'spruceB', 'spruceC', 'birch']) kinds[k + 'Far'] = { H: kinds[k].H, parts: [[null, null]] };
  // Дальні дерева: фотографуємо справжнє дерево двічі, колір і нормалі, щоб знімок теж ловив світло фар
  const old = renderer.getRenderTarget(), cc = new THREE.Color(), ca = renderer.getClearAlpha(), sh = renderer.shadowMap.enabled; renderer.getClearColor(cc); renderer.shadowMap.enabled = false;
  for (const k of ['spruceA', 'spruceB', 'spruceC', 'birch']) {
    const { H, parts } = kinds[k], w = H * (k === 'birch' ? 0.75 : 0.56), cam = new THREE.OrthographicCamera(-w / 2, w / 2, H * 1.04, 0, 0.1, 50); cam.position.set(0, 0, 20);
    const shots = [false, true].map((nrm) => {
      const s = new THREE.Scene(); s.add(new THREE.AmbientLight(0xffffff, Math.PI)); for (const [g, m] of parts) s.add(new THREE.Mesh(g, !nrm ? m : m.normalMap ? new THREE.MeshNormalMaterial() : foliage([m.map, m.userData.nrm], {}, false, true)));
      const rt = new THREE.WebGLRenderTarget(n / 2, n, { type: nrm ? THREE.UnsignedByteType : THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 });
      renderer.setRenderTarget(rt); renderer.setClearColor(nrm ? 0x8080ff : 0x0c1210, 0); renderer.clear(); renderer.render(s, cam); return rt.texture;
    });
    kinds[k + 'Far'].parts = [[cross(w, H * 1.04, 2), foliage(shots, { alphaTest: 0.34 }, true)]]; if (!PHONE) kinds[k + 'Far'].depth = shade();
  }
  renderer.setRenderTarget(old); renderer.setClearColor(cc, ca); renderer.shadowMap.enabled = sh;
  return kinds;
}

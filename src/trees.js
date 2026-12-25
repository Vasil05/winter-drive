import * as THREE from 'three';
import { rng } from './noise.js';
import * as T from './textures.js';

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
function spruce(seed, H, whorls, per) {
  const r = rng(seed), wood = new Geo(), leaf = new Geo();
  tube(wood, [[0, -0.6, 0, H * 0.017], [0, H * 0.5, 0, H * 0.01], [0, H * 0.97, 0, 0.012]], 7, 0.5);
  for (let k = 0; k < whorls; k++) {
    const t = k / (whorls - 1), y = H * (0.09 + 0.88 * Math.pow(t, 0.92)), n = Math.max(4, Math.round(per * (1 - t * 0.35)));
    for (let j = 0; j < n; j++) {
      const a = (j + (k % 2) * 0.5) / n * 6.2832 + (r() - 0.5) * 0.5, L = (H * 0.225 * Math.pow(1 - t, 0.78) + 0.22) * (0.72 + r() * 0.42);
      const ca = Math.cos(a), sa = Math.sin(a), droop = (0.42 - t * 0.55 + (r() - 0.5) * 0.18), y0 = y + (r() - 0.5) * 0.2, W = L * 0.42;
      const pt = (s, w, d = 0) => { const q = s * L; return [ca * q - sa * w, y0 - droop * q * (0.35 + 0.65 * s) - Math.abs(w) * 0.32 - d, sa * q + ca * w]; };
      const nn = (w) => norm(ca * 0.55 - sa * w, 0.75, sa * 0.55 + ca * w), A = (s) => 0.22 + 0.78 * s;
      // лапа, складена дашком
      const rows = [0, 0.5, 1].map((s) => [-1, 0, 1].map((w) => leaf.v(pt(s, w * W), nn(w * 0.6), s, 0.5 + w * 0.5, A(s) * (w ? 1 : 0.9))));
      for (let s = 0; s < 2; s++) for (let w = 0; w < 2; w++) leaf.quad(rows[s][w], rows[s + 1][w], rows[s + 1][w + 1], rows[s][w + 1]);
      // звисаюче гілля під лапою
      const h1 = [0.05, 1].map((s) => [leaf.v(pt(s, 0, -0.02), nn(0), s, 0.5, A(s) * 0.7), leaf.v(pt(s, 0, W * 0.75), nn(0), s, 0.98, A(s) * 0.4)]);
      leaf.quad(h1[0][0], h1[1][0], h1[1][1], h1[0][1]);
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
// Нормаль листя не перевертаємо на звороті: інакше половина крони чорна
export function foliage(map, o = {}) {
  const m = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.38, vertexColors: true, ...o });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); };
  m.customProgramCacheKey = () => 'foliage'; return m;
}
export function makeTrees(renderer) {
  const br = foliage(T.spruceBranch()), tw = foliage(T.twigs(3)), bushM = foliage(T.twigs(12, 0.75)), grassM = foliage(T.grass());
  const b1 = new THREE.MeshLambertMaterial({ map: T.bark(false), vertexColors: true }), b2 = new THREE.MeshLambertMaterial({ map: T.bark(true), vertexColors: true });
  const part = (t, w, l) => ({ H: t.H, parts: [[t.wood, w], [t.leaf, l]] });
  const kinds = {
    spruceA: part(spruce(1, 13, 21, 7), b1, br), spruceB: part(spruce(2, 9, 16, 7), b1, br), spruceC: part(spruce(4, 4.2, 10, 6), b1, br),
    birch: part(birch(3, 11), b2, tw),
    bush: { H: 1.5, parts: [[cross(1.7, 1.5, 3), bushM]] }, grass: { H: 0.8, parts: [[cross(0.75, 0.75, 3), grassM]] },
  };
  for (const k of ['spruceA', 'spruceB', 'spruceC', 'birch']) kinds[k + 'Far'] = { H: kinds[k].H, parts: [[null, null]] };
  // Дальні дерева: фотографуємо справжнє дерево в текстуру
  const old = renderer.getRenderTarget(), cc = new THREE.Color(), ca = renderer.getClearAlpha(); renderer.getClearColor(cc);
  for (const k of ['spruceA', 'spruceB', 'spruceC', 'birch']) {
    const { H, parts } = kinds[k], w = H * (k === 'birch' ? 0.75 : 0.56), s = new THREE.Scene();
    for (const [g, m] of parts) s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: m.map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.3 })));
    const cam = new THREE.OrthographicCamera(-w / 2, w / 2, H * 1.04, 0, 0.1, 50); cam.position.set(0, 0, 20);
    const rt = new THREE.WebGLRenderTarget(256, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 });
    renderer.setRenderTarget(rt); renderer.setClearColor(0x05070a, 0); renderer.clear(); renderer.render(s, cam);
    kinds[k + 'Far'].parts = [[cross(w, H * 1.04, 2), foliage(rt.texture, { alphaTest: 0.32 })]];
  }
  renderer.setRenderTarget(old); renderer.setClearColor(cc, ca);
  return kinds;
}

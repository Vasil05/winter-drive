// Нескінченна траса: шматки по 40 м створюються попереду й зникають позаду.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surface, traceAt, height, roadDX, toWorldX, sideX, widen, wild, wildTaken, trailDist, trailMark, curvature, village, city, VILLAGE_PERIOD, ringNear, roadGap, ringC } from './road.js';
import { rng, noise2, clamp, hash2 } from './noise.js';
import { HEAD, HEAD_GLSL } from './light.js';
import * as T from './textures.js';
import { City } from './city.js';
import { Wild } from './wild.js';
import { Ring } from './ring.js';

const LEN = 40;
export const NAMES = ['Мости', 'Городок', 'Обарів', 'Квасилів', 'Шпанів', 'Біла Криниця', 'Корнин', 'Олександрія']; // Мости, далі справжні села навколо Рівного
// Поперечні точки сітки: густо на дорозі, рідко в лісі
const US = (() => { const a = []; for (let u = 0; u < 5.6; u += 0.115) a.push(u); for (let u = 5.75; u < 8.4; u += 0.19) a.push(u); let s = 0.3; for (let u = 8.6; u < 82; u += s) { a.push(u); s *= 1.13; } return [...a.slice(1).reverse().map((v) => -v), ...a]; })();
// Дикі місця: там їздять по всій ширині, тож і поза дорогою крок не більший за метр
const UW = (() => { const a = US.filter((u) => u >= 0 && u < 8.4); let s = 0.3; for (let u = 8.6; u < 127; u += s) { a.push(u); s = Math.min(1.02, s * 1.13); } return [...a.slice(1).reverse().map((v) => -v), ...a]; })();
const NEAR = 11;

function snowMaterial(detail, road) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  m.userData = { uBlow: { value: 0 }, uT: { value: 0 } };
  m.onBeforeCompile = (s) => {
    s.uniforms.uBlow = m.userData.uBlow; s.uniforms.uSnowT = m.userData.uT; s.uniforms.tDet = { value: detail }; s.uniforms.tRoad = { value: road };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aS; attribute vec4 aP; varying vec4 vS; varying vec4 vPP; varying vec3 vNW; varying float vD;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vS = aS; vPP = aP; vNW = normal; vD = length((modelViewMatrix * vec4(position, 1.0)).xyz);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tDet, tRoad; varying vec4 vS; varying vec4 vPP; varying vec3 vNW; varying float vD; uniform float uBlow, uSnowT;
      vec3 snowN; float glint; float wornK; float wetK;
      float h31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      // vS: колія, глибина снігу, лід, перемет; vP: u впоперек, z уздовж шматка
      vec2 vP = vPP.xy; float ringK = step(vPP.z, -0.5), wide = max(vPP.z, 0.0), rx = mix(vP.x, -vPP.z - 1.0, ringK), lx = rx - sign(rx) * 3.36 * step(3.36, abs(rx)) * step(0.6, wide); // біля кільця відстань до осі приходить готовою; // друга смуга повторює першу
      float onRoad = 1.0 - smoothstep(3.0, 3.9, abs(rx) - wide);
      vec4 d1 = texture2D(tDet, vP * vec2(0.37, 0.4)), d2 = texture2D(tDet, vP.yx * vec2(0.1, 0.093)), d3 = texture2D(tDet, vP * vec2(1.7, 1.6));
      vec4 rd = texture2D(tRoad, vec2(lx / 8.0 + 0.5, vP.y / 10.0));
      float fluff = clamp(vS.w * 1.4, 0.0, 1.0);
      float rk = onRoad * (1.0 - fluff);
      vec2 g1 = d1.xy * 2.0 - 1.0, g2 = (d2.yx * 2.0 - 1.0), g3 = d3.xy * 2.0 - 1.0, gr = rd.xy * 2.0 - 1.0;
      float nearK = exp(-vD * 0.09);
      vec2 slope = (g1 * 0.85 + g2 * 0.7) * (1.0 - 0.6 * rk) + g3 * 0.5 * nearK + gr * 1.15 * rk;
      slope += (g3 * 0.9 + g1 * 0.5) * clamp(vS.y, 0.0, 1.0) * (1.0 - rk) * (0.35 + nearK);
      slope *= 1.0 - 0.75 * vS.z;
      slope *= 1.0 - 0.96 * smoothstep(0.2, 0.7, clamp(-vS.w, 0.0, 1.0));
      snowN = normalize(mix(vNW, vec3(0.0, 1.0, 0.0), 0.92 * smoothstep(0.2, 0.7, clamp(-vS.w, 0.0, 1.0))) + vec3(slope.x, 0.0, slope.y));
      float worn = wornK = rk * clamp(rd.a * 0.75 + vS.x * 0.55, 0.0, 1.0);
      float n = d2.z * 0.6 + d1.z * 0.4;
      // розритий сніг: грудкуватий, трохи темніший за незайманий
      float dug = clamp(vS.y, 0.0, 1.0) * (1.0 - rk); vec3 snowC = vec3(0.80, 0.845, 0.90) * (0.84 + 0.28 * d1.z) * mix(1.0, 0.66 + 0.34 * d3.z, dug);
      vec3 packed_ = mix(vec3(0.40, 0.405, 0.41), vec3(0.62, 0.64, 0.67), d3.z);
      vec3 col = mix(snowC, packed_, worn * 0.85);
      // пісок і бруд у колії та асфальт, що проглядає
      col = mix(col, vec3(0.27, 0.215, 0.16), rk * smoothstep(0.52, 0.8, d2.z * 0.7 + d3.z * 0.45) * 0.42);
      // ґрунтівка: накатана, дві темні колії, між ними пухкіше
      float tr = 1.0 - smoothstep(1.9, 3.0, abs(vPP.w) + (d2.z - 0.5) * 1.4); tr *= 1.0 - onRoad; float trk = exp(-pow((abs(vPP.w) - 0.78) / 0.27, 2.0));
      col = mix(col, vec3(0.50, 0.50, 0.50) * (0.62 + 0.5 * d3.z), tr * 0.55); col = mix(col, vec3(0.20, 0.17, 0.135) * (0.5 + d3.z), tr * trk * (0.45 + 0.5 * smoothstep(0.4, 0.65, d2.z)));
      float bare = vS.x * rk * smoothstep(0.55, 0.66, n + 0.1 * rd.a);
      col = mix(col, vec3(0.055, 0.056, 0.06) * (0.6 + d3.z), bare * 0.85);
      col = mix(col, vec3(0.19, 0.225, 0.26) * (0.7 + 0.5 * d1.z), vS.z * 0.85);
      // почищена міська вулиця: мокрий асфальт із латками, вузькі смуги каші, стерта розмітка
      float town = clamp(-vS.w, 0.0, 1.0) * smoothstep(0.25, 0.7, clamp(-vS.w, 0.0, 1.0) + 0.45 * (d1.z - 0.5) + 0.3 * (d2.z - 0.5)) * (1.0 - 0.8 * clamp(vS.y * 0.3, 0.0, 1.0));
      vec3 asph = vec3(0.062, 0.063, 0.068) * (0.65 + 0.7 * d3.z) * mix(1.0, 0.72, step(0.62, d2.z));
      float slush = smoothstep(0.58, 0.8, d1.z * 0.6 + d2.z * 0.35 + 0.16 * exp(-pow((abs(abs(lx) - 1.68)) / 0.22, 2.0)) + 0.2 * exp(-pow(rx / 0.35, 2.0)));
      float dbl = step(1.0, wide), ln = mix(abs(rx), abs(abs(rx) - 0.12), dbl); float dash = max((1.0 - smoothstep(0.055, 0.075, ln)) * max(dbl, step(fract(vP.y / 8.0), 0.42)), dbl * (1.0 - smoothstep(0.055, 0.075, abs(abs(vP.x) - 3.36))) * step(fract(vP.y / 8.0), 0.42)) * smoothstep(0.35, 0.55, d3.z + 0.12);
      asph = mix(asph, vec3(0.42, 0.42, 0.40), dash * 0.75); asph = mix(asph, vec3(0.36, 0.35, 0.34) * (0.7 + 0.6 * d3.z), slush * 0.6);
      // поземка: вітер тягне смуги снігу через асфальт
      float bl = texture2D(tDet, vec2(vP.x * 0.045 + uSnowT * 0.19, vP.y * 0.16 + uSnowT * 0.035)).z * 0.6 + texture2D(tDet, vec2(vP.x * 0.11 + uSnowT * 0.42, vP.y * 0.31 - uSnowT * 0.05)).z * 0.4;
      float snake = uBlow * smoothstep(0.5, 0.72, bl) * (0.5 + 0.5 * smoothstep(1.0, 12.0, vD)); asph = mix(asph, vec3(0.62, 0.65, 0.69), snake * 0.7);
      col = mix(col, asph, town); wetK = town * (1.0 - slush * 0.8) * (1.0 - snake);
      diffuseColor.rgb = col;
      // іскри: окремі кристали, що ловлять світло
      glint = 0.0;
      if (vD < 16.0) { vec3 cell = floor(vec3(vP * 140.0, 1.0)); float r = h31(cell + floor(vD * 1.7) * 3.0); glint = step(0.9965, r) * exp(-vD * 0.16) * (1.0 - worn) * (1.0 - bare); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.93, 0.55, worn), 0.16, vS.z * 0.9); roughnessFactor = mix(roughnessFactor, 0.35, bare); roughnessFactor = mix(roughnessFactor, 0.4 + 0.25 * d2.z, wetK);')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(snowN, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directDiffuse *= 1.0 + glint * 9.0;`);
  };
  return m;
}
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
const tint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, d, x, y, z, c = 0xffffff, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); if (rz) g.rotateZ(rz); g.translate(x, y, z); return tint(g, c); };

function house(seed) {
  const r = rng(seed), w = 5.5 + r() * 3, d = 6 + r() * 4, h = 2.7 + r() * 0.7, rise = w * (0.36 + r() * 0.16);
  const color = [0x6b4a2f, 0x4d5b45, 0x7a6a52, 0x3f5160, 0x73402f][Math.floor(r() * 5)], wall = [], snow = [], lit = [], dark = [];
  const uv = (g, f) => { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (f ? p.getZ(i) : p.getX(i)) / 3, p.getY(i) / 3); return g; };
  wall.push(uv(box(w, h, 0.12, 0, h / 2, d / 2, color)), uv(box(w, h, 0.12, 0, h / 2, -d / 2, color)), uv(box(0.12, h, d, w / 2, h / 2, 0, color), 1), uv(box(0.12, h, d, -w / 2, h / 2, 0, color), 1));
  const sh = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, rise)]);
  for (const s of [-1, 1]) wall.push(uv(tint(new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: false }).translate(0, h, s * d / 2 - 0.05), color)));
  wall.push(uv(box(w + 0.3, 0.6, d + 0.3, 0, 0.05, 0, 0x55504a)));
  const a = Math.atan2(rise, w / 2), sl = Math.hypot(rise, w / 2) + 0.55;
  for (const s of [-1, 1]) {
    const cx = s * (w / 4 + 0.17), cy = h + rise / 2 - 0.12;
    wall.push(uv(box(sl, 0.1, d + 0.9, cx, cy, 0, 0x3a3330, -s * a)));
    // шапка снігу на даху з м'яким нерівним краєм
    const g = new THREE.BoxGeometry(sl + 0.14, 0.34, d + 1.06, 12, 2, 22), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), e = Math.min(1, (sl / 2 + 0.07 - Math.abs(x)) / 0.35, (d / 2 + 0.53 - Math.abs(z)) / 0.35); if (y > 0) p.setY(i, y * (0.45 + 0.55 * Math.sqrt(Math.max(0, e))) + (noise2(x * 1.7 + seed * 9, z * 1.7) - 0.5) * 0.12); if (Math.abs(y) < 0.01) p.setX(i, x * 1.006); }
    g.rotateZ(-s * a); g.translate(cx + s * Math.sin(a) * 0.19, cy + Math.cos(a) * 0.2, 0); g.computeVertexNormals(); snow.push(tint(g.toNonIndexed(), 0xdfe8f2));
  }
  wall.push(box(0.55, 1.5, 0.55, w * 0.2, h + rise * 0.75 + 0.35, d * 0.15, 0x6a3c2e)); snow.push(box(0.66, 0.16, 0.66, w * 0.2, h + rise * 0.75 + 1.17, d * 0.15, 0xdfe8f2));
  const win = (x, y, z, ry, on) => { const g = new THREE.PlaneGeometry(0.95, 1.2).toNonIndexed(); g.rotateY(ry); g.translate(x, y, z); tint(g, 0xffffff); (on ? lit : dark).push(g); snow.push(ry % Math.PI ? box(0.16, 0.08, 1.05, x, y - 0.63, z) : box(1.05, 0.08, 0.16, x, y - 0.63, z)); };
  for (const s of [-1, 1]) { for (const k of [-0.25, 0.25]) win(s * (w / 2 + 0.07), h * 0.55, d * k, s * Math.PI / 2, r() < 0.62); win(-w * 0.2, h * 0.55, s * (d / 2 + 0.07), s > 0 ? 0 : Math.PI, r() < 0.5); if (r() < 0.6) win(0, h + rise * 0.32, s * (d / 2 + 0.07), s > 0 ? 0 : Math.PI, r() < 0.4); }
  wall.push(box(0.95, 2.05, 0.08, w * 0.24, 1.2, d / 2 + 0.07, 0x3b2417)); snow.push(box(1.8, 0.2, 1.3, w * 0.24, 2.62, d / 2 + 0.6, 0xdfe8f2)); wall.push(box(1.7, 0.08, 1.2, w * 0.24, 2.48, d / 2 + 0.6, 0x3a3330));
  for (const s of [-0.75, 0.75]) wall.push(box(0.09, 2.4, 0.09, w * 0.24 + s, 1.25, d / 2 + 1.1, 0x3a3330));
  return { w, d, wall: mergeGeometries(wall.map(strip)), snow: mergeGeometries(snow.map(strip)), lit: lit.length ? mergeGeometries(lit.map(strip)) : null, dark: dark.length ? mergeGeometries(dark.map(strip)) : null };
}
const strip = (g) => { if (g.index) g = g.toNonIndexed(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); return g; };

export class World {
  constructor(scene, trees, q) {
    this.scene = scene; this.q = q; this.job = null; this.near0 = null; this.trees = trees; this.chunks = new Map(); this.lamps = [];
    this.snow = snowMaterial(T.snowDetail(q.tex), T.roadDetail(q.tex * 2, q.tex * 2));
    const lam = (o) => new THREE.MeshLambertMaterial(o);
    this.mWood = lam({ map: T.planks(), vertexColors: true }); this.mSnow = lam({ vertexColors: true }); this.mPlain = lam({ vertexColors: true });
    const wt = T.windowTex(); this.mLit = new THREE.MeshBasicMaterial({ map: wt, color: new THREE.Color(1.25, 1.05, 0.8), fog: true }); this.mDark = new THREE.MeshStandardMaterial({ map: wt, color: 0x0b0f16, roughness: 0.15 });
    this.houses = [1, 2, 3, 4, 5].map(house);
    // Паркан
    const f = []; for (let i = 0; i < 12; i++) { const hh = 1.15 + (i * 7 % 5) * 0.02; f.push(box(0.105, hh, 0.025, 0, hh / 2, -1.1 + i * 0.2, 0x7d6b55).rotateY(0)); } f.forEach((g) => g.rotateY(0));
    const pk = f.map((g) => g); pk.push(box(0.05, 0.08, 2.4, 0.04, 0.35, 0, 0x5d5040), box(0.05, 0.08, 2.4, 0.04, 0.92, 0, 0x5d5040), box(0.12, 1.4, 0.12, 0.05, 0.6, -1.2, 0x4a4036));
    const cap = []; for (let i = 0; i < 12; i++) cap.push(box(0.13, 0.05, 0.13, 0, 1.18 + (i * 7 % 5) * 0.02, -1.1 + i * 0.2, 0xe2eaf3)); cap.push(box(0.16, 0.12, 0.17, 0.05, 1.35, -1.2, 0xe2eaf3));
    this.fence = mergeGeometries([...pk, ...cap].map(strip));
    // Стовп, ліхтар, віха
    const cyl = (a, b, h, y, c, s = 8) => tint(new THREE.CylinderGeometry(a, b, h, s).toNonIndexed().translate(0, y, 0), c);
    this.pole = mergeGeometries([cyl(0.09, 0.14, 8.6, 3.9, 0x4a4038), box(1.7, 0.1, 0.1, 0, 7.6, 0, 0x4a4038), ...[-0.75, 0, 0.75].map((x) => cyl(0.035, 0.045, 0.14, 7.72, 0x9aa79a, 6).translate(x, 0, 0)), box(1.7, 0.05, 0.12, 0, 7.67, 0, 0xe2eaf3)].map(strip));
    this.arm = mergeGeometries([box(1.7, 0.06, 0.06, -0.85, 6.6, 0, 0x555a5e, -0.12), box(0.55, 0.1, 0.24, -1.75, 6.72, 0, 0x777c80)].map(strip));
    this.lampHead = box(0.4, 0.03, 0.17, -1.75, 6.655, 0); this.mLamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5.2, 1.9) });
    this.post = mergeGeometries([box(0.12, 1.25, 0.09, 0, 0.45, 0, 0xd6dade), box(0.125, 0.24, 0.095, 0, 0.83, 0, 0x101214), box(0.14, 0.07, 0.11, 0, 1.11, 0, 0xeaf0f6)].map(strip));
    this.reflector = box(0.07, 0.15, 0.11, 0, 0.83, 0); this.mRefl = retro(new THREE.MeshLambertMaterial({ color: 0xffb27a }), 0.55); this.mReflW = retro(new THREE.MeshLambertMaterial({ color: 0xffffff }), 0.55);
    this.signPole = cyl(0.035, 0.035, 3, 1.2, 0x8a8f94, 6); this.mSign = {};
    for (const k of ['left', 'right', 'slip']) this.mSign[k] = this.signMat(T.signTex(k));
    this.nameMat = NAMES.map((n) => this.signMat(T.signTex('name', n)));
    this.town = new City(); this.wilds = new Wild(); this.ring = new Ring(this.town);
    this.wireM = lam({ color: 0x20242a });
  }
  signMat(t) { return retro(new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide }), 0.06); }
  update(z, force = false, dir = 1) { const now = performance.now() / 1000; this.town.tick(now % 1000); this.wilds.tick(now % 1000);
    // Скільки відрізків тримати попереду й позаду: на бездоріжжі машина може їхати й упоперек, і назад
    const i0 = Math.floor(z / LEN), Q = this.q; this.dir = dir > 0.35 ? 1 : dir < -0.35 ? -1 : wild(z) > 0 ? 0 : this.dir ?? 1; const mid = Math.ceil((Q.ahead + Q.behind) / 2) , ahead = this.dir > 0 ? Q.ahead : this.dir < 0 ? Q.behind + 1 : mid, behind = this.dir > 0 ? Q.behind : this.dir < 0 ? Q.ahead - 1 : mid;
    for (const [i, c] of this.chunks) if (i < i0 - behind - 1 || i > i0 + ahead + 1) { this.dispose(c); this.chunks.delete(i); }
    for (let k = 0; k <= Math.max(ahead, behind); k++) for (const i of [i0 + k, i0 - k].filter((i) => i - i0 <= ahead && i0 - i <= behind)) if (!this.chunks.has(i)) {
      // Новий відрізок будується шматочками по 2 мс на кадр, щоб не було ривків
      if (force) { this.job = null; this.chunks.set(i, this.build(i)); continue; }
      if (this.job?.i !== i) this.job = { i, it: this.steps(i) };
      const t = performance.now(); let s; do s = this.job.it.next(); while (!s.done && performance.now() - t < 2);
      if (s.done) { this.chunks.set(i, s.value); this.job = null; this.near0 = null; } return this.detail(i0);
    }
    this.detail(i0);
  }
  mirror(on) { for (const c of this.chunks.values()) for (const m of c.group.children) { if (m.userData.full) m.visible = !on; if (m.userData.ghost) { m.userData.seen = on; m.count = on ? m.instanceMatrix.count : 0; } } if (!on) { const i = this.near0; this.near0 = null; if (i !== null) this.detail(i); } } // у дзеркалі вистачає силуетів
  detail(i0) { // далекі відрізки: рідша сітка снігу й без тіней, усе одно губляться в темряві
    if (this.near0 === i0) return; this.near0 = i0;
    for (const [i, c] of this.chunks) { const far = i > i0 + (this.dir < 0 ? 1 : 2) || i < i0 - (this.dir > 0 ? 1 : 2); c.ter.geo.setIndex(this.index(c.ter.rows, c.ter.nu, far, c.ter.k0, c.ter.k1, c.ter.step)); for (const m of c.group.children) { m.userData.sh ??= m.castShadow; m.castShadow = m.userData.sh && !far; if (m.userData.full) m.visible = !far; if (m.userData.ghost) m.userData.seen = far; } }
  }
  index(rows, nu, far, k0 = 0, k1 = nu - 1, step = 1) { // спільні для всіх відрізків
    const k = (far ? 'far' : 'full') + nu; if (this[k]) return this[k];
    if (!far && step > 1) { const I = [], q = (j, j2, n) => { const a = j * nu + n, b = j2 * nu + n; I.push(a, b, a + 1, a + 1, b, b + 1); }; for (let j = 0; j < rows - 1; j++) for (let n = k0; n < k1; n++) q(j, j + 1, n); for (let j = 0; j < rows - 1; j += step) for (let n = 0; n < nu - 1; n++) if (n < k0 || n >= k1) q(j, j + step, n); return this[k] = new THREE.BufferAttribute(new Uint32Array(I), 1); } const J = [], K = [], idx = [], sj = far ? 4 : 1, sk = far ? 2 : 1; for (let j = 0; j < rows; j += sj) J.push(j); for (let n = 0; n < nu; n += sk) K.push(n); if (J.at(-1) !== rows - 1) J.push(rows - 1); if (K.at(-1) !== nu - 1) K.push(nu - 1);
    for (let j = 0; j < J.length - 1; j++) for (let n = 0; n < K.length - 1; n++) { const a = J[j] * nu + K[n], b = J[j + 1] * nu + K[n], c = J[j] * nu + K[n + 1], d = J[j + 1] * nu + K[n + 1]; idx.push(a, b, c, c, b, d); }
    return this[k] = new THREE.BufferAttribute(new Uint32Array(idx), 1);
  }
  near(x, z) { // перешкоди поруч для фізики
    const i = Math.floor(z / LEN), f = (z / LEN - i) < 0.5 ? i - 1 : i + 1;
    return [...(this.chunks.get(i)?.obs ?? []), ...(this.chunks.get(f)?.obs ?? [])];
  }
  dispose(c) { this.scene.remove(c.group); c.ter.geo.setIndex(null); /* індекси спільні */ c.own.forEach((g) => g.dispose()); c.group.traverse((o) => o.isInstancedMesh && o.dispose()); this.lamps = this.lamps.filter((l) => l.c !== c); }
  build(i) { const it = this.steps(i); let s; do s = it.next(); while (!s.done); this.near0 = null; return s.value; }
  *steps(i) {
    const c = { group: new THREE.Group(), obs: [], own: [] }, z0 = i * LEN, r = rng(i * 7919 + 13), g = c.group;
    yield* this.terrain(c, z0); yield; this.forest(c, z0, r); yield; this.props(c, i, z0, r); yield;
    g.matrixAutoUpdate = false; g.traverse((o) => { if (o !== g) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
    this.scene.add(g); g.updateMatrixWorld(true); return c;
  }
  *terrain(c, z0) {
    const rg = ringNear(z0 + LEN / 2, 85), off = rg || wild(z0) > 0 || wild(z0 + LEN) > 0, U = off ? UW : US, rows = LEN * this.q.rows + 1, st = LEN / (rows - 1), nu = U.length, R = rows + 2, step = off ? Math.max(2, Math.round(this.q.rows)) : 1, k0 = off ? U.findIndex((u) => u > -NEAR) : 0, k1 = nu - 1 - k0, OY = off ? new Float32Array(((rows - 1) / step + 3) * nu) : null, OX = off ? new Float32Array(OY.length) : null;
    const X = new Float32Array(R * nu), Y = new Float32Array(R * nu), S = new Float32Array(rows * nu * 4), P = new Float32Array(rows * nu * 4), H = new Float32Array(R * nu), o = {};
    const put = (m, s, z, k, w) => { S[m * 4] = s.rut; S[m * 4 + 1] = Math.max(s.pack, s.cut * 1.6); S[m * 4 + 2] = s.ice; S[m * 4 + 3] = s.drift - s.bare; P[m * 4] = U[k]; P[m * 4 + 1] = w; P[m * 4 + 2] = rg ? -1 - Math.abs(s.s) : widen(z); P[m * 4 + 3] = off ? trailMark(s.s, z) : 9; };
    for (let j = 0; j < R; j++) { if (j % 4 === 3) yield; const z = z0 + (j - 1) * st; for (let k = k0 + (off ? 1 : 0); k <= k1 - (off ? 1 : 0); k++) {
      const x = toWorldX(U[k], z), s = surface(x, z, o), n = j * nu + k; X[n] = x; Y[n] = s.h;
      H[n] = s.h + s.cut;
      if (j > 0 && j <= rows) put((j - 1) * nu + k, s, z, k, (j - 1) * st);
    } }
    if (off) { // далі від дороги рахуємо кожен step-й рядок, решта лягає між ними
      const n0 = (rows - 1) / step; for (let q = -1; q <= n0 + 1; q++) { if (q % 3 === 2) yield; const j = 1 + q * step, z = z0 + (j - 1) * st; for (let k = 0; k < nu; k++) { if (k >= k0 && k <= k1 && k !== k0 && k !== k1) continue; const x = toWorldX(U[k], z), s = surface(x, z, o), n = (q + 1) * nu + k; OY[n] = s.h + s.cut; OX[n] = x; if (q >= 0 && q <= n0) put((j - 1) * nu + k, s, z, k, (j - 1) * st); } }
      for (let j = 0; j < R; j++) { const f = (j - 1) / step, q = Math.floor(f), t = f - q, a = (q + 1) * nu, b = Math.min(q + 2, n0 + 2) * nu, z = z0 + (j - 1) * st; for (let k = 0; k < nu; k++) { if (k > k0 && k < k1) continue; const n = j * nu + k; H[n] = Y[n] = OY[a + k] + (OY[b + k] - OY[a + k]) * t; X[n] = toWorldX(U[k], z); if ((k === k0 || k === k1) && t > 0 && j > 0 && j <= rows) for (let v = 0; v < 4; v++) { const m0 = (q * step * nu + k) * 4 + v, m1 = ((q + 1) * step * nu + k) * 4 + v, m2 = ((j - 1) * nu + k) * 4 + v; S[m2] = S[m0] + (S[m1] - S[m0]) * t; P[m2] = P[m0] + (P[m1] - P[m0]) * t; } } }
      yield;
    }
    const pos = new Float32Array(rows * nu * 3), nor = new Float32Array(rows * nu * 3); yield;
    for (let j = 0; j < rows; j++) for (let k = 0; k < nu; k++) {
      const n = (j + 1) * nu + k, m = j * nu + k, a = n - (k ? 1 : 0), b = n + (k < nu - 1 ? 1 : 0);
      if (off && (k <= k0 || k >= k1)) { // нормаль за сусідніми розрідженими рядками
        const q = Math.round(j / step), e = (q + 1) * nu + k, sx = (Y[b] - Y[a]) / (X[b] - X[a]), sz = (OY[e + nu] - OY[e - nu] - sx * (OX[e + nu] - OX[e - nu])) / (2 * st * step), l = 1 / Math.hypot(sx, 1, sz);
        pos[m * 3] = X[n]; pos[m * 3 + 1] = Y[n]; pos[m * 3 + 2] = j * st; nor[m * 3] = -sx * l; nor[m * 3 + 1] = l; nor[m * 3 + 2] = -sz * l; continue;
      }
      const sx = (Y[b] - Y[a]) / (X[b] - X[a]), sz = (Y[n + nu] - Y[n - nu] - sx * (X[n + nu] - X[n - nu])) / (2 * st), l = 1 / Math.hypot(sx, 1, sz);
      pos[m * 3] = X[n]; pos[m * 3 + 1] = Y[n]; pos[m * 3 + 2] = j * st; nor[m * 3] = -sx * l; nor[m * 3 + 1] = l; nor[m * 3 + 2] = -sz * l;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('aS', new THREE.BufferAttribute(S, 4)); geo.setAttribute('aP', new THREE.BufferAttribute(P, 4)); geo.setIndex(this.index(rows, nu, false, k0, k1, step));
    const m = new THREE.Mesh(geo, this.snow); m.position.z = z0; m.receiveShadow = true; c.group.add(m); c.own.push(geo); c.ter = { X, Y, H, geo, rows, nu, st, z0, k0, k1, step };
  }
  // Перемальовує сніг навколо машини там, де його щойно прим'яли
  imprint(px, pz, reach = 3.6) {
    for (const i of new Set([Math.floor((pz - reach) / LEN), Math.floor((pz + reach) / LEN)])) {
      const c = this.chunks.get(i); if (!c) continue; const { X, Y, H, geo, rows, nu, st, z0, k0, k1, step } = c.ter, pos = geo.attributes.position, nor = geo.attributes.normal, S = geo.attributes.aS;
      const j0 = Math.max(0, Math.floor((pz - reach - z0) / st)), j1 = Math.min(rows + 1, Math.ceil((pz + reach - z0) / st) + 2); if (j1 <= j0) continue;
      const mid = (j0 + j1 >> 1) * nu; let a = 0, b = nu - 1; while (a < nu - 2 && X[mid + a] < px - reach - 1) a++; while (b > 1 && X[mid + b] > px + reach + 1) b--; if (step > 1) { a = Math.max(a, k0 + 2); b = Math.min(b, k1 - 2); if (b <= a) continue; }
      let hit = false; for (let j = j0; j <= j1; j++) { const z = z0 + (j - 1) * st; for (let k = a; k <= b; k++) { const n = j * nu + k, t = traceAt(X[n], z), y = H[n] - t.cut; if (Math.abs(y - Y[n]) > 1e-4) { Y[n] = y; hit = true; } if (j > 0 && j <= rows) S.array[((j - 1) * nu + k) * 4 + 1] = Math.max(t.pack, t.cut * 1.6); } }
      if (!hit) continue;
      const r0 = Math.max(1, j0), r1 = Math.min(rows, j1);
      for (let j = r0; j <= r1; j++) for (let k = Math.max(1, a - 1); k <= Math.min(nu - 2, b + 1); k++) {
        const n = j * nu + k, m = n - nu, sx = (Y[n + 1] - Y[n - 1]) / (X[n + 1] - X[n - 1]), sz = (Y[n + nu] - Y[n - nu] - sx * (X[n + nu] - X[n - nu])) / (2 * st), l = 1 / Math.hypot(sx, 1, sz);
        pos.array[m * 3 + 1] = Y[n]; nor.array[m * 3] = -sx * l; nor.array[m * 3 + 1] = l; nor.array[m * 3 + 2] = -sz * l;
      }
      for (const A of [pos, nor, S]) { A.clearUpdateRanges(); A.addUpdateRange((r0 - 1) * nu * A.itemSize, (r1 - r0 + 1) * nu * A.itemSize); A.needsUpdate = true; }
    }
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
      if (ringNear(z) && roadGap(sideX(side * a, z), z) < (a > 60 ? 6 : 8.5)) continue;
      const u = side * a, x0 = sideX(u, z), birchy = noise2(x0 / 60, z / 60) > 0.63, q = r();
      if (side > 0 && a < 8.8) continue; // просіка під лінією
      let kind = birchy && q < 0.65 ? 'birch' : q < 0.5 ? 'spruceA' : q < 0.85 ? 'spruceB' : 'spruceC';
      const s = 0.72 + r() * 0.62; if (a > (bush ? 104 : 19)) kind += 'Far';
      const x = put(kind, u, z, s, (r() - 0.5) * 0.07); if (a < 26 || bush || ringNear(z)) c.obs.push([x, z, kind.startsWith('birch') ? 0.16 : 0.2 * s]);
    }
    for (let k = 0; k < 26; k++) { const z = z0 + r() * LEN, s = r() < 0.5 ? -1 : 1; if (city(z) > 0.2 || trailDist(s * 6, z) < 4 || ringNear(z, 40)) continue; put(r() < 0.72 ? 'grass' : 'bush', s * (4.7 + r() * r() * 9), z, 0.6 + r() * 0.7, (r() - 0.5) * 0.4); }
    // Зблизька справжні дерева, а тінь кидає їхній легкий силует; далі 80 м той самий силует стає видимим деревом
    for (const k in L) { const solo = !this.trees[k + 'Far']; for (const [g, m] of this.trees[k].parts) { const q = this.inst(c, g, m, L[k], solo && k === 'bush'); if (!solo) { q.userData.full = true; q.receiveShadow = true; } }
      if (!solo) { const [g, m] = this.trees[k + 'Far'].parts[0], q = this.inst(c, g, m, L[k], true), n = q.count; q.computeBoundingSphere(); q.userData.ghost = true; q.onBeforeShadow = () => { q.count = n; }; q.onAfterShadow = q.onBeforeRender = () => { q.count = q.userData.seen ? n : 0; }; } }
  }
  props(c, i, z0, r) {
    const g = c.group, mesh = (geo, mat, x, y, z, ry = 0, sh = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = sh; g.add(m); return m; };
    const yaw = (z) => Math.atan(roadDX(z)), v = village(z0 + 20);
    const urban = city(z0 + 20) > 0.5; if (urban) return this.town.build(this, c, i, z0, r);
    // Лінія електропередач
    const pz = z0 + 20, top = (z) => { const x = sideX(7.6, z); return [x, height(x, z), z]; }, a = top(pz), b = top(pz + LEN), ya = yaw(pz), yb = yaw(pz + LEN);
    const pole = mesh(this.pole, this.mPlain, ...a, ya); void pole; c.obs.push([a[0], a[2], 0.16]);
    for (const o of [-0.75, 0, 0.75]) {
      const A = new THREE.Vector3(a[0] + Math.cos(ya) * o, a[1] + 7.8, a[2] - Math.sin(ya) * o), B = new THREE.Vector3(b[0] + Math.cos(yb) * o, b[1] + 7.8, b[2] - Math.sin(yb) * o), pts = [];
      for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(A.clone().lerp(B, t).add(new THREE.Vector3(0, -3.2 * t * (1 - t), 0))); }
      const wg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.014, 3); c.own.push(wg); const w = new THREE.Mesh(wg, this.wireM); g.add(w);
    }
    if (v > 0.5) { mesh(this.arm, this.mPlain, ...a, ya); mesh(this.lampHead, this.mLamp, ...a, ya, false); this.lamps.push({ c, x: a[0] - Math.cos(ya) * 1.75, y: a[1] + 6.5, z: a[2] + Math.sin(ya) * 1.75 }); }
    // Віхи зі світловідбивачами
    if (v < 0.5) for (const pz2 of [z0 + 6, z0 + 26]) for (const s of [-1, 1]) { if (trailDist(s * 4.55, pz2) < 4.6 || ringNear(pz2, 30)) continue; const x = sideX(s * 4.55, pz2), y = height(x, pz2) - 0.1, ry = yaw(pz2); const t = (hash2(i, s + pz2) - 0.5) * 0.16; for (const [q, m] of [[this.post, this.mPlain], [this.reflector, s > 0 ? this.mReflW : this.mRefl]]) mesh(q, m, x, y, pz2, ry).rotation.z = t; }
    const sign = (geo, mat, u, z, h, back) => { const x = sideX(u, z), y = height(x, z), ry = yaw(z) + (back ? 0 : Math.PI); mesh(this.signPole, this.mPlain, x, y, z); const m = mesh(geo, mat, x, y + h, z, ry); m.position.add(new THREE.Vector3(Math.sin(ry) * 0.05, 0, Math.cos(ry) * 0.05)); c.obs.push([x, z, 0.06]); };
    this.gTri ??= new THREE.PlaneGeometry(0.95, 0.95); this.gName ??= new THREE.PlaneGeometry(1.7, 0.58);
    // Попередження перед крутим поворотом
    for (let z = z0 + 5; z < z0 + LEN; z += 5) { const k = curvature(z + 45), k0 = curvature(z + 40); if (Math.abs(k) > 0.0088 && Math.abs(k0) <= 0.0088 && village(z) < 0.2) sign(this.gTri, this.mSign[k > 0 ? 'left' : 'right'], -5.0, z, 2.35); }
    if (i % 17 === 9 && v < 0.2) sign(this.gTri, this.mSign.slip, -5.0, z0 + 31, 2.35);
    for (let z = z0; z < z0 + LEN; z += 1) if (village(z) > 0.15 && village(z - 1) <= 0.15) { const n = ((Math.round((z - 420) / VILLAGE_PERIOD) % NAMES.length) + NAMES.length) % NAMES.length; sign(this.gName, this.nameMat[n], -5.3, z, 2.2); }
    if (ringNear(z0 + 20, 90)) this.ring.build(this, c, z0, sign);
    if (wild(z0 + 20) > 0) this.wilds.build(this, c, z0, r, sign);
    if (v < 0.35) return;
    // Паркани й дачі
    const panels = []; for (const s of [-1, 1]) for (let z = z0 + 1.2; z < z0 + LEN; z += 2.4) { if (village(z) < 0.5 || hash2(Math.floor(z / 13), s + 5) < 0.22) continue; const u = s * 9.6, x = toWorldX(u, z), z2 = z + 1.2, x2 = toWorldX(u, z2), z1 = z - 1.2, x1 = toWorldX(u, z1), h1 = height(x1, z1), h2 = height(x2, z2); const d = new THREE.Vector3(x2 - x1, h2 - h1, z2 - z1), l = d.length(); panels.push(new THREE.Matrix4().compose(new THREE.Vector3(x, (h1 + h2) / 2 - 0.1, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.asin(d.y / l), Math.atan2(d.x, d.z), (r() - 0.5) * 0.12, 'YXZ')), new THREE.Vector3(s, 1, l / 2.4))); for (const q of [-0.8, 0, 0.8]) c.obs.push([x + d.x * q / 2.4, z + d.z * q / 2.4, 0.42]); }
    this.inst(c, this.fence, this.mFence ??= new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), panels);
    for (const s of [-1, 1]) for (const oz of [10, 30]) {
      if (r() < 0.12 || village(z0 + oz) < 0.6) continue;
      const h = this.houses[Math.floor(r() * 5)], z = z0 + oz + (r() - 0.5) * 4, u = s * (16.5 + r() * 8), x = toWorldX(u, z), ry = yaw(z) + [0, Math.PI / 2, Math.PI, -Math.PI / 2][Math.floor(r() * 4)] + (r() - 0.5) * 0.2, y = height(x, z) - 0.05;
      mesh(h.wall, this.mWood, x, y, z, ry); mesh(h.snow, this.mSnow, x, y, z, ry); if (h.lit) mesh(h.lit, this.mLit, x, y, z, ry, false); if (h.dark) mesh(h.dark, this.mDark, x, y, z, ry, false);
      for (let q = -1; q <= 1; q += 0.25) for (const [px, pzz] of [[q * h.w / 2, h.d / 2], [q * h.w / 2, -h.d / 2], [h.w / 2, q * h.d / 2], [-h.w / 2, q * h.d / 2]]) c.obs.push([x + Math.cos(ry) * px + Math.sin(ry) * pzz, z - Math.sin(ry) * px + Math.cos(ry) * pzz, 0.6]);
    }
  }
}

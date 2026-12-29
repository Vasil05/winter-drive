// Усі чужі машини, що стоять і їдуть. Одна модель = кілька викликів малювання (зблизька, посередині, здалеку), скільки б машин не було.
// Нова машина: node tools/pack-traffic.mjs модель.glb cars/назва.lite.glb і рядок у FLEET.
import * as THREE from 'three';
import { loadModel } from './car.js';
import { GRIME_GLSL, soilNoise } from './grime.js';
import { LIVE, LIVE_GLSL, gloss } from './paint.js';

// plate: [висота, z] номера спереду й ззаду
export const FLEET = [
  { url: 'cars/bmw-m5-e28.lite.glb', len: 4.6, lamp: [0.61, 0.64, 2.15], rear: [0.62, 0.72, -2.25], plate: [[0.5, 2.225], [0.65, -2.35]], share: 1 },
  { url: 'cars/audi-s4-b5.lite.glb', len: 4.5, lamp: [0.57, 0.62, 2.05], rear: [0.6, 0.78, -2.2], plate: [[0.47, 2.225], [0.68, -2.2]], share: 1 },
  { url: 'cars/bmw-m5-e34.lite.glb', len: 4.7, lamp: [0.58, 0.6, 2.1], rear: [0.7, 0.75, -2.35], plate: [[0.425, 2.235], [0.7, -2.44]], share: 0.9 },
  { url: 'cars/audi-rs2.lite.glb', len: 4.5, lamp: [0.55, 0.64, 2.1], rear: [0.66, 0.7, -2.1], plate: [[0.46, 2.25], [0.4, -2.27]], share: 0.6 },
  { url: 'cars/audi-a8-d2.lite.glb', len: 5, lamp: [0.58, 0.63, 2.3], rear: [0.62, 0.74, -2.35], plate: [[0.45, 2.41], [0.68, -2.435]], share: 0.5, half: 0.93, mass: 1750 },
  { url: 'cars/porsche-911-rs.lite.glb', len: 4.25, lamp: [0.6, 0.62, 1.8], rear: [0.55, 0.58, -2.0], plate: [[0.42, 2.075], [0.41, -2.115]], share: 0.18, mass: 1300 },
];
export const PAINTS = [0xb9bcbf, 0x7d8288, 0x2b2f35, 0x08090b, 0x5b0b0c, 0x12274f, 0x1d3a2a, 0x8f8672, 0x38566e, 0x3b0d16].map((c) => new THREE.Color(c));
export const PARK = [0, 1, 2, 1, 3, 0, 4, 2]; // хто стоїть попід будинками й наскільки часто
const MAX = [12, 40, 110], PARTS = [['near', 0], ['nearGlass', 0], ['mid', 1], ['midGlass', 1], ['far', 2]];

// Спільна вершинна частина: колесо крутиться довкола осі й повертає за кермом, водій зникає з машини, що стоїть без світла
const VERTEX = (s) => s.replace('#include <common>', `#include <common>
      attribute vec2 _kind; attribute vec4 aI; attribute vec3 aC; attribute vec4 aWh; attribute vec2 aW; varying float vK, vAO; varying vec4 vI; varying vec3 vC2, vMp, vMn;`)
  .replace('#include <beginnormal_vertex>', `mat3 wM = mat3(1.0); // колесо: спершу обертання довкола осі, потім поворот керованих
      if (aWh.w > 0.5) { float a = aW.x, b = aWh.w < 1.5 ? aW.y : 0.0, ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b); wM = mat3(cb, 0.0, -sb, 0.0, 1.0, 0.0, sb, 0.0, cb) * mat3(1.0, 0.0, 0.0, 0.0, ca, sa, 0.0, -sa, ca); }
      vec3 objectNormal = wM * normal;`)
  .replace('#include <begin_vertex>', `vec3 transformed = wM * (position - aWh.xyz) + aWh.xyz; vK = _kind.x - 10.0 * step(9.5, _kind.x); vAO = _kind.y / 255.0; vI = aI; vC2 = aC; vMp = position; vMn = normal;
      if (vK > 8.5) transformed = mix(vec3(0.0, 0.5, 0.0), transformed, step(0.5, aI.w));
      else transformed.y += max(0.0, aI.x - 0.55) * 0.2 * smoothstep(0.55, 0.95, normal.y) * step(0.6, position.y) * step(vK, 7.5);`);
const VARY = '#include <common>\n varying float vK, vAO; varying vec4 vI; varying vec3 vC2, vMp, vMn; vec2 gr; uniform vec3 uLamp, uRear;';
const is = (n) => `(1.0 - step(0.5, abs(vK - ${n}.0)))`;

function bodyMaterial(env, F) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1, envMap: env, envMapIntensity: 3.2 });
  m.onBeforeCompile = (s) => {
    s.uniforms.tSoil = soilNoise(); s.uniforms.uLamp = { value: new THREE.Vector3(...F.lamp) }; s.uniforms.uRear = { value: new THREE.Vector3(...F.rear) }; Object.assign(s.uniforms, LIVE); s.vertexShader = VERTEX(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', VARY).replace('void main() {', GRIME_GLSL + LIVE_GLSL + '\nvoid main() {')
      .replace('#include <color_fragment>', `#include <color_fragment>
      float k1 = ${is(1)}, k2 = ${is(2)}, k3 = ${is(3)}, k4 = ${is(4)}, k5 = ${is(5)}, k7 = ${is(7)}, in8 = step(7.5, vK), ao = mix(0.22, 1.0, vAO); // in8 — салон і водій: туди сніг і відблиски не дістають
      diffuseColor.rgb = mix(diffuseColor.rgb, vC2, k1); gr = grime(vMp, normalize(vMn), vI.x, vI.y * 0.5) * vec2(1.0 - 0.85 * k2 * vI.w, 1.0 - 0.6 * k2) * (1.0 - in8); diffuseColor.rgb = grimeColor(diffuseColor.rgb, gr) * ao;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = grimeBump(normal, snowH * 0.008);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(mix(mix(0.75, 0.3, k1), 0.07, k2), 0.2, k3), 0.38, k7); roughnessFactor = mix(roughnessFactor, 0.9, max(max(gr.x, gr.y), in8));')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = max(k3 * 0.85, k7 * 0.7) * (1.0 - max(gr.x, gr.y));')
      // Фара: яскрава нитка в центрі й світіння по відбивачу; ззаду світить лише червоне скло
      .replace('#include <emissivemap_fragment>', `vec2 lp = vec2(abs(vMp.x), vMp.y); float hl = exp(-dot(lp - uLamp.xy, lp - uLamp.xy) * 260.0), rl = exp(-dot(lp - uRear.xy, lp - uRear.xy) * 45.0);
      totalEmissiveRadiance += (k4 * vI.w * vec3(9.0, 6.6, 4.0) * (0.03 + 1.3 * hl) + k5 * vec3(1.0, 0.025, 0.012) * vI.z * (0.25 + 1.0 * rl) * ao * smoothstep(0.5, 0.9, 1.0 - vColor.g / max(vColor.r, 0.01))) * (1.0 - 0.5 * gr.y);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { float dim = mix(1.0, vAO * mix(1.0, 0.45, in8), 0.8); reflectedLight.indirectDiffuse *= dim; reflectedLight.indirectSpecular *= dim; }`)
      .replace('#include <opaque_fragment>', `if (uLive > 0.5 && k1 + k2 + k3 + k7 > 0.5) { vec3 lv = normalize(vViewPosition), wp = cameraPosition - toWorld(vViewPosition, viewMatrix); float cl = 1.0 - max(gr.x, gr.y), F = (k1 * 0.05 + k2 * 0.08 + k3 * 0.55 + k7 * 0.34 + mix(0.9, 0.4, k3 + k7) * pow(1.0 - saturate(dot(nonPerturbedNormal, lv)), 5.0)) * cl * cl * smoothstep(0.1, 0.65, vAO); outgoingLight = outgoingLight * (1.0 - F * 0.8) + live(wp, toWorld(reflect(-lv, nonPerturbedNormal), viewMatrix), 0.5 + 2.0 * k7) * F * 1.7; }
      #include <opaque_fragment>`);
  };
  return m;
}
// Шибки: крізь них видно салон. У машини, що їде, скло чистять двірники, на припаркованій лежить сніг
function glassMaterial(env) {
  const m = new THREE.MeshStandardMaterial({ color: 0x07090b, roughness: 0.07, metalness: 0, envMap: env, envMapIntensity: 1.6, transparent: true, depthWrite: false });
  m.onBeforeCompile = (s) => {
    s.uniforms.tSoil = soilNoise(); s.vertexShader = VERTEX(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', VARY.replace(' uniform vec3 uLamp, uRear;', '')).replace('void main() {', GRIME_GLSL + '\nvoid main() {')
      .replace('#include <color_fragment>', `gr = grime(vMp, normalize(vMn), vI.x, vI.y * 0.5) * vec2(1.0 - 0.85 * vI.w, 0.4); diffuseColor.rgb = grimeColor(diffuseColor.rgb, gr); diffuseColor.a = max(max(gr.x, gr.y * 0.8), 0.34 + 0.20 * smoothstep(-0.55, -0.75, vMp.z));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.07, 0.9, max(gr.x, gr.y));');
    gloss(s, 'glass', 'max(gr.x, gr.y)');
  };
  return m;
}
// Центри чотирьох коліс: кожна вершина колеса знає, довкола чого їй крутитися
function wheels({ position: P, _kind: K }) {
  const n = P.count, A = new Float32Array(n * 4), B = {}, key = (i) => (P.getZ(i) > 0 ? 0 : 2) + (P.getX(i) > 0 ? 0 : 1); let r = 0;
  for (let i = 0; i < n; i++) if (K.getX(i) > 9.5) { const b = B[key(i)] ??= [9, -9, 9, -9, 9, -9]; [P.getX(i), P.getY(i), P.getZ(i)].forEach((v, q) => { b[q * 2] = Math.min(b[q * 2], v); b[q * 2 + 1] = Math.max(b[q * 2 + 1], v); }); }
  for (let i = 0; i < n; i++) if (K.getX(i) > 9.5) { const k = key(i), b = B[k]; A.set([(b[0] + b[1]) / 2, (b[2] + b[3]) / 2, (b[4] + b[5]) / 2, k < 2 ? 1 : 2], i * 4); r = (b[3] - b[2]) / 2; }
  return { attr: new THREE.BufferAttribute(A, 4), r };
}
// Номери: одна картинка на 32 таблички, кожній машині своя
const PLATES = 32;
function plateSheet() {
  const c = document.createElement('canvas'), W = 256, H = 56; c.width = W * 4; c.height = H * 8; const x = c.getContext('2d'), L = 'ABCEHIKMOPTX', rnd = (n) => Math.floor(Math.random() * n), two = () => L[rnd(12)] + L[rnd(12)]; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 0; i < PLATES; i++) { const u = (i % 4) * W, v = (i >> 2) * H; x.fillStyle = '#0b0c0e'; x.fillRect(u, v, W, H); x.fillStyle = '#d9dad6'; x.fillRect(u + 3, v + 3, W - 6, H - 6); x.fillStyle = '#1c4fa0'; x.fillRect(u + 3, v + 3, 24, H - 6); x.fillStyle = '#e8c53a'; x.fillRect(u + 7, v + 16, 16, 6); x.fillStyle = '#3f7fd0'; x.fillRect(u + 7, v + 10, 16, 6);
    x.fillStyle = '#fff'; x.font = 'bold 14px Arial, sans-serif'; x.fillText('UA', u + 15, v + 39); x.fillStyle = '#101114'; x.font = 'bold 39px "Arial Narrow", Arial, sans-serif'; x.fillText(`${rnd(3) ? 'BK' : ['AC', 'BO', 'BC', 'AA', 'AM'][rnd(5)]} ${String(1 + rnd(9998)).padStart(4, '0')} ${two()}`, u + 141, v + 30, 218); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
class Plates {
  constructor(scene, max = 90) {
    const g = new THREE.PlaneGeometry(0.52, 0.114); this.id = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); this.id.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aId', this.id); this.max = max; this.n = 0;
    const m = new THREE.MeshStandardMaterial({ map: plateSheet(), roughness: 0.5 }); m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n attribute vec2 aId; varying vec2 vDirt;').replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = (uv + vec2(mod(aId.x, 4.0), 7.0 - floor(aId.x / 4.0))) / vec2(4.0, 8.0); vDirt = vec2(aId.y, uv.y);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n varying vec2 vDirt;').replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.185, 0.165), vDirt.x * (0.25 + 0.45 * (1.0 - vDirt.y)));');
    };
    this.mesh = new THREE.InstancedMesh(g, m, max); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; scene.add(this.mesh); this.m = new THREE.Matrix4();
  }
  add(car, F, id, dirt, ahead) { if (!F.plate || this.n >= this.max) return; const [y, z] = F.plate[ahead ? 0 : 1]; this.m.makeRotationY(ahead ? 0 : Math.PI).setPosition(0, y, z).premultiply(car); this.mesh.setMatrixAt(this.n, this.m); this.id.setXY(this.n++, id, dirt); }
  end() { this.mesh.count = this.n; this.n = 0; this.mesh.instanceMatrix.needsUpdate = this.id.needsUpdate = true; }
}
export class Fleet {
  // detail 0…1: на простій графіці детальні моделі лише впритул
  constructor(scene, env, detail = 1) {
    this.scene = scene; this.env = env; this.kinds = FLEET.map(() => null); this.reach = detail < 0.7 ? [0, 20] : detail < 1 ? [11, 36] : [16, 50]; this.plates = new Plates(scene);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.v = new THREE.Vector3(); this.one = new THREE.Vector3(1, 1, 1);
  }
  // prepare(група) дає відеокарті скласти матеріали до того, як машини з'являться у сцені
  async load(prepare) {
    const glass = glassMaterial(this.env), mats = [glass], group = new THREE.Group(), kinds = [];
    await Promise.all(FLEET.map(async (f, i) => {
      const g = await loadModel(f.url).catch((e) => { console.warn(e); return null; }); if (!g) return; const part = {}; g.scene.traverse((o) => { if (o.isMesh) part[PARTS.some(([k]) => k === o.name) ? o.name : o.parent.name] = o.geometry; });
      const body = bodyMaterial(this.env, f), inst = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };
      mats.push(body); const lod = MAX.map((n) => ({ n: 0, max: n, mat: inst(n, 16), aI: inst(n, 4), aC: inst(n, 3), aW: inst(n, 2), meshes: [] }));
      for (const [name, j] of PARTS) { // скло й кузов одного рівня беруть ті самі дані машин
        const src = part[name], L = lod[j]; if (!src) continue; const geo = new THREE.BufferGeometry(); for (const a in src.attributes) geo.setAttribute(a, src.attributes[a]); geo.setIndex(src.index); const w = wheels(src.attributes); geo.setAttribute('aWh', w.attr); f.r = w.r || f.r; for (const a of ['aI', 'aC', 'aW']) geo.setAttribute(a, L[a]);
        const see = /Glass/.test(name), m = new THREE.InstancedMesh(geo, see ? glass : body, 1); m.instanceMatrix = L.mat; m.count = 0; m.frustumCulled = false; m.castShadow = !see; /* і найпростіша модель: інакше тінь машини спалахує там, де міняється детальність */ if (see) m.renderOrder = -1; group.add(m); L.meshes.push(m);
      }
      kinds[i] = lod;
    }));
    this.mats = mats; await prepare?.(group); this.scene.add(group); kinds.forEach((k, i) => { this.kinds[i] = k; });
  }
  begin(cam) { this.cam = cam; this.close = []; for (const k of this.kinds) if (k) for (const L of k) L.n = 0; }
  // o: { kind, p, yaw, pit, rol, color, snow, dirt, brake, lit }
  add(o) {
    const K = this.kinds[o.kind]; if (!K) return; const dx = this.cam.x - o.p[0], dz = this.cam.z - o.p[2], d = Math.hypot(dx, dz); if (d > 170) return; let j = d < this.reach[0] ? 0 : d < this.reach[1] ? 1 : 2; while (j < 2 && K[j].n >= MAX[j]) j++;
    this.m.compose(this.v.set(o.p[0], o.p[1], o.p[2]), this.q.setFromEuler(this.e.set(o.pit ?? 0, o.yaw, o.rol ?? 0, 'YXZ')), this.one); this.put(K[j], o);
    if (j < 2) this.close.push(o, this.m.clone()); if (d < 45) this.plates.add(this.m, FLEET[o.kind], o.plate ?? 0, o.dirt ?? 0.5, dx * Math.sin(o.yaw) + dz * Math.cos(o.yaw) > 0);
  }
  put(L, o) {
    if (L.n >= L.max) return; const n = L.n++; this.m.toArray(L.mat.array, n * 16); L.aI.setXYZW(n, o.snow ?? 0.5, o.dirt ?? 0.5, o.brake ?? 0.1, o.lit ? 1 : 0); L.aC.setXYZ(n, o.color.r, o.color.g, o.color.b); L.aW.setXY(n, o.roll ?? 0, o.st ?? 0);
  }
  end() {
    for (const k of this.kinds) if (k) k[2].seen = k[2].n; for (let i = 0; i < this.close.length; i += 2) { const o = this.close[i]; this.m.copy(this.close[i + 1]); this.put(this.kinds[o.kind][2], o); } // близькі дописуємо й до далеких: ними їх малює кадр відблисків
    for (const k of this.kinds) if (k) for (const L of k) if (L.n) for (const a of [L.mat, L.aI, L.aC, L.aW]) { a.clearUpdateRanges(); a.addUpdateRange(0, L.n * a.itemSize); a.needsUpdate = true; }
    this.simple(false); this.plates.end();
  }
  // Для кадру відблисків усі машини малюємо найпростішими
  simple(on) { for (const k of this.kinds) if (k) k.forEach((L, j) => { for (const m of L.meshes) m.count = j < 2 ? (on ? 0 : L.n) : on ? L.n : L.seen ?? 0; }); this.plates.mesh.visible = !on; }
}

// Світні точки: чужі фари й стопи, ліхтарі, багаття, вогник на щоглі. Усі одним викликом
export class Glows {
  constructor(scene, n = 160) {
    this.max = n; this.p = new Float32Array(n * 3); this.c = new Float32Array(n * 3); this.s = new Float32Array(n); this.n = 0; const g = this.g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aC', new THREE.BufferAttribute(this.c, 3)); g.setAttribute('aS', new THREE.BufferAttribute(this.s, 1));
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uS: { value: 900 }, uFog: { value: 0.0075 } },
      vertexShader: 'attribute vec3 aC; attribute float aS; uniform float uS, uFog; varying vec3 vC; void main(){ vec4 mv = viewMatrix * vec4(position, 1.0); float d = -mv.z, px = aS * uS / max(d, 0.3); vC = aC * exp(-pow(d * uFog * 0.62, 2.0)) * smoothstep(0.2, 1.2, d); gl_PointSize = clamp(px, 2.5, 420.0); gl_Position = projectionMatrix * mv; mv.z = min(mv.z + 0.25, -0.1); vec4 q = projectionMatrix * mv; gl_Position.z = q.z / q.w * gl_Position.w; }',
      fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord * 2.0 - 1.0); if (r > 1.0) discard; float v = 0.8 * exp(-r * r * 55.0) + 0.22 * exp(-r * 6.5) * (1.0 - r) * (1.0 - r); gl_FragColor = vec4(vC * v, 1.0); }' });
    this.mesh = new THREE.Points(g, this.m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(x, y, z, r, g, b, size) { const i = this.n; if (i >= this.max) return; this.n++; this.p.set([x, y, z], i * 3); this.c.set([r, g, b], i * 3); this.s[i] = size; }
  end(h, fov, fog) { this.m.uniforms.uS.value = h / (2 * Math.tan(fov * Math.PI / 360)); this.m.uniforms.uFog.value = fog; this.g.setDrawRange(0, this.n); for (const a of ['position', 'aC', 'aS']) this.g.attributes[a].needsUpdate = true; }
}

// Усі чужі машини, що стоять і їдуть. Одна модель = один виклик малювання на ближні й один на дальні, скільки б машин не було.
// Нова машина: node tools/pack-traffic.mjs модель.glb cars/назва.lite.glb і рядок у FLEET.
import * as THREE from 'three';
import { loadModel } from './car.js';
import { GRIME_GLSL, soilNoise } from './grime.js';
import { LIVE, LIVE_GLSL } from './paint.js';

export const FLEET = [
  { url: 'cars/bmw-m5-e28.lite.glb', len: 4.6, lamp: [0.61, 0.64, 2.15], rear: [0.62, 0.72, -2.25], share: 1 },
  { url: 'cars/audi-s4-b5.lite.glb', len: 4.5, lamp: [0.57, 0.62, 2.05], rear: [0.6, 0.78, -2.2], share: 1 },
  { url: 'cars/bmw-m5-e34.lite.glb', len: 4.7, lamp: [0.58, 0.6, 2.1], rear: [0.7, 0.75, -2.35], share: 0.9 },
  { url: 'cars/audi-rs2.lite.glb', len: 4.5, lamp: [0.55, 0.64, 2.1], rear: [0.66, 0.7, -2.1], share: 0.6 },
  { url: 'cars/audi-a8-d2.lite.glb', len: 5, lamp: [0.58, 0.63, 2.3], rear: [0.62, 0.74, -2.35], share: 0.5, half: 0.93, mass: 1750 },
  { url: 'cars/porsche-911-rs.lite.glb', len: 4.25, lamp: [0.6, 0.62, 1.8], rear: [0.55, 0.58, -2.0], share: 0.18, mass: 1300 },
  { url: 'cars/baz-etalon.lite.glb', len: 8.2, lamp: [0.83, 0.87, 4.1], rear: [1.0, 1.02, -4.15], share: 0.35, half: 1.14, mass: 7800, ax: 2.4, bus: true }, // їздить і стає на зупинках, на узбіччі не паркується
];
export const PAINTS = [0x5b0f0d, 0x8b8a84, 0x14284a, 0x26361f, 0x0b0c0f, 0x9a8f74, 0x3a3f47, 0x6d5a1e, 0x4a1420].map((c) => new THREE.Color(c));
export const PARK = [0, 1, 2, 1, 3, 0, 4, 2]; // хто стоїть попід будинками й наскільки часто
const MAX = [26, 60];

// map — текстура з готовим виглядом (автобус): у її прозорості позначено шибки
function material(env, map = null) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: !map, roughness: 0.45, metalness: 0.1, envMap: env, envMapIntensity: 3.2 });
  m.onBeforeCompile = (s) => {
    s.uniforms.tSoil = soilNoise(); Object.assign(s.uniforms, LIVE);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute float _kind; attribute vec4 aI; attribute vec3 aC; attribute vec4 aWh; attribute vec2 aW; varying float vK; varying vec4 vI; varying vec3 vC2, vMp, vMn;`)
      .replace('#include <beginnormal_vertex>', `mat3 wM = mat3(1.0); // колесо: спершу обертання довкола осі, потім поворот керованих
      if (aWh.w > 0.5) { float a = aW.x, b = aWh.w < 1.5 ? aW.y : 0.0, ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b); wM = mat3(cb, 0.0, -sb, 0.0, 1.0, 0.0, sb, 0.0, cb) * mat3(1.0, 0.0, 0.0, 0.0, ca, sa, 0.0, -sa, ca); }
      vec3 objectNormal = wM * normal;`)
      .replace('#include <begin_vertex>', `vec3 transformed = wM * (position - aWh.xyz) + aWh.xyz; vK = _kind - 10.0 * step(9.5, _kind); vI = aI; vC2 = aC; vMp = position; vMn = normal;
      transformed.y += max(0.0, aI.x - 0.55) * 0.2 * smoothstep(0.55, 0.95, normal.y) * step(0.6, position.y);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vK; varying vec4 vI; varying vec3 vC2, vMp, vMn; vec2 gr;`)
      .replace('void main() {', GRIME_GLSL + LIVE_GLSL + '\nvoid main() {')
      .replace('#include <color_fragment>', `#include <color_fragment>
      float k1 = 1.0 - step(0.5, abs(vK - 1.0)), k2 = 1.0 - step(0.5, abs(vK - 2.0)), k3 = 1.0 - step(0.5, abs(vK - 3.0)), k4 = 1.0 - step(0.5, abs(vK - 4.0)), k5 = 1.0 - step(0.5, abs(vK - 5.0));
      ${map ? 'k2 = 1.0 - step(0.75, diffuseColor.a); diffuseColor.a = 1.0; vec3 room = diffuseColor.rgb; diffuseColor.rgb *= 1.0 - 0.35 * k2;' : 'diffuseColor.rgb = mix(diffuseColor.rgb, vC2, k1);'} gr = grime(vMp, normalize(vMn), vI.x, vI.y * 0.5) * vec2(1.0, 1.0 - 0.6 * k2); diffuseColor.rgb = grimeColor(diffuseColor.rgb, gr);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = grimeBump(normal, snowH * 0.008);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(mix(0.75, 0.3, k1), 0.07, k2), 0.22, k3); roughnessFactor = mix(roughnessFactor, 0.9, max(gr.x, gr.y));')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = k3 * 0.85 * (1.0 - max(gr.x, gr.y));')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += (k4 * vI.w * vec3(9.0, 6.0, 3.0) + k5 * vec3(1.0, 0.03, 0.01) * vI.z) * (1.0 - 0.5 * gr.y);' + (map ? ' totalEmissiveRadiance += k2 * vI.w * (0.05 + room * 0.9) * vec3(1.0, 0.72, 0.4) * (1.0 - gr.x);' : ''))
      .replace('#include <opaque_fragment>', `if (uLive > 0.5 && k1 + k2 + k3 > 0.5) { vec3 lv = normalize(vViewPosition), wp = cameraPosition - toWorld(vViewPosition, viewMatrix); float cl = 1.0 - max(gr.x, gr.y), F = (mix(k1 * 0.045 + k2 * 0.07, 0.55, k3) + mix(0.9, 0.4, k3) * pow(1.0 - saturate(dot(nonPerturbedNormal, lv)), 5.0)) * cl * cl; outgoingLight = outgoingLight * (1.0 - F * 0.8) + live(wp, toWorld(reflect(-lv, nonPerturbedNormal), viewMatrix), 0.5) * F * 1.6; }
      #include <opaque_fragment>`);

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
export class Fleet {
  constructor(scene, env) { this.scene = scene; this.env = env; this.mat = material(env); this.kinds = FLEET.map(() => null); this.n = []; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.v = new THREE.Vector3(); this.one = new THREE.Vector3(1, 1, 1); }
  async load() {
    await Promise.all(FLEET.map(async (f, i) => {
      const g = await loadModel(f.url).catch((e) => { console.warn(e); return null; }); if (!g) return; const lod = {}; let mt = this.mat;
      g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (o.isMesh) lod[/far/.test(o.name + (o.parent?.name ?? '')) ? 'far' : 'near'] = o.geometry, o.material.map && mt === this.mat && (mt = material(this.env, o.material.map)); });
      this.kinds[i] = ['near', 'far'].map((k, j) => {
        const geo = new THREE.InstancedBufferGeometry(); for (const a in lod[k].attributes) geo.setAttribute(a, lod[k].attributes[a]); geo.setIndex(lod[k].index);
        { const w = wheels(geo.attributes); geo.setAttribute('aWh', w.attr); f.r = w.r || f.r; }
        const aW = new THREE.InstancedBufferAttribute(new Float32Array(MAX[j] * 2), 2); aW.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aW', aW);
        const aI = new THREE.InstancedBufferAttribute(new Float32Array(MAX[j] * 4), 4), aC = new THREE.InstancedBufferAttribute(new Float32Array(MAX[j] * 3), 3); aI.setUsage(THREE.DynamicDrawUsage); aC.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aI', aI); geo.setAttribute('aC', aC);
        const m = new THREE.InstancedMesh(geo, mt, MAX[j]); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = j === 0; m.receiveShadow = false; m.count = 0; this.scene.add(m); return m;
      });
    }));
  }
  begin(cam) { this.cam = cam; for (const k of this.kinds) if (k) k[0].userData.n = k[1].userData.n = 0; }
  // o: { kind, p, yaw, pit, rol, color, snow, dirt, brake, lit }
  add(o) {
    const K = this.kinds[o.kind]; if (!K) return; const d = Math.hypot(o.p[0] - this.cam.x, o.p[2] - this.cam.z); if (d > 170) return; let j = d < 28 ? 0 : 1; if (K[j].userData.n >= MAX[j]) j = 1; const m = K[j], n = m.userData.n; if (n >= MAX[j]) return; m.userData.n++;
    m.setMatrixAt(n, this.m.compose(this.v.set(o.p[0], o.p[1], o.p[2]), this.q.setFromEuler(this.e.set(o.pit ?? 0, o.yaw, o.rol ?? 0, 'YXZ')), this.one));
    const g = m.geometry.attributes; g.aI.setXYZW(n, o.snow ?? 0.5, o.dirt ?? 0.5, o.brake ?? 0.1, o.lit ? 1 : 0); g.aC.setXYZ(n, o.color.r, o.color.g, o.color.b); g.aW.setXY(n, o.roll ?? 0, o.st ?? 0);
  }
  end() { for (const k of this.kinds) if (k) for (const m of k) { m.count = m.userData.n; if (!m.count) continue; m.instanceMatrix.needsUpdate = m.geometry.attributes.aW.needsUpdate = m.geometry.attributes.aI.needsUpdate = m.geometry.attributes.aC.needsUpdate = true; } }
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

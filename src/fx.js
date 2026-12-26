import * as THREE from 'three';
import { HEAD, HEAD_GLSL } from './light.js';
import { softDot } from './textures.js';
import { lerp } from './noise.js';

// Снігопад: сніжинки зациклені в коробці навколо камери, розтягуються від швидкості
export class Snowfall {
  constructor(scene, n) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    this.box = new THREE.Vector3(38, 15, 38); this.off = new THREE.Vector3(); this.wind = new THREE.Vector3(0.9, -1.35, -0.5);
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uBox: { value: this.box }, uOff: { value: new THREE.Vector3() }, uC: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uRel: { value: new THREE.Vector3() }, uCar: { value: new THREE.Matrix4() }, uIn: { value: 1 }, uAmb: { value: new THREE.Color(0.2, 0.25, 0.34) }, uPx: { value: 0.001 }, uT: { value: 0 }, uBig: { value: 1 }, ...HEAD },
      vertexShader: `attribute vec4 aR; uniform float uBig; uniform vec3 uBox, uOff, uC, uCam, uRel, uAmb; uniform mat4 uCar; uniform float uIn, uPx, uT; varying vec2 vQ; varying vec3 vC; ${HEAD_GLSL}
        void main(){ vQ = position.xy;
          vec3 rel = mod(aR.xyz * uBox + uOff, uBox) - 0.5 * uBox; vec3 p = uC + rel;
          p.xz += vec2(sin(uT * (0.8 + aR.w) + aR.x * 40.0), cos(uT * (0.6 + aR.y) + aR.z * 40.0)) * 0.13;
          vec3 l = (uCar * vec4(p, 1.0)).xyz; float cut = uIn * step(abs(l.x), 0.8) * step(l.z, 1.06 - max(0.0, l.y - 0.78) * 1.45) * step(-1.8, l.z) * step(l.y, 1.26);
          vec4 mv = viewMatrix * vec4(p, 1.0); float d = -mv.z; float s = (0.0045 + 0.0085 * aR.w * aR.w) * uBig;
          float w = max(s, d * uPx * 0.95); vec3 vr = (viewMatrix * vec4(uRel, 0.0)).xyz * 0.011;
          vec2 scr = vr.xy - mv.xy / mv.z * vr.z; float L = length(scr); vec2 dir = L > 1e-5 ? scr / L : vec2(0.0, 1.0); L = min(L * 0.5, 0.35);
          mv.xy += dir * position.y * (w + L) + vec2(-dir.y, dir.x) * position.x * w;
          float cover = (s / w) * (s / w) * (s / (s + L * 0.55));
          vec3 e = headAir(p) * 1.5 + uHeadC * halo(p) * 0.03 / (12.0 + dot(p - uHeadP, p - uHeadP)); e = e / (1.0 + e * 0.12);
          vC = (e + uAmb) * cover * smoothstep(0.25, 1.1, d) * (1.0 - smoothstep(0.42, 0.5, length(rel.xz) / uBox.x)) * (1.0 - cut);
          gl_Position = projectionMatrix * mv; if (cut > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: `varying vec2 vQ; varying vec3 vC; void main(){ float a = 1.0 - smoothstep(0.25, 1.0, length(vQ)); gl_FragColor = vec4(vC * a, 1.0); }` });
    this.mesh = new THREE.Mesh(g, this.m); this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
  update(dt, t, cam, fwd, vel, carInv, inside, h) {
    const u = this.m.uniforms, g = 1 + 0.35 * Math.sin(t * 0.31) + 0.2 * Math.sin(t * 0.83), W = this.wind;
    const wx = W.x * g, wz = W.z * g; this.off.x += wx * dt; this.off.y += W.y * dt; this.off.z += wz * dt;
    const c = u.uC.value.copy(cam).addScaledVector(fwd, 14); c.y = cam.y + 3;
    const m = (a, b) => ((a % b) + b) % b; u.uOff.value.set(m(this.off.x - c.x, this.box.x), m(this.off.y - c.y, this.box.y), m(this.off.z - c.z, this.box.z));
    u.uCam.value.copy(cam); u.uRel.value.set(wx - vel[0], W.y - vel[1], wz - vel[2]); u.uCar.value.copy(carInv); u.uIn.value = inside ? 1 : 0; u.uPx.value = 1 / h; u.uT.value = t % 1000;
  }
}
// З-під коліс: снігова курява, грудки снігу і дим від гуми, коли машину веде боком по асфальту
const LAMPS = 3; // найближчі ліхтарі підсвічують куряву й дим
export class Spray {
  constructor(scene, n = 900) {
    this.n = n; this.i = 0; this.more = Math.min(1, n / 1800); this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.a = new Float32Array(n * 3); // a: непрозорість, розмір, вид (1 дим, 0 курява, −1 грудка)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aA', new THREE.BufferAttribute(this.a, 3));
    this.lampP = Array.from({ length: LAMPS }, () => new THREE.Vector3()); this.lampC = Array.from({ length: LAMPS }, () => new THREE.Color(0, 0, 0));
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uL: { value: 1 }, uMud: { value: 0 }, uS: { value: 900 }, uTail: { value: new THREE.Vector3() }, uTailC: { value: new THREE.Color() }, uLampP: { value: this.lampP }, uLampC: { value: this.lampC }, uMap: { value: softDot() }, ...HEAD },
      vertexShader: `attribute vec3 aA; uniform float uS, uL, uMud; uniform vec3 uTail, uTailC, uLampP[${LAMPS}], uLampC[${LAMPS}]; varying vec4 vC; ${HEAD_GLSL} void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(aA.y * uS / max(-mv.z, 0.2), 400.0);
        vec3 d = position - uTail, l = vec3(0.09, 0.104, 0.135) * uL + headlight(position) * 0.05; for (int i = 0; i < ${LAMPS}; i++) { vec3 q = position - uLampP[i]; l += uLampC[i] / (6.0 + dot(q, q)); }
        vC = vec4(l * mix(vec3(1.0), vec3(0.42, 0.27, 0.15), uMud * step(aA.z, 0.5)) * (aA.z < 0.0 ? 1.7 : 1.0) + uTailC / (0.4 + dot(d, d)), aA.x * (1.0 + 0.5 * uMud * step(aA.z, 0.5)) * smoothstep(0.3, 1.4, -mv.z)); }`,
      fragmentShader: `varying vec4 vC; uniform sampler2D uMap; void main(){ gl_FragColor = vec4(vC.rgb, vC.a * texture2D(uMap, gl_PointCoord).a); }` });
    this.mesh = new THREE.Points(g, this.m); this.mesh.frustumCulled = false; scene.add(this.mesh); this.life = new Float32Array(n); this.g = new Float32Array(n); this.grow = new Float32Array(n);
  }
  // T — скільки секунд живе, grow — як швидко розпливається (м/с)
  emit(x, y, z, vx, vy, vz, size, a, g = 3.2, T = 1.15, grow = 0.9, kind = 0) { const i = this.i = (this.i + 1) % this.n; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.a[i * 3] = a; this.a[i * 3 + 1] = size; this.a[i * 3 + 2] = kind; this.life[i] = a / T; this.g[i] = g; this.grow[i] = grow; }
  // Сніг обсипається з кузова, коли машину очищають
  shed(veh, much) { const l = veh.spec.half?.[1] ?? 2.2; for (let k = 0; k < 40 + 160 * much; k++) { const a = Math.random() * 2 - 1, p = veh.toWorld(a * 0.85, 0.1 + Math.random() * 0.7, (Math.random() * 2 - 1) * l), o = 0.6 + Math.random() * 1.4; this.emit(p[0], p[1], p[2], veh.v[0] * 0.8 + veh.R[0] * a * o, 0.3 + Math.random() * 0.9, veh.v[2] * 0.8 + veh.R[2] * a * o, 0.1 + Math.random() * 0.25, 0.35, 4.5, 1.1, 0.8, k % 3 ? 0 : -1); } }
  update(dt, veh, lamps = []) {
    for (let i = 0; i < LAMPS; i++) { const l = lamps[i]; if (l) { this.lampP[i].copy(l.position); this.lampC[i].copy(l.color).multiplyScalar(l.intensity * 0.14); } }
    const F = veh.F, R = veh.R, r = () => Math.random() - 0.5, at = (x, y, z) => veh.toWorld(x, y, z), times = (rate, max) => Math.min(max, rate * this.more * dt) + Math.random(); // скільки частинок за кадр: ціла частина з випадковим округленням
    // Бампер у заметі: сніг летить хмарою вперед, угору й на капот
    const pl = Math.min(3, veh.plow); if (pl > 0.03) { const s = Math.sign(veh.speed) || 1, n = Math.min(9, pl * 7 * dt * 60); for (let k = Math.random(); k < n; k++) { const x = r() * 1.9, p = at(x, -0.1 + Math.random() * 0.25, (veh.spec.half?.[1] ?? 2.2) * s), v = 1 + Math.random() * 1.5 * (0.6 + pl); this.emit(p[0], p[1], p[2], veh.v[0] * 0.75 + R[0] * x * 2.2 + F[0] * r() * 2, v, veh.v[2] * 0.75 + R[2] * x * 2.2 + F[2] * r() * 2, 0.16 + Math.random() * 0.4, Math.min(0.75, 0.3 + pl * 0.2), 6.5); } }
    // Пара з вихлопу на морозі
    if (Math.random() < dt * (10 + veh.throttle * 20) * (Math.abs(veh.speed) < 14 ? 1 : 0.3)) { const p = at(-0.5, -0.27, -(veh.spec.half?.[1] ?? 2.2) - 0.05); this.emit(p[0], p[1], p[2], veh.v[0] * 0.5 - F[0] * (0.7 + veh.throttle) + r() * 0.3, 0.25 + Math.random() * 0.2, veh.v[2] * 0.5 - F[2] * (0.7 + veh.throttle) + r() * 0.3, 0.12, 0.14 + veh.throttle * 0.08, -0.25); }
    let md = 0; for (const w of veh.wheels) md += (w.mud ?? 0) / 4; this.m.uniforms.uMud.value += (md - this.m.uniforms.uMud.value) * Math.min(1, dt * 4); // із-під коліс летить те, по чому їдеш
    for (const w of veh.wheels) {
      if (!w.contact) continue; const spin = w.w * veh.spec.r - w.vlong, slip = Math.hypot(spin, w.vlat), v = Math.abs(w.vlong), out = Math.sign(w.x), bare = w.bare ?? 0, dry = w.dry ?? 0, snow = 1 - bare * 0.88 - dry * 0.12; // snow: 1 — сніг, 0.1 — мокрий асфальт із кашею, 0 — сухий
      // Курява летить за колесом завжди, на мокрому асфальті лише бризки каші
      for (let q = times(Math.max(0, v - 2) * lerp(1.3, 8.5, snow) * (1 - 0.9 * dry), 5); q >= 1; q--) this.emit(w.cx - F[0] * 0.3 + r() * 0.25, w.cy + 0.05, w.cz - F[2] * 0.3 + r() * 0.25, veh.v[0] * 0.5 + R[0] * (r() * 1.4 + out * 0.8), 0.6 + Math.random() * 1.1 + v * 0.045, veh.v[2] * 0.5 + R[2] * (r() * 1.4 + out * 0.8), 0.14 + Math.random() * 0.26, lerp(0.08, 0.24, snow) + Math.min(0.24, v * 0.008), 3.2, 1.3, 1.1);
      if (slip < 0.6) continue; const b = -Math.sign(spin) * Math.min(9, Math.abs(spin)) * 0.55, kx = F[0] * b - R[0] * w.vlat * 0.3, kz = F[2] * b - R[2] * w.vlat * 0.3;
      // Колесо буксує або йде боком: хмара снігу й важкі грудки назад із-під гуми
      for (let q = times(slip * 26 * snow, 7); q >= 1; q--) this.emit(w.cx + r() * 0.25, w.cy + 0.06, w.cz + r() * 0.25, veh.v[0] * 0.35 + kx + r() * 1.8, 0.9 + Math.random() * 1.6 + Math.min(1.6, slip * 0.16), veh.v[2] * 0.35 + kz + r() * 1.8, 0.2 + Math.random() * 0.3, Math.min(0.6, 0.2 + slip * 0.05), 3.4, 1.4, 1.3);
      for (let q = times(slip * 15 * Math.max(0, snow * 1.4 - 0.4), 4); q >= 1; q--) this.emit(w.cx + r() * 0.2, w.cy + 0.08, w.cz + r() * 0.2, veh.v[0] * 0.4 + kx * 1.3 + r() * 2.4, 1.4 + Math.random() * 2.4, veh.v[2] * 0.4 + kz * 1.3 + r() * 2.4, 0.05 + Math.random() * 0.08, 1, 9.8, 0.8, 0, -1);
      // На асфальті сніжити нічому: гума димить, легко й недовго
      const burn = Math.max(0, Math.hypot(spin * 0.7, w.vlat) - 2.2) * bare * (0.75 + 0.25 * dry); for (let q = times(burn * 10, 3); q >= 1; q--) this.emit(w.cx + r() * 0.3, w.cy + 0.08, w.cz + r() * 0.3, veh.v[0] * 0.22 + kx * 0.25 + r() * 0.7, 0.35 + Math.random() * 0.5, veh.v[2] * 0.22 + kz * 0.25 + r() * 0.7, 0.3 + Math.random() * 0.25, Math.min(0.15, 0.06 + burn * 0.012), -0.12, 1.5 + Math.random() * 0.9, 1.25, 1);
    }
    for (let i = 0; i < this.n; i++) { const j = i * 3; if (this.a[j] <= 0) continue; this.v[j + 1] -= this.g[i] * dt; const d = 1 - 1.5 * dt; for (let k = 0; k < 3; k++) { this.v[j + k] *= d; this.p[j + k] += this.v[j + k] * dt; } this.a[j] = Math.max(0, this.a[j] - this.life[i] * dt); this.a[j + 1] += dt * this.grow[i]; }
    this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.aA.needsUpdate = true;
  }
}
export function makeSky(scene) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uL: { value: 1 }, uT: { value: 0 }, uTown: { value: 0 } }, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); }',
    fragmentShader: `varying vec3 vD; uniform float uL, uT, uTown; float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.0); vec2 p = d.xz / (y + 0.22) + uT * 0.004; float c = n(p * 1.3) * 0.5 + n(p * 3.1) * 0.3 + n(p * 7.0) * 0.2;
        vec3 col = mix(vec3(0.021, 0.027, 0.040), vec3(0.0065, 0.0095, 0.0175), smoothstep(0.0, 0.5, y)) * (0.6 + 0.8 * c);
        float mo = max(dot(d, normalize(vec3(-0.55, 0.5, 0.62))), 0.0); col += vec3(0.05, 0.06, 0.075) * (pow(mo, 14.0) * 0.35 + pow(mo, 160.0) * 0.8) * (0.35 + c);
        col = mix(col, vec3(0.046, 0.036, 0.029) * (0.55 + 0.6 * c), uTown * (1.0 - 0.45 * smoothstep(0.0, 0.7, y))); // заграва міста на низьких хмарах
        gl_FragColor = vec4(col * uL, 1.0); }` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 20), m); s.frustumCulled = false; s.renderOrder = -10; m.depthTest = false; scene.add(s); return m;
}

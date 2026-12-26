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
// Снігова курява з-під коліс
export class Spray {
  constructor(scene, n = 900) {
    this.n = n; this.i = 0; this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.a = new Float32Array(n * 2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aA', new THREE.BufferAttribute(this.a, 2));
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uL: { value: 1 }, uMud: { value: 0 }, uS: { value: 900 }, uTail: { value: new THREE.Vector3() }, uTailC: { value: new THREE.Color() }, uMap: { value: softDot() }, ...HEAD },
      vertexShader: `attribute vec2 aA; uniform float uS, uL, uMud; uniform vec3 uTail, uTailC; varying vec4 vC; ${HEAD_GLSL} void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(aA.y * uS / max(-mv.z, 0.2), 400.0); vec3 d = position - uTail; vC = vec4((vec3(0.018, 0.022, 0.031) * uL + headlight(position) * 0.03) * mix(vec3(1.0), vec3(0.42, 0.27, 0.15), uMud) + uTailC / (0.4 + dot(d, d)), aA.x * (1.0 + 0.5 * uMud)); }`,
      fragmentShader: `varying vec4 vC; uniform sampler2D uMap; void main(){ gl_FragColor = vec4(vC.rgb, vC.a * texture2D(uMap, gl_PointCoord).a); }` });
    this.mesh = new THREE.Points(g, this.m); this.mesh.frustumCulled = false; scene.add(this.mesh); this.life = new Float32Array(n); this.g = new Float32Array(n);
  }
  emit(x, y, z, vx, vy, vz, size, a, g = 3.2) { const i = this.i = (this.i + 1) % this.n; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.a[i * 2] = a; this.a[i * 2 + 1] = size; this.life[i] = a; this.g[i] = g; }
  update(dt, veh) {
    const F = veh.F, R = veh.R, r = () => Math.random() - 0.5, at = (x, y, z) => veh.toWorld(x, y, z);
    // Бампер у заметі: сніг летить хмарою вперед, угору й на капот
    const pl = Math.min(3, veh.plow); if (pl > 0.03) { const s = Math.sign(veh.speed) || 1, n = Math.min(9, pl * 7 * dt * 60); for (let k = Math.random(); k < n; k++) { const x = r() * 1.9, p = at(x, -0.1 + Math.random() * 0.25, (veh.spec.half?.[1] ?? 2.2) * s), v = 1 + Math.random() * 1.5 * (0.6 + pl); this.emit(p[0], p[1], p[2], veh.v[0] * 0.75 + R[0] * x * 2.2 + F[0] * r() * 2, v, veh.v[2] * 0.75 + R[2] * x * 2.2 + F[2] * r() * 2, 0.16 + Math.random() * 0.4, Math.min(0.75, 0.3 + pl * 0.2), 6.5); } }
    // Пара з вихлопу на морозі
    if (Math.random() < dt * (10 + veh.throttle * 20) * (Math.abs(veh.speed) < 14 ? 1 : 0.3)) { const p = at(-0.5, -0.27, -(veh.spec.half?.[1] ?? 2.2) - 0.05); this.emit(p[0], p[1], p[2], veh.v[0] * 0.5 - F[0] * (0.7 + veh.throttle) + r() * 0.3, 0.25 + Math.random() * 0.2, veh.v[2] * 0.5 - F[2] * (0.7 + veh.throttle) + r() * 0.3, 0.12, 0.14 + veh.throttle * 0.08, -0.25); }
    let md = 0; for (const w of veh.wheels) md += (w.mud ?? 0) / 4; this.m.uniforms.uMud.value += (md - this.m.uniforms.uMud.value) * Math.min(1, dt * 4); // із-під коліс летить те, по чому їдеш
    for (const w of veh.wheels) {
      if (!w.contact) continue; const slip = Math.hypot(w.w * veh.spec.r - w.vlong, w.vlat), k = slip * 0.5 + Math.abs(w.vlong) * 0.12 * Math.min(1, w.depth * 8);
      // На снігу курява летить завжди, на мокрому асфальті лише бризки каші
      const v = Math.abs(w.vlong), go = v > 2.5 ? (v - 2) * lerp(0.05, 0.022, w.bare ?? 0) * (1 - 0.85 * (w.dry ?? 0)) : 0; for (let q = Math.min(2, go * dt * 60) + Math.random() - 1; q > 0; q--) { const up = 0.5 + Math.random() * 0.9 + v * 0.035, a = lerp(0.16, 0.09, w.bare ?? 0) + Math.min(0.2, v * 0.006); this.emit(w.cx - F[0] * 0.25 + r() * 0.2, w.cy + 0.05, w.cz - F[2] * 0.25 + r() * 0.2, veh.v[0] * 0.5 + R[0] * (r() * 1.2 + Math.sign(w.x) * 0.5), up, veh.v[2] * 0.5 + R[2] * (r() * 1.2 + Math.sign(w.x) * 0.5), 0.12 + Math.random() * 0.2, a, 3.4); }
      if (Math.random() < Math.min(0.95, k * dt * 14)) { const b = -Math.sign(w.w * veh.spec.r - w.vlong) * Math.min(7, slip) * 0.55; this.emit(w.cx + r() * 0.2, w.cy + 0.06, w.cz + r() * 0.2, veh.v[0] * 0.35 + F[0] * b + r() * 1.4 - R[0] * w.vlat * 0.3, 0.7 + Math.random() * 1.3 + slip * 0.12, veh.v[2] * 0.35 + F[2] * b + r() * 1.4 - R[2] * w.vlat * 0.3, 0.16 + Math.random() * 0.25, Math.min(0.5, 0.1 + slip * 0.05)); }
    }
    for (let i = 0; i < this.n; i++) { if (this.a[i * 2] <= 0) continue; const j = i * 3; this.v[j + 1] -= this.g[i] * dt; const d = 1 - 1.5 * dt; for (let k = 0; k < 3; k++) { this.v[j + k] *= d; this.p[j + k] += this.v[j + k] * dt; } this.a[i * 2] = Math.max(0, this.a[i * 2] - this.life[i] * dt / 1.15); this.a[i * 2 + 1] += dt * 0.9; }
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

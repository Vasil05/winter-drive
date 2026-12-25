// Зустрічна машина: їде своєю смугою, гальмує й сигналить, якщо ти на її боці, блимає у відповідь на дальнє.
// Від удару її розвертає. Одночасно на дорозі лише одна: ніч, глушина.
import * as THREE from 'three';
import { surface, roadU, roadDX, toWorldX, curvature, press } from './road.js';
import { clamp, lerp } from './noise.js';
import { exterior } from './car.js';

const LANE = 1.72, S = {};
const glowTex = () => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); for (let i = 0; i <= 20; i++) { const r = i / 20, v = Math.max(0, 0.75 * Math.exp(-r * r * 60) + 0.25 * Math.exp(-r * 7) * (1 - r) ** 2); g.addColorStop(r, `rgba(255,255,255,${v.toFixed(4)})`); } x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); };
export class Traffic {
  constructor(scene, env) {
    this.g = new THREE.Group(); this.g.visible = false; scene.add(this.g); this.env = env; this.on = false; this.wait = 14; this.p = [0, 0, 0]; this.v = [0, 0]; this.yaw = 0; this.w = 0; this.horn = 0; this.flash = 0;
    const L = this.light = new THREE.SpotLight(new THREE.Color(1, 0.62, 0.26), 0, 70, 0.62, 0.7, 1.8); L.position.set(0, 0.68, 2.2); L.target.position.set(0.35, 0.05, 12); this.lg = new THREE.Group(); this.lg.add(L, L.target); scene.add(this.lg); // фара завжди в сцені: якщо міняти кількість ламп, усі матеріали перекомпілюються посеред їзди
    const map = glowTex(); this.glow = [0.6, -0.6].map((x) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); s.position.set(x, 0.62, 2.3); this.g.add(s); return s; });
    this.rear = [0.6, -0.6].map((x) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: new THREE.Color(1.6, 0.06, 0.02), blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); s.position.set(x, 0.66, -2.35); s.scale.setScalar(0.7); this.g.add(s); return s; });
    // Поки модель не довантажилась, темний силует
    this.body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.75, 4.4).translate(0, 0.62, 0), new THREE.MeshLambertMaterial({ color: 0x10131a })); this.g.add(this.body);
  }
  async dress(key) { // кузов другої машини з гри
    if (this.key === key) return; this.key = key; const G = await exterior(key, this.env).catch(() => null); if (!G || this.key !== key) return;
    this.g.remove(this.body); this.body = G; this.g.add(G);
  }
  spawn(z) {
    this.on = true; this.free = false; this.z = z; this.speed = 13 + Math.random() * 5; this.cruise = this.speed; this.u = LANE; this.g.visible = true; this.horn = 0; this.flash = 0; this.met = false; this.place(0);
  }
  stop() { this.on = false; this.g.visible = false; this.light.intensity = 0; this.wait = 25 + Math.random() * 45; }
  place(dt) {
    const p = this.p; if (!this.free) { const x = toWorldX(this.u, this.z), y = Math.atan(roadDX(this.z)) + Math.PI; this.v = dt ? [(x - p[0]) / dt, (this.z - p[2]) / dt] : [0, -this.speed]; p[0] = x; p[2] = this.z; this.yaw = y; }
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), h = (x, z) => { surface(p[0] + x * c + z * s, p[2] - x * s + z * c, S); return S.h - S.depth * 0.7; };
    const a = h(0.7, 1.3), b = h(-0.7, 1.3), d = h(0.7, -1.3), e = h(-0.7, -1.3), y = (a + b + d + e) / 4, k = dt ? 1 - Math.exp(-dt * 14) : 1; p[1] = lerp(p[1], y, k);
    this.pit = lerp(this.pit ?? 0, Math.atan2(d + e - a - b, 5.2), k); this.rol = lerp(this.rol ?? 0, Math.atan2(a + d - b - e, 2.8), k);
    this.g.position.fromArray(p); this.g.rotation.set(this.pit, this.yaw, this.rol, 'YXZ'); this.lg.position.copy(this.g.position); this.lg.quaternion.copy(this.g.quaternion);
    for (const [x, z] of [[0.72, 1.3], [-0.72, 1.3], [0.72, -1.3], [-0.72, -1.3]]) { const X = p[0] + x * c + z * s, Z = p[2] - x * s + z * c; surface(X, Z, S); if (S.depth > 0.05) press(X, Z, S.h - S.depth * 0.6, 1); }
  }
  // Три круги вздовж кузова — перешкоди для фізики гравця
  circles() {
    if (!this.on) return []; const s = Math.sin(this.yaw), c = Math.cos(this.yaw), hit = (jx, jz, vn) => this.struck(jx, jz, vn);
    return [-1.45, 0, 1.45].map((o) => [this.p[0] + s * o, this.p[2] + c * o, 0.86, this.v[0], this.v[1], (jx, jz, vn) => { this.w += ((c * o) * jx - (s * o) * jz) / 2600; hit(jx, jz, vn); }]);
  }
  struck(jx, jz) { this.free = true; this.v[0] += jx / 1500; this.v[1] += jz / 1500; this.horn = 0; }
  update(dt, veh, high, sound, inside) {
    if (!this.on) { if ((this.wait -= dt) <= 0) this.spawn(veh.p[2] + 260); else { sound?.traffic(999, 0, 0, false); return; } }
    const p = this.p, dx = p[0] - veh.p[0], dz = p[2] - veh.p[2], d = Math.hypot(dx, dz), wrong = Math.abs(roadU(veh.p[0], veh.p[2]) - LANE) < 1.9 && Math.abs(veh.v[2]) < 60;
    if (!this.free) {
      const danger = dz > 4 && dz < 75 && wrong; let v = this.cruise; for (let k = 0; k < 60; k += 10) v = Math.min(v, Math.sqrt(1.7 / (Math.abs(curvature(this.z - k)) + 1e-4) + 1.6 * k));
      if (danger) { v = 0; this.horn = 1; } else this.horn = Math.max(0, this.horn - dt * 3);
      this.speed += clamp(v - this.speed, -2.8 * dt, 1.4 * dt); this.u = lerp(this.u, danger && dz < 45 ? 2.75 : LANE, 1 - Math.exp(-dt * 1.2)); this.z -= this.speed * dt / Math.hypot(1, roadDX(this.z));
    } else {
      const sp = Math.hypot(...this.v), c = Math.cos(this.yaw), s = Math.sin(this.yaw), lat = this.v[0] * c - this.v[1] * s, k = Math.min(1, (3.2 + Math.abs(lat) * 0.2) * dt / (sp + 1e-3)); this.v[0] -= this.v[0] * k; this.v[1] -= this.v[1] * k; this.w *= Math.exp(-dt * 0.9);
      p[0] += this.v[0] * dt; p[2] += this.v[1] * dt; this.yaw += this.w * dt; if (Math.abs(roadU(p[0], p[2])) > 4.4) { const f = Math.exp(-dt * 4); this.v[0] *= f; this.v[1] *= f; }
    }
    if (high && dz > 20 && d < 190 && !this.met) { this.met = true; this.flash = 1.1; } this.flash = Math.max(0, this.flash - dt); const fl = this.flash > 0 && (this.flash * 3.2) % 1 > 0.45;
    this.place(dt); if (dz < -140 || dz > 330) return this.stop();
    const f = Math.max(0, (-Math.sin(this.yaw) * dx - Math.cos(this.yaw) * dz) / (d + 1e-3)), I = (fl ? 3.4 : 1) * Math.pow(f, 5); // що пряміше дивиться, то дужче сліпить
    this.light.intensity = 520 * (fl ? 2.5 : 1); for (const s of this.glow) { s.material.color.setRGB(1, 0.62, 0.28).multiplyScalar(0.4 + 9 * I); s.scale.setScalar(0.5 + 1.9 * I * Math.min(1, d / 25)); } for (const s of this.rear) s.material.opacity = f > 0.2 ? 0 : 1;
    const right = -(dx * veh.R[0] + dz * veh.R[2]) / (d + 1), closing = -(dx * (this.v[0] - veh.v[0]) + dz * (this.v[1] - veh.v[2])) / (d + 1); sound?.traffic(d, right, clamp(closing, -60, 60), this.horn > 0.3 && Math.sin(this.horn * 9 + performance.now() / 300) > -0.4);
  }
}

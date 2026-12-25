// Лебідка джипа: чіпляє трос за найближче дерево чи стовп попереду, а де їх немає, забиває якір у сніг.
import * as THREE from 'three';
import { height } from './road.js';
const N = 14;
export class Winch {
  constructor(scene, world) {
    this.world = world; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3)); const I = []; for (let i = 0; i < N - 1; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); g.setIndex(I);
    this.m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.16, 0.155, 0.14), side: THREE.DoubleSide })); this.m.frustumCulled = false; this.m.visible = false; scene.add(this.m);
  }
  toggle(veh) {
    if (veh.winch) { veh.winch = null; return 'Трос відчеплено'; } const { p, F } = veh, h = Math.hypot(F[0], F[2]) || 1; let best = null, bs = 0;
    for (const [x, z, r] of this.world.near(p[0], p[2])) { if (r > 0.6 || r < 0.1) continue; const dx = x - p[0], dz = z - p[2], d = Math.hypot(dx, dz), f = (dx * F[0] + dz * F[2]) / d / h; if (d < 7 || d > 30 || f < 0.78) continue; const s = f * f - d / 90; if (s > bs) { bs = s; best = [x, z]; } }
    const [x, z] = best ?? [p[0] + F[0] / h * 20, p[2] + F[2] / h * 20]; veh.winch = { x, z, y: height(x, z) + (best ? 0.8 : 0.15) }; return best ? 'Лебідка: трос на дереві, тягне' : 'Лебідка: якір у снігу, тягне';
  }
  draw(veh) {
    const w = veh.winch; this.m.visible = !!(w && w.hook); if (!this.m.visible) return; const a = w.hook, P = this.m.geometry.attributes.position, sag = 0.5 * Math.max(0, 1 - (w.t ?? 0) / 0.7);
    for (let i = 0; i < N; i++) { const t = i / (N - 1), y = a[1] + (w.y - a[1]) * t - sag * 4 * t * (1 - t); for (const s of [0, 1]) P.setXYZ(i * 2 + s, a[0] + (w.x - a[0]) * t, y + (s ? 0.014 : -0.014), a[2] + (w.z - a[2]) * t); } P.needsUpdate = true;
  }
}

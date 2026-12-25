// Дикі місця: вказівники на з'їздах, віхи вздовж ґрунтівки, міст, багаття на вершині, щогла, рибальський стан на озері, валуни.
// Рельєф під ними рахує shapeWild у road.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { height, roadDX, sideX, wildC, waterY, trailU, trailDist, wildTaken, SUMMIT, RAMPS } from './road.js';
import { ctex, canvas } from './textures.js';
import { noise2, hash2 } from './noise.js';

const paint = (g, c) => { if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c), cyl = (a, b, h, x, y, z, c, s = 8) => paint(new THREE.CylinderGeometry(a, b, h, s).translate(x, y, z), c);
const SNOW = 0xdfe8f2, FONT = '"Arial Narrow", Arial, sans-serif';
export const LAKE = 'оз. Тихе', HILL = 'г. Лиса';
// Синій щит-схема з'їзду: пряма дорога, вліво гора, вправо озеро
const board = () => ctex(canvas(768, 512, (g, w, h) => {
  g.fillStyle = '#f2f5f8'; g.fillRect(0, 0, w, h); g.fillStyle = '#0f4a9c'; g.fillRect(12, 12, w - 24, h - 24); g.strokeStyle = g.fillStyle = '#f2f5f8'; g.lineWidth = 30; g.beginPath(); g.moveTo(w / 2, h - 30); g.lineTo(w / 2, 120); g.stroke();
  g.lineWidth = 20; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w / 2, 400); g.quadraticCurveTo(w / 2, 320, w / 2 + s * 90, 300); g.lineTo(w / 2 + s * 165, 300); g.stroke(); g.beginPath(); g.moveTo(w / 2 + s * 205, 300); g.lineTo(w / 2 + s * 158, 270); g.lineTo(w / 2 + s * 158, 330); g.fill(); }
  g.beginPath(); g.moveTo(w / 2, 62); g.lineTo(w / 2 - 38, 128); g.lineTo(w / 2 + 38, 128); g.fill(); g.textAlign = 'center'; g.font = `700 66px ${FONT}`; g.fillText('Гора Лиса', 170, 225); g.fillText('Оз. Тихе', w - 165, 225);
  g.font = `600 40px ${FONT}`; g.fillText('ґрунтівка', 165, 405); g.fillText('ґрунтівка', w - 165, 405);
}));
const arrow = (t, s) => ctex(canvas(640, 160, (g, w, h) => { g.fillStyle = '#f2f5f8'; g.fillRect(0, 0, w, h); g.fillStyle = '#0f4a9c'; g.fillRect(8, 8, w - 16, h - 16); g.fillStyle = '#f2f5f8'; const x = s > 0 ? 70 : w - 70; g.beginPath(); g.moveTo(x - s * 46, h / 2); g.lineTo(x + s * 14, h / 2 - 50); g.lineTo(x + s * 14, h / 2 + 50); g.fill(); g.fillRect(Math.min(x + s * 10, x + s * 60), h / 2 - 15, 50, 30); g.font = `700 92px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, w / 2 + s * 50, h / 2 + 6); }));

export class Wild {
  constructor() {
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true }); this.mFlame = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 3.4, 0.6) }); this.mWarm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.15, 0.5) }); this.mBeacon = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    this.fires = [];
    this.fire = mergeGeometries([...[0, 1, 2, 3, 4].map((k) => paint(new THREE.CylinderGeometry(0.07, 0.09, 1.1, 6).rotateZ(1.05).translate(-0.3, 0.2, 0).rotateY(k * 1.257), 0x2a1a10)), ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => paint(new THREE.IcosahedronGeometry(0.17, 0).translate(Math.cos(k * 0.785) * 0.8, 0.06, Math.sin(k * 0.785) * 0.8), 0x3b3c3f)), ...[[2.2, 0], [-0.9, 2.1], [-1.3, -2]].map(([x, z]) => { const g = new THREE.CylinderGeometry(0.2, 0.22, 1.9, 9).rotateX(Math.PI / 2).rotateY(Math.atan2(x, z) + Math.PI / 2).translate(x, 0.2, z); return paint(g, 0x46331f); })]);
    this.flame = mergeGeometries([0, 1, 2, 3].map((k) => new THREE.ConeGeometry(0.2 - k * 0.03, 0.85 - k * 0.12, 5).translate(Math.cos(k * 1.9) * 0.13, 0.5, Math.sin(k * 1.9) * 0.13)));
    // Намет і стіл біля багаття
    this.tent = mergeGeometries([paint(new THREE.CylinderGeometry(0.02, 1.7, 1.6, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 1.35).translate(0, 0.75, 0), 0x46543a), box(1.6, 0.06, 0.6, 2.4, 0.7, 0, 0x5b452d), box(0.08, 0.7, 0.5, 1.8, 0.35, 0, 0x46331f), box(0.08, 0.7, 0.5, 3.0, 0.35, 0, 0x46331f)]);
    // Щогла ретранслятора
    const legs = []; for (const [x, z] of [[0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) { const g = new THREE.CylinderGeometry(0.05, 0.05, 22, 5); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 11) / 22; p.setXYZ(i, p.getX(i) + x * (1.25 - t), p.getY(i) + 10.5, p.getZ(i) + z * (1.25 - t)); } legs.push(paint(g, 0x8a3530)); }
    for (let k = 0; k < 11; k++) { const s = 1.75 - k * 0.14; for (const a of [0, 1, 2, 3]) legs.push(paint(new THREE.CylinderGeometry(0.03, 0.03, s * 1.1, 4).rotateZ(Math.PI / 2 + 0.55).translate(0, k * 2 + 0.6, s / 2).rotateY(a * Math.PI / 2), k % 2 ? 0xb9bcc0 : 0x8a3530)); }
    legs.push(paint(new THREE.SphereGeometry(0.6, 10, 6, 0, 6.3, 0, 1.2).rotateX(1.4).translate(0, 16, 0.5), 0xa7acb2), box(2.2, 2, 1.8, 3.2, 0.9, 0, 0x5d6166), box(2.5, 0.35, 2.1, 3.2, 2.05, 0, SNOW)); this.mast = mergeGeometries(legs); this.bulb = new THREE.SphereGeometry(0.16, 8, 6).translate(0, 21.8, 0);
    // Рибальська будка на льоду з вікном, лунки й санчата
    this.hut = mergeGeometries([box(2.2, 2, 1.8, 0, 1.1, 0, 0x4d5a4a), box(2.5, 0.1, 2.2, 0, 2.15, 0, 0x33302b), box(2.5, 0.22, 2.2, 0, 2.3, 0, SNOW), box(0.7, 1.6, 0.05, 0.55, 0.95, 0.92, 0x32271b), box(2.4, 0.12, 0.12, 0, 0.06, 0.7, 0x55422c), box(2.4, 0.12, 0.12, 0, 0.06, -0.7, 0x55422c), cyl(0.06, 0.06, 0.9, -0.7, 2.7, -0.4, 0x2b2d30), ...[[2.6, 1.6], [3.3, 0.2], [2.4, -1.4]].flatMap(([x, z]) => [cyl(0.13, 0.13, 0.02, x, 0.03, z, 0x03060b, 12), box(0.3, 0.3, 0.3, x + 0.6, 0.15, z + 0.2, 0x5b452d), paint(new THREE.TorusGeometry(0.17, 0.05, 5, 12).rotateX(Math.PI / 2).translate(x, 0.05, z), SNOW)])]);
    this.hutWin = new THREE.PlaneGeometry(0.6, 0.5).translate(-0.45, 1.35, 0.915);
    const rockG = (s) => { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.72 + 0.5 * noise2(x * 1.6 + s * 9 + y * 1.3, z * 1.6 + y); p.setXYZ(i, x * k, y * k * 0.72, z * k); } g.computeVertexNormals(); const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); const n = q.attributes.normal, c = new Float32Array(n.count * 3), A = new THREE.Color(0x4b4a4a), B = new THREE.Color(SNOW); for (let i = 0; i < n.count; i++) (n.getY(i) > 0.42 ? B : A).toArray(c, i * 3); q.setAttribute('color', new THREE.BufferAttribute(c, 3)); return q; };
    this.rocks = [rockG(1), rockG(2), rockG(3)];
    this.rail = mergeGeometries([box(0.05, 0.3, 4.02, 0, 0.62, 0, 0x9da3a8), box(0.09, 0.08, 4.02, 0, 0.6, 0, 0x7d8387), box(0.12, 0.95, 0.1, 0.05, 0.3, 0, 0x6b7074), box(0.14, 0.07, 4.02, 0, 0.8, 0, SNOW)]);
    this.legs2 = mergeGeometries([cyl(0.05, 0.06, 4.6, -1.3, 1.8, 0, 0x8a8f94), cyl(0.05, 0.06, 4.6, 1.3, 1.8, 0, 0x8a8f94), box(3.6, 0.08, 0.14, 0, 4.72, 0, SNOW)]); this.gBoard = new THREE.PlaneGeometry(3.4, 2.27).translate(0, 3.55, 0.08); this.gArrow = new THREE.PlaneGeometry(2.1, 0.53);
  }
  mats(W) { this.mBoard ??= W.signMat(board()); this.mArrow ??= { 1: W.signMat(arrow(HILL, 1)), [-1]: W.signMat(arrow(LAKE, -1)), river: W.signMat(arrow('р. Сула', 1)) }; }
  tick(t) { const f = 1 + 0.18 * Math.sin(t * 9.1) + 0.13 * Math.sin(t * 23.7) + 0.08 * Math.sin(t * 41); this.flick = f; this.mFlame.color.setRGB(9, 3.4, 0.6).multiplyScalar(f); this.on = t % 1.8 < 0.9; this.mBeacon.color.setRGB(this.on ? 9 : 0.3, 0.05, 0.03); for (const m of this.fires) if (m.parent) m.scale.set(1, 0.85 + 0.25 * f, 1); }
  build(W, c, z0, r, sign) {
    this.mats(W); this.fires = this.fires.filter((m) => m.parent?.parent); const g = c.group, C = wildC(z0 + 20), L = waterY(C), yaw = (z) => Math.atan(roadDX(z)), here = (d) => C + d >= z0 && C + d < z0 + 40;
    const put = (geo, mat, u, z, ry = 0, dy = 0, sh = true) => { const x = sideX(u, z), m = new THREE.Mesh(geo, mat); m.position.set(x, height(x, z) + dy, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = sh; g.add(m); return m; };
    const ob = (m, rr) => c.obs.push([m.position.x, m.position.z, rr]);
    if (here(-392)) { const z = C - 392, m = put(this.legs2, this.mat, -7.2, z, yaw(z) + Math.PI); put(this.gBoard, this.mBoard, -7.2, z, yaw(z) + Math.PI, 0, false); for (const s of [-1.3, 1.3]) c.obs.push([m.position.x + Math.cos(yaw(z)) * s, z - Math.sin(yaw(z)) * s, 0.1]); }
    for (const [s, d] of [[1, -252], [-1, -226]]) if (here(d)) { const z = C + d, u = s * (Math.abs(trailU(z, s)) + 7.5), m = put(W.signPole, this.mat, u, z); ob(m, 0.08); put(this.gArrow, this.mArrow[s], u, z, yaw(z) + Math.PI, 2.3, false); }
    // Віхи обабіч ґрунтівки: у фарах видно, куди вона веде
    for (const s of [-1, 1]) for (let z = z0 + 5; z < z0 + 40; z += 13) { const t = trailU(z, s); if (Math.abs(t) < 9 || trailDist(t, z) > 50) continue; for (const o of [-3.6, 3.6]) { const k = Math.hypot(1, trailU(z + 1, s) - t), u = t + o * k; if (Math.abs(u) < 7) continue; const m = put(W.post, W.mPlain, u, z, yaw(z)); put(W.reflector, s * o > 0 ? W.mRefl : W.mReflW, u, z, yaw(z)); m.rotation.z = (hash2(z, o) - 0.5) * 0.2; } }
    // Міст: дорога насипом, річка під нею трубою; відбійники з обох боків
    for (let z = z0 + 2; z < z0 + 40; z += 4) if (Math.abs(z - C - 185) < 17) for (const s of [-1, 1]) { const m = put(this.rail, this.mat, s * 4.7, z, yaw(z), 0.05); for (const q of [-1.4, 0, 1.4]) c.obs.push([m.position.x + Math.sin(yaw(z)) * q, z + Math.cos(yaw(z)) * q, 0.18]); }
    if (here(166)) { const z = C + 166, m = put(W.signPole, this.mat, -5.6, z); ob(m, 0.06); put(this.gArrow, this.mArrow.river, -5.6, z, yaw(z) + Math.PI, 2.2, false); }
    const lamp = (m, h, o) => W.lamps.push({ c, x: m.position.x, y: m.position.y + h, z: m.position.z, ...o }), fire = (u, z) => { const m = put(this.fire, this.mat, u, z), f = put(this.flame, this.mFlame, u, z, 0, 0, false); this.fires.push(f); ob(m, 0.6); lamp(m, 1.1, { fire: true }); return m; };
    if (here(SUMMIT[1])) { const z = C + SUMMIT[1], u = SUMMIT[0]; fire(u + 8.5, z + 4); const t = put(this.tent, this.mat, u + 12.5, z + 7, 0.6); ob(t, 1.5); const m = put(this.mast, this.mat, u + 13, z - 7, 0.3); const b = put(this.bulb, this.mBeacon, u + 13, z - 7, 0.3, 0, false); b.position.y = m.position.y; ob(m, 1.3); c.beacon = [m.position.x, m.position.y + 21.8, m.position.z]; }
    if (here(-35)) { const h = put(this.hut, this.mat, -46, C - 35, 0.5); put(this.hutWin, this.mWarm, -46, C - 35, 0.5, 0, false); ob(h, 1.5); lamp(h, 1.6, { warm: true }); }
    if (here(-118)) fire(-31, C - 118);
    for (const [ru, rd] of RAMPS) for (const [du, dd] of [[-3.6, 0.5], [3.6, 0.5], [-3.6, 9], [3.6, 9]]) if (here(rd + dd)) { put(W.post, W.mPlain, ru + du, C + rd + dd); put(W.reflector, W.mRefl, ru + du, C + rd + dd); }
    for (let k = 0; k < 9; k++) { const z = z0 + r() * 40, u = (r() < 0.75 ? 1 : -1) * (13 + r() * 95), s = 0.5 + r() * r() * 1.7; if (wildTaken(u, z) || Math.abs(z - C) > 250) continue; const m = put(this.rocks[Math.floor(r() * 3)], this.mat, u, z, r() * 6, -0.15 * s); m.scale.setScalar(s); ob(m, 0.8 * s); }
  }
}

// Впізнавані місця центру Рівного: майдан із театром, Воскресенський собор, костел із двома вежами, універмаг, міст через Устю, двори.
// Це спрощені подоби, зроблені кодом, а не точні копії. Локально +z дивиться на вулицю.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WALL, solid, pane } from './walls.js';
import { rng } from './noise.js';
import { block, paint as dress } from './props.js';

// Стіни пофарбовано в кілька кольорів; за кольором матеріал сам обирає фактуру: тиньк, цеглу, бетон чи бляху
const SKIN = new Map(), skin = (layer, wear, ...cs) => cs.forEach((c) => SKIN.set(c, [layer, wear]));
skin(WALL.plain, 0, 0xdfe8f2, 0xc99a2e, 0x33363a, 0xffffff); skin(WALL.plaster, 0.06, 0xcdb98c, 0xe6dcc0, 0xb9b2a0, 0xe9e5da, 0xd9cba4, 0xb9b5a8); skin(WALL.silicate, 0.22, 0xb69c62); skin(WALL.tile, 0.1, 0x8d897d);
skin(WALL.metal, 0.35, 0x2f5a4a, 0x46525a, 0x5b3a2e, 0x3a5a44, 0x4a4f55, 0xb0382c, 0xd8c23a, 0x4c7a4a); skin(WALL.oldBrick, 0.7, 0x8a5a38); skin(WALL.plaster, 0, 0x7a2a26, 0x5b452d, 0x3a4038);
const paint = (g, c) => { const [l, w] = SKIN.get(c) ?? [WALL.concrete, 0.6]; return solid(g, l, l === WALL.oldBrick ? null : c, w); };
const box = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), c), cyl = (a, b, h, x, y, z, c, s = 16) => paint(new THREE.CylinderGeometry(a, b, h, s).translate(x, y + h / 2, z), c);
const bar = (w, h, d, x, y, z, c) => block(w, h, d, x, y + h / 2, z, c), rod = (a, b, h, x, y, z, c, s = 8) => dress(new THREE.CylinderGeometry(a, b, h, s).translate(x, y + h / 2, z), c); // лавки й двір малює спільний матеріал дрібних речей
const lit = rng(5), hall = (kind, w, h, o) => pane(kind, 0, h / 2, lit, { w, h, lit: true, I: 0.85, sill: 1, room: [Math.max(6, w + 3), h + 2.2], ...o }), plane = (w, h, x, y, z, o) => hall('tall', w, h, o).translate(x, y - h / 2, z);
const SNOW = 0xdfe8f2, GOLD = 0xc99a2e;
const lathe = (pts, x, y, z, c, s = 18) => paint(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), s).translate(x, y, z), c);
const cross = (x, y, z, k = 1) => [box(0.09 * k, 1.3 * k, 0.09 * k, x, y, z, GOLD), box(0.6 * k, 0.09 * k, 0.09 * k, x, y + 0.8 * k, z, GOLD), box(0.34 * k, 0.07 * k, 0.09 * k, x, y + 1.05 * k, z, GOLD)];
const dome = (r, x, y, z, c) => [lathe([[r, 0], [r * 1.08, r * 0.25], [r * 1.02, r * 0.6], [r * 0.75, r * 0.98], [r * 0.38, r * 1.25], [r * 0.14, r * 1.45], [r * 0.12, r * 1.7]], x, y, z, c), lathe([[r * 0.78, r * 0.96], [r * 0.42, r * 1.26], [0.02, r * 1.44]], x, y + 0.06, z, SNOW), ...cross(x, y + r * 1.62, z, Math.min(1.5, r * 0.6))];
const gable = (w, d, h, x, y, z, c, turn = 0) => { const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]); return paint(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2).rotateY(turn).translate(x, y, z), c); };
const arch = (w, h, x, y, z, ry = 0, v = 0) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h - w / 2); s.absarc(0, h - w / 2, w / 2, 0, Math.PI); s.lineTo(-w / 2, 0); return hall('arch', w, h, { geo: new THREE.ShapeGeometry(s, 8), v }).rotateY(ry).translate(x, y, z); };
const pack = (solid, lit) => ({ solid: mergeGeometries(solid), lit: mergeGeometries(lit) });

export function makeLandmarks() {
  const L = {};
  { // Свято-Воскресенський собор: кремові стіни, п'ять бань, дзвіниця над входом
    const W = 0xcdb98c, T = 0xe6dcc0, B = 0x2f5a4a, s = [], l = []; s.push(box(17, 1, 24, 0, -0.4, 0, 0x7a766c), box(15, 9, 14, 0, 0.6, -3, W), box(20, 8, 7, 0, 0.6, -3, W), box(15.6, 0.5, 14.6, 0, 9.6, -3, T), box(20.6, 0.45, 7.6, 0, 8.6, -3, T), gable(20.4, 7.4, 1.9, 0, 9, -3, SNOW), box(15.2, 0.3, 14.2, 0, 10.05, -3, SNOW));
    s.push(cyl(3.7, 3.7, 4.6, 0, 10.1, -3, W), cyl(3.95, 3.95, 0.4, 0, 14.6, -3, T), ...dome(3.75, 0, 15, -3, B)); for (const x of [-5.4, 5.4]) for (const z of [-8, 2]) s.push(cyl(1.3, 1.3, 2.8, x, 10.1, z, W), ...dome(1.45, x, 12.9, z, B));
    s.push(box(6, 9, 7, 0, 0.6, 7, W), box(5.4, 6, 5.4, 0, 9.6, 7, W), box(6, 0.5, 6, 0, 15.6, 7, T), box(6.4, 0.45, 7.4, 0, 9.4, 7, T), cyl(2.1, 2.3, 2.4, 0, 16.1, 7, W), ...dome(2.2, 0, 18.5, 7, B), box(4, 0.6, 2, 0, -0.1, 11.2, 0x77736a)); for (const x of [-7.7, 7.7, -2.9, 2.9]) s.push(box(0.5, 8.6, 0.4, x, 0.6, x > 3 || x < -3 ? 4.1 : 10.55, T));
    for (const x of [-5.4, 5.4]) l.push(arch(1.5, 4.6, x, 2.4, 4.03)); for (const x of [-10.02, 10.02]) l.push(arch(1.5, 4.6, x, 2.4, -3, x > 0 ? Math.PI / 2 : -Math.PI / 2)); l.push(arch(1.9, 3.6, 0, 1, 10.53), arch(1.2, 2.8, 0, 11, 9.73), arch(1.2, 2.8, -2.73, 11, 7, -Math.PI / 2), arch(1.2, 2.8, 2.73, 11, 7, Math.PI / 2)); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + 0.39; l.push(arch(0.9, 2.8, Math.sin(a) * 3.73, 11, -3 + Math.cos(a) * 3.73, a)); } L.sobor = { ...pack(s, l), L: 20, D: 22 };
  }
  { // Костел Святого Антонія (зала органної музики): неоготика, дві гострі вежі
    const W = 0xb69c62, T = 0xd9cba4, s = [], l = []; s.push(box(15, 0.8, 32, 0, -0.4, -2, 0x7a766c), box(13, 11, 27, 0, 0.4, -4, W), gable(13.8, 27.6, 7, 0, 11.4, -4, 0x5b3a2e), gable(12.6, 27.7, 6.4, 0, 12.15, -4, SNOW), gable(8, 1.2, 6, 0, 13, 10.4, W), box(8, 13, 1.2, 0, 0.4, 10.4, W));
    for (const e of [-1, 1]) { const x = e * 6; s.push(box(4.8, 21, 4.8, x, 0.4, 9.6, W), box(5.3, 0.5, 5.3, x, 9, 9.6, T), box(5.3, 0.5, 5.3, x, 15, 9.6, T), box(5.3, 0.6, 5.3, x, 21, 9.6, T), paint(new THREE.ConeGeometry(3.3, 12, 4).rotateY(Math.PI / 4).translate(x, 27.6, 9.6), 0x46525a), ...cross(x, 33.4, 9.6, 1.4)); for (const a of [-2, 2]) for (const b of [-2, 2]) s.push(paint(new THREE.ConeGeometry(0.45, 2.6, 4).translate(x + a, 22.9, 9.6 + b), T)); for (const y of [3, 10.4, 16.6]) l.push(arch(1.1, 3.6, x, y, 12.03)); l.push(arch(1.1, 3.6, x + e * 2.43, 16.6, 9.6, e * Math.PI / 2)); for (let k = 0; k < 5; k++) { s.push(box(0.7, 9, 0.9, e * 6.8, 0.4, -15 + k * 4.8, T)); l.push(arch(1.3, 6, e * 6.53, 3, -12.6 + k * 4.8, e * Math.PI / 2)); } }
    l.push(hall('arch', 3.4, 3.4, { geo: new THREE.CircleGeometry(1.7, 24).translate(0, 1.7, 0), v: 1 }).translate(0, 8.3, 11.03), arch(2.4, 5, 0, 0.6, 11.03)); s.push(box(5, 0.5, 2.4, 0, -0.1, 12, 0x77736a)); L.kostel = { ...pack(s, l), L: 17, D: 30 };
  }
  { // Драматичний театр на майдані: білі колони, трикутний фронтон
    const W = 0xb9b2a0, T = 0xe9e5da, s = [], l = []; s.push(box(38, 1.2, 26, 0, -0.4, 0, 0x7d7a72), box(34, 11, 18, 0, 0.8, -2.5, W), box(35, 0.8, 19, 0, 11.8, -2.5, T), box(34.6, 0.3, 18.6, 0, 12.6, -2.5, SNOW), box(18, 6, 10, 0, 12.6, -5, W), box(18.4, 0.4, 10.4, 0, 18.6, -5, SNOW), box(23, 1.3, 5.4, 0, 10.4, 9, T), gable(23.6, 5.6, 3.6, 0, 11.7, 9, T), gable(23.9, 5.8, 3.4, 0, 12.2, 9, SNOW));
    for (let k = 0; k < 8; k++) { const x = -10.2 + k * 20.4 / 7; s.push(cyl(0.5, 0.6, 9.2, x, 0.9, 11, T, 14), box(1.4, 0.4, 1.4, x, 10.05, 11, T), box(1.4, 0.3, 1.4, x, 0.8, 11, T)); } for (let k = 0; k < 4; k++) s.push(box(25 + k * 0.8, 0.22, 0.6, 0, 0.6 - k * 0.24, 12.4 + k * 0.6, 0x8b8880));
    for (let k = 0; k < 5; k++) l.push(plane(2.4, 4, -8.6 + k * 4.3, 3.1, 6.54), plane(2, 2.6, -8.6 + k * 4.3, 7.8, 6.54, { v: 1 })); for (const e of [-1, 1]) for (let k = 0; k < 2; k++) l.push(plane(1.5, 3, e * (13 + k * 2.6), 6.6, 6.54, { v: 1 })); L.theatre = { ...pack(s, l), L: 37, D: 25 };
  }
  { // Універмаг: довгий скляний фасад радянського модернізму
    const s = [box(37, 1, 17, 0, -0.4, 0, 0x7d7a72), box(36, 13, 15, 0, 0.6, -0.5, 0x8d897d), box(36.6, 1.2, 15.8, 0, 13.4, -0.4, 0x5d5a52), box(36.4, 0.35, 15.6, 0, 14.6, -0.4, SNOW), box(37, 0.5, 3, 0, 4.2, 8, 0x5d5a52), box(37, 0.3, 3, 0, 4.7, 8, SNOW)], l = Array.from({ length: 11 }, (_, k) => pane('shop', -15 + k * 3, 2.3, lit, { w: 3, h: 3, lit: true, I: 1.1, room: [3.6, 3.6] }).translate(0, 0, 7.03)); for (let f = 0; f < 3; f++) for (let k = 0; k < 11; k++) { l.push(plane(2.5, 1.9, -15 + k * 3, 6.4 + f * 2.7, 7.03, { lit: (k * 7 + f * 5) % 6 >= 3, I: 0.6 + 0.3 * lit(), room: [4, 3] })); s.push(box(0.25, 8.6, 0.6, -16.5 + k * 3, 5, 7.2, 0xb9b5a8)); } L.store = { ...pack(s, l), L: 37, D: 16 };
  }
  // Пам'ятник на майдані, лави, перила мосту
  L.statue = mergeGeometries([box(3.4, 0.5, 3.4, 0, -0.2, 0, 0x5b5852), box(1.7, 3, 1.7, 0, 0.3, 0, 0x6d2f2a), cyl(0.42, 0.62, 2.1, 0, 3.3, 0, 0x3a4038, 10), cyl(0.34, 0.42, 0.5, 0, 5.3, 0, 0x3a4038, 10), paint(new THREE.SphereGeometry(0.29, 12, 8).translate(0, 6.05, 0), 0x3a4038), box(0.5, 0.12, 0.5, 0, 6.28, 0, SNOW), box(1.0, 0.1, 0.7, 0, 5.72, 0, SNOW)]);
  L.bench = mergeGeometries([bar(1.8, 0.08, 0.5, 0, 0.45, 0, 0x5b452d), bar(1.8, 0.5, 0.06, 0, 0.5, -0.24, 0x5b452d), bar(0.1, 0.5, 0.45, -0.7, 0, 0, 0x33363a), bar(0.1, 0.5, 0.45, 0.7, 0, 0, 0x33363a), bar(1.8, 0.12, 0.5, 0, 0.53, 0.02, SNOW)]);
  L.rail = mergeGeometries([box(40, 0.18, 0.4, 0, 1.0, 0, 0x8d8a82), box(40, 0.12, 0.42, 0, 1.18, 0, SNOW), ...Array.from({ length: 27 }, (_, i) => box(0.28, 1.1, 0.24, -19.5 + i * 1.5, 0, 0, 0x8d8a82)), ...[-19.6, -6.5, 6.5, 19.6].map((x) => box(0.8, 1.7, 0.7, x, 0, 0, 0x7d7a72))]);
  // Двір: гойдалка, грибок, турнік із килимом, смітник, труба газопроводу
  L.yard = mergeGeometries([rod(0.05, 0.05, 2.3, -4, 0, 0, 0xb0382c, 6), rod(0.05, 0.05, 2.3, -1.4, 0, 0, 0xb0382c, 6), bar(2.7, 0.07, 0.07, -2.7, 2.25, 0, 0xb0382c), bar(0.5, 0.05, 0.25, -2.7, 0.55, 0, 0x5b452d), bar(0.02, 1.7, 0.02, -2.9, 0.58, 0, 0x33363a), bar(0.02, 1.7, 0.02, -2.5, 0.58, 0, 0x33363a), rod(0.07, 0.07, 2, 1.4, 0, 0.5, 0xd8c23a, 6), dress(new THREE.ConeGeometry(1.3, 0.7, 10).translate(1.4, 2.3, 0.5), 0xb0382c), dress(new THREE.ConeGeometry(1.25, 0.5, 10).translate(1.4, 2.5, 0.5), SNOW), rod(0.04, 0.04, 1.9, 4, 0, -0.8, 0x4c7a4a, 6), rod(0.04, 0.04, 1.9, 6.2, 0, -0.8, 0x4c7a4a, 6), bar(2.3, 0.05, 0.05, 5.1, 1.85, -0.8, 0x4c7a4a), bar(1.7, 1.5, 0.05, 5.1, 0.35, -0.8, 0x7a2a26), bar(1.2, 0.2, 1.2, 1.4, 0, 0.5, 0x5b452d)]);
  L.bins = mergeGeometries([0, 1, 2].flatMap((i) => [box(1.2, 1.15, 0.9, i * 1.35 - 1.35, 0.1, 0, [0x3a5a44, 0x4a4f55, 0x3a5a44][i]), box(1.25, 0.16, 0.95, i * 1.35 - 1.35, 1.25, 0, SNOW)]).concat([box(4.6, 1.5, 0.1, 0, 0, -0.75, 0x77746d)]));
  L.gate = mergeGeometries([box(0.7, 3.2, 0.7, -4.3, -0.2, 0, 0x8a5a38), box(0.7, 3.2, 0.7, 4.3, -0.2, 0, 0x8a5a38), box(0.9, 0.25, 0.9, -4.3, 3, 0, SNOW), box(0.9, 0.25, 0.9, 4.3, 3, 0, SNOW), box(9.4, 0.5, 0.3, 0, 4, 0, 0x33363a), box(0.12, 1.2, 0.12, -4.3, 3, 0, 0x33363a), box(0.12, 1.2, 0.12, 4.3, 3, 0, 0x33363a)]);
  return L;
}

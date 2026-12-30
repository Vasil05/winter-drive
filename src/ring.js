// Велике кільце на в'їзді в Рівне: стела на пагорбі, ліхтарі навколо, щити з напрямками. Дорогу й рух рахують net.js і traffic.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { height, roadDX } from './road.js';
import { at, ringC, ARMS, byName } from './net.js';
import { ctex, canvas } from './textures.js';
import { PROP, SNOW, block, paint, propMaterial } from './props.js';

const FONT = '"Arial Narrow", Arial, sans-serif';
const box = block, cyl = (a, b, h, x, y, z, c, s = 10) => paint(new THREE.CylinderGeometry(a, b, h, s).translate(x, y, z), c);
const disc = () => ctex(canvas(256, 256, (g) => { g.fillStyle = '#eef1f4'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill(); g.fillStyle = '#0f4a9c'; g.beginPath(); g.arc(128, 128, 116, 0, 7); g.fill(); g.strokeStyle = g.fillStyle = '#eef1f4'; g.lineWidth = 20; for (let k = 0; k < 3; k++) { const a = k * 2.094 - 1.2; g.beginPath(); g.arc(128, 128, 62, a, a - 1.5, true); g.stroke(); const e = a - 1.62, x = 128 + 62 * Math.cos(e), y = 128 + 62 * Math.sin(e), t = e - Math.PI / 2; g.beginPath(); g.moveTo(x + Math.cos(t) * 26, y + Math.sin(t) * 26); g.lineTo(x + Math.cos(e) * 27, y + Math.sin(e) * 27); g.lineTo(x - Math.cos(e) * 27, y - Math.sin(e) * 27); g.fill(); } }));
const giveWay = () => ctex(canvas(256, 256, (g) => { const t = (m, c) => { g.fillStyle = g.strokeStyle = c; g.lineJoin = 'round'; g.lineWidth = 18; g.beginPath(); g.moveTo(22 + m * 1.7, 30 + m); g.lineTo(234 - m * 1.7, 30 + m); g.lineTo(128, 218 - m * 2); g.closePath(); g.fill(); g.stroke(); }; t(0, '#c4161c'); t(22, '#eef0f2'); }));
// Покажчик біля з'їзду: куди веде цей виїзд
const board = (a, b) => ctex(canvas(768, 256, (g, w, h) => { g.fillStyle = '#f2f5f8'; g.fillRect(0, 0, w, h); g.fillStyle = '#0f4a9c'; g.fillRect(10, 10, w - 20, h - 20); g.fillStyle = '#f2f5f8'; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = 108; do { g.font = `700 ${s}px ${FONT}`; s -= 4; } while (g.measureText(a).width > w - 170); g.fillText(a, w / 2 - 50, 88); g.font = `600 62px ${FONT}`; g.fillText(b, w / 2 - 50, 186); g.save(); g.translate(w - 80, h / 2); g.rotate(0.8); g.beginPath(); g.moveTo(0, -60); g.lineTo(44, 0); g.lineTo(16, 0); g.lineTo(16, 56); g.lineTo(-16, 56); g.lineTo(-16, 0); g.lineTo(-44, 0); g.fill(); g.restore(); }));
const WHERE = [['Мости', 'дачі, 1 км'], ['Обʼїзна', 'ралійна траса'], ['Рівне', 'центр, Соборна'], ['Траса', 'тунель, перевал']];
const name = () => ctex(canvas(1024, 256, (g, w, h) => { g.fillStyle = '#8b2a22'; g.fillRect(0, 0, w, h); for (let k = 0; k < 500; k++) { g.fillStyle = `rgba(${k % 2 ? '255,220,190' : '30,5,0'},.06)`; g.fillRect(Math.random() * w, Math.random() * h, 26, 5); } g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 214px ${FONT}`; g.fillStyle = '#2a0d0a'; g.fillText('РІВНЕ', w / 2 + 7, h / 2 + 18); g.fillStyle = '#f4ead2'; g.fillText('РІВНЕ', w / 2, h / 2 + 11); }));
const year = () => ctex(canvas(256, 128, (g, w, h) => { g.fillStyle = '#c9c2b2'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 104px ${FONT}`; g.fillStyle = '#5a1c17'; g.fillText('1283', w / 2, h / 2 + 7); }));

export class Ring {
  constructor(town) {
    this.town = town; const lam = (o) => new THREE.MeshLambertMaterial(o), lit = (map, k) => lam({ map, emissiveMap: map, emissive: new THREE.Color(k, k, k), side: THREE.DoubleSide });
    // Стела радянських часів: бетонний клин і цегляна стінка з назвою, підсвічені знизу
    this.stele = mergeGeometries([box(9.4, 0.7, 2.2, 0, 0.25, 0, 0x77736a), box(8.4, 2.3, 0.6, 0, 1.75, 0, 0x7c2720, PROP.brick), box(1.5, 9, 0.9, -3.1, 4.4, -0.8, 0xa7a296), box(0.8, 6.6, 0.8, -4.7, 3.2, -0.8, 0x928d82), box(8.4, 0.18, 0.7, 0, 2.99, 0, SNOW), box(1.55, 0.2, 0.95, -3.1, 8.98, -0.8, SNOW), box(0.85, 0.18, 0.85, -4.7, 6.58, -0.8, SNOW), box(9.5, 0.14, 2.3, 0, 0.65, 0, SNOW), ...[-2.2, 0, 2.2].flatMap((x) => [box(0.35, 0.22, 0.3, x, 0.75, 1.9, 0x33363a), box(0.35, 0.22, 0.3, x, 0.75, -1.9, 0x33363a)])]);
    this.gName = mergeGeometries([new THREE.PlaneGeometry(7.6, 1.9).translate(0, 1.8, 0.32), new THREE.PlaneGeometry(7.6, 1.9).rotateY(Math.PI).translate(0, 1.8, -0.32)]); this.mName = lit(name(), 0.75);
    this.gYear = mergeGeometries([new THREE.PlaneGeometry(1.4, 0.7).translate(-3.1, 7.6, -0.34), new THREE.PlaneGeometry(1.4, 0.7).rotateY(Math.PI).translate(-3.1, 7.6, -1.26)]); this.mYear = lit(year(), 0.5);
    this.gBoard = new THREE.PlaneGeometry(3.9, 1.3).translate(0, 2.7, 0.06); this.mBoard = WHERE.map(([a, b]) => lit(board(a, b), 0.12)); this.posts = mergeGeometries([cyl(0.06, 0.06, 3.7, -1.4, 1.5, 0, 0x8a8f94, 6), cyl(0.06, 0.06, 3.7, 1.4, 1.5, 0, 0x8a8f94, 6), box(4, 1.4, 0.05, 0, 2.7, 0, 0x6d7276), box(4, 0.12, 0.2, 0, 3.44, 0, SNOW)]);
    this.gDisc = new THREE.CircleGeometry(0.42, 24); this.gWay = new THREE.PlaneGeometry(0.95, 0.95); this.mDisc = lam({ map: disc(), side: THREE.DoubleSide, emissive: 0x0a0a0a }); this.mWay = lam({ map: giveWay(), alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0x0a0a0a }); this.pole = cyl(0.035, 0.035, 3.2, 0, 1.3, 0, 0x8a8f94, 6);
    this.chev = mergeGeometries([0, 1, 2, 3].map((i) => box(0.42, 0.62, 0.05, (i - 1.5) * 0.44, 0.75, 0, i % 2 ? 0xe9ecef : 0xb3191d)));
  }
  build(W, c) {
    const own = new Map(), [cx, cz] = ringC(), D = this.town.det, ring = byName['Кільце'], put = (geo, mat, x, z, ry, sh = true, dy = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, height(x, z) + dy, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = sh; c.group.add(m); return m; }, ob = (x, z, r) => c.obs.push([x, z, r]);
    const f = Math.atan(roadDX(cz)) + Math.PI; for (const [g, m, s] of [[this.stele, D, true], [this.gName, this.mName], [this.gYear, this.mYear]]) put(g, m, cx, cz, f, !!s, -0.2); for (let a = -4; a <= 4; a += 1.6) ob(cx + Math.cos(f) * a, cz - Math.sin(f) * a, 1);
    for (const [k, m] of W.trees.spruceB.parts.entries()) for (const [a, R] of [[1.2, 13], [2.6, 15], [4.1, 12], [5.5, 14]]) { const x = cx + Math.sin(a) * R, z = cz + Math.cos(a) * R; put(m[0], m[1], x, z, a, true, -0.1).scale.setScalar(0.6 + 0.08 * a); if (!k) ob(x, z, 0.2); }
    // ліхтарі: на острові світять назовні, ще по одному між з'їздами
    const lamp = (x, z, ry) => { put(this.town.lampPost, D, x, z, ry); const m = put(this.town.lampGlow, this.town.mSod, x, z, ry, false); ob(x, z, 0.17); W.lamps.push({ c, x: x - Math.cos(ry) * 2.6, y: m.position.y + 8.3, z: z + Math.sin(ry) * 2.6, sod: true }); };
    for (let k = 0; k < 8; k++) { const q = at(ring, ring.len * (k + 0.5) / 8, 6.2), l = Math.hypot(q.x - cx, q.z - cz); lamp(q.x, q.z, Math.atan2((q.z - cz) / l, -(q.x - cx) / l)); }
    for (const A of ARMS) {
      const e = at(ring, A.si - 1, 6.4); { const q = at(A.in, A.in.len * 0.62), dx = q.x - at(A.in, A.in.len * 0.35).x, dz = q.z - at(A.in, A.in.len * 0.35).z, y = Math.atan2(-dx, -dz), m = put(this.chev, D, e.x, e.z, y); void m; ob(e.x, e.z, 0.5); }
      { const s = A.in.len - 13, q = at(A.in, s, -4.1), y = q.yaw + Math.PI; put(this.pole, D, q.x, q.z, 0); for (const [g, m, h] of [[this.gWay, this.mWay, 2.65], [this.gDisc, this.mDisc, 1.85]]) { const o = put(g, m, q.x, q.z, y, false, h); o.position.x += Math.sin(y) * 0.05; o.position.z += Math.cos(y) * 0.05; } ob(q.x, q.z, 0.06); }
      { const q = at(A.out, 11, -5.2), v = at(ring, A.so - 14), y = Math.atan2(v.x - q.x, v.z - q.z); put(this.posts, D, q.x, q.z, y); put(this.gBoard, this.mBoard[A.q], q.x, q.z, y, false); for (const d of [-1.4, 1.4]) ob(q.x + Math.cos(y) * d, q.z - Math.sin(y) * d, 0.1); }
    }
    // Нерухомі речі з одного матеріалу зливаємо в одну сітку: на під'їзді до кільця відеокарта й так має найбільше роботи
    for (const m of [...c.group.children]) if (m.isMesh && !m.isInstancedMesh && (m.material === D || m.material === this.town.mSod)) { const k = m.material.id * 2 + +m.castShadow; own.set(k, [...(own.get(k) ?? []), m]); }
    for (const L of own.values()) { if (L.length < 2) continue; const g = mergeGeometries(L.map((m) => { m.updateMatrix(); const q = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); q.applyMatrix4(m.matrix.clone().premultiply(new THREE.Matrix4().makeTranslation(-cx, 0, -cz))); return q; })); if (!g) { console.warn('ring.js: сітки не зливаються'); continue; }
      const o = new THREE.Mesh(g, L[0].material); o.position.set(cx, 0, cz); o.castShadow = L[0].castShadow; o.receiveShadow = L[0].receiveShadow; c.group.remove(...L); c.group.add(o); c.own.push(g); }
  }
}

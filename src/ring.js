// Кільце на в'їзді в місто: стела на острові, ліхтарі навколо, знаки й щит-схема. Рельєф і шляхи рахує road.js, рух — traffic.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { height, ringC, ringXZ, roadDX } from './road.js';
import { ctex, canvas } from './textures.js';

const FONT = '"Arial Narrow", Arial, sans-serif', SNOW = 0xdfe8f2;
const paint = (g, c) => { if (g.index) g = g.toNonIndexed(); const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c), cyl = (a, b, h, x, y, z, c, s = 10) => paint(new THREE.CylinderGeometry(a, b, h, s).translate(x, y, z), c);
const disc = () => ctex(canvas(256, 256, (g) => { g.fillStyle = '#eef1f4'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill(); g.fillStyle = '#0f4a9c'; g.beginPath(); g.arc(128, 128, 116, 0, 7); g.fill(); g.strokeStyle = g.fillStyle = '#eef1f4'; g.lineWidth = 20; for (let k = 0; k < 3; k++) { const a = k * 2.094 - 1.2; g.beginPath(); g.arc(128, 128, 62, a, a - 1.5, true); g.stroke(); const e = a - 1.62, x = 128 + 62 * Math.cos(e), y = 128 + 62 * Math.sin(e), t = e - Math.PI / 2; g.beginPath(); g.moveTo(x + Math.cos(t) * 26, y + Math.sin(t) * 26); g.lineTo(x + Math.cos(e) * 27, y + Math.sin(e) * 27); g.lineTo(x - Math.cos(e) * 27, y - Math.sin(e) * 27); g.fill(); } }));
const giveWay = () => ctex(canvas(256, 256, (g) => { const t = (m, c) => { g.fillStyle = g.strokeStyle = c; g.lineJoin = 'round'; g.lineWidth = 18; g.beginPath(); g.moveTo(22 + m * 1.7, 30 + m); g.lineTo(234 - m * 1.7, 30 + m); g.lineTo(128, 218 - m * 2); g.closePath(); g.fill(); g.stroke(); }; t(0, '#c4161c'); t(22, '#eef0f2'); }));
// Щит-схема: кільце, прямо Рівне, ліворуч Луцьк, праворуч Здолбунів
const board = () => ctex(canvas(1024, 640, (g, w, h) => {
  g.fillStyle = '#f2f5f8'; g.fillRect(0, 0, w, h); g.fillStyle = '#0f4a9c'; g.fillRect(12, 12, w - 24, h - 24); g.strokeStyle = g.fillStyle = '#f2f5f8'; const x = w / 2, y = 380; g.lineWidth = 34; g.beginPath(); g.arc(x, y, 82, 0, 7); g.stroke(); for (const [a, b, c, d] of [[x, y + 82, x, h - 30], [x, y - 82, x, 190], [x - 82, y, x - 190, y], [x + 82, y, x + 190, y]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
  for (const [a, b, r] of [[x, 150, 0], [x - 232, y, -1], [x + 232, y, 1]]) { g.save(); g.translate(a, b); g.rotate(r * Math.PI / 2); g.beginPath(); g.moveTo(0, -8); g.lineTo(44, 48); g.lineTo(-44, 48); g.fill(); g.restore(); }
  g.textAlign = 'center'; g.font = `700 104px ${FONT}`; g.fillText('РІВНЕ', x, 122); g.font = `700 76px ${FONT}`; g.fillText('Луцьк', 170, 310); g.fillText('Здолбунів', w - 182, 310); g.font = `600 58px ${FONT}`; g.fillText('70', 170, 480); g.fillText('12', w - 182, 480);
}));
const name = () => ctex(canvas(1024, 256, (g, w, h) => { g.fillStyle = '#8b2a22'; g.fillRect(0, 0, w, h); for (let k = 0; k < 500; k++) { g.fillStyle = `rgba(${k % 2 ? '255,220,190' : '30,5,0'},.06)`; g.fillRect(Math.random() * w, Math.random() * h, 26, 5); } g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 214px ${FONT}`; g.fillStyle = '#2a0d0a'; g.fillText('РІВНЕ', w / 2 + 7, h / 2 + 18); g.fillStyle = '#f4ead2'; g.fillText('РІВНЕ', w / 2, h / 2 + 11); }));
const year = () => ctex(canvas(256, 128, (g, w, h) => { g.fillStyle = '#c9c2b2'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 104px ${FONT}`; g.fillStyle = '#5a1c17'; g.fillText('1283', w / 2, h / 2 + 7); }));

export class Ring {
  constructor(town) {
    this.town = town; const lam = (o) => new THREE.MeshLambertMaterial(o), lit = (map, k) => lam({ map, emissiveMap: map, emissive: new THREE.Color(k, k, k), side: THREE.DoubleSide });
    // Стела радянських часів: бетонний клин і цегляна стінка з назвою, підсвічені знизу
    this.stele = mergeGeometries([box(9.4, 0.7, 2.2, 0, 0.25, 0, 0x77736a), box(8.4, 2.3, 0.6, 0, 1.75, 0, 0x7c2720), box(1.5, 9, 0.9, -3.1, 4.4, -0.8, 0xa7a296), box(0.8, 6.6, 0.8, -4.7, 3.2, -0.8, 0x928d82), box(8.4, 0.18, 0.7, 0, 2.99, 0, SNOW), box(1.55, 0.2, 0.95, -3.1, 8.98, -0.8, SNOW), box(0.85, 0.18, 0.85, -4.7, 6.58, -0.8, SNOW), box(9.5, 0.14, 2.3, 0, 0.65, 0, SNOW), ...[-2.2, 0, 2.2].flatMap((x) => [box(0.35, 0.22, 0.3, x, 0.75, 1.9, 0x33363a), box(0.35, 0.22, 0.3, x, 0.75, -1.9, 0x33363a)])]);
    this.gName = mergeGeometries([new THREE.PlaneGeometry(7.6, 1.9).translate(0, 1.8, 0.32), new THREE.PlaneGeometry(7.6, 1.9).rotateY(Math.PI).translate(0, 1.8, -0.32)]); this.mName = lit(name(), 0.75);
    this.gYear = mergeGeometries([new THREE.PlaneGeometry(1.4, 0.7).translate(-3.1, 7.6, -0.34), new THREE.PlaneGeometry(1.4, 0.7).rotateY(Math.PI).translate(-3.1, 7.6, -1.26)]); this.mYear = lit(year(), 0.5);
    this.gBoard = new THREE.PlaneGeometry(4.6, 2.9).translate(0, 3.3, 0.06); this.mBoard = lit(board(), 0.1); this.posts = mergeGeometries([cyl(0.06, 0.06, 4.8, -1.7, 2.3, 0, 0x8a8f94, 6), cyl(0.06, 0.06, 4.8, 1.7, 2.3, 0, 0x8a8f94, 6), box(4.7, 3.0, 0.05, 0, 3.3, 0, 0x6d7276), box(4.7, 0.12, 0.2, 0, 4.86, 0, SNOW)]);
    this.gDisc = new THREE.CircleGeometry(0.42, 24); this.gWay = new THREE.PlaneGeometry(0.95, 0.95); this.mDisc = lam({ map: disc(), side: THREE.DoubleSide, emissive: 0x0a0a0a }); this.mWay = lam({ map: giveWay(), alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0x0a0a0a }); this.pole = cyl(0.035, 0.035, 3.2, 0, 1.3, 0, 0x8a8f94, 6);
    this.chev = mergeGeometries([0, 1, 2, 3].map((i) => box(0.42, 0.62, 0.05, (i - 1.5) * 0.44, 0.75, 0, i % 2 ? 0xe9ecef : 0xb3191d)));
  }
  build(W, c, z0, sign) {
    const C = ringC(z0 + 20), put = (geo, mat, p, ry, sh = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.y = ry; m.castShadow = m.receiveShadow = sh; c.group.add(m); return m; }, D = this.town.det, y0 = Math.atan(roadDX(C));
    const at = (u, t) => { const [x, z] = ringXZ(u, t, C); return z >= z0 && z < z0 + 40 ? [x, height(x, z), z] : null; }; let p;
    if ((p = at(0, 0))) { const f = y0 + Math.PI; p[1] -= 0.15; put(this.stele, D, p, f); put(this.gName, this.mName, p, f, false); put(this.gYear, this.mYear, p, f, false); const s = Math.sin(f), k = Math.cos(f); for (let a = -4; a <= 4; a += 1.6) c.obs.push([p[0] + k * a, p[2] - s * a, 1]); }
    // ліхтарі: по одному між виїздами, світять на кільце
    for (let q = 0; q < 4; q++) { const a = (45 + q * 90) * Math.PI / 180, R = 20.2; if (!(p = at(R * Math.cos(a), R * Math.sin(a)))) continue; const o = ringXZ(0, 0, C), ry = Math.atan2(p[0] - o[0], p[2] - o[1]) - Math.PI / 2; put(this.town.lampPost, D, p, ry); put(this.town.lampGlow, this.town.mSod, p, ry, false); c.obs.push([p[0], p[2], 0.17]); const L = Math.hypot(p[0] - o[0], p[2] - o[1]); W.lamps.push({ c, x: p[0] + (o[0] - p[0]) / L * 2.6, y: p[1] + 8.3, z: p[2] + (o[1] - p[2]) / L * 2.6, sod: true }); }
    // перед в'їздами «Дати дорогу» й «Рух по колу»; на острові навпроти — смугасті щитки
    for (let q = 0; q < 4; q++) { const rot = (u, t) => [[u, t], [-t, u], [-u, -t], [t, -u]][q], ry = y0 + Math.PI - q * Math.PI / 2;
      if ((p = at(...rot(-5.3, -25)))) { put(this.pole, D, p, 0); const m = put(this.gWay, this.mWay, [p[0], p[1] + 2.65, p[2]], ry, false), n = put(this.gDisc, this.mDisc, [p[0], p[1] + 1.85, p[2]], ry, false); for (const k of [m, n]) { k.position.x += Math.sin(ry) * 0.05; k.position.z += Math.cos(ry) * 0.05; } c.obs.push([p[0], p[2], 0.06]); }
      if ((p = at(...rot(-1.68, -8.4)))) { put(this.chev, D, p, ry); c.obs.push([p[0], p[2], 0.5]); } }
    if ((p = at(-6.6, -62))) { const ry = y0 + Math.PI - 0.12; put(this.posts, D, p, ry); put(this.gBoard, this.mBoard, p, ry, false); const s = Math.sin(ry), k = Math.cos(ry); for (const a of [-1.7, 1.7]) c.obs.push([p[0] + k * a, p[2] - s * a, 0.1]); }
  }
}

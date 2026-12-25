// Місто 90-х: панельки, гастроном, кіоски, гаражі, зупинка, світлофори, ялинка, тролейбусні дроти. Припарковані машини малює fleet.js.
// Стоїть на тій самій трасі; де саме, вирішує city(z) у road.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { height, roadDX, toWorldX, city, signal, CITY_PERIOD, CITY_Z } from './road.js';
import { FLEET, PAINTS } from './fleet.js';
import { rng, hash2, noise2 } from './noise.js';
import { ctex, canvas } from './textures.js';

const BAY = 3, FLOOR = 2.8, NB = 8, NF = 8, FONT = '"Arial Narrow", Arial, sans-serif';
export const CITY_NAME = 'Зорянськ';
const wrap = (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
// Фасад: 8 прольотів × 8 поверхів. Повертає пару: колір і те, що світиться
function facade(kind) {
  const S = 128, draw = (glow) => canvas(NB * S, NF * S, (g, w, h) => {
    const r = rng(kind * 77 + 5), base = [[128, 122, 112], [112, 84, 68], [118, 124, 128]][kind]; g.fillStyle = glow ? '#000' : `rgb(${base})`; g.fillRect(0, 0, w, h);
    if (!glow) {
      if (kind === 1) for (let y = 0; y < h; y += 8) for (let x = (y / 8 % 2) * 9; x < w; x += 18) { const k = r() * 34 - 17; g.fillStyle = `rgb(${base.map((c) => c + k)})`; g.fillRect(x, y, 17, 7); }
      else for (let f = 0; f < NF; f++) for (let b = 0; b < NB; b++) { const k = r() * 16 - 8; g.fillStyle = `rgb(${base.map((c) => c + k)})`; g.fillRect(b * S, f * S, S, S); g.fillStyle = 'rgba(30,28,26,.8)'; g.fillRect(b * S, f * S, S, 3); g.fillRect(b * S, f * S, 3, S); if (kind === 2 && b % 4 < 2) { g.fillStyle = 'rgba(48,88,120,.55)'; g.fillRect(b * S + 3, f * S + 96, S - 3, 32); } }
      for (let k = 0; k < 90; k++) { const x = r() * w, y = r() * h, q = g.createLinearGradient(0, y, 0, y + 170); q.addColorStop(0, 'rgba(20,18,16,.28)'); q.addColorStop(1, 'rgba(20,18,16,0)'); g.fillStyle = q; g.fillRect(x, y, 3 + r() * 14, 170); }
    }
    const q = rng(kind * 131 + 9);
    for (let f = 0; f < NF; f++) for (let b = 0; b < NB; b++) {
      const stair = b % 4 === 3, x = b * S + (stair ? 40 : 22), y = f * S + (stair ? 58 : 34), W = stair ? 48 : 84, H = stair ? 46 : 62, on = q() < (stair ? 0.75 : 0.36), hue = q(), cur = q(), dim = 0.45 + 0.55 * q();
      if (!glow) { g.fillStyle = '#cfccc2'; g.fillRect(x - 4, y - 4, W + 8, H + 8); g.fillStyle = '#0c1016'; g.fillRect(x, y, W, H); }
      if (on) {
        const c = stair ? [214, 190, 120] : hue < 0.62 ? [255, 190, 104] : hue < 0.8 ? [255, 222, 168] : hue < 0.9 ? [120, 160, 255] : [255, 140, 90]; g.fillStyle = `rgb(${c.map((v) => v * dim)})`; g.fillRect(x, y, W, H);
        g.fillStyle = `rgba(60,24,10,${0.25 + cur * 0.4})`; if (!stair) { g.fillRect(x, y, W * 0.22, H); g.fillRect(x + W * 0.78, y, W * 0.22, H); if (cur > 0.6) { g.fillStyle = 'rgba(20,14,8,.75)'; g.beginPath(); g.arc(x + W * 0.45, y + H - 14, 9, 0, 7); g.rect(x + W * 0.36, y + H - 8, 16, 8); g.fill(); } if (hue < 0.62 && cur < 0.5) { g.fillStyle = 'rgba(255,244,214,.9)'; g.beginPath(); g.arc(x + W / 2, y + 13, 6, 0, 7); g.fill(); } }
      }
      g.fillStyle = glow ? '#000' : '#b9b6ac'; g.fillRect(x + W * (stair ? 0.48 : 0.62), y, 4, H); if (!stair) g.fillRect(x + W * 0.62, y + H * 0.3, W * 0.38, 3);
    }
  });
  return [draw(false), draw(true)].map((c) => wrap(ctex(c)));
}
function neon(text, color, w = 512, h = 96) { // вивіска: світні літери на темному коробі
  return ctex(canvas(w, h, (g) => { g.fillStyle = '#05060a'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; let s = h * 0.8; do { g.font = `700 ${s}px ${FONT}`; s -= 3; } while (g.measureText(text).width > w - 36); g.shadowColor = color; g.shadowBlur = 16; g.fillStyle = color; g.fillText(text, w / 2, h / 2 + 3); g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.55)'; g.fillText(text, w / 2, h / 2 + 3); }));
}
const shopGlass = () => ctex(canvas(1024, 192, (g, w, h) => { const r = rng(8); g.fillStyle = '#d8b878'; g.fillRect(0, 0, w, h); for (let y = 40; y < h; y += 44) { g.fillStyle = '#6d5230'; g.fillRect(0, y + 30, w, 6); for (let x = 4; x < w; x += 12 + r() * 10) { g.fillStyle = `hsl(${r() * 360},45%,${28 + r() * 34}%)`; const k = 14 + r() * 16; g.fillRect(x, y + 30 - k, 8 + r() * 6, k); } } const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(255,240,200,.35)'); q.addColorStop(1, 'rgba(40,20,5,.45)'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.fillStyle = '#15100b'; for (let x = 0; x <= w; x += 128) g.fillRect(x - 4, 0, 8, h); g.fillRect(0, 0, w, 8); }));
const kioskTex = () => ctex(canvas(256, 192, (g, w, h) => { const r = rng(21); g.fillStyle = '#ffdf9a'; g.fillRect(0, 0, w, h); for (let y = 0; y < 5; y++) for (let x = 0; x < 13; x++) { if (y === 3 && x > 4 && x < 8) continue; g.fillStyle = `hsl(${Math.floor(r() * 12) * 30},70%,${30 + r() * 30}%)`; g.fillRect(6 + x * 19, 8 + y * 37, 14, 27); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(8 + x * 19, 16 + y * 37, 10, 6); } g.strokeStyle = '#20160c'; g.lineWidth = 5; for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } g.strokeStyle = 'rgba(20,20,20,.75)'; g.lineWidth = 2; for (let x = -h; x < w; x += 20) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.moveTo(x + h, 0); g.lineTo(x, h); g.stroke(); } }));
const fenceTex = (text, col) => wrap(ctex(canvas(1024, 256, (g, w, h) => { const r = rng(12); g.fillStyle = '#77746d'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 64) for (let y = 0; y < h; y += 64) { g.fillStyle = '#8c8981'; g.beginPath(); g.moveTo(x + 32, y + 4); g.lineTo(x + 60, y + 32); g.lineTo(x + 32, y + 32); g.fill(); g.fillStyle = '#5b5852'; g.beginPath(); g.moveTo(x + 32, y + 60); g.lineTo(x + 4, y + 32); g.lineTo(x + 32, y + 32); g.fill(); } for (let k = 0; k < 40; k++) { g.fillStyle = 'rgba(20,18,15,.13)'; g.fillRect(r() * w, 0, 5 + r() * 20, h); } for (const x of [0, w / 2]) { g.fillStyle = '#2b2926'; g.fillRect(x, 0, 7, h); } if (text) { g.save(); g.translate(w / 2, h * 0.6); g.rotate(-0.04); g.font = `italic 700 120px ${FONT}`; g.textAlign = 'center'; g.fillStyle = col; g.fillText(text, 0, 24); g.restore(); } })));
const plate = (l1, l2) => ctex(canvas(512, 256, (g, w, h) => { g.fillStyle = '#d9d2bd'; g.fillRect(0, 0, w, h); g.fillStyle = '#a3261f'; g.fillRect(0, 0, w, 78); g.textAlign = 'center'; g.fillStyle = '#fff6e2'; g.font = `700 58px ${FONT}`; g.fillText(l1, w / 2, 60); g.fillStyle = '#1b2f63'; let s = 104; do { g.font = `700 ${s}px ${FONT}`; s -= 4; } while (g.measureText(l2).width > w - 40); g.fillText(l2, w / 2, 196); }));

const paint = (g, c) => { if (g.index) g = g.toNonIndexed(); const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, d, x, y, z, c = 0xffffff) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const cyl = (r0, r1, h, x, y, z, c, s = 8) => paint(new THREE.CylinderGeometry(r0, r1, h, s).translate(x, y, z), c);
const SNOW = 0xdfe8f2;
const quad = (w, h, x, y, z, ry = 0) => new THREE.PlaneGeometry(w, h).rotateY(ry).translate(x, y, z);
// Шапка снігу: м'яка, з нерівним верхом
const cap = (w, h, d, x, y, z, s = 1) => { const g = new THREE.BoxGeometry(w, h, d, Math.max(8, Math.min(24, w * 2 | 0)), 1, Math.max(8, Math.min(12, d * 2 | 0))), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { const e = Math.min(1, (w / 2 - Math.abs(p.getX(i))) / 0.3, (d / 2 - Math.abs(p.getZ(i))) / 0.3); p.setY(i, h * (0.1 + 0.4 * Math.sqrt(Math.max(0, e))) + (noise2(p.getX(i) + s * 7, p.getZ(i)) - 0.5) * h * 0.4); } g.computeVertexNormals(); return paint(g.translate(x, y + h / 2, z), SNOW); };

// Панелька: локально x уздовж фасаду, +z до вулиці
function block(L, floors, D, seed) {
  const r = rng(seed), H = floors * FLOOR + 0.9, off = Math.floor(r() * NB) / NB, fo = Math.floor(r() * NF) / NF, w = [], det = [], bays = Math.round(L / BAY);
  const face = (len, z, ry, x = 0) => { const g = new THREE.PlaneGeometry(len, floors * FLOOR), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * Math.round(len / BAY) / NB + off + (ry ? 0.375 : 0), u.getY(i) * floors / NF + fo); return g.rotateY(ry).translate(x, 0.9 + floors * FLOOR / 2, z); };
  w.push(face(L, D / 2, 0), face(L, -D / 2, Math.PI), face(D, 0, Math.PI / 2, L / 2), face(D, 0, -Math.PI / 2, -L / 2));
  det.push(box(L + 0.1, 1.0, D + 0.1, 0, 0.4, 0, 0x4a4640), box(L + 0.5, 0.35, D + 0.5, 0, H + 0.15, 0, 0x55504a), cap(L + 0.5, 0.45, D + 0.5, 0, H + 0.3, 0, seed));
  for (let b = 0; b < bays; b++) { const col = (b + Math.round(off * NB)) % 4, x = (b + 0.5) * BAY - L / 2;
    if (col === 3) { det.push(box(2.6, 0.18, 1.7, x, 2.75, D / 2 + 0.85, 0x5b564f), cap(2.6, 0.3, 1.7, x, 2.84, D / 2 + 0.85, b), box(1.15, 2.1, 0.08, x, 1.25, D / 2 + 0.05, 0x3a2a1e), box(2.4, 0.3, 1.6, x, 0.1, D / 2 + 0.8, 0x6a665e)); }
    else if (col === 1) for (let f = 1; f < floors; f++) { const y = 0.9 + f * FLOOR, k = r(); det.push(box(2.7, 0.12, 0.95, x, y, D / 2 + 0.47, 0x6d6860), box(2.7, 0.95, 0.06, x, y + 0.5, D / 2 + 0.94, k < 0.3 ? 0x4f6a5a : k < 0.55 ? 0x6b5a3c : 0x7f7a70), cap(2.7, 0.14, 0.22, x, y + 0.98, D / 2 + 0.9, f)); if (k > 0.72) det.push(box(2.6, 1.3, 0.05, x, y + 1.6, D / 2 + 0.93, 0x1a222b)); }
  }
  for (let k = 0; k < 5; k++) { const x = (r() - 0.5) * L * 0.8; det.push(cyl(0.02, 0.02, 2.6, x, H + 1.6, 0, 0x33363a, 4), box(1.1, 0.03, 0.03, x, H + 2.7, 0, 0x33363a), box(0.8, 0.03, 0.03, x, H + 2.35, 0, 0x33363a)); }
  return { L, D, H, wall: mergeGeometries(w), det: mergeGeometries(det) };
}
export class City {
  constructor() {
    const std = (o) => new THREE.MeshLambertMaterial(o);
    this.fac = [0, 1, 2].map((k) => { const [m, e] = facade(k); return std({ map: m, emissiveMap: e, emissive: new THREE.Color(1.05, 0.95, 0.8) }); });
    this.det = std({ vertexColors: true });
    this.low = [block(36, 5, 11, 3), block(36, 5, 11, 8), block(24, 5, 11, 15)]; this.tall = [block(36, 9, 12, 21), block(24, 9, 14, 34)];
    const glow = (t, k = 1) => new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(k, k, k) });
    this.shopM = glow(shopGlass(), 1.15); this.kioskM = glow(kioskTex(), 1.1);
    this.signs = [['ГАСТРОНОМ', '#ff4a34'], ['УНІВЕРМАГ', '#4fd0ff'], ['ПРОДУКТИ', '#4dff9a'], ['ПЕРУКАРНЯ', '#ff7ad1'], ['ВІДЕО · ПРОКАТ', '#ffd24a'], ['АПТЕКА', '#59ff7e'], ['ОБМІН ВАЛЮТ  $ DM', '#ffb03a']].map(([t, c]) => glow(neon(t, c), 1.9));
    this.sick = this.signs[0].clone(); // у цій вивісці помирає трансформатор
    this.kSigns = ['КІОСК', 'ТЮТЮН', 'ЖУЙКА · КОЛА', 'КВІТИ'].map((t, i) => glow(neon(t, ['#ffd24a', '#ff6a4a', '#7ad8ff', '#ff8ad0'][i], 256, 64), 1.5));
    this.fences = [std({ map: fenceTex('', '') }), std({ map: fenceTex('ДИНАМО', '#24408e') }), std({ map: fenceTex('Оля + Сергій', '#a8312a') })];
    this.gFence = quad(24, 2.4, 0, 1.1, 0); this.gFenceTop = mergeGeometries([box(24, 2.4, 0.12, 0, 1.1, -0.07, 0x6b6862), cap(24, 0.14, 0.26, 0, 2.3, -0.05, 4)]);
    // Гастроном: низька скляна коробка
    this.shop = mergeGeometries([box(20, 4.2, 10, 0, 2.1, 0, 0x6d675d), box(20.6, 0.4, 11.4, 0, 4.3, 0.4, 0x4d4943), cap(20.6, 0.45, 11.4, 0, 4.5, 0.4, 2), box(20, 0.5, 1.6, 0, 0.1, 5.7, 0x77736a), box(1.5, 2.5, 0.12, 6.6, 1.5, 5.08, 0x2a2c30)]); this.gShop = quad(14.5, 2.5, -2, 1.9, 5.06); this.gSign = quad(9, 1.35, 0, 5.45, 5.9);
    this.kiosk = mergeGeometries([box(2.6, 2.3, 2.1, 0, 1.2, 0, 0x36566b), box(3.0, 0.16, 2.7, 0, 2.42, 0.12, 0x2d3a44), cap(3.0, 0.36, 2.7, 0, 2.5, 0.12, 6), box(0.9, 0.05, 0.3, 0.1, 1.02, 1.18, 0x8a8f94)]); this.gKiosk = mergeGeometries([quad(2.3, 1.35, 0, 1.62, 1.06), quad(1.7, 1.2, 1.31, 1.65, 0, Math.PI / 2), quad(1.7, 1.2, -1.31, 1.65, 0, -Math.PI / 2)]); this.gKSign = quad(2.4, 0.5, 0, 2.72, 1.5);
    this.stop = mergeGeometries([box(5, 2.4, 0.18, 0, 1.2, -0.9, 0x5a6f7d), box(0.18, 2.4, 1.8, -2.4, 1.2, 0, 0x8a5a38), box(0.18, 2.4, 1.8, 2.4, 1.2, 0, 0x8a5a38), box(5.6, 0.2, 2.6, 0, 2.5, 0.1, 0x68645c), cap(5.6, 0.4, 2.6, 0, 2.6, 0.1, 9), box(3.4, 0.08, 0.45, 0, 0.55, -0.5, 0x6b4a2c), ...[-1.8, -1.2, -0.6, 0, 0.6, 1.2, 1.8].map((x, i) => box(0.42, 0.42, 0.03, x, 1.55 + (i % 2) * 0.4, -0.79, [0xc7542c, 0xd9a43a, 0x3c7fa6][i % 3]))]);
    this.garage = mergeGeometries([0, 1, 2, 3, 4, 5].flatMap((i) => { const x = i * 3.2 - 8; return [box(3.1, 2.4, 5.6, x, 1.2, 0, [0x5a5d58, 0x6a4638, 0x4a5a66][i % 3]), box(2.5, 2.0, 0.08, x, 1.05, 2.83, [0x3f5a47, 0x54606b, 0x7a3a2a][(i * 2) % 3]), box(0.04, 2.0, 0.1, x, 1.05, 2.85, 0x15181a), cap(3.15, 0.42, 5.8, x, 2.4, 0, i)]; }));
    this.lampPost = mergeGeometries([cyl(0.09, 0.15, 8.4, 0, 4.0, 0, 0x77746c), cyl(0.04, 0.04, 2.6, 0, 0, 0, 0x6d7276, 6).rotateZ(Math.PI / 2 - 0.16).translate(-1.2, 8.3, 0), box(0.75, 0.13, 0.3, -2.6, 8.52, 0, 0x565b60)].map((g) => { g.deleteAttribute('uv'); return g; })); this.lampGlow = box(0.55, 0.04, 0.22, -2.6, 8.44, 0); this.mSod = new THREE.MeshBasicMaterial({ color: new THREE.Color(10, 4.6, 1.1) });
    this.signal = mergeGeometries([cyl(0.06, 0.08, 4, 0, 1.8, 0, 0x6d7276), box(0.34, 0.95, 0.24, 0, 3.6, 0.1, 0x14171a), box(0.4, 0.07, 0.34, 0, 4.1, 0.12, SNOW)]); this.gLens = [3.3, 3.6, 3.9].map((y) => new THREE.CircleGeometry(0.115, 14).translate(0, y, 0.225)); this.mLens = [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: 0x000000 }));
    // Новорічна ялинка: гірлянда трьома кольорами, що перемикаються
    const bulbs = [[], [], []]; for (let k = 0; k < 150; k++) { const f = k / 150, a = k * 0.62, R = 2.35 * (1 - f) + 0.12; bulbs[k % 3].push(new THREE.OctahedronGeometry(0.055).translate(Math.cos(a) * R, 1.3 + f * 7.6, Math.sin(a) * R)); } this.gGar = bulbs.map((b) => mergeGeometries(b)); this.mGar = [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: 0xffffff })); const st = new THREE.Shape(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 + Math.PI / 2, q = k % 2 ? 0.17 : 0.42; st[k ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } this.gStar = new THREE.ExtrudeGeometry(st, { depth: 0.08, bevelEnabled: false }).translate(0, 9.35, -0.04); this.mStar = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 3.4, 0.5) });
    this.gSwag = mergeGeometries([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].map((k) => new THREE.OctahedronGeometry(0.06).translate((k / 16 - 0.5) * 11.2, -2.6 * (1 - (k / 8 - 1) ** 2) * 0.4, 0)));
    this.pipe = mergeGeometries([...[0.45, -0.45].flatMap((z) => [cyl(0.34, 0.34, 6.2, -7.4, 2.9, z, 0x8f9498, 12), cyl(0.34, 0.34, 6.2, 7.4, 2.9, z, 0x8f9498, 12), paint(new THREE.CylinderGeometry(0.34, 0.34, 15.5, 12).rotateZ(Math.PI / 2).translate(0, 5.9, z), 0x9a9fa3)]), cap(15.4, 0.22, 1.5, 0, 6.2, 0, 3), box(0.3, 6, 1.4, -6.7, 3, 0, 0x5c5850), box(0.3, 6, 1.4, 6.7, 3, 0, 0x5c5850)].map((g) => { g.deleteAttribute('uv'); return g; }));
    this.stele = mergeGeometries([box(5.2, 2.5, 0.5, 0, 1.9, 0, 0xffffff), box(0.7, 6.2, 0.7, -3.2, 3, 0, 0x8d897f), box(5.6, 0.7, 1.1, 0, 0.35, 0, 0x6a665e), cap(5.2, 0.3, 0.6, 0, 3.15, 0, 5), cap(0.8, 0.3, 0.8, -3.2, 6.1, 0, 7)]); this.gStele = quad(4.9, 2.2, 0, 1.95, 0.27); this.mStele = std({ map: plate('МІСТО', CITY_NAME.toUpperCase()), emissive: new THREE.Color(0.02, 0.02, 0.02) });
    this.gBoard = quad(5.6, 2.8, 0, 4.3, 0.12); this.board = mergeGeometries([cyl(0.12, 0.16, 3.2, 0, 1.4, 0, 0x5a5e62), box(5.9, 3.1, 0.18, 0, 4.3, 0, 0x3a3e42), cap(5.9, 0.2, 0.3, 0, 5.85, 0, 4)].map((g) => g)); this.mBoards = [['ВІДЕОМАГНІТОФОНИ', 'РАДІОРИНОК'], ['ПЕЙДЖЕР', 'ЗАВЖДИ НА ЗВʼЯЗКУ'], ['ДИСКОТЕКА', 'СУБОТА 20:00']].map(([a, b]) => std({ map: plate(a, b), emissive: new THREE.Color(0.18, 0.16, 0.12) })); this.mBoards.forEach((m) => { m.emissiveMap = m.map; });
    this.mWire = std({ color: 0x1b1f24 });
  }
  tick(t) { const ph = signal(t); this.mLens[0].color.setRGB(0.4, 9, 2.6).multiplyScalar(ph === 0 ? 1 : 0.012); this.mLens[1].color.setRGB(9, 5, 0.6).multiplyScalar(ph === 1 ? 1 : 0.012); this.mLens[2].color.setRGB(9, 0.5, 0.25).multiplyScalar(ph === 2 ? 1 : 0.012);
    this.mGar.forEach((m, i) => m.color.setRGB(...[[8, 0.7, 0.4], [0.5, 5, 1], [0.8, 1.8, 9]][i]).multiplyScalar(0.12 + 0.88 * Math.max(0, Math.sin(t * 2.2 + i * 2.1)) ** 2)); const f = Math.sin(t * 2.1) + Math.sin(t * 13.7) * 0.8 + Math.sin(t * 47) * 0.6; this.sick.color.setScalar(f > 0.9 ? 0.15 : 1.9); }
  build(W, c, i, z0, r) {
    const g = c.group, zc = z0 + 20, n = i - Math.round((CITY_Z + Math.round((zc - CITY_Z) / CITY_PERIOD) * CITY_PERIOD - 20) / 40), yaw = (z) => Math.atan(roadDX(z));
    // обличчям до дороги, s: 1 — зліва (+x)
    const at = (u, z) => { const x = toWorldX(u, z); return [x, height(x, z), z]; }, put = (geo, mat, p, ry, sh = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.y = ry; m.castShadow = m.receiveShadow = sh; g.add(m); return m; }, face = (s, z) => yaw(z) - s * Math.PI / 2;
    const wall = (p, ry, L, D, step = 1.6) => { const cs = Math.cos(ry), sn = Math.sin(ry); for (let a = -L / 2; a <= L / 2 + 0.01; a += step) for (const b of [D / 2 - 0.8]) c.obs.push([p[0] + cs * a + sn * b, p[2] - sn * a + cs * b, 0.95]); for (const a of [-L / 2 + 0.8, L / 2 - 0.8]) for (let b = -D / 2; b < D / 2; b += step) c.obs.push([p[0] + cs * a + sn * b, p[2] - sn * a + cs * b, 0.95]); };
    const house = (h, k, u, z, s, back) => { const p = at(s * u, z); p[1] -= 0.4; const ry = face(s, z); put(h.wall, this.fac[k], p, ry); put(h.det, this.det, p, ry); if (!back) wall(p, ry, h.L, h.D); };
    // стовпи з натрієвими ліхтарями через один бік
    for (const [s, z] of [[-1, z0 + 8], [1, z0 + 28]]) { const p = at(s * 5.6, z), ry = yaw(z) + (s > 0 ? 0 : Math.PI), dead = hash2(i, s + 3) < 0.13; put(this.lampPost, this.det, p, ry); c.obs.push([p[0], p[2], 0.17]); if (!dead) { put(this.lampGlow, this.mSod, p, ry, false); W.lamps.push({ c, x: p[0] - s * Math.cos(yaw(z)) * 2.6, y: p[1] + 8.3, z: z + s * Math.sin(yaw(z)) * 2.6, sod: true }); } }
    // контактна мережа тролейбуса
    for (const o of [-1.9, -1.3, 1.3, 1.9]) { const pts = []; for (let k = 0; k <= 4; k++) { const z = z0 + k * 10, p = at(o, z); pts.push(new THREE.Vector3(p[0], p[1] + 5.9 - (k % 2) * 0.08, z)); } const wg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.012, 3); c.own.push(wg); g.add(new THREE.Mesh(wg, this.mWire)); }
    { const a = at(-5.6, z0 + 8), b = at(5.6, z0 + 8), wg = new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(a[0], a[1] + 6.7, a[2]), new THREE.Vector3(b[0], b[1] + 6.1, b[2])), 1, 0.01, 3); c.own.push(wg); g.add(new THREE.Mesh(wg, this.mWire)); }
    for (const s of [-1, 1]) {
      const e = hash2(n * 3 + 1, s * 5 + 2), kind = n === 0 ? (s > 0 ? 'shop' : 'low') : Math.abs(n) >= 6 ? 'garage' : e < 0.34 ? 'low' : e < 0.55 ? 'tall' : e < 0.74 ? 'shop' : e < 0.88 ? 'garage' : 'yard', sg = Math.floor(hash2(n + 9, s) * this.signs.length), z = zc;
      if (kind === 'low') { const k = Math.floor(e * 97) % 3, h = this.low[k]; house(h, k === 1 ? 1 : 0, 18, z, s); if (e > 0.12) { const p = at(s * 12.35, z + 9), ry = face(s, z); p[1] += 0.5; put(this.gSign, this.signs[sg], [p[0], p[1] - 1.6, p[2]], ry, false).scale.set(0.62, 0.8, 0.05); } }
      else if (kind === 'tall') house(this.tall[n & 1], 2, 24, z, s);
      else if (kind === 'shop') { const p = at(s * 17, z), ry = face(s, z); p[1] -= 0.1; put(this.shop, this.det, p, ry); put(this.gShop, this.shopM, p, ry, false); put(this.gSign, n === 0 ? this.sick : this.signs[sg], p, ry, false); wall(p, ry, 20, 11); house(this.tall[(n + 1) & 1], 2, 42, z, s, true); }
      else if (kind === 'garage') { const k = Math.floor(e * 31) % 3, p = at(s * 12.5, z), ry = face(s, z); if (e > 0.5) { put(this.garage, this.det, p, ry); wall(p, ry, 19, 5.6); } else { put(this.gFence, this.fences[k], p, ry); put(this.gFenceTop, this.det, p, ry); wall(p, ry, 24, 1.6); } house(this.low[k], k === 1 ? 1 : 0, 34, z + 4, s, true); }
      else house(this.low[2], 0, 32, z, s, true);
      // другий ряд: силуети з вікнами
      if (kind !== 'shop' && (n + (s > 0 ? 1 : 0)) % 2 === 0) house(this.tall[1], 2, 52 + r() * 8, z + 6, s, true);
      // дрібниці на узбіччі
      if (hash2(n, s * 7) < 0.42 && Math.abs(n) < 6) { const zk = z0 + 34, p = at(s * 8.3, zk), ry = face(s, zk), q = Math.floor(hash2(n, s * 11) * 4); put(this.kiosk, this.det, p, ry); put(this.gKiosk, this.kioskM, p, ry, false); put(this.gKSign, this.kSigns[q], p, ry, false); c.obs.push([p[0], p[2], 1.35]); }
      else if (Math.abs(n) % 5 === 2 && s < 0) { const p = at(s * 7.6, z0 + 34), ry = face(s, z0 + 34); put(this.stop, this.det, p, ry); wall(p, ry, 5, 1.8, 1.2); }
      for (let k = 0; k < 3; k++) if (hash2(n * 5 + k, s * 3) < 0.55) { const zc2 = z0 + 13 + k * 5.6, p = at(s * (6.95 + r() * 0.25), zc2), ry = yaw(zc2) + (s > 0 ? Math.PI : 0) + (r() - 0.5) * 0.08; p[1] -= 0.16; (c.parked ??= []).push({ kind: Math.floor(r() * FLEET.length), p, yaw: ry, color: PAINTS[Math.floor(r() * PAINTS.length)], snow: 0.8 + r() * 0.2, dirt: 0.4 + r() * 0.4, brake: 0.05, lit: false }); const fx = Math.sin(ry), fz = Math.cos(ry); for (const o of [-1.25, 0, 1.25]) c.obs.push([p[0] + fx * o, p[2] + fz * o, 0.85]); }
      if (Math.abs(n) % 4 === 3 && s > 0) { const p = at(s * 9.6, z0 + 3), ry = yaw(z0 + 3) + Math.PI - 0.25; put(this.board, this.det, p, ry); put(this.gBoard, this.mBoards[Math.abs(n + 3) % 3], p, ry, false); c.obs.push([p[0], p[2], 0.2]); }
    }
    if (n === 0 || n === 4) for (const [s, back] of [[-1, 1], [1, 0]]) { const z = z0 + 36, p = at(s * 4.9, z), ry = yaw(z) + (back ? Math.PI : 0); put(this.signal, this.det, p, ry); this.gLens.forEach((q, j) => put(q, this.mLens[j], p, ry, false)); c.obs.push([p[0], p[2], 0.12]); }
    if (n === 0) { const z = z0 + 4, p = at(-9.4, z); for (const [q, m] of W.trees.spruceB.parts) put(q, m, p, 0.4).scale.set(1.02, 1, 1.02); this.gGar.forEach((q, j) => put(q, this.mGar[j], p, 0, false)); put(this.gStar, this.mStar, p, yaw(z) + Math.PI, false); c.obs.push([p[0], p[2], 1.1]); W.lamps.push({ c, x: p[0], y: p[1] + 3.5, z: p[2], tree: true }); }
    if (Math.abs(n) <= 4) for (const zz of [z0 + 8, z0 + 28]) { const p = at(0, zz); p[1] += 7; put(this.gSwag, this.mGar[Math.abs(n * 2 + (zz > z0 + 20 ? 1 : 0)) % 3], p, yaw(zz), false); }
    if (n === -3) { const p = at(0, z0 + 24); put(this.pipe, this.det, p, yaw(z0 + 24)); for (const u of [-7.4, 7.4]) { const q = at(u, z0 + 24); c.obs.push([q[0], q[2], 0.9]); } }
    if (city(z0) < 0.5 && city(z0 + 40) >= 0.5) { const z = z0 + 6, p = at(-8.6, z), ry = yaw(z) + Math.PI - 0.2; put(this.stele, this.det, p, ry); put(this.gStele, this.mStele, p, ry); c.obs.push([p[0], p[2], 2.4]); }
  }
}

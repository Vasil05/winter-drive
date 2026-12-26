// Місто 90-х: хрущовки, заправка, гастроном, кіоски, гаражі, зупинка, світлофори, ялинка, тролейбусні дроти. Припарковані машини малює fleet.js.
// Стоїть на тій самій трасі; де саме, вирішує city(z) у road.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { height, roadDX, sideX, toWorldX, city, signal, blockN, LIGHTS, widen } from './road.js';
import { GARAGES } from './net.js';
import { taken } from './world.js';
import { makeLandmarks } from './landmarks.js';
import { PARK, PAINTS } from './fleet.js';
import { loadModel } from './car.js';
import { rng, hash2, noise2 } from './noise.js';
import { ctex, canvas } from './textures.js';

const BAY = 3, FLOOR = 2.8, NB = 8, NR = 8, NF = 5, FONT = '"Arial Narrow", Arial, sans-serif';
const GAS = 'models/gas-station.glb', GAS_AT = new THREE.Matrix4().makeTranslation(0.8, 0, 0).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2)), GAS_OBS = [[-1.7, 5.5, 0.6], [2.3, 5.5, 0.6], [-5, 0.5, 0.8]];
export const CITY_NAME = 'Рівне';
const wrap = (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
// Хрущовка. Розгортка на 8 × 8 клітинок: два ряди балконів, ряд торцевих панелей, далі п'ять поверхів фасаду.
// Повертає пару: колір і те, що світиться
const BALC = 16, OPEN = 5; // балконів у розгортці й скільки з них незасклені
function facade(kind) {
  const base = [[176, 140, 72], [186, 158, 104], [158, 126, 82]][kind];
  const draw = (S, glow) => canvas(NB * S, NR * S, (g) => {
    const k = S / 192; g.scale(k, k); const C = 192, r = rng(kind * 77 + 5), q = rng(kind * 131 + 9), fill = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, col = (c, d = 0) => `rgb(${c.map((v) => Math.max(0, v + d))})`; fill('#000', 0, 0, C * NB, C * NR);
    const panel = (x, y) => { // жовта панель зі світлим швом
      const d = r() * 18 - 9, seed = r; fill(col(base, d), x, y, C, C); for (let n = 0; n < 240; n++) fill(`rgba(${seed() < 0.5 ? '255,235,190' : '60,40,10'},.07)`, x + seed() * C, y + seed() * C, 2 + seed() * 5, 1 + seed() * 3);
      for (const [a, c, w] of [['.55', '206,200,184', 7], ['.9', '222,218,206', 3]]) { fill(`rgba(${c},${a})`, x, y, C, w); fill(`rgba(${c},${a})`, x, y, w, C); fill(`rgba(${c},${a})`, x + C - w / 2, y, w / 2, C); }
      if (seed() < 0.5) { const u = x + 12 + seed() * 160, h = g.createLinearGradient(0, y, 0, y + C); h.addColorStop(0, 'rgba(40,28,14,.3)'); h.addColorStop(1, 'rgba(40,28,14,0)'); g.fillStyle = h; g.fillRect(u, y, 4 + seed() * 16, C); }
    };
    const street = (x, y, h, c, k) => fill(col([c[0] * 0.44 * k, c[1] * 0.37 * k, c[2] * 0.3 * k]), x, y, C, h); // відсвіт ліхтарів: стіни не зникають у темряві
    const warm = (h, d) => (h < 0.6 ? [255, 188, 100] : h < 0.78 ? [255, 222, 168] : h < 0.9 ? [118, 158, 255] : [255, 140, 90]).map((v) => v * d);
    const win = (x, y, W, H, on, h, cur, dim, sash) => { // біла рама, штори, квартирка
      if (!glow) { fill('rgba(40,28,14,.4)', x - 7, y + H + 6, W + 14, 5); fill('#c9c7bf', x - 6, y - 6, W + 12, H + 12); fill('#eceae4', x - 4, y - 4, W + 8, H + 8); fill('#0d131b', x, y, W, H); fill('rgba(120,150,180,.16)', x, y, W, H * 0.4); fill('rgba(215,215,220,.13)', x, y, W * 0.24, H); fill('rgba(215,215,220,.13)', x + W * 0.76, y, W * 0.24, H); }
      if (glow) { fill('#6a5c46', x - 5, y - 5, W + 10, H + 10); fill('#000', x, y, W, H); }
      if (on) { fill(col(warm(h, dim)), x, y, W, H); g.fillStyle = `rgba(70,26,10,${0.2 + cur * 0.4})`; g.fillRect(x, y, W * 0.24, H); g.fillRect(x + W * 0.76, y, W * 0.24, H); if (cur > 0.62) { g.fillStyle = 'rgba(20,14,8,.7)'; g.beginPath(); g.arc(x + W * 0.45, y + H - 26, 11, 0, 7); g.rect(x + W * 0.45 - 17, y + H - 17, 34, 17); g.fill(); } else if (h < 0.6) { g.fillStyle = 'rgba(255,246,220,.95)'; g.beginPath(); g.arc(x + W / 2, y + 16, 8, 0, 7); g.fill(); } }
      const f = glow ? '#54493a' : '#e2e0d9'; for (const u of sash) fill(f, x + W * u - 4, y, 8, H); fill(f, x + W * sash[sash.length - 1], y + H * 0.3, W * (1 - sash[sash.length - 1]), 5);
    };
    for (let f = 0; f < NF; f++) for (let b = 0; b < NB; b++) {
      const x = b * C, y = (NR - 1 - f) * C, m = b % 4, on = q() < (m === 3 ? 0.7 : 0.34), h = q(), cur = q(), dim = 0.45 + 0.55 * q(); if (glow) street(x, y, C, base, 1 - f * 0.11); else panel(x, y);
      if (m === 3) { if (f) win(x + 62, y + 84, 68, 66, on, 0.7, 0.5, dim * 0.8, [0.5]); }  // сходова клітка: вікна між поверхами
      else if (m === 1 && f) { win(x + 24, y + 50, 74, 84, on, h, cur, dim, [0.5]); if (!glow) { fill('#eceae4', x + 100, y + 46, 54, 142); fill('#0d131b', x + 107, y + 54, 40, 80); fill('#cfcdc5', x + 107, y + 140, 40, 44); } if (on) fill(col(warm(h, dim)), x + 107, y + 54, 40, 80); }
      else win(x + (m === 2 ? 44 : 30), y + 50, m === 2 ? 104 : 132, 86, on, h, cur, dim, m === 2 ? [0.5] : [0.34, 0.67]);
      if (!glow && f === 0 && r() < 0.35 && m !== 3) { fill('rgba(70,74,78,.9)', x + 40, y + 4, 26, 8); }
    }
    for (let b = 0; b < NB; b++) { const x = b * C, y = 2 * C, on = q() < 0.3, h = q(), cur = q(), dim = 0.5 + q() * 0.5; if (glow) street(x, y, C, base, 0.7); else panel(x, y); if (b === 1 || b === 6) win(x + 48, y + 50, 96, 86, on, h, cur, dim, [0.5]); }
    for (let n = 0; n < BALC; n++) { // балкон: внизу огорожа (42 % висоти), вгорі скління
      const x = (n % NB) * C, y = Math.floor(n / NB) * C, top = y + C * 0.56, H = C * 0.44, tint = [[96, 132, 126], [122, 118, 78], [150, 154, 152], [84, 104, 128], [136, 92, 62], [168, 164, 150]][Math.floor(r() * 6)], step = 6 + Math.floor(r() * 3) * 4, vert = r() < 0.55, wood = r() < 0.45, on = n >= OPEN && q() < 0.42, h = q(), d = 0.4 + q() * 0.5;
      if (!glow) { fill(col(tint), x, top, C, H); for (let u = 0; u < C; u += step) { fill('rgba(0,0,0,.22)', vert ? x + u : x, vert ? top : top + Math.min(u, H), vert ? 2 : C, vert ? H : u < H ? 2 : 0); fill('rgba(255,255,255,.12)', vert ? x + u + 3 : x, vert ? top : top + Math.min(u + 3, H), vert ? 2 : C, vert ? H : u < H ? 2 : 0); } for (let u = 0; u < 7; u++) fill('rgba(96,44,16,.25)', x + r() * C, top + r() * H * 0.4, 2 + r() * 5, H * 0.6); fill(col(tint, -30), x, top, C, 6); }
      else fill(col(tint.map((v) => v * 0.36)), x, top, C, H);
      if (n < OPEN) continue;
      if (!glow) { fill('#10161d', x, y, C, C * 0.56); const cl = [[190, 186, 178], [120, 132, 168], [168, 120, 110]][Math.floor(r() * 3)]; for (let u = 8; u < C; u += 20 + r() * 22) { const w = 12 + r() * 26; fill(col(cl.map((v) => v * (0.3 + r() * 0.3))), x + u, y + 20, Math.min(w, C - u), C * 0.5 - 14 - r() * 20); } }
      if (on) { const gr = g.createLinearGradient(0, y, 0, y + C * 0.56); gr.addColorStop(0, col(warm(h, d))); gr.addColorStop(1, col(warm(h, d * 0.35))); g.fillStyle = gr; g.fillRect(x, y + 8, C, C * 0.56 - 8); for (let u = 6; u < C; u += 38) fill('rgba(50,20,8,.35)', x + u, y + 10, 18, C * 0.4); }
      const fr = glow ? '#000' : wood ? '#5a3a22' : '#dcdad3'; for (let u = 0; u <= 4; u++) fill(fr, x + Math.min(C - 7, u * C / 4 - (u ? 3 : 0)), y, 7, C * 0.56); fill(fr, x, y, C, 8); fill(fr, x, top - 8, C, 8); if (n % 2) fill(fr, x, y + C * 0.17, C, 5);
    }
  });
  return [draw(192, false), draw(128, true)].map((c) => wrap(ctex(c)));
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

// Хрущовка: локально x уздовж фасаду, +z до вулиці. Усе, що з текстурою, іде одним викликом, решта — другим
const cell = (g, c, row, w = 1, h = 1) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (c + u.getX(i) * w) / NB, 1 - (row + 1 - u.getY(i) * h) / NR); return g; };
function roof(L, D, y, seed) { // двосхилий шиферний дах: сніг лежить нерівно, під гребенем і біля карниза видно шифер
  const nx = Math.round(L / 1.5), nz = 12, rise = 2.3, P = [], N = [], K = [], at = (i, j) => { const x = (i / nx - 0.5) * (L + 0.9), t = j / nz * 2 - 1, e = noise2(x * 0.35 + seed * 9, t * 5), bare = Math.max(0, e - 0.62) * 3 + Math.max(0, Math.abs(t) - 0.93) * 6; return { p: [x, y + rise * (1 - Math.abs(t)) + 0.26 * Math.max(0, 1 - bare), t * (D / 2 + 0.55)], bare: Math.min(1, bare) }; };
  const c1 = new THREE.Color(SNOW), c2 = new THREE.Color(0x4b4d50), c = new THREE.Color(), v = (o, n) => { P.push(...o.p); N.push(...n); c.copy(c1).lerp(c2, o.bare).toArray(K, K.length); };
  const ny = Math.cos(Math.atan(rise / (D / 2))), n = Math.sqrt(1 - ny * ny);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const a = at(i, j), b = at(i + 1, j), d = at(i, j + 1), e = at(i + 1, j + 1), q = [0, ny, j < nz / 2 ? -n : n]; for (const o of [a, d, b, b, d, e]) v(o, q); }
  const g = new THREE.BufferGeometry(); for (const [k, a, m] of [['position', P, 3], ['normal', N, 3], ['color', K, 3], ['uv', new Array(P.length / 3 * 2).fill(0), 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, m)); return g;
}
function block(L, D, seed, tone) {
  const r = rng(seed), W = NF * FLOOR, Y = 1.1, H = W + Y, off = r() < 0.5 ? 0 : 4, w = [], det = [], bays = Math.round(L / BAY), F = D / 2;
  const face = (z, ry, o) => { const g = new THREE.PlaneGeometry(L, W), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (u.getX(i) * bays + o) / NB, u.getY(i) * NF / NR); return g.rotateY(ry).translate(0, Y + W / 2, z); };
  w.push(face(F, 0, off), face(-F, Math.PI, off + 4));
  for (const s of [1, -1]) { for (let f = 0; f < NF; f++) w.push(cell(new THREE.PlaneGeometry(D, FLOOR), (f + (s > 0 ? 1 : 0)) % 2 * 4, 2, 4).rotateY(s * Math.PI / 2).translate(s * L / 2, Y + (f + 0.5) * FLOOR, 0));
    const t = new THREE.BufferGeometry(); t.setAttribute('position', new THREE.Float32BufferAttribute([s * L / 2, H + 0.4, s * F, s * L / 2, H + 0.4, -s * F, s * L / 2, H + 2.6, 0], 3)); t.setAttribute('normal', new THREE.Float32BufferAttribute([s, 0, 0, s, 0, 0, s, 0, 0], 3)); t.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2)); det.push(paint(t, tone)); }
  det.push(box(L + 0.14, Y + 0.1, D + 0.14, 0, Y / 2 - 0.05, 0, 0x4a1a1e), box(L + 1.6, 0.14, D + 1.8, 0, 0.36, 0, 0x7d8084), box(L + 0.5, 0.42, D + 0.5, 0, H + 0.2, 0, 0x7c8894), roof(L, D, H + 0.4, seed));
  const bal = (x, y) => { const n = Math.floor(r() * BALC), open = n < OPEN, h = open ? 0.44 : 1, bh = open ? 1.08 : 2.45, c = n % NB, row = Math.floor(n / NB), z = F + 1; det.push(box(2.72, 0.13, 1.04, x, y, F + 0.5, 0x74716a), box(2.74, open ? 0.06 : 0.12, open ? 0.1 : 1.04, x, y + bh + 0.08, open ? z : F + 0.5, SNOW));
    w.push(cell(new THREE.PlaneGeometry(2.7, bh), c, row, 1, h).translate(x, y + bh / 2 + 0.05, z)); for (const s of [1, -1]) { const g = cell(new THREE.PlaneGeometry(1, bh), c, row, 0.36, h).rotateY(s * Math.PI / 2).translate(x + s * 1.35, y + bh / 2 + 0.05, F + 0.5); w.push(g); if (open) w.push(cell(new THREE.PlaneGeometry(1, bh), c, row, 0.36, h).rotateY(-s * Math.PI / 2).translate(x + s * 1.33, y + bh / 2 + 0.05, F + 0.5)); }
    if (open) w.push(cell(new THREE.PlaneGeometry(2.7, bh), c, row, 1, h).rotateY(Math.PI).translate(x, y + bh / 2 + 0.05, z - 0.03)); };
  for (let b = 0; b < bays; b++) { const m = (b + off) % 4, x = (b + 0.5) * BAY - L / 2;
    if (m === 3) det.push(box(2.7, 0.16, 1.8, x, 3.0, F + 0.9, 0x6d6a63), cap(2.7, 0.3, 1.8, x, 3.08, F + 0.9, b), box(1.5, 2.3, 0.1, x, 1.6, F + 0.05, 0x8d8a82), box(1.25, 2.1, 0.12, x, 1.55, F + 0.07, [0x3c2618, 0x2c3e34, 0x3a2a4a][b % 3]), box(2.4, 0.5, 1.7, x, 0.25, F + 0.85, 0x77736b), cyl(0.04, 0.04, 2.6, x - 1.2, 1.7, F + 1.65, 0x4c5054, 5), cyl(0.04, 0.04, 2.6, x + 1.2, 1.7, F + 1.65, 0x4c5054, 5));
    else if (m === 1) for (let f = 1; f < NF; f++) bal(x, Y + f * FLOOR + 0.1);
  }
  const pipe = (x, z, s) => det.push(cyl(0.085, 0.085, H - 0.9, x, H / 2 + 0.35, z + s * 0.14, 0xb9b8b2, 6), cyl(0.15, 0.09, 0.35, x, H - 0.05, z + s * 0.14, 0xb9b8b2, 6), paint(new THREE.CylinderGeometry(0.085, 0.085, 0.6, 6).rotateX(s * 0.9).translate(x, 0.72, z + s * 0.34), 0xb9b8b2));
  for (let b = 4; b < bays; b += 4) pipe(b * BAY - L / 2, F, 1); pipe(0.3 - L / 2, F, 1); pipe(L / 2 - 0.3, F, 1);
  for (let k = 0; k < L * 1.1; k++) { const x = (r() - 0.5) * L, h = 0.15 + r() * r() * 0.8; det.push(paint(new THREE.ConeGeometry(0.035, h, 3).rotateX(Math.PI).translate(x, H + 0.28 - h / 2, F + 0.52), 0xaebccb)); }  // бурульки
  for (let k = 0; k < L / 9; k++) { const x = (k + 0.5) * 9 - L / 2; if (k % 2) det.push(box(0.7, 1.2, 0.5, x, H + 2.6, 0, 0x6a4a3c), box(0.76, 0.16, 0.56, x, H + 3.26, 0, SNOW)); else det.push(cyl(0.025, 0.025, 2.8, x, H + 3.6, 0.3, 0x33363a, 4), box(1.2, 0.03, 0.03, x, H + 4.8, 0.3, 0x33363a), box(0.85, 0.03, 0.03, x, H + 4.45, 0.3, 0x33363a)); }
  for (const z of [F + 0.45, -F - 0.45]) for (const y of [0.75, 1.05]) det.push(box(L + 0.6, 0.025, 0.025, 0, H + y - 0.1, z, 0x3c3630)); // огорожа вздовж карниза
  return { L, D, H, tone, wall: mergeGeometries(w), det: mergeGeometries(det) };
}
// Предмети з готових моделей (models/*.glb): сніг лягає на все, що дивиться вгору
const props = {}, prop = (url) => props[url] ??= loadModel(url).then((m) => { const a = []; m.scene.updateMatrixWorld(true); m.scene.traverse((o) => { if (!o.isMesh) return; const mat = new THREE.MeshLambertMaterial({ map: o.material.map, side: o.material.side });
  mat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSn, vSp;').replace('#include <project_vertex>', '#include <project_vertex>\nvSn = mat3(modelMatrix) * objectNormal; vSp = (modelMatrix * vec4(transformed, 1.0)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSn, vSp;').replace('#include <color_fragment>', '#include <color_fragment>\nfloat sn = smoothstep(0.45, 0.8, normalize(vSn).y + 0.12 * sin(vSp.x * 5.0 + sin(vSp.z * 7.0))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.8, 0.88), sn * 0.95);'); };
  a.push([o.geometry, mat, o.matrixWorld.clone()]); }); return a; }).catch((e) => { console.warn(e); return []; });
export class City {
  constructor() {
    const std = (o) => new THREE.MeshLambertMaterial(o);
    this.fac = [0, 1, 2].map((k) => { const [m, e] = facade(k); return std({ map: m, emissiveMap: e, emissive: new THREE.Color(1.05, 0.95, 0.8) }); });
    this.det = std({ vertexColors: true });
    const tone = [0xb08c48, 0xba9e68, 0x9e7e52]; this.houses = [block(36, 11, 3, tone[0]), block(36, 11, 8, tone[1]), block(24, 11, 15, tone[0]), block(36, 11, 21, tone[2]), block(24, 11, 34, tone[1])]; this.houses.forEach((h, k) => { h.mat = this.fac[[0, 1, 0, 2, 1][k]]; }); prop(GAS);
    const glow = (t, k = 1) => new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(k, k, k) });
    this.shopM = glow(shopGlass(), 1.15); this.kioskM = glow(kioskTex(), 1.1);
    this.signs = [['ГАСТРОНОМ', '#ff4a34'], ['ЦЕНТРАЛЬНИЙ УНІВЕРМАГ', '#4fd0ff'], ['КАФЕ «ЮНІСТЬ»', '#4dff9a'], ['ГОТЕЛЬ «МИР»', '#ff7ad1'], ['КАФЕ «ЛАСТІВКА»', '#ffd24a'], ['КАФЕ «МОЛОЧНЕ»', '#59ff7e'], ['СОЮЗДРУК', '#ffb03a']].map(([t, c]) => glow(neon(t, c), 1.9));
    this.sick = this.signs[0].clone(); // у цій вивісці помирає трансформатор
    this.kSigns = ['КІОСК', 'ТЮТЮН', 'ЖУЙКА · КОЛА', 'КВІТИ'].map((t, i) => glow(neon(t, ['#ffd24a', '#ff6a4a', '#7ad8ff', '#ff8ad0'][i], 256, 64), 1.5));
    this.fences = [std({ map: fenceTex('', '') }), std({ map: fenceTex('АВАНГАРД', '#24408e') }), std({ map: fenceTex('Оля + Сергій', '#a8312a') })];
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
    this.mWire = std({ color: 0x1b1f24 }); this.land = makeLandmarks(); this.mFlood = std({ vertexColors: true }); // фасади пам'яток підсвічені прожекторами знизу, як у центрі ввечері
    this.mFlood.onBeforeCompile = (m) => { m.vertexShader = m.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFl = vec2(position.y, max(0.0, normal.z) + 0.35 * abs(normal.x));'); m.fragmentShader = m.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFl;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vec3(1.0, 0.72, 0.4) * vFl.y * (0.5 * exp(-max(vFl.x, 0.0) * 0.075) + 0.05);'); };
    this.mGold = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.98, 0.42), vertexColors: true, side: THREE.DoubleSide });
    const sg = (t, c) => glow(neon(t, c), 1.9); this.lsign = { theatre: sg('ДРАМАТИЧНИЙ ТЕАТР', '#ffe2a0'), store: sg('УНІВЕРМАГ', '#4fd0ff'), kino: sg('КІНОТЕАТР «УКРАЇНА»', '#ff5a7a'), yard: sg('ДВІР', '#ffd24a') };
  }
  tick(t) { const ph = signal(t); this.mLens[0].color.setRGB(0.4, 9, 2.6).multiplyScalar(ph === 0 ? 1 : 0.012); this.mLens[1].color.setRGB(9, 5, 0.6).multiplyScalar(ph === 1 ? 1 : 0.012); this.mLens[2].color.setRGB(9, 0.5, 0.25).multiplyScalar(ph === 2 ? 1 : 0.012);
    this.mGar.forEach((m, i) => m.color.setRGB(...[[8, 0.7, 0.4], [0.5, 5, 1], [0.8, 1.8, 9]][i]).multiplyScalar(0.12 + 0.88 * Math.max(0, Math.sin(t * 2.2 + i * 2.1)) ** 2)); const f = Math.sin(t * 2.1) + Math.sin(t * 13.7) * 0.8 + Math.sin(t * 47) * 0.6; this.sick.color.setScalar(f > 0.9 ? 0.15 : 1.9); }
  build(W, c, i, z0, r) {
    const g = c.group, zc = z0 + 20, n = blockN(zc), yaw = (z) => Math.atan(roadDX(z));
    // обличчям до дороги, s: 1 — зліва (+x)
    const at = (u, z) => { const x = Math.abs(u) > 4 ? sideX(u, z) : toWorldX(u, z); return [x, height(x, z), z]; }, put = (geo, mat, p, ry, sh = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.y = ry; m.castShadow = m.receiveShadow = sh; g.add(m); return m; }, face = (s, z) => yaw(z) - s * Math.PI / 2;
    const wall = (p, ry, L, D, step = 1.6) => { const cs = Math.cos(ry), sn = Math.sin(ry); for (let a = -L / 2; a <= L / 2 + 0.01; a += step) for (const b of [D / 2 - 0.8]) c.obs.push([p[0] + cs * a + sn * b, p[2] - sn * a + cs * b, 0.95]); for (const a of [-L / 2 + 0.8, L / 2 - 0.8]) for (let b = -D / 2; b < D / 2; b += step) c.obs.push([p[0] + cs * a + sn * b, p[2] - sn * a + cs * b, 0.95]); };
    const house = (k, u, z, s, back) => { const h = this.houses[k]; const p = at(s * u, z); p[1] -= 0.4; const ry = face(s, z); if (GARAGES.some((g) => { const a = g.x - p[0], b = g.z - p[2], C = Math.cos(ry), S = Math.sin(ry); return Math.abs(a * C - b * S) < h.L / 2 + 6 && Math.abs(a * S + b * C) < h.D / 2 + 6; })) return; put(h.wall, h.mat, p, ry); put(h.det, this.det, p, ry); if (!back) wall(p, ry, h.L, h.D); };
    // стовпи з натрієвими ліхтарями через один бік
    for (const [s, z] of [[-1, z0 + 8], [1, z0 + 28]]) { const p = at(s * 5.6, z), ry = yaw(z) + (s > 0 ? 0 : Math.PI), dead = hash2(i, s + 3) < 0.13; put(this.lampPost, this.det, p, ry); c.obs.push([p[0], p[2], 0.17]); if (!dead) { put(this.lampGlow, this.mSod, p, ry, false); W.lamps.push({ c, x: p[0] - s * Math.cos(yaw(z)) * 2.6, y: p[1] + 8.3, z: z + s * Math.sin(yaw(z)) * 2.6, sod: true }); } }
    // контактна мережа тролейбуса
    for (const o of [-1.9, -1.3, 1.3, 1.9].map((u) => u + Math.sign(u) * widen(zc))) { const pts = []; for (let k = 0; k <= 4; k++) { const z = z0 + k * 10, x = toWorldX(o, z), p = [x, height(toWorldX(0, z), z), z]; pts.push(new THREE.Vector3(p[0], p[1] + 5.9 - (k % 2) * 0.08, z)); } const wg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.012, 3); c.own.push(wg); g.add(new THREE.Mesh(wg, this.mWire)); }
    { const a = at(-5.6, z0 + 8), b = at(5.6, z0 + 8), wg = new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(a[0], a[1] + 6.7, a[2]), new THREE.Vector3(b[0], b[1] + 6.1, b[2])), 1, 0.01, 3); c.own.push(wg); g.add(new THREE.Mesh(wg, this.mWire)); }
    for (const s of [-1, 1]) {
      const e = hash2(n * 3 + 1, s * 5 + 2), sg = Math.floor(hash2(n + 9, s) * this.signs.length), z = zc, gate = (s > 0 ? n + 10 : n + 9) % 6 === 0 && Math.abs(n) < 11, mark = { '1:-5': 'kostel', '-1:-2': 'sobor', '1:0': 'theatre', '1:4': 'store' }[s + ':' + n], square = n === 0 || n === 1;
      const kind = gate ? 'gate' : mark ? 'mark' : square ? 'square' : n === -6 && s < 0 ? 'gas' : n === 6 && s < 0 ? 'shop' : Math.abs(n) >= 11 ? 'garage' : Math.abs(n) <= 5 ? (e < 0.62 ? 'low' : e < 0.8 ? 'tall' : 'shop') : e < 0.4 ? 'low' : e < 0.6 ? 'tall' : e < 0.8 ? 'shop' : e < 0.93 ? 'garage' : 'yard';
      const build = (m, u, z, sign, y, w) => { const p = at(s * u, z), ry = face(s, z); p[1] -= 0.1; put(m.solid, this.mFlood, p, ry); put(m.lit, this.mGold, p, ry, false); wall(p, ry, m.L, m.D, 1.5); if (sign) { const q = put(this.gSign, this.lsign[sign], p, ry, false); q.scale.set(w, 1, 1); q.position.y += y - 5.45; const f = m.D / 2 + (sign === 'theatre' ? -0.4 : 0.2) - 5.9; q.position.x += Math.sin(ry) * f; q.position.z += Math.cos(ry) * f; } };
      if (mark === 'theatre') build(this.land.theatre, 50, z0 + 40, 'theatre', 11, 1.7); else if (mark === 'store') build(this.land.store, 20.5, z, 'store', 12.3, 1.3); else if (mark) build(this.land[mark], mark === 'sobor' ? 22 : 25, z);
      if (kind === 'square') { // майдан Незалежності: пам'ятник, ялинка, лави, ліхтарі
        if (s < 0 && n === 1) { const p = at(-22, z - 6), ry = face(s, z); put(this.land.statue, this.det, p, ry); c.obs.push([p[0], p[2], 1.8]); } if (s < 0 && n === 1) house(0, 56, z - 20, s, true); if (s < 0 && n === 0) house(3, 54, z - 4, s, true);
        for (const [u, d] of [[12, -12], [12, -4], [12, 6], [12, 14], [24, -14], [24, 14]]) { const p = at(s * u, z + d); if (taken(p[0], p[2], null, z, 1.2)) continue; put(this.land.bench, this.det, p, face(s, z) + (u > 20 ? 0 : Math.PI)); c.obs.push([p[0], p[2], 0.8]); }
        for (const [u, d] of [[16, 10], [27, -10]]) { const p = at(s * u, z + d), ry = yaw(z) + (s > 0 ? 0 : Math.PI); put(this.lampPost, this.det, p, ry).scale.y = 0.62; const g2 = put(this.lampGlow, this.mSod, p, ry, false); g2.scale.y = 0.62; c.obs.push([p[0], p[2], 0.17]); W.lamps.push({ c, x: p[0], y: p[1] + 5.1, z: p[2], sod: true }); } }
      if (kind === 'gate') { const p = at(s * 10.8, z), ry = face(s, z); put(this.land.gate, this.det, p, ry); const q = put(this.gKSign, this.lsign.yard, p, ry, false); q.position.y += 1.6; q.position.x -= Math.sin(ry) * 1.3; q.position.z -= Math.cos(ry) * 1.3; for (const d of [-4.3, 4.3]) c.obs.push([p[0] + Math.cos(ry) * d, p[2] - Math.sin(ry) * d, 0.45]); for (const d of [-13, 13]) { const f = at(s * 14, z + d); put(this.kiosk, this.det, f, ry); put(this.gKiosk, this.kioskM, f, ry, false); put(this.gKSign, this.kSigns[(n + 12 + (d > 0 ? 1 : 0)) % 4], f, ry, false); c.obs.push([f[0], f[2], 1.35]); } house(2, 48, z, s, true); }
      // Двір за будинками: проїзд, дитячий майданчик, смітник, тьмяний ліхтар, машини мешканців
      if (n > -10 && n < 9 && !square && kind !== 'gate') { const h = hash2(n, s * 13), P = (u, d) => at(s * u, z + d); if (h < 0.5) { const p = P(39.5, 3); if (!taken(p[0], p[2], null, z, 4)) { put(this.land.yard, this.det, p, face(s, z)); c.obs.push([p[0], p[2], 0.5]); } } else { const p = P(38.2, 2); if (!taken(p[0], p[2], null, z, 1.6)) { put(this.land.bins, this.det, p, face(s, z)); c.obs.push([p[0], p[2], 1.5]); } }
        { const p = P(29.4, -12), ry = face(s, z) - Math.PI / 2; if (!taken(p[0], p[2], null, z, 0.6)) { put(this.lampPost, this.det, p, ry).scale.y = 0.5; c.obs.push([p[0], p[2], 0.15]); W.lamps.push({ c, x: p[0], y: p[1] + 4.1, z: p[2], warm: true }); const g2 = put(this.lampGlow, this.mSod, p, ry, false); g2.scale.y = 0.5; } }
        for (let k = 0; k < 3; k++) if (hash2(n * 7 + k, s * 17) < 0.6) { const d = 8 + k * 5.4 - (k > 1 ? 27 : 0), p = P(36.9, d); if (taken(p[0], p[2], null, z, 0.7)) continue; p[1] -= 0.12; (c.parked ??= []).push({ kind: PARK[Math.floor(r() * PARK.length)], p, yaw: yaw(z + d) + (r() < 0.5 ? Math.PI : 0) + (r() - 0.5) * 0.1, color: PAINTS[Math.floor(r() * PAINTS.length)], snow: 0.95, dirt: 0.4, st: 0, brake: 0.05, lit: false }); } }
      if (kind === 'low') { house(Math.floor(e * 97) % 4, 18, z, s); if (e > 0.12) { const p = at(s * 12.35, z + 9), ry = face(s, z); p[1] += 0.5; put(this.gSign, this.signs[sg], [p[0], p[1] - 1.6, p[2]], ry, false).scale.set(0.62, 0.8, 0.05); } }
      else if (kind === 'tall') house(3 + (n & 1), 23, z, s);
      else if (kind === 'shop') { const p = at(s * 17, z), ry = face(s, z); p[1] -= 0.1; put(this.shop, this.det, p, ry); put(this.gShop, this.shopM, p, ry, false); put(this.gSign, n === 6 && s < 0 ? this.lsign.kino : n % 5 === 3 ? this.sick : this.signs[sg], p, ry, false); wall(p, ry, 20, 11); house(3 + ((n + 1) & 1), 47, z, s, true); }
      else if (kind === 'gas') { // занедбана заправка на в'їзді: колонки до дороги, будка позаду
        const p = at(s * 15.5, z + 5), ry = face(s, z + 5), G = new THREE.Group(); p[1] += 0.02; G.position.set(...p); G.rotation.y = ry; g.add(G); prop(GAS).then((a) => { for (const [geo, mat, mx] of a) { const m = new THREE.Mesh(geo, mat); m.applyMatrix4(mx); m.applyMatrix4(GAS_AT); m.castShadow = m.receiveShadow = true; G.add(m); } });
        const cs = Math.cos(ry), sn = Math.sin(ry), ob = (x, y, q) => c.obs.push([p[0] + cs * x + sn * y, p[2] - sn * x + cs * y, q]); for (const x of [-2.7, -0.9, 0.9, 2.7]) for (const y of [-0.9, 0.5]) ob(x, y, 1.1); for (const x of GAS_OBS) ob(...x); }
      else if (kind === 'garage') { const k = Math.floor(e * 31) % 3, p = at(s * 12.5, z), ry = face(s, z); if (e > 0.5) { put(this.garage, this.det, p, ry); wall(p, ry, 19, 5.6); } else { put(this.gFence, this.fences[k], p, ry); put(this.gFenceTop, this.det, p, ry); wall(p, ry, 24, 1.6); } house(k, 47, z + 4, s, true); }
      else if (kind === 'yard') house(2, 47, z, s, true);
      // другий ряд: силуети з вікнами
      if ((kind === 'low' || kind === 'tall') && (n + (s > 0 ? 1 : 0)) % 2 === 0) house(1 + Math.floor(r() * 4), 50 + r() * 8, z + 6, s, true);
      // дрібниці на узбіччі
      if (hash2(n, s * 7) < 0.42 && Math.abs(n) < 9 && !gate && !mark && !square && !(Math.abs(n) % 5 === 2 && s < 0)) { const zk = z0 + 34, p = at(s * 8.3, zk), ry = face(s, zk), q = Math.floor(hash2(n, s * 11) * 4); put(this.kiosk, this.det, p, ry); put(this.gKiosk, this.kioskM, p, ry, false); put(this.gKSign, this.kSigns[q], p, ry, false); c.obs.push([p[0], p[2], 1.35]); }
      else if (Math.abs(n) % 5 === 2 && s < 0) { const p = at(s * 7.6, z0 + 34), ry = face(s, z0 + 34); put(this.stop, this.det, p, ry); wall(p, ry, 5, 1.8, 1.2); }
      if (kind !== 'gas' && !gate && !square && Math.abs(n) % 5 !== 2) for (let k = 0; k < 3; k++) if (hash2(n * 5 + k, s * 3) < 0.55) { const zc2 = z0 + 13 + k * 5.6, p = at(s * (6.95 + r() * 0.25), zc2), ry = yaw(zc2) + (s > 0 ? Math.PI : 0) + (r() - 0.5) * 0.08; p[1] -= 0.16; (c.parked ??= []).push({ kind: PARK[Math.floor(r() * PARK.length)], p, yaw: ry, color: PAINTS[Math.floor(r() * PAINTS.length)], snow: 0.8 + r() * 0.2, dirt: 0.4 + r() * 0.4, st: (r() - 0.5) * 0.8, brake: 0.05, lit: false }); }
      if (Math.abs(n) % 4 === 3 && s > 0) { const p = at(s * 9.6, z0 + 3), ry = yaw(z0 + 3) + Math.PI - 0.25; put(this.board, this.det, p, ry); put(this.gBoard, this.mBoards[Math.abs(n + 3) % 3], p, ry, false); c.obs.push([p[0], p[2], 0.2]); }
    }
    if (LIGHTS.includes(n)) for (const [s, back] of [[-1, 1], [1, 0]]) { const z = z0 + 36, p = at(s * 4.9, z), ry = yaw(z) + (back ? Math.PI : 0); put(this.signal, this.det, p, ry); this.gLens.forEach((q, j) => put(q, this.mLens[j], p, ry, false)); c.obs.push([p[0], p[2], 0.12]); }
    if (n === 0) { const z = z0 + 4, p = at(-17, z - 14); for (const [q, m] of W.trees.spruceB.parts) put(q, m, p, 0.4).scale.set(1.02, 1, 1.02); this.gGar.forEach((q, j) => put(q, this.mGar[j], p, 0, false)); put(this.gStar, this.mStar, p, yaw(z) + Math.PI, false); c.obs.push([p[0], p[2], 1.1]); W.lamps.push({ c, x: p[0], y: p[1] + 3.5, z: p[2], tree: true }); }
    if (Math.abs(n) <= 4) for (const zz of [z0 + 8, z0 + 28]) { const p = at(0, zz); p[1] += 7; put(this.gSwag, this.mGar[Math.abs(n * 2 + (zz > z0 + 20 ? 1 : 0)) % 3], p, yaw(zz), false).scale.x = 1.6; }
    if (n === -8) { const p = at(0, z0 + 24); put(this.pipe, this.det, p, yaw(z0 + 24)).scale.x = 1.38; for (const u of [-6.85, 6.85]) { const q = at(u, z0 + 24); c.obs.push([q[0], q[2], 0.9]); } }
    if (n === -11) for (const s of [-1, 1]) { const p = at(s * 5.4, zc); put(this.land.rail, this.det, p, yaw(zc) + Math.PI / 2); for (let d = -19.5; d <= 19.6; d += 0.8) { const q = at(s * 5.4, zc + d); c.obs.push([q[0], q[2], 0.4]); } } // міст через Устю
    if (city(z0) < 0.5 && city(z0 + 40) >= 0.5) { const z = z0 + 6, p = at(-8.6, z), ry = yaw(z) + Math.PI - 0.2; put(this.stele, this.det, p, ry); put(this.gStele, this.mStele, p, ry); c.obs.push([p[0], p[2], 2.4]); }
  }
}

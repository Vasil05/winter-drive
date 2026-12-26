// Будинки міста, складені з простінків: вікна втоплені в стіну, балкони, під'їзди, дахи, труби. Усе вздовж x, +z до вулиці.
// Кожен будинок — дві сітки: стіни (walls.js, wallMaterial) і вікна (paneMaterial).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, noise2 } from './noise.js';
import { WALL, PANE, solid, pane } from './walls.js';

export const SNOW = 0xdfe8f2;
const BAY = 3, P = WALL.plain, REV = 0.17; // REV — глибина віконного отвору
export const sbox = (w, h, d, x, y, z, layer, color = null, wear = 0.4, o) => solid(new THREE.BoxGeometry(w, h, d).translate(x, y, z), layer, color, wear, o);
export const scyl = (a, b, h, x, y, z, layer, color, wear = 0.4, s = 8) => solid(new THREE.CylinderGeometry(a, b, h, s).translate(x, y, z), layer, color, wear);
// Шапка снігу: м'яка, з нерівним верхом
export function snowcap(w, h, d, x, y, z, s = 1) {
  const g = new THREE.BoxGeometry(w, h, d, Math.max(6, Math.min(24, w * 2 | 0)), 1, Math.max(3, Math.min(12, d * 2 | 0))), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { const e = Math.min(1, (w / 2 - Math.abs(p.getX(i))) / 0.3, (d / 2 - Math.abs(p.getZ(i))) / 0.3); p.setY(i, h * (0.1 + 0.4 * Math.sqrt(Math.max(0, e))) + (noise2(p.getX(i) + s * 7, p.getZ(i)) - 0.5) * h * 0.4); }
  g.computeVertexNormals(); return solid(g.translate(x, y + h / 2, z), P, SNOW);
}

// Стилі. wall — головний шар, trim — цокольний, rot — які секції повторюються вздовж фасаду
//  t тристулкове, d двостулкове, b балкон, s під'їзд, m мале, w глуха стіна, v магазинна вітрина (лише перший поверх)
export const STYLES = [
  { name: 'Хрущовка з силікатної цегли, пошарпана', wall: WALL.silicate, wear: 0.5, L: 36, D: 11, floors: 5, fh: 2.8, rot: 'dbts', accent: [WALL.oldBrick, 0.6], roof: 'gable', rail: ['slate', 'sheet', 'bars'] },
  { name: 'Хрущовка з червоної цегли, стара', wall: WALL.brick, wear: 0.86, L: 36, D: 11, floors: 5, fh: 2.8, rot: 'tbds', roof: 'gable', rail: ['sheet', 'bars', 'slate'] },
  { name: 'Панельна хрущовка в крихті', wall: WALL.gravel, wear: 0.45, L: 36, D: 11, floors: 5, fh: 2.8, panel: 1, rot: 'dbts', roof: 'flat', rail: ['slate', 'slate', 'sheet'] },
  { name: 'Сталінка: облуплений вохристий тиньк', wall: WALL.plaster, color: 0xb8a47c, wear: 0.78, L: 36, D: 12, floors: 3, fh: 3.4, rot: 'dtdsdbd', roof: 'gable', stalin: 1, shop: 1, rail: ['bars'] },
  { name: 'Охайна цегляна п\'ятиповерхівка', wall: WALL.silicate, wear: 0.10, L: 36, D: 11, floors: 5, fh: 2.8, rot: 'dbts', accent: [WALL.brick, 0.08], roof: 'flat', shop: 1, rail: ['sheet', 'slate'] },
  { name: 'Тинькована чотириповерхівка, рожева', wall: WALL.plaster, color: 0xa88c82, wear: 0.34, L: 24, D: 11, floors: 4, fh: 3.0, rot: 'dbts', roof: 'gable', rail: ['bars', 'sheet'] },
  { name: 'Дев\'ятиповерхівка в плитці', wall: WALL.tile, wear: 0.42, L: 36, D: 12, floors: 9, fh: 2.8, panel: 1, rot: 'btsb', roof: 'flat', stripe: 0x6f8f98, rail: ['sheet', 'slate'] },
  { name: 'Панельна п\'ятиповерхівка, фарбований бетон', wall: WALL.concrete, color: 0xa9a08c, wear: 0.72, L: 24, D: 11, floors: 5, fh: 2.8, panel: 1, rot: 'tbds', roof: 'flat', rail: ['slate', 'sheet', 'bars'] },
  { name: 'Сталінка охайна, салатова', wall: WALL.plaster, color: 0x8f9f7c, wear: 0.16, L: 36, D: 12, floors: 4, fh: 3.2, rot: 'dtsdbd', roof: 'gable', stalin: 1, shop: 1, rail: ['bars'] },
  { name: 'Цегляна п\'ятиповерхівка, червона, доглянута', wall: WALL.brick, wear: 0.14, L: 36, D: 11, floors: 5, fh: 2.8, rot: 'dtbs', accent: [WALL.silicate, 0.1], roof: 'flat', rail: ['sheet', 'slate'] },
];
const TINTS = [0x6f8a86, 0x8a7a4c, 0x9ea19c, 0x5d7488, 0x8a5b40, 0xa9a08c, 0x4f6b57]; // у що фарбували балкони
const FRAMED = { t: 'triple', d: 'double', b: 'door', m: 'small', s: 'stair', v: 'shop' };

// Фасад у площині z = 0. kindAt(b, f) каже, що стоїть у секції; back — двір (без вітрин)
function facade(st, L, kindAt, r, S, G, seed, back) {
  const n = Math.round(L / BAY), Y = 1.1, col = st.color ?? null, o = { panel: st.panel ? st.fh : 0, seed, shift: L / 2 }, rect = (x0, y0, x1, y1, layer = st.wall, c = col, wear = st.wear, z = 0) => { if (x1 - x0 < 0.01 || y1 - y0 < 0.01) return; const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, z); S.push(solid(g, layer, c, wear, o)); };
  const slope = st.wall === WALL.plaster ? [WALL.plaster, col] : [WALL.plaster, 0xa19c90];
  for (let b = 0; b < n; b++) for (let f = 0; f < st.floors; f++) {
    const x0 = b * BAY - L / 2, x1 = x0 + BAY, y0 = Y + f * st.fh, y1 = y0 + st.fh, k = kindAt(b, f), kind = FRAMED[k]; if (!kind) { rect(x0, y0, x1, y1); continue; }
    let [, , w, h] = PANE[kind], cy = y0 + 0.85 + h / 2; if (k === 'b') cy = y0 + 0.12 + h / 2; if (k === 's') cy = y1; if (k === 'v') { w = 2.7; cy = y0 + 0.35 + h / 2 - 0.1; } if (st.stalin && k !== 'b' && k !== 's' && k !== 'v') h += 0.35, cy += 0.14; // високі стелі
    const cx = (x0 + x1) / 2, a = cx - w / 2, c = cx + w / 2, lo = cy - h / 2, hi = cy + h / 2;
    if (k === 's') { // вікно сходів між поверхами: належить двом рядам одразу
      if (f === 0) rect(x0, y0, x1, lo); else rect(x0, y0 + h / 2, x1, lo); if (f === st.floors - 1) { rect(x0, lo, x1, y1); continue; } rect(x0, lo, a, hi); rect(c, lo, x1, hi);
    } else { rect(x0, y0, x1, lo); rect(x0, hi, x1, y1); rect(x0, lo, a, hi); rect(c, lo, x1, hi); }
    const side = (g) => S.push(solid(g, slope[0], slope[1], 0.3, { seed })); // укоси
    side(new THREE.PlaneGeometry(REV, h).rotateY(Math.PI / 2).translate(a, cy, -REV / 2)); side(new THREE.PlaneGeometry(REV, h).rotateY(-Math.PI / 2).translate(c, cy, -REV / 2)); side(new THREE.PlaneGeometry(w, REV).rotateX(Math.PI / 2).translate(cx, hi, -REV / 2)); S.push(solid(new THREE.PlaneGeometry(w, REV).rotateX(-Math.PI / 2).translate(cx, lo, -REV / 2), P, SNOW));
    const bars = f === 0 && (k === 't' || k === 'd'); G.push(pane(kind, cx, cy, r, { w, h, v: bars && r() < 0.55 ? 12 + Math.floor(r() * 4) : kind === 'triple' || kind === 'double' ? Math.floor(r() * 12) : undefined, lit: k === 'v' ? r() < 0.8 : k === 's' ? r() < 0.62 : r() < 0.36, room: k === 's' ? [2.8, 2.6] : undefined }).translate(0, 0, -REV));
    if (k !== 'b' && k !== 's' || f === 0) S.push(sbox(w + 0.12, 0.03, 0.2, cx, lo - 0.02, 0.05, WALL.metal, 0x8d9092, 0.5), sbox(w + 0.06, 0.05 + r() * 0.06, 0.16, cx, lo + 0.02, 0.04, P, SNOW)); // відлив зі снігом
    if (st.wall < 2 && k !== 'b') S.push(solid(new THREE.PlaneGeometry(w + 0.5, 0.2).translate(cx, hi + 0.1, 0.006), WALL.concrete, null, 0.4, { seed })); // перемичка
    if (st.accent && k !== 'b' && k !== 's' && k !== 'v' && f > 0) rect(cx - w / 2, lo - 0.75, cx + w / 2, lo - 0.05, st.accent[0], null, st.accent[1], 0.008); // цегляна вставка під вікном
    if (st.stripe && k !== 'b' && k !== 's') rect(x0 + 0.05, y0 + 0.08, x1 - 0.05, y0 + 0.72, st.wall, st.stripe, st.wear, 0.006);
    if (st.stalin && k !== 'v' && k !== 's') { const T = [WALL.plaster, 0xb8b09c, 0.35]; S.push(sbox(w + 0.44, 0.13, 0.16, cx, hi + 0.12, 0.07, ...T), sbox(0.16, h, 0.08, a - 0.1, cy, 0.03, ...T), sbox(0.16, h, 0.08, c + 0.1, cy, 0.03, ...T)); if (f === 1) S.push(sbox(w + 0.6, 0.1, 0.26, cx, hi + 0.42, 0.11, ...T), sbox(w + 0.6, 0.07, 0.24, cx, hi + 0.5, 0.11, P, SNOW)); }
  }
}
// Балкон: плита з облупленим краєм, огорожа (шифер, бляха або прути), у кого засклений, у кого мотлох
function balcony(x, y, st, r, S, G, F) {
  const w = 2.75, d = 1.0, z = F + d / 2, rail = st.rail[Math.floor(r() * st.rail.length)], tint = TINTS[Math.floor(r() * TINTS.length)], wear = 0.25 + r() * 0.75, seed = r(), shut = r() < 0.52, ry = y + 0.55;
  S.push(sbox(w, 0.15, d + 0.06, x, y, z, WALL.concrete, null, 0.8, { seed }));
  const put = (layer, c) => S.push(sbox(w, 1.0, 0.035, x, ry, F + d, layer, c, wear, { seed, shift: seed * 2 }), sbox(0.035, 1.0, d, x - w / 2, ry, z, layer, c, wear, { seed }), sbox(0.035, 1.0, d, x + w / 2, ry, z, layer, c, wear, { seed }));
  if (rail === 'slate') put(WALL.slate, r() < 0.5 ? null : tint); else if (rail === 'sheet') put(WALL.metal, tint);
  else { for (let u = -w / 2; u <= w / 2 + 0.01; u += 0.137) S.push(sbox(0.016, 0.98, 0.016, x + u, ry, F + d, P, 0x2c3134)); for (const s of [-1, 1]) for (let u = 0.12; u < d; u += 0.16) S.push(sbox(0.016, 0.98, 0.016, x + s * w / 2, ry, F + u, P, 0x2c3134)); if (r() < 0.6) S.push(sbox(w - 0.1, 0.62 + r() * 0.3, 0.02, x, ry - 0.08, F + d - 0.04, r() < 0.5 ? WALL.metal : WALL.slate, tint, wear, { seed })); }
  S.push(sbox(w + 0.04, 0.05, 0.07, x, y + 1.07, F + d, WALL.metal, 0x6b6f70, 0.6));
  if (shut) { const h = 1.38, lit = r() < 0.2, cy = y + 1.1 + h / 2, a = pane('loggia', 0, 0, r, { w, h, lit, I: 0.5 }).translate(x, cy, F + d); G.push(a); for (const s of [-1, 1]) G.push(pane('loggia', 0, 0, r, { w: d, h, lit, I: 0.5 }).rotateY(s * Math.PI / 2).translate(x + s * w / 2, cy, z)); S.push(sbox(w + 0.16, 0.05, d + 0.12, x, y + 2.53, z, WALL.metal, 0x70716e, 0.8), sbox(w + 0.12, 0.14, d + 0.08, x, y + 2.62, z, P, SNOW)); }
  else { S.push(sbox(w, 0.06, 0.1, x, y + 1.12, F + d, P, SNOW)); if (r() < 0.6) { S.push(sbox(0.014, 0.014, d * 0.9, x - 0.9, y + 2.1, z, P, 0x33363a)); for (let k = 0; k < 4; k++) { const c = [0x8a3a34, 0x9a9484, 0x3e5a78, 0xb8b2a4][Math.floor(r() * 4)]; S.push(sbox(0.34, 0.35 + r() * 0.4, 0.015, x - 0.8 + k * 0.45, y + 1.75, F + 0.55 + r() * 0.2, WALL.plaster, c, 0)); } S.push(sbox(1.9, 0.012, 0.012, x - 0.1, y + 2.05, F + 0.65, P, 0x33363a)); } if (r() < 0.5) S.push(sbox(0.7, 0.85, 0.35, x + 0.85, y + 0.5, F + 0.3, WALL.metal, TINTS[Math.floor(r() * 7)], 0.7)); }
}
function gableRoof(L, D, y, seed, S) { // двосхилий шиферний дах: сніг лежить нерівно, під гребенем і біля карниза видно шифер
  const nx = Math.round(L / 1.2), nz = 12, rise = 2.4, pos = [], C = [], c1 = new THREE.Color(SNOW), c2 = new THREE.Color(0x4b4d50), c = new THREE.Color();
  const at = (i, j) => { const x = (i / nx - 0.5) * (L + 0.9), t = j / nz * 2 - 1, e = noise2(x * 0.35 + seed * 9, t * 5), bare = Math.min(1, Math.max(0, e - 0.62) * 3 + Math.max(0, Math.abs(t) - 0.93) * 6); return [x, y + rise * (1 - Math.abs(t)) + 0.26 * (1 - bare), t * (D / 2 + 0.55), bare]; };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const a = at(i, j), b = at(i + 1, j), d = at(i, j + 1), e = at(i + 1, j + 1); for (const v of [a, d, b, b, d, e]) { pos.push(v[0], v[1], v[2]); c.copy(c1).lerp(c2, v[3]); C.push(c.r, c.g, c.b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); const s = solid(g, P); s.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); S.push(s); S.push(solid(new THREE.BoxGeometry(L + 0.9, 0.05, D + 1.1).translate(0, y - 0.02, 0), WALL.concrete, 0x5d5a54, 0.7));
}

export function makeHouse(st, seed) {
  const r = rng(seed * 977 + 13), S = [], G = [], { L, D, floors, fh, rot } = st, n = Math.round(L / BAY), F = D / 2, Y = 1.1, H = Y + floors * fh, sd = r();
  const mirror = seed % 2, at = (b) => rot[(mirror ? n - 1 - b : b) % rot.length], shops = st.shop;
  const front = (b, f) => { const k = at(b); return k === 'b' && f === 0 ? (shops ? 'v' : 't') : shops && f === 0 && k !== 's' ? 'v' : k; };
  const wall = (len, kind, ry, x, z, back) => { const s = [], g = []; facade(st, len, kind, r, s, g, sd + (back ? 0.37 : 0), back); const M = new THREE.Matrix4().makeTranslation(x, 0, z).multiply(new THREE.Matrix4().makeRotationY(ry)); for (const q of s) S.push(q.applyMatrix4(M)); for (const q of g) G.push(q.applyMatrix4(M)); };
  wall(L, front, 0, 0, F); wall(L, (b, f) => { const k = at(n - 1 - b); return k === 'b' || k === 's' ? 'd' : k; }, Math.PI, 0, -F, true);
  { // торці: глуха стіна, інколи стовпчик малих вікон
    const nb = Math.floor(D / BAY), LL = nb * BAY, gap = (D - LL) / 2; for (const s of [-1, 1]) { const col = r() < 0.6 ? 1 + Math.floor(r() * (nb - 1)) : -1; wall(LL, (b) => (b === col ? 'm' : 'w'), s * Math.PI / 2, s * L / 2, 0); for (const e of [-1, 1]) S.push(solid(new THREE.PlaneGeometry(gap, H - Y).rotateY(s * Math.PI / 2).translate(s * L / 2, (H + Y) / 2, e * (D / 2 - gap / 2)), st.wall, st.color ?? null, st.wear, { seed: sd, shift: D / 2, panel: st.panel ? fh : 0 })); } }
  // цоколь, вимощення, карниз
  const base = st.stalin ? [WALL.concrete, 0x6f6a60, 0.6] : [WALL.concrete, 0x5e5a53, 0.85]; S.push(sbox(L + 0.14, Y + 0.05, D + 0.14, 0, Y / 2 - 0.02, 0, ...base, { seed: sd }), sbox(L + 1.6, 0.14, D + 1.8, 0, 0.36, 0, WALL.concrete, null, 0.7)); for (let x = -L / 2 + 1.5; x < L / 2; x += 6) S.push(sbox(0.6, 0.35, 0.04, x, 0.72, F + 0.07, P, 0x0c0d0f)); // підвальні віконця
  S.push(sbox(L + 0.5, 0.3, D + 0.5, 0, H + 0.15, 0, WALL.concrete, 0x8b8880, 0.6)); if (st.stalin) S.push(sbox(L + 0.9, 0.16, D + 0.9, 0, H + 0.36, 0, WALL.plaster, 0xb8b09c, 0.4), sbox(L + 0.2, 0.22, D + 0.2, 0, H - 0.35, 0, WALL.plaster, 0xb8b09c, 0.4), sbox(L + 0.16, 0.16, D + 0.16, 0, Y + fh, 0, WALL.plaster, 0xb8b09c, 0.4));
  if (st.stalin) { for (const s of [-1, 1]) for (let k = 0; k * 0.56 < H - Y - 0.9; k++) S.push(sbox(k % 2 ? 0.5 : 0.78, 0.46, 0.1, s * (L / 2 - (k % 2 ? 0.23 : 0.37)), Y + 0.3 + k * 0.56, F + 0.02, WALL.plaster, 0xb8b09c, 0.45)); for (let x = -L / 2 + 0.3; x < L / 2; x += 0.6) S.push(sbox(0.16, 0.2, 0.22, x, H + 0.2 - 0.15, F + 0.32, WALL.plaster, 0xb8b09c, 0.3)); } // рустовані кути, сухарики
  if (st.roof === 'gable') {
    gableRoof(L, D, H + 0.4, seed, S); for (const s of [1, -1]) { const t = new THREE.BufferGeometry(), v = [[s * F], [-s * F]]; t.setAttribute('position', new THREE.Float32BufferAttribute([s * L / 2, H + 0.3, v[0][0], s * L / 2, H + 0.3, v[1][0], s * L / 2, H + 2.7, 0], 3)); t.computeVertexNormals(); S.push(solid(t, st.wall === WALL.gravel ? WALL.brick : st.wall, st.color ?? null, Math.min(1, st.wear + 0.15), { seed: sd, shift: D / 2 })); }
    for (let k = 0; k < L / 9; k++) { const x = (k + 0.5) * 9 - L / 2; S.push(sbox(0.75, 1.3, 0.55, x, H + 2.7, 0.4, WALL.oldBrick, null, 0.8), sbox(0.8, 0.14, 0.6, x, H + 3.4, 0.4, P, SNOW)); }
    for (const z of [F + 0.42, -F - 0.42]) for (const y of [0.75, 1.05]) S.push(sbox(L + 0.6, 0.025, 0.025, 0, H + y - 0.05, z, P, 0x3c3630));
  } else { const cap = [st.wall === WALL.tile ? WALL.concrete : st.wall, st.color ?? null, st.wear]; for (const e of [-1, 1]) S.push(sbox(L + 0.2, 0.7, 0.25, 0, H + 0.6, e * F, ...cap, { seed: sd, shift: L / 2 }), sbox(0.25, 0.7, D, e * L / 2, H + 0.6, 0, ...cap, { seed: sd })); S.push(snowcap(L + 0.4, 0.2, 0.42, 0, H + 0.94, F, seed), snowcap(L - 0.4, 0.45, D - 0.4, 0, H + 0.3, 0, seed)); for (let k = 0; k < 2; k++) S.push(sbox(3.2, 2.1, 3, (k - 0.5) * L * 0.5, H + 1.3, -1, st.wall === WALL.silicate ? WALL.oldSilicate : WALL.oldBrick, null, 0.6), snowcap(3.5, 0.3, 3.3, (k - 0.5) * L * 0.5, H + 2.35, -1, k)); }
  for (let k = 0; k < L / 7; k++) { const x = (k + 0.3 + r() * 0.5) * 7 - L / 2, a = r() * 2, h = 2.6 + r(); S.push(scyl(0.02, 0.02, h, x, H + 2.2 + h / 2, 0.3 - a, P, 0x33363a, 0, 4)); for (let j = 0; j < 3; j++) S.push(sbox(1.2 - j * 0.28, 0.022, 0.022, x, H + 2 + h - j * 0.24, 0.3 - a, P, 0x33363a)); } // антени
  // балкони й під'їзди
  for (let b = 0; b < n; b++) { const x = (b + 0.5) * BAY - L / 2, k = at(b);
    if (k === 'b') for (let f = 1; f < floors; f++) balcony(x, Y + f * fh + 0.02, st, r, S, G, F);
    if (k === 's') { const door = [0x4a3020, 0x33473c, 0x3f3550, 0x5a4a34][Math.floor(r() * 4)]; S.push(sbox(2.7, 0.16, 1.9, x, 3.02, F + 0.95, WALL.concrete, null, 0.9), snowcap(2.7, 0.32, 1.9, x, 3.1, F + 0.95, b), sbox(1.62, 2.26, 0.1, x, 1.62, F + 0.04, WALL.concrete, 0x8d8a82, 0.6), sbox(0.7, 2.05, 0.09, x - 0.36, 1.58, F + 0.08, WALL.metal, door, 0.75, { seed: r() }), sbox(0.66, 2.05, 0.09, x + 0.36, 1.58, F + (r() < 0.4 ? 0.13 : 0.08), WALL.metal, door, 0.95, { seed: r() }), sbox(2.4, 0.5, 1.7, x, 0.25, F + 0.85, WALL.concrete, null, 0.8), sbox(0.28, 0.4, 0.02, x + 1.1, 2.2, F + 0.02, WALL.metal, 0x31517a, 0.5));
      for (const s of [-1, 1]) S.push(sbox(0.26, 2.5, 1.5, x + s * 1.28, 1.7, F + 0.75, st.wall < 2 ? st.wall : st.stalin ? WALL.plaster : WALL.concrete, st.stalin ? 0xa89a80 : null, 0.7, { seed: sd })); G.push(pane('stair', x, 2.62, r, { w: 0.5, h: 0.18, lit: true, I: 1.6 }).translate(0, 0, F + 0.12));
      for (const s of [-1, 1]) S.push(sbox(1.5, 0.07, 0.34, x + s * 2.4, 0.86, F + 1.6, WALL.metal, 0x5b452d, 0.3), sbox(0.08, 0.5, 0.3, x + s * 2.4 - 0.55, 0.6, F + 1.6, WALL.concrete, null), sbox(0.08, 0.5, 0.3, x + s * 2.4 + 0.55, 0.6, F + 1.6, WALL.concrete, null), sbox(1.5, 0.09, 0.34, x + s * 2.4, 0.93, F + 1.6, P, SNOW)); } }
  // ринви, газова труба, бурульки, дроти
  const pipe = (x, z, s) => { const c = 0x9fa09b; S.push(scyl(0.075, 0.075, H - 0.95, x, H / 2 + 0.4, z + s * 0.13, WALL.metal, c, 0.6, 7), scyl(0.16, 0.08, 0.34, x, H - 0.05, z + s * 0.13, WALL.metal, c, 0.6, 7), solid(new THREE.CylinderGeometry(0.075, 0.075, 0.6, 7).rotateX(s * 0.9).translate(x, 0.76, z + s * 0.33), WALL.metal, c, 0.8)); for (let y = 2; y < H; y += 2.8) S.push(sbox(0.2, 0.05, 0.2, x, y, z + s * 0.1, P, 0x4c4a46)); };
  for (let b = rot.length; b < n; b += rot.length) pipe(b * BAY - L / 2, F, 1); for (const s of [-1, 1]) { pipe(s * (L / 2 - 0.25), F, 1); pipe(s * (L / 2 - 0.25), -F, -1); }
  if (!shops) { S.push(solid(new THREE.CylinderGeometry(0.035, 0.035, L, 6).rotateZ(Math.PI / 2).translate(0, Y + fh - 0.12, F + 0.1), WALL.metal, 0xb39a34, 0.5)); for (let b = 0; b < n; b += 2) S.push(scyl(0.022, 0.022, 0.75, b * BAY + 0.35 - L / 2, Y + fh - 0.48, F + 0.08, WALL.metal, 0xb39a34, 0.5, 5)); }
  for (let k = 0; k < L * 1.2; k++) { const x = (r() - 0.5) * L, h = 0.12 + r() * r() * 0.9; S.push(solid(new THREE.ConeGeometry(0.035, h, 4).rotateX(Math.PI).translate(x, H + (st.stalin ? 0.26 : 0.02) - h / 2, F + (st.stalin ? 0.42 : 0.23)), P, 0xaebccb)); }
  return { L, D, H, wall: mergeGeometries(S), win: mergeGeometries(G) };
}

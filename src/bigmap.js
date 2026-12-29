// Повна карта: увесь світ на весь екран. Тягнеш мишею або пальцем, наближаєш коліщатком, двома пальцями чи кнопками. Гра тим часом стоїть.
import { roadX, sideX, wild, trailU, SUMMIT, WILD_Z, CITY_Z, Z0, Z1, RING_Z, CUT, VILLAGES } from './road.js';
import { paths, RALLY, TUNNELS, places, byName, at } from './net.js';
import { ICON } from './minimap.js';
import { clamp } from './noise.js';

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif', TAU = Math.PI * 2, NEAR = 6, INK = '#f4f7fb';
// Світ → аркуш: північ угорі, як на малій мапі. x світу росте ліворуч
const line = (P, pts, close) => { pts.forEach(([x, z], i) => (i ? P.lineTo(-x, -z) : P.moveTo(-x, -z))); if (close) P.closePath(); };

export class BigMap {
  constructor(box, onClose) {
    this.box = box; this.c = box.querySelector('canvas'); this.x = this.c.getContext('2d'); this.open = false; this.m = 1; this.cx = this.cy = 0; this.onClose = onClose; const c = this.c, P = this.fingers = new Map();
    const at = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, mid = () => { const a = [...P.values()]; return a.length < 2 ? [...a[0], 0] : [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2, Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1])]; };
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); P.set(e.pointerId, at(e)); });
    c.addEventListener('pointermove', (e) => { if (!P.has(e.pointerId)) return; const a = mid(); P.set(e.pointerId, at(e)); const b = mid(); this.pan(b[0] - a[0], b[1] - a[1]); if (a[2] > 10 && b[2] > 10) this.zoom(b[2] / a[2], b[0], b[1]); });
    for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, (e) => P.delete(e.pointerId));
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(-clamp(e.deltaY, -80, 80) * (e.ctrlKey ? 0.012 : 0.0035)), ...at(e)); }, { passive: false }); // щипок на трекпаді приходить як коліщатко з ctrl
    for (const b of box.querySelectorAll('[data-map]')) b.onclick = () => { this.do(b.dataset.map); b.blur(); };
  }
  do(k) { if (k === 'in') this.zoom(1.5); else if (k === 'out') this.zoom(1 / 1.5); else if (k === 'me') this.center(); else if (k === 'all') this.whole(); else if (k === 'close') this.show(false); }
  build() { // лінії складаємо один раз, далі лише масштабуємо
    const G = this.g = { road: new Path2D(), hwy: new Path2D(), mud: new Path2D(), yard: new Path2D(), tun: new Path2D(), lake: new Path2D(), hill: new Path2D(), river: new Path2D(), trail: new Path2D() }, W = WILD_Z; let a = [1e9, 1e9, -1e9, -1e9]; const grow = (x, z) => { a = [Math.min(a[0], -x), Math.min(a[1], -z), Math.max(a[2], -x), Math.max(a[3], -z)]; };
    for (const p of paths) {
      const P = p.yard ? G.yard : p.mud[0] > 0.5 ? G.mud : G.hwy; let was = null; const e = p.long ? 4 : 2;
      for (let i = 0; ; i += e) { if (i > p.n - 1) i = p.n - 1; const T = p.tun[i] ? G.tun : P, x = p.X[i], z = p.Z[i]; if (T !== was) { if (was) { was.lineTo(-x, -z); } T.moveTo(-x, -z); was = T; } else T.lineTo(-x, -z); grow(x, z); if (i === p.n - 1) break; }
    }
    const main = (from, to) => { const o = []; for (let z = from; z < to; z += 8) o.push([roadX(z), z]); o.push([roadX(to), to]); o.forEach((q) => grow(...q)); line(G.road, o); }; main(Z0, RING_Z - CUT); main(RING_Z + CUT, Z1);
    const side = (u, d) => [sideX(u, W + d), W + d], loop = (f) => Array.from({ length: 41 }, (_, i) => f(i / 40 * TAU));
    line(G.lake, loop((w) => side(-(74 + 42 * Math.cos(w)), -49 + 191 * Math.sin(w))), true); for (let r = 0; r < 3; r++) line(G.hill, loop((w) => side(SUMMIT[0] + Math.cos(w) * (13 + r * 14), SUMMIT[1] + Math.sin(w) * (45 + r * 50))), true);
    { const o = []; for (let u = -84; u < 120; u += 6) { const k = clamp((-u - 28) / 57, 0, 1); o.push(side(u || 1, u > 0 ? 185 + 10 * Math.sin(u * 0.05) : 185 - 62 * k * k * (3 - 2 * k))); } line(G.river, o); }
    for (const [s, p, q] of [[1, -258, 163], [-1, -230, 255]]) { let o = []; for (let z = W + p; z <= W + q; z += 5) { const u = trailU(z, s); if (wild(z) > 0 && Math.abs(u) > 1) o.push([sideX(u, z), z]); else { line(G.trail, o); o = []; } } line(G.trail, o); }
    const hw = byName['Траса'], on = (s) => { const q = at(hw, s, 0); return [q.x, q.z]; }, ral = at(RALLY.p, RALLY.start), mid = (n) => { const p = byName[n]; return p && [p.X[p.n >> 1], p.Z[p.n >> 1]]; };
    this.marks = [['town', 'Рівне', roadX(CITY_Z), CITY_Z], ...VILLAGES.map(([z, n]) => ['home', n, roadX(z), z]), ['hill', 'Лиса гора', ...side(...SUMMIT)], ['lake', 'Озеро', ...side(-62, -40)], ['pass', 'Перевал', ...on(places.pass)], ...TUNNELS.map((t) => ['tun', 'Тунель', ...on((t.a + t.b) / 2)]), ['race', 'Ралі', ral.x, ral.z]];
    this.names = [['Траса', ...on(2600)], ['Траса', ...on(13900)], ['Північна', ...(mid('Північна') ?? [0, 0])], ['Обʼїзна', ...(mid('Обʼїзна') ?? [0, 0])]].filter((n) => n[1]); this.b = a;
  }
  show(on, veh, cars, color) {
    if (on === this.open) return; this.open = on; this.box.hidden = !on; document.body.classList.toggle('mapping', on); this.fingers.clear();
    if (on) { if (!this.g) this.build(); this.veh = veh; this.cars = cars; this.color = color; this.size(); this.m = clamp(3.2, this.min, NEAR); this.center(); } else this.onClose?.();
  }
  size() { const w = this.c.clientWidth, h = this.c.clientHeight, d = Math.min(devicePixelRatio || 1, 2); this.w = w; this.h = h; this.d = d; this.c.width = Math.round(w * d); this.c.height = Math.round(h * d); const [x0, y0, x1, y1] = this.b; this.fitM = Math.max((x1 - x0) / Math.max(80, w - 100), (y1 - y0) / Math.max(80, h - 130)); this.min = 0.25; this.m = clamp(this.m, this.min, this.fitM * 1.15); this.dirty = true; } // m — метрів у пікселі
  pan(dx, dy) { const [x0, y0, x1, y1] = this.b; this.cx = clamp(this.cx - dx * this.m, x0, x1); this.cy = clamp(this.cy - dy * this.m, y0, y1); this.dirty = true; }
  zoom(k, x = this.w / 2, y = this.h / 2) { const m = clamp(this.m / k, this.min, this.fitM * 1.15), f = this.m - m; this.cx += (x - this.w / 2) * f; this.cy += (y - this.h / 2) * f; this.m = m; this.pan(0, 0); }
  center() { this.cx = -this.veh.p[0]; this.cy = -this.veh.p[2]; this.pan(0, 0); }
  whole() { const [x0, y0, x1, y1] = this.b; this.m = this.fitM; this.cx = (x0 + x1) / 2; this.cy = (y0 + y1) / 2; this.dirty = true; }
  key(code) { const s = 90; ({ ArrowUp: () => this.pan(0, s), KeyW: () => this.pan(0, s), ArrowDown: () => this.pan(0, -s), KeyS: () => this.pan(0, -s), ArrowLeft: () => this.pan(s, 0), KeyA: () => this.pan(s, 0), ArrowRight: () => this.pan(-s, 0), KeyD: () => this.pan(-s, 0), Equal: () => this.zoom(1.35), Minus: () => this.zoom(1 / 1.35), Space: () => this.center() })[code]?.(); }
  draw() {
    if (this.c.clientWidth !== this.w || this.c.clientHeight !== this.h) this.size(); if (!this.dirty) return; this.dirty = false;
    const X = this.x, { w, h, m, g } = this, k = this.d / m, S = (x, z) => [w / 2 + (-x - this.cx) / m, h / 2 + (-z - this.cy) / m];
    X.setTransform(1, 0, 0, 1, 0, 0); X.clearRect(0, 0, this.c.width, this.c.height); X.setTransform(k, 0, 0, k, this.d * w / 2 - this.cx * k, this.d * h / 2 - this.cy * k); X.lineCap = X.lineJoin = 'round'; X.strokeStyle = X.fillStyle = INK;
    const ink = (p, a, px, real = 0) => { X.globalAlpha = a; X.lineWidth = Math.max(px * m, real); X.stroke(p); }; // real — справжня ширина дороги в метрах, коли наблизили
    X.globalAlpha = 0.1; X.fill(g.lake); ink(g.lake, 0.35, 1); ink(g.hill, 0.2, 1); ink(g.river, 0.3, 1.4); if (m < 7) ink(g.yard, 0.34, 1, 3); ink(g.trail, 0.5, 1.1, 2.6); ink(g.mud, 0.6, 1.3, 6); X.setLineDash([6 * m, 5 * m]); ink(g.tun, 0.6, 1.8); X.setLineDash([]); ink(g.hwy, 0.8, 1.8, 7); ink(g.road, 1, 2.4, 7);
    X.setTransform(this.d, 0, 0, this.d, 0, 0); X.textBaseline = 'middle'; X.textAlign = 'center'; const used = [], free = (x, y, a, b) => { if (used.some((u) => Math.abs(u[0] - x) < u[2] + a && Math.abs(u[1] - y) < u[3] + b)) return false; used.push([x, y, a, b]); return true; };
    const text = (t, x, y, a) => { X.globalAlpha = a; X.lineWidth = 4; X.strokeStyle = 'rgba(8,11,16,.9)'; X.strokeText(t, x, y); X.fillStyle = INK; X.fillText(t, x, y); };
    const [vx, vy] = S(this.veh.p[0], this.veh.p[2]); used.push([vx, vy, 10, 10]);
    X.font = `400 14px ${FONT}`; for (const [i, n, x, z] of this.marks) {
      const [sx, sy] = S(x, z); if (sx < -60 || sy < -30 || sx > w + 60 || sy > h + 30) continue; const tw = X.measureText(n).width; if (!free(sx + tw / 2 + 4, sy, tw / 2 + 18, 12)) continue;
      X.globalAlpha = 1; X.fillStyle = 'rgba(8,11,16,.85)'; X.beginPath(); X.arc(sx, sy, 13, 0, TAU); X.fill(); X.save(); X.translate(sx, sy); X.lineWidth = 1.4; X.strokeStyle = INK; X.stroke(ICON[i]); X.restore(); X.textAlign = 'left'; text(n, sx + 18, sy, 1); X.textAlign = 'center';
    }
    X.font = `400 12px ${FONT}`; for (const [n, x, z] of this.names) { const [sx, sy] = S(x, z), tw = X.measureText(n).width; if (free(sx, sy, tw / 2 + 6, 10)) text(n, sx, sy, 0.75); }
    if (m < 5) { X.globalAlpha = 0.85; X.fillStyle = INK; for (const o of this.cars) { const [x, y] = S(o.p[0], o.p[2]); X.beginPath(); X.arc(x, y, 2.6, 0, TAU); X.fill(); } }
    // твоя машина; коли вона за краєм аркуша, стрілка тримається краю
    const F = this.veh.F, x = clamp(vx, 24, w - 24), y = clamp(vy, 24, h - 24); X.save(); X.translate(x, y); X.rotate(Math.atan2(-F[0], F[2])); X.globalAlpha = 1; X.fillStyle = this.color; X.strokeStyle = 'rgba(8,11,16,.9)'; X.lineWidth = 3; X.beginPath(); X.moveTo(0, -11); X.lineTo(7.5, 8); X.lineTo(0, 4); X.lineTo(-7.5, 8); X.closePath(); X.stroke(); X.fill(); X.restore();
    // мірка
    let L = 50; for (const q of [50, 100, 200, 500, 1000, 2000]) if (q / m < 170) L = q; const b = this.box.querySelector('.scale'); b.style.width = L / m + 'px'; b.textContent = L < 1000 ? L + ' м' : L / 1000 + ' км';
  }
}

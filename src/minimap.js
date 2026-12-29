// Мапа: тонкі світлі лінії без рамки, краї розчиняються в картинці. Обертається за машиною: куди їдеш, те вгорі.
import { roadX, toWorldX, sideX, widen, wild, trailU, city, village, SUMMIT, WILD_Z, CITY_Z, Z0, Z1, RING_Z, CUT, VILLAGES } from './road.js';
import { paths, RALLY, TUNNELS, places, byName, at } from './net.js';
import { hash2 } from './noise.js';

const TAU = Math.PI * 2, FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif';
// Значки місць: контур у квадраті 16×16 із центром у нулі
export const ICON = Object.fromEntries(Object.entries({
  hill: 'M-7 5L-2 -4L1 1L3 -2L7 5Z', lake: 'M-6 -2q1.5 -2 3 0t3 0t3 0t3 0M-6 3q1.5 -2 3 0t3 0t3 0t3 0', town: 'M-5.5 6V-6H1V6M1 -1H5.5V6M-7 6H7', pass: 'M-5 6C-5 1 5 2 5 -1S-4 -2 -4 -6',
  race: 'M-4 7V-6H5L2.5 -2.5L5 1H-4', tun: 'M-6 6V0A6 6 0 0 1 6 0V6M-2.5 6V1.5A2.5 2.5 0 0 1 2.5 1.5V6', home: 'M-6 0L0 -6L6 0M-4 -1V6H4V-1',
}).map(([k, d]) => [k, new Path2D(d)]));

export class MiniMap {
  constructor(canvas) { this.c = canvas; this.x = canvas.getContext('2d'); this.box = canvas.parentElement; this.zoom = 0.9; this.mode = 1; this.t = 0; this.n = 0; }
  set(m) { this.mode = m; this.box.hidden = m === 0; this.box.classList.toggle('far', m === 2); this.n = 0; this.t = 9; }
  fit() { // розмір полотна під екран; сторінку питаємо зрідка
    const n = this.c.clientWidth, d = Math.min(devicePixelRatio || 1, 2); if (!n) return false; this.n = n; this.d = d; this.c.width = this.c.height = Math.round(n * d); const X = this.x, r = n / 2;
    this.back = X.createRadialGradient(r, r, 0, r, r, r); this.back.addColorStop(0, 'rgba(8,11,16,.5)'); this.back.addColorStop(0.7, 'rgba(8,11,16,.36)'); this.back.addColorStop(1, 'rgba(8,11,16,0)');
    this.fade = X.createRadialGradient(r, r, 0, r, r, r); this.fade.addColorStop(0.72, '#000'); this.fade.addColorStop(0.98, '#0000'); return true;
  }
  near(x, y, d) { return this.at.some((q) => Math.hypot(q[0] - x, q[1] - y) < d); }
  icon(k, x, y) { // далеке місце тримається краю мапи й блідне
    const X = this.x, r = this.n / 2, R = r - 11, dx = x - r, dy = y - r, d = Math.hypot(dx, dy), out = d > R; if (out) { x = r + dx / d * R; y = r + dy / d * R; } if (this.near(x, y, 17)) return; this.at.push([x, y]);
    X.save(); X.translate(x, y); X.globalAlpha = 1; X.fillStyle = 'rgba(8,11,16,.55)'; X.beginPath(); X.arc(0, 0, 10, 0, TAU); X.fill(); X.scale(0.8, 0.8); X.globalAlpha = out ? 0.6 : 1; X.lineWidth = 1.7; X.stroke(ICON[k]); X.restore();
  }
  draw(dt, veh, cars, t, color) {
    if (!this.mode || (this.t += dt) < (this.mode === 2 ? 0.08 : 0.03)) return; if ((this.look = (this.look ?? 0) + this.t) > 1) { this.look = 0; if (this.c.clientWidth !== this.n || Math.min(devicePixelRatio || 1, 2) !== this.d) this.n = 0; } if (!this.n && !this.fit()) return;
    const X = this.x, N = this.n, far = this.mode === 2, sp = Math.hypot(veh.v[0], veh.v[2]), want = (far ? 690 : 161 + sp * 4.1) / N; this.zoom += (want - this.zoom) * (Math.abs(want - this.zoom) > 1 ? 1 : Math.min(1, this.t * 1.3)); this.t = 0;
    const m = this.zoom, h = Math.hypot(veh.F[0], veh.F[2]) || 1, s = veh.F[0] / h, c = veh.F[2] / h, px = veh.p[0], pz = veh.p[2], cy = far ? N / 2 : N * 0.62, W = WILD_Z;
    const P = (x, z) => { const dx = x - px, dz = z - pz; return [N / 2 - (dx * c - dz * s) / m, cy - (dx * s + dz * c) / m]; }, reach = N * m * 0.75, st = Math.max(4, m * 6), z0 = Math.max(Z0, Math.floor((pz - reach) / st) * st), z1 = Math.min(Z1, pz + reach);
    X.setTransform(this.d, 0, 0, this.d, 0, 0); X.clearRect(0, 0, N, N); X.globalAlpha = 1; X.fillStyle = this.back; X.fillRect(0, 0, N, N); X.strokeStyle = X.fillStyle = '#f4f7fb'; X.lineCap = X.lineJoin = 'round';
    const ink = (a, w) => { X.globalAlpha = a; X.lineWidth = w; X.stroke(); X.beginPath(); }, trace = (f, a, b) => { let on = false; for (let z = a; z <= b; z += st) { const x = f(z); if (x === null) { on = false; continue; } const n = P(x, z); if (on) X.lineTo(n[0], n[1]); else X.moveTo(n[0], n[1]); on = true; } };
    X.beginPath();
    // озеро, гора, річка й ґрунтівки
    if (Math.abs(pz - W) < reach + 330) {
      for (let a = 0; a <= 28; a++) { const w = a / 28 * TAU, d = -49 + 191 * Math.sin(w), u = 74 + 42 * Math.cos(w), n = P(sideX(-u, W + d), W + d); a ? X.lineTo(n[0], n[1]) : X.moveTo(n[0], n[1]); } X.globalAlpha = 0.13; X.fill(); ink(0.22, 1);
      for (let r = 0; r < 3; r++) for (let a = 0; a <= 24; a++) { const w = a / 24 * TAU, d = SUMMIT[1] + Math.sin(w) * (45 + r * 50), u = SUMMIT[0] + Math.cos(w) * (13 + r * 14), n = P(sideX(u, W + d), W + d); a ? X.lineTo(n[0], n[1]) : X.moveTo(n[0], n[1]); } ink(0.16, 1);
      for (let u = -84; u < 120; u += 6) { const k = Math.min(1, Math.max(0, (-u - 28) / 57)), d = u > 0 ? 185 + 10 * Math.sin(u * 0.05) : 185 - 62 * k * k * (3 - 2 * k), n = P(sideX(u || 1, W + d), W + d); u > -84 ? X.lineTo(n[0], n[1]) : X.moveTo(n[0], n[1]); } ink(0.22, 1.5);
      for (const [sd, a, b] of [[1, -258, 163], [-1, -230, 255]]) trace((z) => (wild(z) > 0 && Math.abs(z - W) < 262 && Math.abs(trailU(z, sd)) > 1 ? sideX(trailU(z, sd), z) : null), Math.max(z0, W + a), Math.min(z1, W + b)); ink(0.42, 1.2);
    }
    // будинки
    if (!far) { for (let z = Math.ceil(z0 / 20) * 20; z < z1; z += 20) { const k = city(z), v = village(z); if (k < 0.5 && v < 0.6) continue; for (const e of [-1, 1]) { if (hash2(z, e) < 0.2) continue; const a = P(toWorldX(e * (k > 0.5 ? 17 : 18), z), z), r = Math.max(1.5, (k > 0.5 ? 6 : 3) / m); X.rect(a[0] - r, a[1] - r, r * 2, r * 2); } } X.globalAlpha = 0.13; X.fill(); X.beginPath(); }
    // решта доріг за трьома вагами: двір, ґрунт, асфальт; тунель пунктиром
    for (let pass = 0; pass < 3; pass++) {
      for (const p of paths) { if ((p.yard ? 0 : p.mud[0] > 0.5 ? 1 : 2) !== pass || (far && p.yard)) continue; const e = Math.max(1, Math.round(st / p.ds)); let on = false; for (let i = 0; ; i += e) { if (i >= p.n) i = p.n - 1; const dx = p.X[i] - px, dz = p.Z[i] - pz; if (dx > reach || dx < -reach || dz > reach || dz < -reach) { on = false; if (i === p.n - 1) break; if (Math.abs(dx) > reach * 3 || Math.abs(dz) > reach * 3) i += e * 4; continue; } const n = P(p.X[i], p.Z[i]); if (on && !(p.tun[i] && (i / e) % 2 < 1)) X.lineTo(n[0], n[1]); else X.moveTo(n[0], n[1]); on = true; if (i === p.n - 1) break; } }
      ink([0.24, 0.45, 0.72][pass], [1, 1.4, far ? 1.4 : 2.4][pass]);
    }
    trace((z) => (Math.abs(z - RING_Z) < CUT ? null : roadX(z)), z0, z1); ink(0.9, far ? 1.8 : 3); if (!far) { for (const e of [4, -4]) trace((z) => (widen(z) > 1.5 ? toWorldX(e, z) : null), z0, z1); ink(0.9, 3); }
    X.globalCompositeOperation = 'destination-in'; X.globalAlpha = 1; X.fillStyle = this.fade; X.fillRect(0, 0, N, N); X.globalCompositeOperation = 'source-over'; X.fillStyle = '#f4f7fb';
    // інші машини
    const R2 = (N / 2 - 6) ** 2; for (const o of cars) { const n = P(o.p[0], o.p[2]); if ((n[0] - N / 2) ** 2 + (n[1] - N / 2) ** 2 < R2) { X.moveTo(n[0] + 2.6, n[1]); X.arc(n[0], n[1], 2.6, 0, TAU); } } X.globalAlpha = 1; X.lineWidth = 2; X.strokeStyle = 'rgba(8,11,16,.8)'; X.stroke(); X.fill(); X.strokeStyle = '#f4f7fb';
    // куди їхати: значки тримаються краю мапи, поки місце далеко
    this.at = []; const lim = far ? 2600 : 900, mark = (k, x, z, own = 0) => { const d = Math.hypot(x - px, z - pz); if (d < lim && d > own) { const n = P(x, z); this.icon(k, n[0], n[1]); } }, on = (q) => at(byName['Траса'], q, 0);
    mark('town', roadX(CITY_Z), CITY_Z, 460); mark('hill', sideX(SUMMIT[0], W + SUMMIT[1]), W + SUMMIT[1]); mark('lake', sideX(-62, W - 40), W - 40); mark('home', roadX(VILLAGES[0][0]), VILLAGES[0][0], 160); { const q = on(places.pass); mark('pass', q.x, q.z, 200); } { const q = on(TUNNELS[0].a + 480); mark('tun', q.x, q.z, 460); } { const q = at(RALLY.p, RALLY.start); mark('race', q.x, q.z, 60); }
    // північ: напрямок траси
    X.globalAlpha = 0.6; X.font = `500 10px ${FONT}`; X.textAlign = 'center'; X.textBaseline = 'middle'; const nx = N / 2 + s * (N / 2 - 8), ny = N / 2 - c * (N / 2 - 8); if (!this.near(nx, ny, 19)) X.fillText('Пн', nx, ny);
    // сама машина: стрілка кольору панелі
    X.globalAlpha = 1; X.fillStyle = color; X.strokeStyle = 'rgba(8,11,16,.85)'; X.lineWidth = 2.5; X.beginPath(); X.moveTo(N / 2, cy - 8); X.lineTo(N / 2 + 5.5, cy + 6); X.lineTo(N / 2, cy + 3); X.lineTo(N / 2 - 5.5, cy + 6); X.closePath(); X.stroke(); X.fill();
  }
}

// Кругла мапа на бурштиновому дисплеї, як у бортового комп'ютера 90-х: грубі точки, один колір.
// Обертається за машиною: куди їдеш, те вгорі.
import { roadX, toWorldX, sideX, widen, wild, trailU, city, village, SUMMIT, WILD_Z, CITY_Z, Z0, Z1, RING_Z, CUT, VILLAGES } from './road.js';
import { paths, GARAGES, RALLY, TUNNELS, places, byName, at } from './net.js';
import { hash2 } from './noise.js';

const N = 92, DOT = 3; // точок на бік і їхній розмір
const ICON = {
  hill: ['...#...', '..###..', '..#.#..', '.##.##.', '.#...#.', '#######'], lake: ['.......', '.##..##', '#..##..', '.##..##', '#..##..', '.......'], town: ['...##..', '.#.##.#', '.######', '.#.#.##', '.######', '.#.#.##'],
  pass: ['...#...', '..#.#..', '.#...#.', '#..#..#', '..#.#..', '.#...#.'], race: ['##.##..', '##.##..', '..##.##', '..##.##', '##.....', '##.....'], tun: ['..###..', '.#####.', '##...##', '##...##', '##...##', '.......'], gar: ['.#####.', '#.....#', '#######', '#.#.#.#', '#.....#', '#######'],
  fire: ['...#...', '..##...', '..###..', '.##.##.', '.#...#.', '..###..'], home: ['...#...', '..###..', '.#####.', '..#.#..', '..###..', '.......'],
};
export class MiniMap {
  constructor(canvas) { this.c = canvas; canvas.width = canvas.height = N * DOT; this.x = canvas.getContext('2d'); this.b = new Uint8Array(N * N); this.zoom = 1; this.mode = 1; this.t = 0; }
  set(m) { this.mode = m; const box = this.c.closest('#mapBox'); box.hidden = m === 0; box.classList.toggle('far', m === 2); this.t = 9; }
  dot(x, y, v) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= N || y >= N) return; const i = y * N + x; if (this.b[i] < v) this.b[i] = v; }
  line(ax, ay, bx, by, v, w = 0) { const n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)))); if (n > 400) return; for (let i = 0; i <= n; i++) { const x = ax + (bx - ax) * i / n, y = ay + (by - ay) * i / n; if (!w) this.dot(x, y, v); else for (let a = -w; a <= w; a++) for (let c = -w; c <= w; c++) this.dot(x + a, y + c, v); } }
  icon(k, x, y, v = 4) { const R = N / 2 - 6, dx = x - N / 2, dy = y - N / 2, d = Math.hypot(dx, dy); if (d > R) { x = N / 2 + dx / d * R; y = N / 2 + dy / d * R; } x = Math.round(x) - 3; y = Math.round(y) - 3; for (let j = -1; j < 7; j++) for (let i = -1; i < 8; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < N && Y < N) this.b[Y * N + X] = ICON[k][j]?.[i] === '#' ? v : 0; } }
  draw(dt, veh, cars, t, color) {
    if (!this.mode || (this.t += dt) < (this.mode === 2 ? 0.16 : 0.09)) return; this.t = 0; this.b.fill(0);
    const sp = Math.hypot(veh.v[0], veh.v[2]), want = this.mode === 2 ? 7.5 : 1.75 + sp * 0.045; this.zoom += (want - this.zoom) * (Math.abs(want - this.zoom) > 3 ? 1 : 0.12); const m = this.zoom, h = Math.hypot(veh.F[0], veh.F[2]) || 1, s = veh.F[0] / h, c = veh.F[2] / h, px = veh.p[0], pz = veh.p[2], cy = this.mode === 2 ? N / 2 : N * 0.62;
    const P = (x, z) => { const dx = x - px, dz = z - pz; return [N / 2 - (dx * c - dz * s) / m, cy - (dx * s + dz * c) / m]; }, reach = N * m * 0.75, st = Math.max(4, m * 3), z0 = Math.max(Z0, Math.floor((pz - reach) / st) * st), z1 = Math.min(Z1, pz + reach), W = WILD_Z;
    const path = (f, a, b, v, w) => { let q = null; for (let z = a; z <= b; z += st) { const x = f(z); if (x === null) { q = null; continue; } const n = P(x, z); if (q) this.line(q[0], q[1], n[0], n[1], v, w); q = n; } };
    // решта доріг: тунель пунктиром, двори ледь видно
    for (const p of paths) { if (m > 5 && (p.yard || p.one)) continue; const e = Math.max(1, Math.round(st / p.ds)), v = p.yard ? 2 : p.mud[0] > 0.5 ? 2 : 3, w = m < 5 && !p.yard && !p.slip ? 1 : 0; let q = null; for (let i = 0; ; i += e) { if (i >= p.n) i = p.n - 1; const dx = p.X[i] - px, dz = p.Z[i] - pz; if (dx > reach || dx < -reach || dz > reach || dz < -reach) { q = null; if (i === p.n - 1) break; if (Math.abs(dx) > reach * 3 || Math.abs(dz) > reach * 3) i += e * 4; continue; } const n = P(p.X[i], p.Z[i]); if (q && !(p.tun[i] && (i / e) % 2 < 1)) this.line(q[0], q[1], n[0], n[1], v, w); q = n; if (i === p.n - 1) break; } }
    // озеро й річка: рідкі хвилі точок
    for (const C of [W]) { if (Math.abs(pz - C) > reach + 330) continue;
      const g = Math.max(5, m * 2.6); for (let d = -240; d < 142; d += g) for (let u = 32; u < 116; u += g) { const k = Math.min((d + 240) / 40, (142 - d) / 42, 1); if (u < 32 + (1 - k) * 60) continue; const n = P(sideX(-u, C + d), C + d); this.dot(n[0], n[1], 1); this.dot(n[0] + 1, n[1], 1); }
      for (let r = 0; r < 3; r++) { let q = null; for (let a = 0; a <= 24; a++) { const w = a / 24 * 6.2832, d = SUMMIT[1] + Math.sin(w) * (45 + r * 50), u = SUMMIT[0] + Math.cos(w) * (13 + r * 14), n = P(sideX(u, C + d), C + d); if (q && a % 2) this.line(q[0], q[1], n[0], n[1], 1); q = n; } }
      let q = null; for (let u = -84; u < 120; u += 6) { const d = u > 0 ? 185 + 10 * Math.sin(u * 0.05) : 185 - 62 * Math.min(1, Math.max(0, (-u - 28) / 57)) ** 2 * (3 - 2 * Math.min(1, Math.max(0, (-u - 28) / 57))), n = P(sideX(u || 1, C + d), C + d); if (q) this.line(q[0], q[1], n[0], n[1], 1); q = n; }
      for (const [sd, a, b] of [[1, -258, 163], [-1, -230, 255]]) path((z) => (wild(z) > 0 && Math.abs(z - C) < 262 && Math.abs(trailU(z, sd)) > 1 ? sideX(trailU(z, sd), z) : null), Math.max(z0, C + a), Math.min(z1, C + b), 2);
    }
    // будинки
    if (m < 5) for (let z = Math.ceil(z0 / 20) * 20; z < z1; z += 20) { const k = city(z), v = village(z); if (k < 0.5 && v < 0.6) continue; for (const e of [-1, 1]) { if (hash2(z, e) < 0.2) continue; const u = e * (k > 0.5 ? 17 : 18), a = P(toWorldX(u, z), z), r = (k > 0.5 ? 6 : 3) / m; for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) this.dot(a[0] + i, a[1] + j, 1); } }
    path((z) => (Math.abs(z - RING_Z) < CUT ? null : roadX(z)), z0, z1, 3, m > 5 ? 0 : 1); if (m < 5) path((z) => (widen(z) > 1.5 ? toWorldX(4, z) : null), z0, z1, 3, 1), path((z) => (widen(z) > 1.5 ? toWorldX(-4, z) : null), z0, z1, 3, 1);
    if (t % 0.8 < 0.62) for (const o of cars) { const n = P(o.p[0], o.p[2]); this.dot(n[0], n[1], 4); this.dot(n[0] + 1, n[1], 4); this.dot(n[0], n[1] + 1, 4); this.dot(n[0] + 1, n[1] + 1, 4); }
    // куди їхати: значки тримаються краю мапи, поки місце далеко
    const lim = this.mode === 2 ? 2600 : 900, mark = (k, x, z, own = 0) => { const d = Math.hypot(x - px, z - pz); if (d < lim && d > own) { const n = P(x, z); this.icon(k, n[0], n[1]); } }, on = (s) => at(byName['Траса'], s, 0);
    mark('hill', sideX(SUMMIT[0], W + SUMMIT[1]), W + SUMMIT[1]); mark('lake', sideX(-62, W - 40), W - 40); mark('town', roadX(CITY_Z), CITY_Z, 460); mark('home', roadX(VILLAGES[0][0]), VILLAGES[0][0], 160); { const q = on(places.pass); mark('pass', q.x, q.z, 200); } { const q = on(TUNNELS[0].a + 480); mark('tun', q.x, q.z, 460); } { const q = at(RALLY.p, RALLY.start); mark('race', q.x, q.z, 60); } let g = null; for (const q of GARAGES) if (!g || Math.hypot(q.x - px, q.z - pz) < Math.hypot(g.x - px, g.z - pz)) g = q; mark('gar', g.x, g.z, 12);
    // сама машина: стрілка
    const ax = N >> 1, ay = Math.round(cy); for (let j = -5; j <= 4; j++) { const w = j < 2 ? Math.floor((j + 5) / 2) : 3; for (let i = -w - 1; i <= w + 1; i++) this.b[(ay + j) * N + ax + i] = Math.abs(i) <= w && !(j > 1 && Math.abs(i) < j - 1) ? 5 : 0; }
    const X = this.x, A = [0, 0.26, 0.5, 0.72, 0.95, 1]; X.clearRect(0, 0, N * DOT, N * DOT); X.fillStyle = color; const R2 = (N / 2) ** 2;
    for (let v = 1; v < 6; v++) { X.globalAlpha = A[v]; X.beginPath(); for (let i = 0; i < N * N; i++) if (this.b[i] === v) { const x = i % N, y = (i / N) | 0; if ((x - N / 2 + 0.5) ** 2 + (y - N / 2 + 0.5) ** 2 < R2) X.rect(x * DOT, y * DOT, DOT - 0.6, DOT - 0.6); } X.fill(); }
    // північ: напрямок траси
    const nx = N / 2 + s * (N / 2 - 4), ny = N / 2 - c * (N / 2 - 4); X.globalAlpha = 0.9; X.font = '600 21px Handjet, monospace'; X.textAlign = 'center'; X.textBaseline = 'middle'; X.fillText('Пн', nx * DOT, ny * DOT); X.globalAlpha = 1;
  }
}

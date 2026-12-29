// Звук за місцем. Луна справжня: записи того, як відлунюють постріл і петарда в тунелі, зимовому лісі й на вулиці (sounds/room-*.mp3, звідки взято — у README),
// і крізь них проходить усе, що звучить надворі: вихлоп, попкорн, стартер, сигнал, занос, удари, чужі машини. Чутно ту луну, яка тут є:
// дерева й будинки рахуються окремо ліворуч і праворуч, тож на узліссі відлунює лише ліс, а в полі тихо. Сам вихлоп лишається який був.
import { clamp, smooth } from './noise.js';
import { TUNNELS } from './net.js';
import { PHONE } from './phone.js';
import { VER } from './layers.js';

const SEC = PHONE ? { tunnel: 1.5, forest: 0.8, street: 0.7 } : { tunnel: 2.8, forest: 1.5, street: 1.1 }; // на телефоні луна коротша: менше роботи
const LOUD = { tunnel: 0.9, forest: 0.8, street: 0.85 };
const near = (list, x, z, rx, rz, far, half, o) => { // скільки цього добра ліворуч і праворуч та як воно далеко
  for (const [a, b, w] of list) { const dx = a - x, dz = b - z, q = dx * dx + dz * dz; if (q > far * far) continue; const d = Math.sqrt(q) + 0.01, k = w / (1 + q / half / half), s = 0.5 + 0.5 * clamp((dx * rx + dz * rz) / d * 1.6, -1, 1); o[0] += k * (1 - s); o[1] += k * s; o[2] += k * (1 - s) * d; o[3] += k * s * d; }
  return o;
};
const side = (o, full, i) => 1 - Math.exp(-o[i] / full), away = (o, i) => (o[i] > 0.01 ? o[i + 2] / o[i] : 20);
// x, z — де слухач, (rx, rz) — куди показує його праве вухо, road — найближча дорога з net.js
export function hear(chunks, x, z, rx, rz, road) {
  const T = [0, 0, 0, 0], H = [0, 0, 0, 0]; for (const c of chunks) if (Math.abs(c.cx - x) < 110 && Math.abs(c.cz - z) < 110) { near(c.wood, x, z, rx, rz, 60, 8, T); near(c.walls, x, z, rx, rz, 75, 28, H); }
  let tun = 0; if (road && road.e < 14) for (const t of TUNNELS) if (t.p === road.p) tun = Math.max(tun, smooth(-12, 24, Math.min(road.s - t.a, t.b - road.s)));
  return { tun, wood: [side(T, 5, 0), side(T, 5, 1)], wall: [side(H, 0.45, 0), side(H, 0.45, 1)], dWood: [away(T, 0), away(T, 1)], dWall: [away(H, 0), away(H, 1)] };
}

export class Rooms {
  constructor(S) {
    this.S = S; const C = S.c; this.r = {}; this.in = S.F('highpass', 70, 0.7); this.in.channelCount = 1; this.in.channelCountMode = 'explicit'; this.lp = S.F('lowpass', 14000, 0.5, S.master);
    for (const n of ['tunnel', 'forest', 'street']) {
      const pre = S.G(0), conv = C.createConvolver(), cut = C.createChannelSplitter(2), mix = C.createChannelMerger(2), post = S.G(1), ears = [0, 1].map((i) => { const d = C.createDelay(0.4), g = S.G(0, d); d.delayTime.value = 0.05; cut.connect(g, i); d.connect(mix, 0, i); return { d: d.delayTime, g: g.gain }; });
      conv.normalize = false; pre.connect(conv); conv.connect(cut); mix.connect(post); this.r[n] = { n, pre, post, conv, ears, on: false, t: 0 };
    }
  }
  // Запис вирівняно так, щоб луна в сумі була така ж гучна, як сам звук; далі гучність задає LOUD
  async load(get) {
    await Promise.all(Object.values(this.r).map(async (r) => {
      const b = await get('room-' + r.n).catch(() => null); if (!b) return; const a = b.getChannelData(0); let top = 0, k = 0; for (const v of a) top = Math.max(top, Math.abs(v)); while (k < a.length && Math.abs(a[k]) < top * 0.02) k++; // MP3 додає трохи тиші на початку
      const n = Math.min(b.length - k, Math.round(SEC[r.n] * b.sampleRate)), q = this.S.c.createBuffer(2, n, b.sampleRate), z = Math.round(n * 0.25);
      for (const i of [0, 1]) { const from = b.getChannelData(Math.min(i, b.numberOfChannels - 1)), to = q.getChannelData(i); let e = 0; for (let j = 0; j < n; j++) { const v = to[j] = from[k + j] * (n - j < z ? (n - j) / z : 1); e += v * v; } const g = 1 / Math.sqrt(e || 1); for (let j = 0; j < n; j++) to[j] *= g; }
      r.conv.buffer = q; r.ok = true;
    }));
  }
  // Кімната, якої не чути, від'єднана й нічого не рахує
  set(n, k, ears, dist, inside) {
    const r = this.r[n], S = this.S, t = S.c.currentTime; if (!r.ok) return; if (k > 0.01) r.t = t; const on = k > 0.01 || r.on && t - r.t < SEC[n] + 0.6;
    if (on !== r.on) { r.on = on; if (on) { this.in.connect(r.pre); r.post.connect(this.lp); } else { this.in.disconnect(r.pre); r.post.disconnect(); } }
    if (!on) return; S.to(r.pre.gain, k * LOUD[n], 0.12); r.ears.forEach((e, i) => { S.to(e.g, ears[i], 0.25); S.to(e.d, clamp(dist[i] * 2 / 343, 0.004, 0.36), 0.5); });
  }
  update(p, inside) {
    const { tun, wood: w, wall: h } = p, o = 1 - tun, leak = 0.16, both = (a) => [a[0] + a[1] * leak, a[1] + a[0] * leak]; // друге вухо чує те саме, лише тихіше
    this.S.to(this.lp.frequency, inside ? 2400 : 14000, 0.05); this.set('tunnel', tun, [1, 1], [2, 2.4]);
    this.set('forest', o * Math.min(1, 4 * Math.max(...w)), both(w), p.dWood); this.set('street', o * Math.min(1, 4 * Math.max(...h)), both(h), p.dWall);
  }
}

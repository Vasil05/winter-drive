// Луна в тунелі, і лише в ньому: справжній запис того, як відлунює тунель (sounds/room-tunnel.mp3, звідки взято — у README).
// Крізь неї йдуть вихлоп, попкорн, мотор, стартер, гудок і удари. Надворі вузол від'єднано: там звук той самий, що й без луни.
import { PHONE } from './phone.js';

const SEC = PHONE ? 1.5 : 2.8, LOUD = 0.9, WAIT = [0.012, 0.014]; // на телефоні луна коротша: менше роботи; WAIT — за скільки секунд звук вертається від стін до лівого й правого вуха
export class Echo {
  constructor(S) {
    this.S = S; this.on = false; this.t = 0; this.in = S.F('highpass', 70, 0.7); this.in.channelCount = 1; this.in.channelCountMode = 'explicit';
    this.pre = S.G(0); this.conv = S.c.createConvolver(); this.conv.normalize = false; this.lp = S.F('lowpass', 14000, 0.5); this.pre.connect(this.conv).connect(this.lp);
  }
  // Запис вирівняно так, щоб луна в сумі була така ж гучна, як сам звук; далі гучність задає LOUD
  set(b) {
    if (!b) return; const fs = b.sampleRate, a = b.getChannelData(0); let top = 0, k = 0; for (const v of a) top = Math.max(top, Math.abs(v)); while (k < a.length && Math.abs(a[k]) < top * 0.02) k++; // MP3 додає трохи тиші на початку
    const n = Math.min(b.length - k, Math.round(SEC * fs)), z = Math.round(n * 0.25), q = this.S.c.createBuffer(2, n + Math.ceil(WAIT[1] * fs), fs);
    for (const i of [0, 1]) { const from = b.getChannelData(Math.min(i, b.numberOfChannels - 1)), to = q.getChannelData(i), w = Math.round(WAIT[i] * fs); let e = 0; for (let j = 0; j < n; j++) { const v = to[w + j] = from[k + j] * (n - j < z ? (n - j) / z : 1); e += v * v; } const g = 1 / Math.sqrt(e || 1); for (let j = 0; j < to.length; j++) to[j] *= g; }
    this.conv.buffer = q; this.ok = true;
  }
  // tun: 0 — надворі, 1 — глибоко в тунелі. Після виїзду луна дотихає, і вузол від'єднується
  update(tun, inside) {
    if (!this.ok) return; const { S } = this, t = S.c.currentTime; if (tun > 0.01) this.t = t; const on = tun > 0.01 || this.on && t - this.t < SEC + 0.6;
    if (on !== this.on) { this.on = on; if (on) { this.in.connect(this.pre); this.lp.connect(S.master); } else { this.in.disconnect(); this.lp.disconnect(); } }
    if (on) { this.pre.gain.setTargetAtTime(tun * LOUD, t, 0.12); this.lp.frequency.setTargetAtTime(inside ? 2400 : 14000, t, 0.05); }
  }
}

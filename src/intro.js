// Титри, як у блокбастерах: літери друкуються на тлі дороги, висять і повільно гаснуть. Кермувати вони не заважають.
export class Titles {
  constructor(el, tick) { this.el = el; this.tick = tick; this.run = 0; }
  // lines: [{ t: текст, k: 'big' | 'year' | 'place' }]
  async show(lines, { bars = false, hold = 2600, cps = 15 } = {}) {
    const id = ++this.run, wait = (ms) => new Promise((r) => setTimeout(r, ms)), el = this.el; el.textContent = ''; el.className = bars ? 'on cine' : 'on low'; el.setAttribute('aria-label', lines.map((l) => l.t).join('. '));
    if (bars) await wait(900);
    for (const l of lines) {
      if (id !== this.run) return; const p = document.createElement('p'), a = document.createElement('span'), b = document.createElement('span'); p.className = l.k; b.className = 'rest'; a.className = 'typed'; b.textContent = l.t; p.append(a, b); el.append(p);
      for (let i = 1; i <= l.t.length; i++) { if (id !== this.run) return; a.textContent = l.t.slice(0, i); b.textContent = l.t.slice(i); if (l.t[i - 1] !== ' ') this.tick(); await wait(1000 / cps * (0.7 + Math.random() * 0.6) * (/[.,]/.test(l.t[i - 1]) ? 4 : 1)); }
      await wait(bars ? 650 : 200);
    }
    await wait(hold); if (id !== this.run) return; el.classList.add('out'); await wait(2600); if (id === this.run) { el.className = ''; el.textContent = ''; }
  }
  stop() { this.run++; this.el.className = ''; this.el.textContent = ''; }
}

// Мелодія до титрів: синтезатори й драм-машина в дусі початку 90-х, написана для цієї гри й зіграна кодом
export function theme(C, out) {
  const T = C.currentTime + 0.15, B = 60 / 112, bus = C.createGain(), hz = (n) => 440 * 2 ** ((n - 69) / 12), LEN = 40 * B; // десять тактів
  bus.gain.setValueAtTime(0.0001, T); bus.gain.exponentialRampToValueAtTime(0.5, T + 0.6); bus.gain.setValueAtTime(0.5, T + 22 * B); bus.gain.setTargetAtTime(0.0001, T + 24 * B, 7 * B / 2.2); bus.connect(out);
  const dl = C.createDelay(1), fb = C.createGain(), wet = C.createGain(); dl.delayTime.value = B * 0.75; fb.gain.value = 0.38; wet.gain.value = 0.32; dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(bus);
  const note = (type, f, t, d, g, cut, { det = 0, to = [bus], a = 0.008, sweep = 1 } = {}) => { const o = C.createOscillator(), v = C.createGain(), l = C.createBiquadFilter(); o.type = type; o.frequency.value = f; o.detune.value = det; l.type = 'lowpass'; l.Q.value = 2; l.frequency.setValueAtTime(cut * sweep, t); l.frequency.exponentialRampToValueAtTime(cut, t + Math.min(d, 0.25)); v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + a); v.gain.setValueAtTime(g, t + Math.max(a, d * 0.6)); v.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(l); l.connect(v); for (const q of to) v.connect(q); o.start(t); o.stop(t + d + 0.02); };
  const nb = C.createBuffer(1, C.sampleRate, C.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const hit = (t, d, g, f, type = 'highpass') => { const s = C.createBufferSource(), v = C.createGain(), l = C.createBiquadFilter(); s.buffer = nb; l.type = type; l.frequency.value = f; v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(l); l.connect(v); v.connect(bus); s.start(t, Math.random() * 0.4, d + 0.02); };
  const kick = (t) => { const o = C.createOscillator(), v = C.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); v.gain.setValueAtTime(0.95, t); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); o.connect(v); v.connect(bus); o.start(t); o.stop(t + 0.32); };
  const CH = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]], ARP = [0, 1, 2, 1, 0, 2, 1, 2], LEAD = [[76, 0, 1.5], [74, 1.5, 0.5], [72, 2, 1], [69, 3, 1], [72, 4, 1.5], [69, 5.5, 0.5], [67, 6, 2], [71, 8, 1.5], [72, 9.5, 0.5], [74, 10, 1], [71, 11, 1], [67, 12, 3], [76, 16, 1.5], [79, 17.5, 0.5], [76, 18, 1], [74, 19, 1], [72, 20, 3], [74, 24, 2], [71, 26, 2], [69, 28, 4]];
  for (let bar = 0; bar < 10; bar++) { const c = CH[bar % 4], t = T + bar * 4 * B;
    for (const n of c) for (const d of [-9, 8]) note('sawtooth', hz(n), t, 4 * B, 0.045, 900 + bar * 90, { det: d, a: 0.25 });
    for (let k = 0; k < 8; k++) { note('square', hz(c[ARP[k]] + 12 + (k === 5 ? 12 : 0)), t + k * B / 2, B * 0.42, 0.05, 1800, { to: [bus, dl], sweep: 1.8 }); if (bar > 0) note('sawtooth', hz(c[0] - 24 + (k % 2 ? 12 : 0)), t + k * B / 2, B * 0.44, 0.2, 420, { sweep: 3 }); }
    if (bar > 1) for (let k = 0; k < 4; k++) { kick(t + k * B); hit(t + (k + 0.5) * B, 0.06, 0.12, 7500); if (k % 2) { hit(t + k * B, 0.2, 0.34, 1500, 'bandpass'); hit(t + k * B, 0.12, 0.16, 3500); } } }
  hit(T + 8 * B - B * 2, B * 2, 0.05, 5000); hit(T + 8 * B, 1.4, 0.2, 5200);
  for (const [n, s, d] of LEAD) { if (8 + s < 40) for (const q of [-6, 6]) note('square', hz(n), T + (8 + s) * B, d * B * 0.95, 0.05, 2400, { det: q, to: [bus, dl] }); }
  setTimeout(() => bus.disconnect(), (LEN + 3) * 1000);
  return { stop() { bus.gain.cancelScheduledValues(C.currentTime); bus.gain.setTargetAtTime(0.0001, C.currentTime, 0.5); } };
}
// Клацання друкарської машинки
export function typeTick(C, out) { const t = C.currentTime, o = C.createOscillator(), v = C.createGain(); o.type = 'square'; o.frequency.setValueAtTime(1500 + Math.random() * 500, t); o.frequency.exponentialRampToValueAtTime(320, t + 0.018); v.gain.setValueAtTime(0.07, t); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.035); o.connect(v); v.connect(out); o.start(t); o.stop(t + 0.04); }

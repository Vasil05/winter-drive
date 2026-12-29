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

// Клацання друкарської машинки
export function typeTick(C, out) { const t = C.currentTime, o = C.createOscillator(), v = C.createGain(); o.type = 'square'; o.frequency.setValueAtTime(1500 + Math.random() * 500, t); o.frequency.exponentialRampToValueAtTime(320, t + 0.018); v.gain.setValueAtTime(0.07, t); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.035); o.connect(v); v.connect(out); o.start(t); o.stop(t + 0.04); }

// Панель магнітоли: крутилки й дисплей. Крутилку можна тягнути, крутити коліщатком, клацати або рухати стрілками.
import { clamp } from './noise.js';
const SWEEP = 270, SVGNS = 'http://www.w3.org/2000/svg';

export class Knob {
  // o: { name, get, set, options: [назви] } або { name, get, set, min, max, step, text }
  constructor(el, o, onTurn) {
    this.el = el; this.o = o; this.list = o.options; this.min = o.min ?? 0; this.max = this.list ? this.list.length - 1 : o.max; this.step = o.step ?? 1; this.n = Math.round((this.max - this.min) / this.step);
    // Дві-три позиції стоять ближче одна до одної, як на справжньому перемикачі
    this.sweep = this.list ? Math.min(SWEEP, 60 * this.n) : SWEEP; el.classList.add('knob');
    const cap = document.createElement('span'), dial = this.dial = document.createElement('div'), val = this.val = document.createElement('output'); cap.className = 'cap'; cap.textContent = o.name; val.className = 'val';
    dial.className = 'dial'; dial.tabIndex = o.mini ? -1 : 0; dial.setAttribute('role', 'slider'); dial.setAttribute('aria-label', o.name); dial.setAttribute('aria-valuemin', this.min); dial.setAttribute('aria-valuemax', this.max);
    const marks = document.createElementNS(SVGNS, 'svg'); marks.setAttribute('viewBox', '-50 -50 100 100'); marks.setAttribute('aria-hidden', 'true'); this.ticks = []; const m = this.list || this.n <= 12 ? this.n : 10;
    for (let i = 0; i <= m; i++) { const a = (-this.sweep / 2 + this.sweep * i / m) * Math.PI / 180, l = document.createElementNS(SVGNS, 'line'), s = Math.sin(a), c = -Math.cos(a); for (const [k, v] of [['x1', s * 42], ['y1', c * 42], ['x2', s * 48], ['y2', c * 48]]) l.setAttribute(k, v.toFixed(2)); marks.append(l); this.ticks.push(l); }
    const cap2 = document.createElement('i'); cap2.className = 'grip'; cap2.append(document.createElement('b')); this.grip = cap2; dial.append(marks, cap2); el.append(cap, dial, val);
    const turn = (v) => { v = clamp(Math.round((v - this.min) / this.step) * this.step + this.min, this.min, this.max); if (Math.abs(v - o.get()) < 1e-6) return; o.set(v); this.sync(); onTurn?.(o.name, this.text(v)); };
    let d = null; const per = this.list || this.n <= 12 ? 24 : 170 / this.n;
    dial.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!o.mini) dial.focus({ preventScroll: true }); dial.setPointerCapture(e.pointerId); d = { x: e.clientX, y: e.clientY, v: o.get(), far: false }; });
    dial.addEventListener('pointermove', (e) => { if (!d) return; const q = e.clientX - d.x + d.y - e.clientY; if (Math.abs(q) > 6) d.far = true; if (d.far) turn(d.v + Math.trunc(q / per) * this.step); });
    dial.addEventListener('pointerup', () => { if (d && !d.far && this.list) { const v = o.get(); turn(v >= this.max ? this.min : v + 1); } d = null; }); dial.addEventListener('pointercancel', () => { d = null; });
    let roll = 0; dial.addEventListener('wheel', (e) => { e.preventDefault(); roll += e.deltaY; const need = this.list ? 40 : 12; if (Math.abs(roll) < need) return; turn(o.get() - Math.sign(roll) * this.step); roll = 0; }, { passive: false });
    dial.addEventListener('keydown', (e) => { const k = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.code]; if (e.code === 'Home') turn(this.min); else if (e.code === 'End') turn(this.max); else if (k) turn(o.get() + k * this.step); else return; e.preventDefault(); });
    this.sync();
  }
  text(v) { return this.list ? this.list[v] : this.o.text ? this.o.text(v) : String(v); }
  sync() { // дешево: чіпає сторінку лише коли значення змінилося
    const v = this.o.get(); if (v === this.last) return; this.last = v; const f = (v - this.min) / (this.max - this.min); this.grip.style.transform = `rotate(${(-this.sweep / 2 + this.sweep * f).toFixed(1)}deg)`;
    const on = f * (this.ticks.length - 1); this.ticks.forEach((t, i) => t.classList.toggle('on', this.list ? i === Math.round(on) : i <= on + 0.01)); const s = this.text(v); this.val.textContent = s; this.dial.setAttribute('aria-valuenow', v); this.dial.setAttribute('aria-valuetext', s);
  }
}

// Стовпчики рівнів на дисплеї: справжній спектр пісні, яка грає
export class Bars {
  constructor(canvas) { this.c = canvas; this.x = canvas.getContext('2d'); this.h = new Float32Array(12); this.idle = false; }
  draw(an, color) {
    const { c, x, h } = this; let sum = 0; if (an) { this.d ??= new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(this.d); }
    for (let i = 0; i < 12; i++) { const v = an ? this.d[Math.floor(1 + Math.pow(i / 11, 1.7) * 22)] / 255 : 0; h[i] = Math.max(v, h[i] - 0.16); sum += h[i]; }
    if (sum < 0.02 && this.idle === color) return; this.idle = sum < 0.02 ? color : false; // тиша: не перемальовуємо
    x.clearRect(0, 0, c.width, c.height); x.fillStyle = color; for (let i = 0; i < 12; i++) for (let k = 0; k < 7; k++) { x.globalAlpha = k < h[i] * 7.5 ? 1 : 0.13; x.fillRect(i * 8, c.height - 4 - k * 5, 6, 3); }
  }
}

const root = document.documentElement;
export const screen = {
  can: !!(document.fullscreenEnabled || document.webkitFullscreenEnabled), get on() { return !!(document.fullscreenElement || document.webkitFullscreenElement); },
  async toggle() { if (this.on) await (document.exitFullscreen ?? document.webkitExitFullscreen).call(document); else await (root.requestFullscreen ?? root.webkitRequestFullscreen).call(root, { navigationUI: 'hide' }); },
};

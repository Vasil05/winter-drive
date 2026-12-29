// Меню: рядки налаштувань. Кожен рядок показує поточне значення й сам пише нове: вибір зі списку, повзунок, перемикач або кнопка.
import { clamp } from './noise.js';
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// Вибір одного з кількох: кнопки в ряд. o: { name, options: [назви], get, set, colors?: [колір або null] }
export class Choice {
  constructor(box, o, onPick) {
    this.o = o; box.classList.add('choice'); box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', o.name);
    const pick = (i) => { if (i !== o.get()) { o.set(i); onPick?.(o.name, o.options[i]); } this.sync(); };
    this.items = o.options.map((t, i) => { const b = el('button', o.colors ? 'swatch' : 'chip', o.colors ? null : t); b.setAttribute('role', 'radio'); if (o.colors) { b.title = t; b.setAttribute('aria-label', t); if (o.colors[i]) b.style.setProperty('--c', o.colors[i]); else b.classList.add('stock'); } b.onclick = () => pick(i); box.append(b); return b; });
    box.addEventListener('keydown', (e) => { const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.code]; if (!k) return; e.preventDefault(); const n = this.items.length, i = (o.get() + k + n) % n; pick(i); this.items[i].focus(); });
    this.sync();
  }
  sync() { const v = this.o.get(); if (v === this.last) return; this.last = v; this.items.forEach((b, i) => { b.setAttribute('aria-checked', i === v); b.tabIndex = i === v ? 0 : -1; }); }
}

// Повзунок. o: { name, min, max, step, text, get, set }
export class Slide {
  constructor(box, o, onPick) {
    this.o = o; const i = this.i = el('input'), t = this.t = el('output'); i.type = 'range'; i.min = o.min; i.max = o.max; i.step = o.step ?? 1; i.setAttribute('aria-label', o.name); box.classList.add('slide'); box.append(i, t);
    i.oninput = () => { o.set(+i.value); this.sync(); onPick?.(o.name, t.textContent); }; this.sync();
  }
  sync() { const { o, i, t } = this, v = o.get(); if (v === this.last) return; this.last = v; const s = o.text ? o.text(v) : String(v); i.value = v; i.style.setProperty('--f', clamp((v - o.min) / (o.max - o.min), 0, 1)); i.setAttribute('aria-valuetext', s); t.textContent = s; }
}

// Рядок у списку налаштувань: назва ліворуч, керування праворуч
export function row(box, o, onPick) {
  if (o.toggle || o.act) {
    const b = el('button', 'line ' + (o.toggle ? 'toggle' : 'act')), sync = () => { if (o.toggle) b.setAttribute('aria-checked', !!o.get()); };
    b.append(el('span', null, o.name)); if (o.key) { const k = el('kbd', null, o.key); k.dataset.k = (/\d/.test(o.key) ? 'Digit' : 'Key') + o.key; b.append(k); } if (o.toggle) { b.setAttribute('role', 'switch'); b.append(el('i')); } b.onclick = () => { (o.toggle ?? o.act)(); sync(); }; box.append(b); sync(); return { sync };
  }
  const r = el('div', 'line'), c = el('div'); r.append(el('span', null, o.name), c); box.append(r); return new (o.options ? Choice : Slide)(c, o, onPick);
}

const root = document.documentElement;
export const screen = {
  can: !!(document.fullscreenEnabled || document.webkitFullscreenEnabled), get on() { return !!(document.fullscreenElement || document.webkitFullscreenElement); },
  async toggle() { if (this.on) await (document.exitFullscreen ?? document.webkitExitFullscreen).call(document); else await (root.requestFullscreen ?? root.webkitRequestFullscreen).call(root, { navigationUI: 'hide' }); },
  wide() { return this.toggle().then(() => window.screen.orientation?.lock?.('landscape')).catch(() => {}); }, // телефон: на весь екран і боком; де браузер не вміє, гра лишається як є
};

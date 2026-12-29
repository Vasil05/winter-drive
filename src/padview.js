// Схема джойстика в меню: контур, підписи з лініями, натиснута кнопка світиться. І хід меню з джойстика.
import { PAD } from './controls.js';
const NS = 'http://www.w3.org/2000/svg';
// Підписи: [кнопки, назва, дія, бік, рядок, точка на джойстику]
const NOTES = [
  [[PAD.LT], 'LT', 'гальмо, задній хід', -1, 40, 322, 62], [[PAD.LB], 'LB', 'стабілізація, дрифт', -1, 84, 330, 96], [['L'], 'Лівий стік', 'кермо', -1, 160, 330, 172], [[PAD.LS], 'Натиснути лівий стік', 'сигнал', -1, 204, 322, 184],
  [[PAD.UP], 'Хрестовина вгору', 'ближнє або дальнє', -1, 262, 384, 238], [[PAD.LEFT], 'Хрестовина ліворуч', 'двірники', -1, 306, 366, 256], [[PAD.RIGHT], 'Хрестовина праворуч', 'аварійка', -1, 350, 402, 258], [[PAD.DOWN], 'Хрестовина вниз', 'двигун', -1, 394, 384, 274],
  [[PAD.RT], 'RT', 'газ', 1, 40, 578, 62], [[PAD.RB], 'RB', 'камера', 1, 84, 570, 96], [[PAD.Y], 'Y', 'назад на дорогу', 1, 128, 566, 142], [[PAD.B], 'B', 'передача вгору', 1, 172, 594, 170], [[PAD.A], 'A', 'ручник', 1, 216, 566, 198], [[PAD.X], 'X', 'передача вниз', 1, 260, 540, 178],
  [['R'], 'Правий стік', 'озирнутися', 1, 304, 526, 250], [[PAD.RS], 'Натиснути правий стік', '', 1, 348, 512, 268],
];
export class PadView {
  constructor(svg, extra) {
    const el = (t, a, s) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (s != null) e.textContent = s; svg.append(e); return e; }; this.parts = []; this.svg = svg; const part = (keys, e) => { this.parts.push([keys, e]); return e; };
    svg.setAttribute('viewBox', '0 0 900 440');
    el('path', { class: 'body', d: 'M352 104C376 96 402 104 416 112H484C498 104 524 96 548 104C602 116 630 152 646 218C660 280 664 350 636 364C606 378 584 340 558 310C546 298 534 296 520 296H380C366 296 354 298 342 310C316 340 294 378 264 364C236 350 240 280 254 218C270 152 298 116 352 104Z' });
    part([PAD.LT], el('path', { d: 'M304 78C304 52 318 42 334 42C346 42 352 54 352 76Z' })); part([PAD.RT], el('path', { d: 'M596 78C596 52 582 42 566 42C554 42 548 54 548 76Z' }));
    part([PAD.LB], el('path', { d: 'M292 106C300 92 330 84 366 86L372 98C340 98 316 102 292 112Z' })); part([PAD.RB], el('path', { d: 'M608 106C600 92 570 84 534 86L528 98C560 98 584 102 608 112Z' }));
    for (const [k, b, x, y] of [['L', PAD.LS, 330, 172], ['R', PAD.RS, 512, 254]]) { el('circle', { cx: x, cy: y, r: 30 }); const c = part([b, k], el('circle', { cx: x, cy: y, r: 19 })); this[k] = c; }
    el('circle', { cx: 384, cy: 256, r: 34 }); for (const [b, d] of [[PAD.UP, 'M375 247V230H393V247Z'], [PAD.DOWN, 'M375 265V282H393V265Z'], [PAD.LEFT, 'M375 247H358V265H375Z'], [PAD.RIGHT, 'M393 247H410V265H393Z']]) part([b], el('path', { d }));
    for (const [b, t, x, y] of [[PAD.Y, 'Y', 566, 142], [PAD.B, 'B', 594, 170], [PAD.A, 'A', 566, 198], [PAD.X, 'X', 538, 170]]) { part([b], el('circle', { cx: x, cy: y, r: 13 })); el('text', { x, y: y + 5, 'text-anchor': 'middle', class: 'cap' }, t); }
    part([PAD.VIEW], el('circle', { cx: 418, cy: 172, r: 9 })); part([PAD.MENU], el('circle', { cx: 482, cy: 172, r: 9 })); el('path', { d: 'M414 170h5v5h-5zM417 168h5v5M478 169h8M478 172h8M478 175h8', class: 'tiny' }); el('circle', { cx: 450, cy: 136, r: 15 });
    for (const [b, t, w, x, a] of [[PAD.VIEW, 'View', 'повна карта', 418, 'end'], [PAD.MENU, 'Menu', 'пауза', 482, 'start']]) { el('path', { class: 'lead', d: `M${x} 163V24` }); const tx = x + (a === 'end' ? 4 : -4); el('text', { x: tx, y: 14, 'text-anchor': a, class: 'who' }, `${t}: ${w}`); }
    for (const [keys, n, d, s, y, x, py] of NOTES) { const what = d || extra(), tx = s < 0 ? 0 : 900, end = s < 0 ? 200 : 700; el('path', { class: 'lead', d: `M${end} ${y}H${end - s * 26}L${x} ${py}` }); const g = s < 0 ? 'start' : 'end'; part(keys, el('text', { x: tx, y: y - 3, 'text-anchor': g, class: 'what' }, what)); el('text', { x: tx, y: y + 14, 'text-anchor': g, class: 'who' }, n); }
  }
  draw(pad) { for (const [keys, e] of this.parts) e.classList.toggle('on', keys.some((k) => (k === 'L' ? Math.abs(pad.lx) + Math.abs(pad.ly) > 0.1 : k === 'R' ? Math.abs(pad.rx) + Math.abs(pad.ry) > 0.1 : pad.down(k) || (k === PAD.LT && pad.lt > 0.05) || (k === PAD.RT && pad.rt > 0.05)))); this.L.style.transform = `translate(${pad.lx * 9}px, ${pad.ly * 9}px)`; this.R.style.transform = `translate(${pad.rx * 9}px, ${pad.ry * 9}px)`; }
}

// Меню з джойстика: хрестовина або лівий стік веде до найближчої кнопки в той бік, A натискає, на повзунку ліворуч-праворуч міняє значення
export class PadMenu {
  constructor(root) { this.root = root; this.t = 0; }
  items() { const p = this.root.querySelector('.panel:not([hidden])'), all = p ? [...p.querySelectorAll('button, input')] : [...this.root.querySelectorAll('.start button, .start input, #tabs button')]; return all.filter((e) => !e.disabled && e.type !== 'file' && e.offsetParent !== null); }
  focus(e) { if (!e) return; e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest' }); }
  step(dx, dy) {
    const L = this.items(), a = document.activeElement; if (!L.includes(a)) return this.focus(this.root.querySelector('.panel:not([hidden])') ? L[0] : this.root.querySelector('#go')); if (dx && a.type === 'range') { a.value = +a.value + dx * (+a.step || 1); a.dispatchEvent(new Event('input')); return; }
    const c = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }, A = c(a), gap = (p, q, r, s) => Math.max(0, p - s, r - q); let best = null, low = 1e9;
    for (const e of L) { if (e === a) continue; const B = c(e), go = dx ? ((B[0] + B[2]) - (A[0] + A[2])) / 2 * dx : ((B[1] + B[3]) - (A[1] + A[3])) / 2 * dy; if (go < 4) continue; const off = dx ? gap(A[1], A[3], B[1], B[3]) : gap(A[0], A[2], B[0], B[2]), d = go + off * 3; if (d < low) { low = d; best = e; } } this.focus(best);
  }
  update(dt, pad, stick = true) { // stick: чи водить меню й лівий стік; на схемі джойстика ним лише пробують
    const lx = stick ? pad.lx : 0, ly = stick ? pad.ly : 0, x = pad.down(PAD.RIGHT) || lx > 0.55 ? 1 : pad.down(PAD.LEFT) || lx < -0.55 ? -1 : 0, y = x ? 0 : pad.down(PAD.DOWN) || ly > 0.55 ? 1 : pad.down(PAD.UP) || ly < -0.55 ? -1 : 0, k = x + 3 * y;
    if (k !== this.k) { this.k = k; this.t = 0.42; if (k) this.step(x, y); } else if (k && (this.t -= dt) < 0) { this.t = 0.11; this.step(x, y); }
    if (pad.hit(PAD.A)) { const a = document.activeElement; if (this.items().includes(a)) { if (a.type !== 'range') a.click(); } else this.step(0, 1); } if (Math.abs(pad.ry) > 0.2) this.root.querySelector('.panel:not([hidden])')?.scrollBy(0, pad.ry * 900 * dt);
  }
}

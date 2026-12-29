// Керування: таблиця дій, клавіші, які гравець призначає сам, і джойстик Xbox із вібрацією.
// Код дії — це її початкова клавіша (KeyC, Digit4…): за ним її знаходять actions у main.js, рядки меню й кнопки з data-act.
import { clamp, smooth } from './noise.js';

// [код, назва, початкові клавіші]. У чотирьох перших дій клавіш дві: перша у вільній камері рухає камеру, друга завжди веде машину
export const GROUPS = [
  ['Їзда', [['gas', 'Газ', 'KeyW', 'ArrowUp'], ['brake', 'Гальмо, задній хід', 'KeyS', 'ArrowDown'], ['left', 'Вліво', 'KeyA', 'ArrowLeft'], ['right', 'Вправо', 'KeyD', 'ArrowRight'],
    ['floor', 'Газ у підлогу', 'ShiftLeft'], ['hand', 'Ручник', 'Space'], ['KeyE', 'Передача вгору'], ['KeyQ', 'Передача вниз'], ['KeyM', 'Коробка: автомат або ручна'], ['KeyR', 'Назад на дорогу'], ['KeyG', 'Машина їде сама']]],
  ['Машина', [['Digit7', 'Двигун'], ['Digit4', 'Стабілізація'], ['KeyP', 'Протибуксувальна'], ['Digit5', 'Помити машину'], ['KeyV', 'Двірники'], ['KeyI', 'Світло в салоні'], ['horn', 'Сигнал', 'KeyY']]],
  ['Світло', [['KeyF', 'Ближнє або дальнє'], ['KeyH', 'Фари'], ['KeyJ', 'Протитуманки'], ['KeyX', 'Фари вище'], ['KeyZ', 'Фари нижче'], ['Digit6', 'Аварійка']]],
  ['Вигляд і мапа', [['KeyC', 'Камера'], ['Digit8', 'Повна карта'], ['Digit3', 'Мала мапа: поруч, здалеку, сховати'], ['Digit2', 'На весь екран'], ['Digit1', 'Меню'], ['KeyK', 'Погода'], ['KeyO', 'Пора доби'], ['KeyL', 'Світліша ніч']]],
  ['Звук', [['KeyB', 'Музика'], ['Comma', 'Попередня пісня'], ['Period', 'Наступна пісня'], ['Minus', 'Музика тихіше'], ['Equal', 'Музика гучніше'], ['KeyN', 'Звук']]],
];
export const ACTS = GROUPS.flatMap((g) => g[1]), DRIVE = ['gas', 'brake', 'left', 'right', 'floor', 'hand'];
const FIRST = Object.fromEntries(ACTS.map(([id, , ...k]) => [id, k.length ? k : [id]]));

// Клавіші-двійники: цифровий блок працює як верхній ряд, правий Shift як лівий
const SAME = { NumpadSubtract: 'Minus', NumpadAdd: 'Equal', NumpadEnter: 'Enter', ShiftRight: 'ShiftLeft' };
export const same = (c) => SAME[c] ?? c.replace(/^Numpad(\d)$/, 'Digit$1');
const NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Пробіл', ShiftLeft: 'Shift', Comma: ',', Period: '.', Minus: '−', Equal: '=', Slash: '/', Backslash: '\\', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backquote: '`', IntlBackslash: '§', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .' };
export const keyName = (c) => (c ? NAMES[c] ?? c.replace(/^(Key|Digit)/, '') : '—');
// Esc, Cmd, Ctrl, Alt і F1–F12 належать браузерові й системі
export const allowed = (c) => !!c && !/^(Escape|Meta|Control|Alt|OS|ContextMenu|CapsLock|Fn|F\d|Unidentified)/.test(c);

export class Binds {
  constructor(saved, save) { this.save = save; this.reset(false); try { const s = JSON.parse(saved || '{}'); for (const id in s) if (FIRST[id] && Array.isArray(s[id])) this.map[id] = FIRST[id].map((d, i) => (allowed(s[id][i]) ? s[id][i] : d)); } catch { /* зіпсований запис: лишаються початкові */ } this.index(); if (this.twice) this.reset(false); }
  index() { this.by = {}; this.twice = false; for (const id in this.map) this.map[id].forEach((c, i) => { if (this.by[c]) this.twice = true; this.by[c] = [id, i]; }); }
  reset(keep = true) { this.map = Object.fromEntries(Object.entries(FIRST).map(([k, v]) => [k, [...v]])); this.index(); if (keep) this.save?.('{}'); }
  get changed() { return Object.keys(FIRST).some((id) => FIRST[id].some((c, i) => c !== this.map[id][i])); }
  find(code) { return this.by[same(code)]; } // [дія, котра з її клавіш]
  // Зайнята клавіша міняється місцями з теперішньою, тож жодна дія не лишається без клавіші. Повертає дію, яку зачепило
  set(id, slot, code) {
    code = same(code); if (!allowed(code) || !this.map[id]) return null; const was = this.by[code], old = this.map[id][slot]; if (old === code) return null;
    if (was) this.map[was[0]][was[1]] = old; this.map[id][slot] = code; this.index();
    this.save?.(JSON.stringify(Object.fromEntries(Object.entries(this.map).filter(([k, v]) => v.some((c, i) => c !== FIRST[k][i]))))); return was && was[0] !== id ? was[0] : null;
  }
  label(id, slot = 0) { return keyName(this.map[id]?.[slot]); }
}

// Джойстик у стандартній розкладці браузера: номер кнопки → дія. LT, RT і ручник читає input() у main.js, бо їх тримають
export const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
export const PAD_ACT = { [PAD.B]: 'KeyE', [PAD.X]: 'KeyQ', [PAD.Y]: 'KeyR', [PAD.LB]: 'Digit4', [PAD.RB]: 'KeyC', [PAD.VIEW]: 'Digit8', [PAD.MENU]: 'Digit1', [PAD.RS]: 'KeyO', [PAD.UP]: 'KeyF', [PAD.DOWN]: 'Digit7', [PAD.LEFT]: 'KeyV', [PAD.RIGHT]: 'Digit6' };
const dead = (v, d) => (Math.abs(v) < d ? 0 : Math.sign(v) * (Math.abs(v) - d) / (1 - d));

export class Pad {
  constructor() { this.on = false; this.name = ''; this.held = new Set(); this.was = new Set(); this.lx = this.ly = this.rx = this.ry = this.lt = this.rt = 0; this.power = 1; this.until = 0; this.last = [0, 0]; }
  // Раз на кадр. Safari показує джойстик лише після першого натискання на ньому
  poll() {
    let p = null; try { for (const g of navigator.getGamepads?.() ?? []) if (g?.connected && g.axes.length > 1 && (!p || (g.mapping === 'standard' && p.mapping !== 'standard'))) p = g; } catch { /* сторінці заборонено джойстик */ }
    this.p = p; this.on = !!p; this.was = this.held; this.held = new Set(); if (!p) { this.lx = this.ly = this.rx = this.ry = this.lt = this.rt = 0; return; }
    this.name = p.id; p.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.5) this.held.add(i); }); const a = p.axes;
    this.lx = dead(a[0] ?? 0, 0.08); this.ly = dead(a[1] ?? 0, 0.12); this.rx = dead(a[2] ?? 0, 0.14); this.ry = dead(a[3] ?? 0, 0.14); this.lt = p.buttons[PAD.LT]?.value ?? 0; this.rt = p.buttons[PAD.RT]?.value ?? 0;
  }
  down(i) { return this.held.has(i); }
  hit(i) { return this.held.has(i) && !this.was.has(i); }
  get used() { return this.on && (this.held.size > 0 || Math.abs(this.lx) + Math.abs(this.rx) + Math.abs(this.ry) > 0.05 || this.lt > 0.03 || this.rt > 0.03); }
  get canShake() { return typeof this.p?.vibrationActuator?.playEffect === 'function'; } // списку effects у Safari немає, тож його не питаємо
  // strong — важкий мотор ліворуч, weak — дрібний праворуч, 0..1. Новий ефект обриває попередній, тож посилаємо його лише тоді, коли сила змінилась або старий добігає кінця
  shake(strong, weak, now = performance.now()) {
    if (!this.canShake) return; const k = this.power, s = clamp(strong * k, 0, 1), w = clamp(weak * k, 0, 1), quiet = s < 0.02 && w < 0.02;
    if (quiet) { if (now < this.until) this.p.vibrationActuator.reset?.()?.catch?.(() => {}); this.until = 0; this.last = [0, 0]; return; }
    const d = Math.max(Math.abs(s - this.last[0]), Math.abs(w - this.last[1])); if (now < this.until - 90 && (d < 0.07 || now < this.next)) return;
    this.last = [s, w]; this.until = now + 420; this.next = now + 60; this.p.vibrationActuator.playEffect('dual-rumble', { startDelay: 0, duration: 420, strongMagnitude: s, weakMagnitude: w })?.catch?.(() => {});
  }
}

// Що відчувають руки: занос, удар, замет, відсічка. Повертає [важкий мотор, дрібний мотор]
export class Feel {
  constructor() { this.bump = 0; this.cut = 0; this.t = 0; this.hit = 0; }
  update(dt, v) {
    this.t += dt; const sp = Math.hypot(v.v[0], v.v[2]), n = Math.sin(this.t * 47) * Math.sin(this.t * 31);
    if (v.hit > 0.8 && v.hit > this.hit + 0.3) this.bump = Math.max(this.bump, clamp(v.hit / 8, 0.25, 1)); this.hit = v.hit; this.bump *= Math.exp(-dt * 5);
    this.cut = v.run && v.limiter ? 0.12 : Math.max(0, this.cut - dt);
    const slide = clamp(v.drift, 0, 1) * smooth(2, 9, sp), snow = clamp(v.plow * 0.45, 0, 0.8) * smooth(0.6, 5, sp) * (0.8 + 0.2 * n), stuck = v.bogged && v.gasWish > 0.1 ? 0.22 : 0;
    const strong = Math.max(this.bump, snow, stuck, slide * (0.16 + 0.05 * n)), weak = Math.max(this.bump * 0.8, slide * (0.3 + 0.07 * n), snow * 0.35, this.cut > 0 ? 0.55 : 0);
    return [strong, weak];
  }
  clear() { this.bump = this.cut = 0; }
}

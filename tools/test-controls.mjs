// Клавіші й джойстик без браузера: node tools/test-controls.mjs
import { Binds, Pad, Feel, ACTS, PAD, PAD_ACT, allowed, same } from '../src/controls.js';
let bad = 0; const ok = (t, c) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + t); };
let saved = ''; const b = new Binds('', (v) => { saved = v; }), all = () => Object.values(b.map).flat();
ok('початкові клавіші не повторюються', !b.twice && new Set(all()).size === all().length);
ok('зайнята клавіша міняється місцями', b.set('KeyC', 0, 'KeyW') === 'gas' && b.find('KeyW')[0] === 'KeyC' && b.find('KeyC')[0] === 'gas' && new Set(all()).size === all().length);
ok('вільна клавіша нікого не чіпає', b.set('hand', 0, 'KeyT') === null && b.find('KeyT')[0] === 'hand' && !b.find('Space'));
ok('дві клавіші однієї дії міняються між собою', b.set('left', 0, 'ArrowLeft') === null && b.map.left.join() === 'ArrowLeft,KeyA');
{ const c = new Binds(saved); ok('вибір переживає перезапуск', JSON.stringify(c.map) === JSON.stringify(b.map)); }
ok('службові клавіші не беремо', !allowed('Escape') && !allowed('MetaLeft') && !allowed('F5') && b.set('KeyC', 0, 'Escape') === null);
ok('цифровий блок і правий Shift', same('Numpad7') === 'Digit7' && b.find('ShiftRight')[0] === 'floor');
b.reset(); ok('усе повертається, як було', !b.changed && saved === '{}' && b.find('Space')[0] === 'hand');
ok('зіпсований запис не ламає гру', !new Binds('{"gas":["KeyC","KeyC"]}').twice && !new Binds('oops').changed && !new Binds('null').changed);
// джойстик
const sent = [], g = { connected: true, mapping: 'standard', id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect: (t, o) => { sent.push(o); return Promise.resolve(); }, reset: () => { sent.push(0); return Promise.resolve(); } } };
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [null, g] }, configurable: true }); const p = new Pad(); p.poll(); ok('спокійний джойстик не вважається задіяним', p.on && !p.used);
g.buttons[PAD.Y] = { pressed: true, value: 1 }; p.poll(); const one = p.hit(PAD.Y); p.poll(); ok('натиск рахується раз', one && !p.hit(PAD.Y) && p.down(PAD.Y));
{ const held = [PAD.A, PAD.LS, PAD.LT, PAD.RT], ids = new Set(ACTS.map((a) => a[0])); ok('задіяно всі 16 кнопок', Array.from({ length: 16 }, (_, i) => held.includes(i) || ids.has(PAD_ACT[i])).every(Boolean)); }
p.shake(0.5, 0.2, 0); p.shake(0.5, 0.2, 100); ok('рівна сила не шле ефект щокадру', sent.length === 1); p.shake(0.5, 0.2, 340); ok('довгий занос вібрує без перерв', sent.length === 2); p.shake(0, 0, 400); ok('скінчилось — вібрація стихає', sent[2] === 0); p.power = 0; p.shake(1, 1, 500); ok('вимкнена вібрація мовчить', sent.length === 3);
const v = (o) => ({ v: [0, 0, 15], hit: 0, plow: 0, drift: 0, limiter: false, run: true, bogged: false, gasWish: 0, ...o }), felt = (o) => Math.max(...new Feel().update(0.016, v(o)));
ok('рівна їзда не вібрує', felt({}) === 0); for (const [n, o] of [['занос', { drift: 1 }], ['удар', { hit: 6 }], ['замет', { plow: 1.2 }], ['відсічка', { limiter: true }]]) ok(`вібрує: ${n}`, felt(o) > 0.15);
process.exitCode = bad ? 1 : 0;

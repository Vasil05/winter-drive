// Кермо на прямій спокійне, а занос зривається ручником, тримається й ловиться на будь-якій швидкості: node tools/test-drift.mjs [машина,машина]
import { registerHooks } from 'node:module';
import { Vehicle, CARS } from '../src/physics.js';
import { hands, tuck, foot } from '../src/hands.js';
import { TUNE } from '../src/tune.js';
import { clearTraces, toWorldX, roadDX } from '../src/road.js';
import { byName, at, ringC } from '../src/net.js';

// Друга копія фізики їде рівною засніженою площиною: на 180 км/год жодна вулиця не досить широка, щоб перевірити сам занос
const FLAT = 'data:text/javascript,' + encodeURIComponent('export function surface(x, z, o) { o.h = o.depth = o.dry = o.mud = o.ice = o.rut = o.s = o.drift = o.bare = 0; return o; } export const press = () => 0, pile = () => {}, toWorldX = (u) => u, roadDX = () => 0, bend = () => false;');
registerHooks({ resolve: (name, ctx, next) => (name === './road.js' && ctx.parentURL?.endsWith('?flat') ? { url: FLAT, format: 'module', shortCircuit: true } : next(name, ctx)) });
const { Vehicle: FlatVehicle } = await import('../src/physics.js?flat');

const DT = 1 / 120, DEG = 180 / Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v)); let bad = 0;
const check = (name, ok, text) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${text}`); };
const beta = (v) => Math.atan2(v.v[0] * v.R[0] + v.v[2] * v.R[2], v.speed) * DEG, course = (v) => Math.atan2(v.v[0], v.v[2]), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), tilt = (v) => Math.acos(clamp(v.U[1], -1, 1)) * DEG, speed = (v) => Math.hypot(v.v[0], v.v[2]) * 3.6;
function car(Type, key, x, z, yaw, kmh, esp) { clearTraces(); const v = new Type(CARS[key]); v.obstacles = () => []; v.assist.esp = esp; v.place(x, z, yaw); for (let i = 0; i < 3; i++) v.v[i] = v.F[i] * kmh / 3.6; for (const w of v.wheels) w.w = kmh / 3.6 / v.spec.r; v.gear = kmh > 70 ? 4 : 3; return v; }
// Гравець: want — куди тисне, hand — ручник, brake — гальмо, off — кинув газ
function player(v) { let st = 0, gas = 0.6; return (want, hand = 0, brake = 0, off = 0) => { st = hands(v, st, want, DT); gas += clamp((brake || off ? 0 : foot(v) * (1 - tuck(v, v.held))) - gas, -20 * DT, 11 * DT); v.update(DT, { throttle: gas, brake, handbrake: hand, steer: st, raw: want }); }; }

for (const key of (process.argv[2] ?? Object.keys(CARS).join()).split(',')) {
  const Z = 1660;
  { const v = car(Vehicle, key, toWorldX(-1.7, Z), Z, Math.atan(roadDX(Z)), 80, true), go = player(v), c0 = course(v); for (let i = 0; i < 1.2 / DT; i++) go(i * DT < 0.2 ? 1 : 0); const d = Math.abs(course(v) - c0) * DEG; check(`${key}, дотик керма на 80 км/год`, d < 5, `${d.toFixed(1)}°`); }
  // Поворот без ручника зі стабілізацією: повертає і не зривається
  for (const kmh of [60, 100, 160]) { const v = car(FlatVehicle, key, 0, 0, 0, kmh, true), go = player(v); let top = 0; for (let i = 0; i < 2 / DT; i++) { go(1); top = Math.max(top, Math.abs(beta(v))); } const d = course(v) * DEG, need = 2 * DEG * 5.2 / (kmh / 3.6); check(`${key}, поворот на ${kmh}`, top < 9 && d > need, `повернула на ${d.toFixed(0)}° (треба ${need.toFixed(0)}°), боком до ${top.toFixed(0)}°`); }
  for (const kmh of [50, 80, 110, 140, 180]) {
    // Смикнув ручник і тримає поворот, потім усе відпустив: боком, але без дзиґи, і сама вирівнюється
    { const v = car(FlatVehicle, key, 0, 0, 0, kmh, true), go = player(v); let top = 0, sum = 0, n = 0, back = 0, out = 9; for (let i = 0; i < 6 / DT; i++) { const t = i * DT; go(t < 2.4 ? 1 : 0, t > 0.2 && t < 0.5 ? 1 : 0); const b = -beta(v); top = Math.max(top, b); back = Math.max(back, -b); if (t > 1 && t < 2.4) { sum += b; n++; } if (t > 2.4 && out > 8 && Math.abs(b) < 6) out = t - 2.4; }
      check(`${key}, ручник на ${kmh}, тримає поворот`, sum / n > 16 && top < 52 && back < 10 && out < 2.6, `у середньому ${(sum / n).toFixed(0)}°, до ${top.toFixed(0)}°, вирівнялась за ${out.toFixed(1)} с, назад хитнуло на ${back.toFixed(0)}°, лишилось ${speed(v).toFixed(0)} км/год`); }
    // Коротке контркермо ловить занос, зі стабілізацією і без неї
    for (const esp of [true, false]) { const v = car(FlatVehicle, key, 0, 0, 0, kmh, esp), go = player(v); let top = 0, out = 9, back = 0; for (let i = 0; i < 3.5 / DT; i++) { const t = i * DT, b = -beta(v); go(t < 0.7 ? 1 : out > 8 && t < 2.5 ? (b > 9 ? -1 : 0) : 0, t > 0.2 && t < 0.5 ? 1 : 0); top = Math.max(top, b); if (t > 0.7) { back = Math.max(back, -b); if (out > 8 && b < 7) out = t - 0.7; } }
      check(`${key}, ловить занос на ${kmh}${esp ? '' : ', без стабілізації'}`, top > 11 && top < 45 && out < 1.8 && back < 16, `зірвало до ${top.toFixed(0)}°, спіймав за ${out.toFixed(1)} с, назад ${back.toFixed(0)}°`); }
  }
  // Перекладка: у заносі крутнув у другий бік і тримає газ — корма швидко переходить туди сама, без ручника, і так разів чотири поспіль
  for (const esp of [true, false]) { let slow = 0, low = 90, top = 0, lean = 0; for (const kmh of [55, 80, 110, 140]) { const v = car(FlatVehicle, key, 0, 0, 0, kmh, esp), go = player(v); let want = 1, since = 0, done = 0, far = 0, n = 0; for (let i = 0; i < 9 / DT && n < 5; i++) { const t = i * DT; go(want, t > 0.2 && t < 0.5 ? 1 : 0); const b = -beta(v) * want; far = Math.max(far, b); top = Math.max(top, Math.abs(b)); lean = Math.max(lean, tilt(v)); if (!done && b > 15) { done = t; if (n) slow = Math.max(slow, t - since); } if (t > 1.5 && done && t > done + 0.7) { if (n) low = Math.min(low, far); n++; want = -want; since = t; done = far = 0; } } if (n < 5) slow = 9; }
    check(`${key}, перекладки${esp ? '' : ' без стабілізації'}`, slow < 1.15 && low > 22 && top < 62 && lean < 8, slow > 8 ? 'на другий бік не перейшла' : `за ${slow.toFixed(2)} с, на другому боці ${low.toFixed(0)}° і більше, нахил до ${lean.toFixed(0)}°`); }
  // Без стабілізації задній привід іде боком від самого газу й керма, але не дзиґою
  for (const kmh of [50, 90]) { const v = car(FlatVehicle, key, 0, 0, 0, kmh, false), go = player(v); let top = 0; for (let i = 0; i < 3 / DT; i++) { go(1); top = Math.max(top, Math.abs(beta(v))); } check(`${key}, без стабілізації, газ і поворот на ${kmh}`, top < 75 && (CARS[key].drive === 'awd' || top > 14), `боком до ${top.toFixed(0)}°`); }
  // Кермо туди-сюди: кузов хилиться, але колеса не відриваються і машина не лягає на бік
  for (const esp of [true, false]) { let top = 0; for (const kmh of [60, 120, 160]) for (const T of [0.6, 1.2, 2, 2.6, 3.4]) { const v = car(FlatVehicle, key, 0, 0, 0, kmh, esp), go = player(v); for (let i = 0; i < 9 / DT; i++) { go(i * DT / T % 2 < 1 ? 1 : -1); top = Math.max(top, tilt(v)); } } check(`${key}, кермо туди-сюди${esp ? '' : ' без стабілізації'}`, top < 9, `нахил до ${top.toFixed(1)}°`); }
  // Виліт із дороги через вал: підкидає, хилить, але лишається на колесах
  { let top = 0; for (const Z of [900, 2400]) for (const kmh of [90, 140]) for (const side of [1, -1]) { const v = car(Vehicle, key, toWorldX(-1.7, Z), Z, Math.atan(roadDX(Z)), kmh, true), go = player(v); for (let i = 0; i < 5 / DT; i++) { const t = i * DT; go(t < 0.5 ? side : t > 2 ? Math.sign(Math.sin(t * 4)) : 0); top = Math.max(top, tilt(v)); } } check(`${key}, виліт із дороги`, top < 45, `нахил до ${top.toFixed(0)}°`); }
  // Ціле кільце боком: ручник на в'їзді, далі газ, а кермом людина кілька разів на секунду підправляє дугу. Швидкість підбирає з трьох спроб
  const lap = (esp, top) => {
    const ring = byName['Кільце'], [cx, cz] = ringC(), p = at(ring, 20, 0), q = at(ring, 24, 0), v = car(Vehicle, key, p.x, p.z, Math.atan2(q.x - p.x, q.z - p.z), 54, esp), go = player(v), dir = Math.sign((p.z - cz) * (q.x - p.x) - (p.x - cx) * (q.z - p.z)) || 1;
    let A = Math.atan2(p.x - cx, p.z - cz), turn = 0, want = dir, off = 0, wait = 0, t = 0, n = 0, side = 0, sum = 0, out = 0, yank = 0.35;
    for (; t < 30 && Math.abs(turn) < 2 * Math.PI; t += DT) {
      const b = -dir * beta(v), sp = speed(v) / 3.6;
      if ((wait -= DT) < 0) { wait = 0.1; const a = Math.max(9, sp) / 32, g = A + dir * a, need = dir * wrap(Math.atan2(cx + Math.sin(g) * 32 - v.p[0], cz + Math.cos(g) * 32 - v.p[2]) - course(v)) - a / 2, u = 3 * need + 0.04 * (28 - b) - 0.6 * (dir * v.o[1] - sp / 32); // need > 0 — виносить назовні
        want = u > 0.2 ? dir : u < -0.3 ? -dir : 0; off = sp > top || need > 0.25 && b > 10; if (b < 8 && t > 1 && yank < -0.9) yank = 0.25; }
      yank -= DT; go(want, yank > 0 ? 1 : 0, 0, off); const a = Math.atan2(v.p[0] - cx, v.p[2] - cz); turn += wrap(a - A); A = a; if (t > 1.5) { n++; side += b > 10; sum += b; out = Math.max(out, Math.abs(Math.hypot(v.p[0] - cx, v.p[2] - cz) - 32)); }
    }
    return { t, side: side / n, avg: sum / n, out };
  };
  // Просто тримає клавішу в поворот і газ, раз смикнувши ручник: машина сама лишається на кільці боком усе коло
  for (const esp of [true, false]) for (const kmh of [45, 60, 75]) {
    const ring = byName['Кільце'], [cx, cz] = ringC(), p = at(ring, 20, 0), q = at(ring, 24, 0), v = car(Vehicle, key, p.x, p.z, Math.atan2(q.x - p.x, q.z - p.z), kmh, esp), go = player(v), dir = Math.sign((p.z - cz) * (q.x - p.x) - (p.x - cx) * (q.z - p.z)) || 1; let A = Math.atan2(p.x - cx, p.z - cz), turn = 0, t = 0, n = 0, side = 0, out = 0;
    for (; t < 20 && Math.abs(turn) < 2 * Math.PI; t += DT) { go(dir, t > 0.2 && t < 0.55 ? 1 : 0); const a = Math.atan2(v.p[0] - cx, v.p[2] - cz); turn += wrap(a - A); A = a; if (t > 1) { n++; side += -dir * beta(v) > 12; out = Math.max(out, Math.abs(Math.hypot(v.p[0] - cx, v.p[2] - cz) - 32)); } }
    check(`${key}, кільце однією клавішею на ${kmh}${esp ? '' : ' без стабілізації'}`, t < 20 && side / n > 0.9 && out < 5.2, `${t.toFixed(1)} с, боком ${(side / n * 100).toFixed(0)} % шляху, від середини смуги до ${out.toFixed(1)} м`);
  }
  for (const esp of [true, false]) { const b = [16.5, 15.5, 17.5].map((top) => lap(esp, top)).filter((r) => r.t < 30 && r.out < 5).sort((p, q) => q.side - p.side)[0]; check(`${key}, кільце боком${esp ? '' : ' без стабілізації'}`, b?.side > 0.4, b ? `${b.t.toFixed(1)} с, боком ${(b.side * 100).toFixed(0)} % шляху, у середньому ${b.avg.toFixed(0)}°, від середини смуги до ${b.out.toFixed(1)} м` : 'не вдержалась на дорозі'); }
}
check('заводські числа', TUNE.soft === 0.6 && TUNE.grip === 1.5 && TUNE.tail === 0, JSON.stringify(TUNE));
process.exit(bad ? 1 : 0);

// Кермо на прямій спокійне, а дрифт слухається на будь-якій швидкості: node tools/test-drift.mjs [машина,машина]
import { registerHooks } from 'node:module';
import { Vehicle, CARS } from '../src/physics.js';
import { hands, tuck, foot } from '../src/hands.js';
import { TUNE } from '../src/tune.js';
import { clearTraces, toWorldX, roadDX } from '../src/road.js';
import { byName, at, ringC } from '../src/net.js';

// Друга копія фізики їде рівною площиною: на 180 км/год жодна вулиця не досить широка, щоб перевірити сам занос
const FLAT = 'data:text/javascript,' + encodeURIComponent('export function surface(x, z, o) { o.h = o.depth = o.dry = o.mud = o.ice = o.rut = o.s = o.drift = 0; o.bare = 0.95; return o; } export const press = () => 0, pile = () => {}, toWorldX = (u) => u, roadDX = () => 0;');
registerHooks({ resolve: (name, ctx, next) => (name === './road.js' && ctx.parentURL?.endsWith('?flat') ? { url: FLAT, format: 'module', shortCircuit: true } : next(name, ctx)) });
const { Vehicle: FlatVehicle } = await import('../src/physics.js?flat');

const DT = 1 / 120, DEG = 180 / Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v)); let bad = 0;
const check = (name, ok, text) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${text}`); };
const slip = (v) => Math.abs(Math.atan2(v.v[0] * v.R[0] + v.v[2] * v.R[2], v.speed)) * DEG, course = (v) => Math.atan2(v.v[0], v.v[2]), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function car(Type, key, x, z, yaw, kmh, esp) { clearTraces(); const v = new Type(CARS[key]); v.obstacles = () => []; v.assist.esp = esp; v.place(x, z, yaw); for (let i = 0; i < 3; i++) v.v[i] = v.F[i] * kmh / 3.6; for (const w of v.wheels) w.w = kmh / 3.6 / v.spec.r; v.gear = kmh > 70 ? 4 : 3; return v; }
// Гравець: want — куди тисне, hand — ручник, brake — гальмо; газ тримає, поки не гальмує
function player(v) { let st = 0, gas = 0.4; return (want, hand = 0, brake = 0) => { st = hands(v, st, want, DT, hand); gas += clamp((brake ? 0 : foot(v) * (1 - tuck(v, v.held))) - gas, -7 * DT, 1.6 * DT); v.update(DT, { throttle: gas, brake, handbrake: hand, steer: st }); }; }
// Де б машині бути за мить: точка попереду на осі дороги перетворюється на потрібну глибину заносу
function pilot(v, x, z) { const sp = Math.hypot(v.v[0], v.v[2]), L = Math.hypot(x - v.p[0], z - v.p[2]), need = 2 * Math.sin(wrap(Math.atan2(x - v.p[0], z - v.p[2]) - course(v))) / L * sp * sp / Math.min(9.2, sp * sp / 9), d = need - v.lean; return { want: d > 0.1 ? 1 : d < -0.1 ? (v.lean > 0 && d > -0.35 ? 0 : -1) : 0, brake: Math.abs(need) > 1.25 ? 0.5 : 0, need }; }

for (const key of (process.argv[2] ?? Object.keys(CARS).join()).split(',')) {
  const Z = 1660;
  { const v = car(Vehicle, key, toWorldX(-1.7, Z), Z, Math.atan(roadDX(Z)), 80, true), go = player(v), c0 = course(v); for (let i = 0; i < 1.2 / DT; i++) go(i * DT < 0.25 ? 1 : 0); const d = Math.abs(course(v) - c0) * DEG; check(`${key}, дотик керма на 80 км/год`, d < 3.5, `${d.toFixed(1)}°`); }
  for (const esp of [true, false]) {
    const how = esp ? 'з ручника' : 'без стабілізації';
    // Занос на швидкості: зайшов, тримає рівний кут, відпустив — і за секунду з гаком їде прямо, без ривка назад
    for (const kmh of [60, 100, 140, 180]) {
      const v = car(FlatVehicle, key, 0, 0, 0, kmh, esp), go = player(v); let top = 0, lo = 99, hi = 0, turn = 0, back = 0, out = 0, c = course(v);
      for (let i = 0; i < 5.2 / DT; i++) { const t = i * DT; go(t < 2.6 ? 1 : 0, esp && t < 0.4 ? 1 : 0); const b = slip(v), n = course(v), d = wrap(n - c); c = n; turn += d; if (d < 0) back -= d; top = Math.max(top, b); if (t > 1.5 && t < 2.6) { lo = Math.min(lo, b); hi = Math.max(hi, b); } if (t > 2.6 && b > 3) out = t - 2.6; }
      check(`${key}, занос ${how} на ${kmh} км/год`, lo > 18 && hi - lo < 8 && top < 50 && out < 1.9 && back * DEG < 4, `кут ${lo.toFixed(0)}…${hi.toFixed(0)}°, найбільший ${top.toFixed(0)}°, повернула на ${(turn * DEG).toFixed(0)}°, вирівнялась за ${out.toFixed(1)} с`);
    }
    // Перекладка: з лівого заносу в правий на 90 км/год
    if (!esp) { const v = car(FlatVehicle, key, 0, 0, 0, 90, esp), go = player(v); let top = 0; for (let i = 0; i < 4 / DT; i++) { go(i * DT < 1.8 ? 1 : -1); top = Math.max(top, slip(v)); } const b = Math.atan2(v.v[0] * v.R[0] + v.v[2] * v.R[2], v.speed) * DEG; check(`${key}, перекладка`, b > 20 && top < 50, `${b.toFixed(0)}° в інший бік, найбільший кут ${top.toFixed(0)}°`); }
    // Ціле кільце боком: людина дивиться трохи вперед і вирішує кілька разів на секунду
    const ring = byName['Кільце'], [cx, cz] = ringC(), p = at(ring, 20, 0), q = at(ring, 24, 0), v = car(Vehicle, key, p.x, p.z, Math.atan2(q.x - p.x, q.z - p.z), 50, esp), go = player(v), dir = Math.sign((p.z - cz) * (q.x - p.x) - (p.x - cx) * (q.z - p.z)) || 1;
    let A = Math.atan2(p.x - cx, p.z - cz), turn = 0, act = { want: dir, brake: 0 }, wait = 0, t = 0, n = 0, sum = 0, out = 0;
    for (; t < 25 && Math.abs(turn) < 2 * Math.PI; t += DT) {
      if ((wait -= DT) < 0) { wait = 0.12; const g = A + dir * Math.max(8, Math.hypot(v.v[0], v.v[2]) * 0.8) / 32; act = pilot(v, cx + Math.sin(g) * 32, cz + Math.cos(g) * 32); if (t < 0.5) act.want = dir; }
      go(act.want, esp && t > 0.2 && t < 0.6 ? 1 : 0, act.brake); const a = Math.atan2(v.p[0] - cx, v.p[2] - cz); turn += wrap(a - A); A = a; if (t > 1.5) { n++; sum += slip(v); out = Math.max(out, Math.abs(Math.hypot(v.p[0] - cx, v.p[2] - cz) - 32)); }
    }
    check(`${key}, кільце боком ${how}`, t < 25 && sum / n > 22 && out < 4.3, `${t.toFixed(1)} с, у середньому ${(sum / n).toFixed(0)}°, від середини смуги до ${out.toFixed(1)} м`);
  }
}
check('заводські числа', TUNE.soft === 0.3 && TUNE.bite === 8 && TUNE.side === 0.6, JSON.stringify(TUNE));
process.exit(bad ? 1 : 0);

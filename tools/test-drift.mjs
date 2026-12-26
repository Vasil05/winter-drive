// Кермо на прямій спокійне, а дрифт тримається: node tools/test-drift.mjs [машина,машина]
import { Vehicle, CARS } from '../src/physics.js';
import { hands, tuck, foot } from '../src/hands.js';
import { TUNE } from '../src/tune.js';
import { clearTraces, toWorldX, roadDX } from '../src/road.js';
import { byName, at, ringC } from '../src/net.js';

const DT = 1 / 120, DEG = 180 / Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v)); let bad = 0;
const check = (name, ok, text) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${text}`); };
const slip = (v) => Math.abs(Math.atan2(v.v[0] * v.R[0] + v.v[2] * v.R[2], v.speed)) * DEG, course = (v) => Math.atan2(v.v[0], v.v[2]);
function car(key, x, z, yaw, kmh, esp) { clearTraces(); const v = new Vehicle(CARS[key]); v.obstacles = () => []; v.assist.esp = esp; v.place(x, z, yaw); for (let i = 0; i < 3; i++) v.v[i] = v.F[i] * kmh / 3.6; for (const w of v.wheels) w.w = kmh / 3.6 / v.spec.r; v.gear = kmh > 70 ? 4 : 3; return v; }
// Гравець: want — куди тисне, hand — ручник, газ завжди тримає
function player(v) { let st = 0, gas = 0.4; return (want, hand) => { st = hands(v, st, want, DT, hand); gas += clamp((hand ? 0.3 : foot(v) * (1 - tuck(v, v.held))) - gas, -7 * DT, 1.6 * DT); v.update(DT, { throttle: gas, brake: 0, handbrake: hand, steer: st }); }; }

for (const key of (process.argv[2] ?? Object.keys(CARS).join()).split(',')) {
  const Z = 1660, street = (kmh, esp) => car(key, toWorldX(-1.7, Z), Z, Math.atan(roadDX(Z)), kmh, esp);
  { const v = street(80, true), go = player(v), c0 = course(v); for (let i = 0; i < 1.2 / DT; i++) go(i * DT < 0.25 ? 1 : 0, 0); const d = Math.abs(course(v) - c0) * DEG; check(`${key}, дотик керма на 80 км/год`, d < 3.5, `${d.toFixed(1)}°`); }
  // Ціле кільце боком: людина дивиться трохи вперед і вирішує кілька разів на секунду
  for (const esp of [true, false]) {
    const ring = byName['Кільце'], [cx, cz] = ringC(), p = at(ring, 20, 0), q = at(ring, 24, 0), v = car(key, p.x, p.z, Math.atan2(q.x - p.x, q.z - p.z), 50, esp), go = player(v), dir = Math.sign((p.z - cz) * (q.x - p.x) - (p.x - cx) * (q.z - p.z)) || 1;
    let A = Math.atan2(p.x - cx, p.z - cz), turn = 0, want = dir, wait = 0, t = 0, n = 0, sum = 0, out = 0;
    for (; t < 25 && Math.abs(turn) < 2 * Math.PI; t += DT) {
      if ((wait -= DT) < 0) { wait = 0.12; const sp = Math.hypot(v.v[0], v.v[2]), L = Math.max(8, sp * 0.8), g = A + dir * L / 32, err = Math.atan2(cx + Math.sin(g) * 32 - v.p[0], cz + Math.cos(g) * 32 - v.p[2]) - course(v), k = 2 * Math.sin(err) / L, d = k - v.side * v.arc; want = t < (esp ? 1 : 0.5) ? dir : v.hold > 0.3 ? (Math.abs(d) > 0.008 ? Math.sign(d) : 0) : Math.abs(k) > 0.012 ? Math.sign(k) : 0; }
      go(want, esp && t > 0.3 && t < 0.9 ? 1 : 0); const a = Math.atan2(v.p[0] - cx, v.p[2] - cz); turn += Math.atan2(Math.sin(a - A), Math.cos(a - A)); A = a; if (t > 1.5) { n++; sum += slip(v); out = Math.max(out, Math.abs(Math.hypot(v.p[0] - cx, v.p[2] - cz) - 32)); }
    }
    check(`${key}, кільце боком ${esp ? 'з ручника' : 'без стабілізації'}`, t < 25 && sum / n > 22 && out < 7.5, `${t.toFixed(1)} с, у середньому ${(sum / n).toFixed(0)}°, від середини смуги до ${out.toFixed(1)} м`);
  }
}
check('заводські числа', TUNE.soft === 0.3 && TUNE.bite === 8 && TUNE.side === 0.6, JSON.stringify(TUNE));
process.exit(bad ? 1 : 0);

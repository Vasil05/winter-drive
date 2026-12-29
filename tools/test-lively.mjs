// Жива їзда: вихід із заносу без газу на кільці, накат, передача для дрифту, старт із відсічки, бернаут, буксування в заметі, запуск двигуна, попкорн і вогник.
// node tools/test-lively.mjs bmw,audi: лише ці машини
import { Vehicle, CARS } from '../src/physics.js';
import { clearTraces } from '../src/road.js';
import { byName, at, ringC, rails } from '../src/net.js';
import { pose } from '../src/route.js';
import { hands, tuck, foot } from '../src/hands.js';
import { Pops } from '../src/pops.js';

const DT = 1 / 120, DEG = 180 / Math.PI, HW = byName['Траса'], keys = process.argv[2]?.split(',') ?? Object.keys(CARS), clamp = (v, a, b) => Math.max(a, Math.min(b, v)); let bad = 0;
const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
const kmh = (v) => Math.hypot(v.v[0], v.v[2]) * 3.6, beta = (v) => Math.atan2(v.v[0] * v.R[0] + v.v[2] * v.R[2], v.speed) * DEG, spin = (v) => Math.max(...v.wheels.map((w) => w.w * v.spec.r - w.vlong));
const car = (key, { x, z, yaw }, V = 0) => { clearTraces(); const v = new Vehicle(CARS[key]); v.obstacles = () => []; v.place(x, z, yaw); for (let i = 0; i < 3; i++) v.v[i] = v.F[i] * V / 3.6; for (const w of v.wheels) w.w = V / 3.6 / v.spec.r; v.gear = V > 70 ? 4 : V > 20 ? 3 : 2; return v; };
// Педалі й руки гравця, як у main.js
const player = (v) => { let st = 0, thr = 0, brk = 0; return ({ want = 0, gas = 0, brake = 0, hand = 0 } = {}) => { st = hands(v, st, want, DT); const tk = tuck(v, v.held), q = 1 + 6 * v.rally.on; thr += clamp((gas ? foot(v) * (1 - tk) : 0) - thr, -20 * DT, 1.6 * q * DT); brk += clamp((brake ? (v.auto && v.gear === 0 ? foot(v) : 1) : 0.3 * tk) - brk, -8 * DT, 2.6 * q * DT); v.update(DT, { throttle: thr, brake: brk, handbrake: hand, steer: st, raw: want }); }; };
const dryAt = () => pose(HW, 900, 1, 1), snowAt = () => pose(null, 185, 1, 1);

// Кільце: занос під газом, тоді газ відпущено. Кут має сходити плавно, без ривка й без зриву в інший бік
const ring = byName['Кільце'], [cx, cz] = ringC();
const leave = (key) => { const p = at(ring, 20, 0), q = at(ring, 24, 0), v = car(key, { x: p.x, z: p.z, yaw: Math.atan2(q.x - p.x, q.z - p.z) }, 60), go = player(v), dir = Math.sign((p.z - cz) * (q.x - p.x) - (p.x - cx) * (q.z - p.z)) || 1; let was = 0, pb = 0, jerk = 0, back = 0, calm = 99;
  for (let t = 0; t < 8; t += DT) { const off = t > 4; go({ want: off ? 0 : dir, gas: !off, hand: t > 0.2 && t < 0.55 ? 1 : 0 }); const b = -dir * beta(v); if (!off) was = b; else { jerk = Math.max(jerk, Math.abs(b - pb) / DT); back = Math.max(back, -b); if (calm > 90 && b < 6) calm = t - 4; } pb = b; } return { was, jerk, back, calm }; };
// Накат: скільки метрів котиться без газу
const roll = (key, dry, V) => { const v = car(key, dry ? dryAt() : snowAt(), V), go = player(v); let d = 0; for (let t = 0; t < 90 && v.speed > 0.15; t += DT) { const s = dry ? rails(v.p[0], v.p[2], v.planes)?.s ?? 900 : v.p[2], L = Math.max(8, v.speed * 1.1), q = pose(dry ? HW : null, s + L, 1, 1), e = Math.atan2(q.x - v.p[0], q.z - v.p[2]) - Math.atan2(v.F[0], v.F[2]), y = 2 * Math.max(v.speed, 3) * Math.sin(e) / L - v.o[1]; go({ want: Math.abs(y) > 0.03 ? Math.sign(y) : 0 }); d += v.speed * DT; } return d; };
// На місці: пробіл із газом, старт, бернаут
const launch = (key, dry) => { const v = car(key, dry ? dryAt() : snowAt()), go = player(v), P = [...v.p]; let top = 0, moved = 0, slip = 0; for (let t = 0; t < 6.5; t += DT) { go({ gas: t > 0.4, hand: t < 3 ? 1 : 0 }); if (t < 3) { top = Math.max(top, v.rpm); moved = Math.hypot(v.p[0] - P[0], v.p[2] - P[2]); } else if (spin(v) > 3) slip += DT; } return { top, moved, slip }; };
const burnout = (key) => { const v = car(key, dryAt()), go = player(v), P = [...v.p]; let s = 0, d = 0; for (let t = 0; t < 4; t += DT) { go({ gas: t > 0.3, brake: t > 1.1 }); if (t > 2.2) { s = Math.max(s, spin(v)); d = Math.max(d, kmh(v)); } } return { s, d }; };
const brakes = (key) => { const v = car(key, dryAt(), 70), go = player(v); let s = 0; for (let t = 0; t < 1.2; t += DT) { go({ gas: 1, brake: t > 0.4 }); s = Math.max(s, spin(v)); } return kmh(v); };

for (const k of keys) { const s = CARS[k], rwd = s.drive === 'rwd';
  { const r = leave(k); ok(r.was < 12 || r.calm < 2.4 && r.jerk < 70 && r.back < 5, `${k}: кільце, без газу кут ${r.was.toFixed(0)}° сходить за ${r.calm.toFixed(1)} с, найшвидше ${r.jerk.toFixed(0)} °/с, в інший бік ${r.back.toFixed(0)}°`); }
  { const a = roll(k, 0, 50), b = roll(k, 1, 50); ok(a > 60 && a < 150 && b > 60 && b < 150, `${k}: накат із 50 км/год: сніг ${a.toFixed(0)} м, асфальт ${b.toFixed(0)} м`); }
  { const a = launch(k, 0), b = launch(k, 1); ok(a.top > s.redline * 0.98 && a.moved < 0.6, `${k}: пробіл і газ: ${a.top.toFixed(0)} об/хв із ${s.redline}, машина стоїть (${a.moved.toFixed(1)} м)`); ok(a.slip > 0.6 && a.slip < 2.8 && b.slip > 0.4 && b.slip < a.slip, `${k}: старт із відсічки буксує: сніг ${a.slip.toFixed(1)} с, асфальт ${b.slip.toFixed(1)} с`); }
  { const r = burnout(k); ok(rwd ? r.s > 6 && r.d < 6 : r.s < 4, `${k}: газ, тоді гальмо: ${rwd ? 'бернаут' : 'бернауту немає'}, ковзання ${r.s.toFixed(1)} м/с, хід ${r.d.toFixed(1)} км/год`); const e = brakes(k); ok(e < 62, `${k}: на ходу «назад» гальмує: 70 → ${e.toFixed(0)} км/год`); }
}
// Застряг у глибокому снігу: газ розкручує колеса й мотор
for (const k of keys.slice(0, 3)) { const p = pose(null, 359, 1, 1), v = car(k, { ...p, x: p.x + 9.2 }), go = player(v); let a = 0, b = 0, on = 0; for (let t = 0; t < 6; t += DT) { v.v[0] *= 0.9; v.v[2] *= 0.9; go({ gas: t > 0.3 }); if (t > 0.8 && t < 1) a = Math.max(a, v.rpm); if (t > 3) { b = Math.max(b, v.rpm); if (spin(v) > 3) on += DT / 3; } } ok(b > 2600 && on > 0.6 && b > a, `${k}: застряг: оберти ${a.toFixed(0)} → ${b.toFixed(0)}, колеса крутяться ${(on * 100).toFixed(0)} % часу`); }
// Передача для дрифту: на 45 км/год друга несе боком, а третя й четверта ні; на 30 не несуть і поготів
{ const slide = (g, V) => { const p = at(ring, 20, 0), q = at(ring, 24, 0), v = car('bmw', { x: p.x, z: p.z, yaw: Math.atan2(q.x - p.x, q.z - p.z) }, V), go = player(v), dir = Math.sign((p.z - cz) * (q.x - p.x) - (p.x - cx) * (q.z - p.z)) || 1; v.auto = false; v.gear = g + 1; let top = 0; for (let t = 0; t < 4; t += DT) { go({ want: dir, gas: 1, hand: t > 0.2 && t < 0.55 ? 1 : 0 }); top = Math.max(top, Math.abs(beta(v))); } return top; }, a = slide(2, 45), b = slide(3, 45), c = slide(4, 45), d = slide(3, 30), e = slide(4, 30); ok(a > 25 && Math.max(b, c) < 18 && Math.max(d, e) < 12, `занос на 45 км/год: друга ${a.toFixed(0)}°, третя ${b.toFixed(0)}°, четверта ${c.toFixed(0)}°; на 30: третя ${d.toFixed(0)}°, четверта ${e.toFixed(0)}°`); }
// Двигун: заглушений не їде, стартер крутить, важкий запуск довший на 3–4 с
{ const v = car('bmw', snowAt()), run = (sec, i = {}) => { for (let t = 0; t < sec; t += DT) v.update(DT, { throttle: 0, brake: 0, handbrake: 0, steer: 0, ...i }); }; v.stop(); run(2, { throttle: 1 }); ok(v.rpm < 60 && kmh(v) < 1, `заглушений мотор мовчить: ${v.rpm.toFixed(0)} об/хв`);
  const time = (late) => { v.stop(); run(2); v.start(late, 0.5); let t = 0, lo = 9e9, hi = 0; for (; !v.run && t < 9; t += DT) { v.update(DT, { throttle: 0, brake: 0, handbrake: 0, steer: 0 }); if (t > 0.3) { lo = Math.min(lo, v.rpm); hi = Math.max(hi, v.rpm); } } run(2); return { t, hi }; }, a = time(false), b = time(true); ok(a.t < 1.3 && b.t - a.t > 2.8 && b.t - a.t < 4.2 && b.hi < 600 && v.rpm > 700 && v.rpm < 1300, `запуск ${a.t.toFixed(1)} с, важкий ${b.t.toFixed(1)} с, тоді ${v.rpm.toFixed(0)} об/хв`); }
// Попкорн на відсічці час від часу, вогник рідше; на найвищій передачі тиша
{ const s = CARS.bmw, go = (sec, o) => { const p = new Pops(); p.gear = o.gear ?? 2; let bang = 0, fire = 0, last = -9, bursts = 0, gap = 99; for (let t = 0; t < sec; t += 1 / 60) { const r = p.update(1 / 60, { spec: s, run: true, limiter: true, gasWish: 1, throttle: 1, rpm: s.redline, shiftT: 0, gear: 2, free: 0, cough: 0, flare: 0, ...o }); if (r.bang) { bang++; if (t - last > 0.6) bursts++; last = t; } if (r.flame) { if (fire && t - go.f > 0.8) gap = Math.min(gap, t - go.f); fire++; go.f = t; } } return { bang, fire, bursts, gap }; };
  const a = go(120, { free: 1 }), b = go(120, { gear: s.gears.length - 1 }), c = go(120, { gear: 3 }); ok(a.bursts > 25 && a.bursts < 75 && c.bang > 40, `відсічка: ${a.bursts} черг попкорну за 2 хв, на другій передачі теж (${c.bursts})`); ok(a.fire > 3 && a.fire < a.bang * 0.45 && a.gap > 3, `вогник рідко: ${a.fire} разів на ${a.bang} пострілів, пауза від ${a.gap.toFixed(1)} с`); ok(b.bang === 0 && b.fire === 0, 'максимальна швидкість: попкорну й вогню немає'); }
console.log(bad ? `не пройшло: ${bad}` : 'усе жваво'); process.exitCode = bad ? 1 : 0;

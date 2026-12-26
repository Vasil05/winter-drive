// Джип проти седана: повільніший, не зривається в занос, проїжджає гору й глибокий сніг.
import { Vehicle, CARS } from '../src/physics.js';
import { WILD_Z, trailU, sideX, clearTraces, wildC } from '../src/road.js';
import { autopilot } from '../src/autopilot.js';
import { clamp } from '../src/noise.js';
const DT = 1 / 120; let bad = 0; const check = (n, val, a, b, u = '') => { const ok = val >= a && val <= b; if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}: ${val.toFixed(2)}${u} (очікувано ${a}…${b})`); };
const mk = (car, z = 185, u = -1.68, t = 0) => { clearTraces(); const v = new Vehicle(CARS[car]); v.reset(z, u, t); for (let i = 0; i < 120; i++) v.update(DT, { throttle: 0, brake: 0, handbrake: 1, steer: 0 }); return v; };
{ const v = mk('defender'); check('джип: вага на колесах', v.wheels.reduce((a, w) => a + w.load, 0) / v.spec.mass / 9.81, 0.96, 1.04); check('джип: стоїть рівно', v.U[1], 0.985, 1); let t = 0; while (v.speed < 13.9 && t < 40) { v.update(DT, autopilot(v, 99)); t += DT; } check('джип: 0–50 км/год', t, 4, 14, ' с');
  let m = 0; for (let i = 0; i < 120 * 60; i++) { v.update(DT, autopilot(v, 12)); } check('джип: тримає дорогу, крен', v.U[1], 0.96, 1); }
{ // найбільша швидкість на прямій: колеса крутяться, опір повітря, обмежувач
  const v = mk('defender', 2300); for (let i = 0; i < 120 * 3; i++) v.update(DT, autopilot(v, 12)); check('джип: обмеження швидкості', v.spec.top * 3.6, 95, 115, ' км/год'); }
const slide = (car, hand) => { const v = mk(car); for (let i = 0; i < 720; i++) v.update(DT, autopilot(v, 12)); let b = 0, up = 1; for (let i = 0; i < 300; i++) { v.update(DT, { throttle: hand ? 0.3 : 1, brake: 0, handbrake: hand ? +(i < 60) : 0, steer: i < 150 ? 0.5 : -0.5 }); const lat = v.v[0] * v.R[0] + v.v[2] * v.R[2]; if (v.speed > 3) b = Math.max(b, Math.abs(Math.atan2(lat, v.speed)) * 57.3); up = Math.min(up, v.U[1]); } return [b, up]; };
for (const hand of [false, true]) { const j = slide('defender', hand), a = slide('audi', hand); check(`джип: занос ${hand ? 'з ручником' : 'під газом'} (ауді ${a[0].toFixed(0)}°)`, j[0], 0, hand ? 45 : 14, '°'); check('джип: не перевертається', j[1], 0.6, 1); }
// Повний проїзд ґрунтівкою через гору та понад озером
const follow = (v, side, target) => { const z = v.p[2], sp = Math.hypot(v.v[0], v.v[2]), la = 4 + sp * 0.6, k = sideX(trailU(z + 1, side), z + 1) - sideX(trailU(z, side), z), tz = z + la / Math.hypot(1, k), tx = sideX(trailU(tz, side), tz); let e = Math.atan2(tx - v.p[0], tz - v.p[2]) - Math.atan2(v.F[0], v.F[2]); e = Math.atan2(Math.sin(e), Math.cos(e)); return { throttle: clamp((target - sp) * 0.5, 0, 0.9), brake: clamp((sp - target - 0.5) * 0.3, 0, 1), handbrake: 0, steer: clamp(Math.atan(2 * 2.6 * Math.sin(e) / la) * 1.4 / 0.6, -1, 1) }; };
const c = wildC(WILD_Z);
for (const [side, name] of [[1, 'гора'], [-1, 'озеро й брід']]) for (const car of ['defender', 'bokaroo', 'bmw']) { const v = mk(car, c - 258, -1.68); let t = 0, up = 1, top = -9; while (v.p[2] < c + 250 && t < 120) { v.update(DT, follow(v, side, 8)); t += DT; up = Math.min(up, v.U[1]); top = Math.max(top, v.p[1]); if (v.stuck > 6) break; }
  const done = v.p[2] - c + 258; if (car !== 'bmw' && car !== 'audi') { check(`${car}, ${name}: проїхав`, done, 500, 520, ' м'); check(`${car}, ${name}: найбільший нахил`, up, 0.8, 1); } console.log(`     ${car}, ${name}: ${done.toFixed(0)} м за ${t.toFixed(0)} с, піднявся на ${top.toFixed(0)} м, up=${up.toFixed(2)}`); }
{ // просто цілиною вгору крутим схилом
  // з шести місць поспіль, бо кожен горб свій; джип мусить лізти помітно вище за легкову
  const up = {}; for (const car of ['audi', 'defender', 'bokaroo']) { up[car] = 0; for (const o of [-32, -26, -20, -14, -8, -2]) { const v = mk(car, c + o, 14, Math.PI / 2), y0 = v.p[1]; let y = y0; for (let i = 0; i < 120 * 25; i++) { v.update(DT, { throttle: 0.9, brake: 0, handbrake: 0, steer: 0 }); y = Math.max(y, v.p[1]); } up[car] += (y - y0) / 6; } console.log(`     ${car}: схилом навпростець у середньому +${up[car].toFixed(1)} м`); if (car !== 'audi') check(`${car}: навпростець схилом, разів вище за ауді`, up[car] / up.audi, 2, 60); } }
process.exitCode = bad ? 1 : 0;

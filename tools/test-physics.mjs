// Перевірка фізики без браузера: чи схожі цифри на справжню зимову дорогу.
import { Vehicle, CARS } from '../src/physics.js';
import { roadU, traceAt } from '../src/road.js';
import { autopilot } from '../src/autopilot.js';
const DT = 1 / 120;
const start = (car, z = 185, u = -1.68) => { const v = new Vehicle(CARS[car]); v.reset(z, u); return v; };
const drive = (v, target, o = {}) => ({ ...autopilot(v, target), ...o });
let bad = 0; const check = (n, val, a, b, unit = '') => { const ok = val >= a && val <= b; if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}: ${val.toFixed(2)}${unit} (очікувано ${a}…${b})`); };
for (const car of ['bmw', 'audi']) {
  let v = start(car); for (let i = 0; i < 360; i++) v.update(DT, { throttle: 0, brake: 0, handbrake: 1, steer: 0 });
  const p0 = [...v.p]; for (let i = 0; i < 600; i++) v.update(DT, { throttle: 0, brake: 0, handbrake: 1, steer: 0 });
  check(`${car}: стоїть на ручнику, повзе`, Math.hypot(v.p[0] - p0[0], v.p[2] - p0[2]), 0, 0.15, ' м');
  const total = v.wheels.reduce((a, w) => a + w.load, 0) / v.spec.mass / 9.81; check(`${car}: вага на колесах`, total, 0.97, 1.03);
  v = start(car); let t = 0; while (v.speed < 13.9 && t < 40) { v.update(DT, drive(v, 99)); t += DT; }
  check(`${car}: 0–50 км/год на снігу`, t, 4, 14, ' с');
  const z0 = [...v.p]; t = 0; while (v.speed > 0.3 && t < 30) { v.update(DT, drive(v, 0, { throttle: 0, brake: 1 })); t += DT; }
  check(`${car}: гальмівний шлях із 50`, Math.hypot(v.p[0] - z0[0], v.p[2] - z0[2]), 16, 45, ' м');
  v = start(car); let mu = 0, maxB = 0; for (let i = 0; i < 120 * 150; i++) { v.update(DT, drive(v, 11)); mu = Math.max(mu, Math.abs(roadU(v.p[0], v.p[2]) + 1.68)); }
  check(`${car}: 150 с дорогою 40 км/год, макс. відхилення`, mu, 0, 2.2, ' м'); console.log('     проїхав', v.p[2].toFixed(0), 'м');
  // Занос: газ у підлогу в повороті
  v = start(car); for (let i = 0; i < 120 * 6; i++) v.update(DT, drive(v, 9)); let beta = 0;
  for (let i = 0; i < 240; i++) { v.update(DT, { throttle: 1, brake: 0, handbrake: 0, steer: 0.45 }); const lat = v.v[0] * v.R[0] + v.v[2] * v.R[2]; beta = Math.max(beta, Math.abs(Math.atan2(lat, Math.abs(v.speed))) * 57.3); }
  check(`${car}: кут заносу під газом`, beta, car === 'bmw' ? 15 : 3, 180, '°');
  // Замет: врізається, гальмує, не підстрибує, лишає слід
  v = start(car, 200); for (let i = 0; i < 120 * 40 && v.speed < 14; i++) v.update(DT, drive(v, 17));
  { const v0 = v.speed; let up = 0, cut = 0; for (let i = 0; i < 120 * 4; i++) { v.update(DT, { throttle: 0.4, brake: 0, handbrake: 0, steer: -0.35 }); up = Math.max(up, v.v[1]); cut = Math.max(cut, traceAt(v.wheels[3].cx, v.wheels[3].cz).cut); }
    check(`${car}: замет, швидкість угору`, up, 0, 1.8, ' м/с'); check(`${car}: замет, втрата швидкості`, (v0 - v.speed) * 3.6, 15, 80, ' км/год'); check(`${car}: замет, глибина сліду`, cut, 0.2, 1.1, ' м'); }
  // Кювет
  v = start(car, 200); for (let i = 0; i < 120 * 4; i++) v.update(DT, drive(v, 10));
  for (let i = 0; i < 120 * 6; i++) v.update(DT, { throttle: 0.3, brake: 0, handbrake: 0, steer: -0.4 });
  console.log(`     у кюветі: u=${roadU(v.p[0], v.p[2]).toFixed(1)} швидкість ${v.speed.toFixed(1)} up=${v.U[1].toFixed(2)}`);
  for (let i = 0; i < 120 * 5; i++) v.update(DT, { throttle: 1, brake: 0, handbrake: 0, steer: 0 });
  console.log(`     газ 5 с: швидкість ${v.speed.toFixed(2)} u=${roadU(v.p[0], v.p[2]).toFixed(1)} stuck=${v.stuck.toFixed(1)} rpm=${v.rpm.toFixed(0)} dig=${v.wheels.map(w=>w.dig.toFixed(2))}`);
  if (![...v.p, ...v.v, ...v.o].every(Number.isFinite)) { bad++; console.log('FAIL NaN'); }
}
{ const t = performance.now(); const v = start('bmw'); for (let i = 0; i < 1200; i++) v.update(DT, drive(v, 12)); console.log(`     10 с фізики за ${(performance.now() - t).toFixed(0)} мс`); }
process.exitCode = bad ? 1 : 0;
{ // Почищена вулиця має гальмувати краще за трасу
  const { CITY_Z, clearTraces } = await import('../src/road.js'), { Vehicle, CARS } = await import('../src/physics.js'), d = [];
  for (const z of [185, CITY_Z]) { clearTraces(); const v = new Vehicle(CARS.bmw); v.reset(z); for (let i = 0; i < 60; i++) v.update(1 / 120, { throttle: 0, brake: 0, handbrake: 0, steer: 0 }); for (let k = 0; k < 3; k++) v.v[k] = v.F[k] * 13.9; for (const w of v.wheels) w.w = 13.9 / v.spec.r; const a = [...v.p]; for (let i = 0; i < 1200 && v.speed > 0.3; i++) v.update(1 / 120, { throttle: 0, brake: 1, handbrake: 0, steer: 0 }); d.push(Math.hypot(v.p[0] - a[0], v.p[2] - a[2])); }
  console.log(d[1] < d[0] * 0.85 ? 'ok  ' : 'FAIL', `гальмування з 50: траса ${d[0].toFixed(1)} м, місто ${d[1].toFixed(1)} м`); if (d[1] >= d[0] * 0.85) process.exitCode = 1;
}
{ // Засів у заметі: просто газ не рятує, а кілька ходів вперед-назад витягують
  const { clearTraces } = await import('../src/road.js'), { foot } = await import('../src/autopilot.js');
  for (const car of ['bmw', 'audi']) { let held = 0, out = 0, sw = 0; const spots = [[359, 9.2], [306, -7.6], [412, -10.8], [730, -10.8]];
    for (const [z, u] of spots) for (const rock of [false, true]) { clearTraces(); const v = start(car, z, u); for (let i = 0; i < 240; i++) v.update(DT, { throttle: 0, brake: 0, handbrake: 1, steer: 0 }); const p = [...v.p], far = () => Math.hypot(v.p[0] - p[0], v.p[2] - p[2]); let dir = 1, t0 = 0, n = 0, i = 0;
      for (; i < 120 * 20 && far() < 4; i++) { const t = i * DT; if (rock && t - t0 > 0.7 && v.speed * dir < 0.35) { dir = -dir; t0 = t; n++; } const f = foot(v); v.update(DT, { throttle: dir > 0 ? f : 0, brake: dir < 0 ? f : 0, handbrake: 0, steer: 0 }); }
      if (far() >= 4) { if (rock) { out++; sw += n; } else held++; } }
    check(`${car}: замет, розгойдування витягує (місць із ${spots.length})`, out, spots.length, spots.length); check(`${car}: замет, ходів вперед-назад у середньому`, sw / out, 1, 9); console.log(`     лише газом виїхали з ${held}`); if (car === 'bmw' && held > 1) { bad++; console.log('FAIL bmw: замет відпускає й без розгойдування'); } }
  if (bad) process.exitCode = 1;
}

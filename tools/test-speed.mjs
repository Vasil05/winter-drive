// Керованість: клавіатура на повній швидкості й ручник. Перевірка без браузера.
import { Vehicle, CARS } from '../src/physics.js';
import { clearTraces, surface } from '../src/road.js';
import { byName, rails } from '../src/net.js';
import { pose } from '../src/route.js';
import { hands, tuck } from '../src/hands.js';
import { foot } from '../src/autopilot.js';

const DT = 1 / 120, HW = byName['Траса'];
let bad = 0;
const check = (n, val, a, b, unit = '') => { const ok = val >= a && val <= b; if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}: ${val.toFixed(2)}${unit} (очікувано ${a}…${b})`); };
const put = (car, road, s, lane, V) => { clearTraces(); const p = pose(road, s, 1, lane), v = new Vehicle(CARS[car]); v.place(p.x, p.z, p.yaw); for (let k = 0; k < 3; k++) v.v[k] = v.F[k] * V; for (const w of v.wheels) w.w = V / v.spec.r; v.gear = 4; return v; };
const slip = (v) => Math.abs(Math.atan2(v.v[0] * v.R[0] + v.v[2] * v.R[2], Math.max(1, v.speed))) * 57.3;

// Повний газ сухою трасою, кермо лише «ліворуч, праворуч, нічого», щошість секунд інша смуга
function race(car) {
  const v = put(car, HW, 1000, 1, 30), O = {}; let st = 0, b = 0, up = 1, air = 0, edge = -9, top = 0;
  for (let i = 0; i < 120 * 55; i++) {
    const s = rails(v.p[0], v.p[2], v.planes).s, L = Math.max(12, v.speed * 1.1), q = pose(HW, Math.min(HW.len - 5, s + L), 1, ((i * DT / 6) | 0) % 2), er = Math.atan2(q.x - v.p[0], q.z - v.p[2]) - Math.atan2(v.v[0], v.v[2]), ty = 2 * v.speed * Math.sin(er) / L - v.o[1]; // скільки повороту бракує, щоб вийти на свою смугу
    let K = 0; for (let d = 0; d <= 120; d += 30) K = Math.max(K, Math.abs(HW.K[Math.min(HW.n - 1, ((s + d) / HW.ds) | 0)]));
    const w = Math.abs(ty) > 0.02 ? Math.sign(ty) : 0; st = hands(v, st, w, DT); v.update(DT, { raw: w, throttle: v.speed < Math.min(75, Math.sqrt(5 / (K + 1e-5))) ? 1 : 0, brake: 0, handbrake: 0, steer: st });
    surface(v.p[0], v.p[2], O); b = Math.max(b, slip(v)); up = Math.min(up, v.U[1]); edge = Math.max(edge, O.e); top = Math.max(top, v.speed * 3.6); air = Math.max(air, v.air ?? 0);
  }
  return { b, up, edge, top, air };
}
// Кермо вбік і ручник 0.8 с, далі газ, а кермо відпущене
function yank(car, road, s, kmh) {
  const v = put(car, road, s, 0.5, kmh / 3.6); let st = 0, b = 0, up = 1;
  for (let i = 0; i < 120 * 3.5; i++) { const t = i * DT, h = t > 0.2 && t < 1; st = hands(v, st, t < 1.1 ? 1 : 0, DT); v.update(DT, { raw: t < 1.1 ? 1 : 0, throttle: t > 1 ? 0.8 : 0.3, brake: 0, handbrake: +h, steer: st }); b = Math.max(b, slip(v)); up = Math.min(up, v.U[1]); }
  return { b, up };
}
// Поворот клавішею на снігу: за 1,2 с машина мусить помітно змінити напрям, але не зірватися
function bend(car, kmh) { const v = put(car, null, 185, 0.5, kmh / 3.6), a = Math.atan2(v.v[0], v.v[2]); let st = 0, b = 0; for (let i = 0; i < 144; i++) { st = hands(v, st, 1, DT); v.update(DT, { raw: 1, throttle: 0.15, brake: 0, handbrake: 0, steer: st }); b = Math.max(b, slip(v)); } return { a: (Math.atan2(v.v[0], v.v[2]) - a) * 57.3, b }; }
// Людина летить містом, тримає W і клавішу вбік: за 3 с машина мусить повернути майже на прямий кут, не зірвавшись
function corner(car, kmh) { const v = put(car, null, 1660, 0.5, kmh / 3.6), a = Math.atan2(v.v[0], v.v[2]); let st = 0, b = 0; for (let i = 0; i < 360; i++) { const q = tuck(v, i * DT); st = hands(v, st, 1, DT); v.update(DT, { raw: 1, throttle: foot(v) * (1 - q), brake: 0.3 * q, handbrake: 0, steer: st }); b = Math.max(b, slip(v)); } let d = (Math.atan2(v.v[0], v.v[2]) - a) * 57.3; return { a: d < -20 ? d + 360 : d, b }; }
const only = process.argv[2]?.split(','); // node tools/test-speed.mjs s1,a8: лише ці машини
for (const car of ['bmw', 'e34', 'g81', 'audi', 'rs2', 's1', 'a8'].filter((c) => !only || only.includes(c))) { const r = race(car); check(`${car}: найвища швидкість`, r.top, 170, 300, ' км/год'); check(`${car}: ковзання на трасі`, r.b, 0, 12, '°'); check(`${car}: крен на трасі`, r.up, 0.9, 1); check(`${car}: у повітрі`, r.air, 0, 0.1, ' с'); check(`${car}: край дороги`, r.edge, -20, 0.3, ' м'); }
for (const car of Object.keys(CARS).filter((c) => !only || only.includes(c))) for (const [n, road, s, kmh] of [['сухо', HW, 3300, 70], ['сніг', null, 185, 50]]) { const r = yank(car, road, s, kmh); check(`${car}: ручник, ${n}`, r.b, 25, 75, '°'); check(`${car}: ручник, ${n}, не перевертається`, r.up, 0.8, 1); }
for (const car of Object.keys(CARS).filter((c) => !only || only.includes(c))) for (const [kmh, min] of [[35, 40], [55, 32]]) { const r = bend(car, kmh); check(`${car}: поворот на снігу, ${kmh}`, r.a, min, 80, '°'); check(`${car}: ковзання в повороті, ${kmh}`, r.b, 0, 10, '°'); }
for (const car of Object.keys(CARS).filter((c) => !only || only.includes(c))) for (const [kmh, min] of [[60, 95], [80, 68]]) { const r = corner(car, kmh); check(`${car}: крутий поворот у місті, ${kmh}`, r.a, min, 200, '°'); check(`${car}: ковзання в крутому повороті, ${kmh}`, r.b, 0, 18, '°'); }
{ const O = {}, v = put('bmw', null, 185, 0.5, 10); v.p[0] += 9000; surface(v.p[0], v.p[2], O); v.p[1] = O.h + 0.6; let ok = 1; try { for (let i = 0; i < 240; i++) v.update(DT, { throttle: 1, brake: 0, handbrake: 0, steer: 0.2 }); } catch { ok = 0; } check('далеко від усіх доріг: гра не падає', ok, 1, 1); }
process.exitCode = bad ? 1 : 0;

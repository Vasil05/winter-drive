// Паспортні числа BMW M3 Touring Competition: розгін, гальмування, найвища швидкість. Рівна суха дорога, заводські числа tune.js.
import { Vehicle, CARS } from '../src/physics.js';
import { clearTraces } from '../src/road.js';
import { byName, rails } from '../src/net.js';
import { pose } from '../src/route.js';
import { hands, foot } from '../src/hands.js';

const DT = 1 / 120, HW = byName['Траса']; let bad = 0;
const check = (n, val, a, b, unit = '') => { const ok = val >= a && val <= b; if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}: ${val.toFixed(2)}${unit} (очікувано ${a}…${b})`); };
const START = 900, put = (car, V = 0) => { clearTraces(); const p = pose(HW, START, 1, 1), v = new Vehicle(CARS[car]); v.place(p.x, p.z, p.yaw); for (let k = 0; k < 3; k++) v.v[k] = v.F[k] * V; for (const w of v.wheels) w.w = V / v.spec.r; if (V) { v.gear = V > 40 ? 6 : 4; v.rpmW = V / v.spec.r * v.spec.gears[v.gear] * v.spec.final; } return v; };
let st = 0; const hold = (v) => { const L = Math.max(12, v.speed * 1.1), s = rails(v.p[0], v.p[2], v.planes)?.s ?? START, q = pose(HW, Math.min(HW.len - 5, s + L), 1, 1), er = Math.atan2(q.x - v.p[0], q.z - v.p[2]) - Math.atan2(v.F[0], v.F[2]), ty = 2 * Math.max(v.speed, 3) * Math.sin(er) / L - v.o[1], w = Math.abs(ty) > 0.02 ? Math.sign(ty) : 0; st = hands(v, st, w, DT); return { raw: w, steer: st, handbrake: 0 }; };
function sprint(car) { const v = put(car), T = {}; let t = 0, top = 0; for (let i = 0; i < 240; i++) v.update(DT, { throttle: 0, brake: 0, handbrake: 0, steer: 0 }); st = 0; for (; t < 45; t += DT) { v.update(DT, { ...hold(v), throttle: foot(v), brake: 0 }); const k = v.speed * 3.6; top = Math.max(top, k); for (const q of [50, 100, 160, 200]) if (k >= q) T[q] ??= t; } return { T, top }; }
function stop(car, kmh) { const v = put(car, kmh / 3.6 + 1.5); st = 0; for (let i = 0; i < 40; i++) v.update(DT, { ...hold(v), throttle: 0.1, brake: 0 }); let d = 0; const v0 = v.speed; for (let t = 0; t < 12 && v.speed > 0.3; t += DT) { v.update(DT, { ...hold(v), throttle: 0, brake: 1 }); d += Math.max(0, v.speed) * DT; } return d * (kmh / 3.6 / v0) ** 2; }
const only = process.argv[2]; // інша машина: лише показати числа
const c = only ?? 'g81', r = sprint(c), n = (a, b) => (only && only !== 'g81' ? [0, 999] : [a, b]);
check(`${c}: 0–100`, r.T[100] ?? 99, ...n(3.4, 3.8), ' с'); check(`${c}: 0–200`, r.T[200] ?? 99, ...n(12.2, 13.5), ' с'); check(`${c}: найвища швидкість`, r.top, ...n(246, 253), ' км/год');
check(`${c}: гальмування зі 100`, stop(c, 100), ...n(32, 37), ' м'); check(`${c}: гальмування з 200`, stop(c, 200), ...n(125, 140), ' м'); console.log(r.T);
process.exitCode = bad ? 1 : 0;

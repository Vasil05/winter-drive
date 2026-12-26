// Перевірка ударів без браузера: чи відлітає машина, у яку влучили, і чи сходиться імпульс
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { return n(s === 'three' ? '${new URL('../vendor/three.module.js', import.meta.url)}' : s.startsWith('three/addons/') ? '${new URL('../vendor/addons/', import.meta.url)}' + s.slice(13) : s, c); }`));
const BUS = (await import('../src/fleet.js')).FLEET.findIndex((f) => f.bus);
const { Vehicle, CARS } = await import('../src/physics.js'), { solids, glide, settle, sway, massOf } = await import('../src/crash.js'), { height } = await import('../src/road.js');
let bad = 0; const check = (n, val, a, b) => { const ok = val >= a && val <= b; if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}: ${val.toFixed(2)} (очікувано ${a}…${b})`); };
function ram({ v0, off = 0, ang = 0, kind = 0, back = 0 }) {
  const v = new Vehicle(CARS.bmw); v.reset(1000); const F = [...v.F], R = [...v.R], P = v.p; for (let i = 0; i < 3; i++) v.v[i] = F[i] * v0;
  const c = { kind, p: [P[0] + F[0] * 8 + R[0] * off, 0, P[2] + F[2] * 8 + R[2] * off], yaw: Math.atan2(F[0], F[2]) + ang, snow: 0.9, vx: -F[0] * back, vz: -F[2] * back, w: 0, free: back > 0, hard: 0 }; c.p[1] = height(c.p[0], c.p[2]);
  const p0 = [...c.p], y0 = c.yaw, yv = Math.atan2(F[0], F[2]), out = { hit: 0, fast: 0 }, along = (q) => q[0] * F[0] + q[1] * F[2];
  for (let i = 0; i < 240; i++) { const o = solids(c); v.obstacles = () => o; let pre = v.v[0] * F[0] + v.v[2] * F[2]; const cb = along([c.vx, c.vz]); for (let k = 0; k < 4; k++) v.update(1 / 120, { throttle: 0, brake: 0, handbrake: 0, steer: 0 }); if (v.hit > out.hit) { out.hit = v.hit; out.left = v.v[0] * F[0] + v.v[2] * F[2]; out.err = Math.abs((pre - out.left) * 1510 - (along([c.vx, c.vz]) - cb) * massOf(c)) / (1510 * v0); } if (c.free) { glide(c, 1 / 30); settle(c, 1 / 30); sway(c, 1 / 30); out.fast = Math.max(out.fast, Math.hypot(c.vx, c.vz)); } }
  out.far = Math.hypot(c.p[0] - p0[0], c.p[2] - p0[2]); out.turn = Math.abs(c.yaw - y0) * 57.3; out.mine = Math.abs(Math.atan2(v.F[0], v.F[2]) - yv) * 57.3; return out;
}
let r = ram({ v0: 5 }); check('ззаду 5 м/с: зсунулась, м', r.far, 0.5, 4); check('ззаду 5 м/с: імпульс сходиться, частка похибки', r.err, 0, 0.12);
r = ram({ v0: 12 }); check('ззаду 12 м/с: відлетіла, м', r.far, 3, 16); check('ззаду 12 м/с: лишилось швидкості, м/с', r.left, 3, 8);
r = ram({ v0: 20 }); check('ззаду 20 м/с: відлетіла, м', r.far, 8, 40);
r = ram({ v0: 12, ang: Math.PI / 2 }); check('у бік: відлетіла, м', r.far, 3, 16);
r = ram({ v0: 12, ang: Math.PI / 2, off: 1.6 }); check('у бік по краю: закрутило, градусів', r.turn, 25, 400);
r = ram({ v0: 12, off: 1.3 }); check('ковзний удар: обидві розвернуло', r.turn, 4, 300); check('ковзний удар: моя машина', r.mine, 1.5, 300);
r = ram({ v0: 12, ang: Math.PI / 2, kind: BUS }); check('автобус: майже стоїть, м', r.far, 0.05, 1.8); check('автобус: я зупинився, м/с', r.left, -3, 3);
r = ram({ v0: 10, ang: Math.PI, back: 10 }); check('лоб у лоб: обидва стали, м/с', r.left, -3, 3);
if (bad) { console.log(`Не зійшлося: ${bad}`); process.exit(1); }

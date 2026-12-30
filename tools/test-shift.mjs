// Перемикання на механіці: за скільки після клавіші мотор сідає на нові оберти й машина знову тягне.
// node tools/test-shift.mjs bmw,audi: лише ці машини
import { Vehicle, CARS } from '../src/physics.js';
import { clearTraces } from '../src/road.js';
import { byName } from '../src/net.js';
import { pose } from '../src/route.js';

const DT = 1 / 120, HW = byName['Траса'], keys = process.argv[2]?.split(',') ?? Object.keys(CARS); let bad = 0;
const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
// Розгін у передачі from до частки обертів k, тоді одна зміна передачі
function run(key, dry, from, d, k, gas) {
  clearTraces(); const v = new Vehicle(CARS[key]), s = v.spec, p = pose(dry ? HW : null, dry ? 900 : 185, 1, 1); v.obstacles = () => []; v.auto = false; v.place(p.x, p.z, p.yaw); v.gear = from;
  const V = k * s.redline / 9.5493 * s.r / (s.gears[from] * s.final); for (let i = 0; i < 3; i++) v.v[i] = v.F[i] * V; for (const w of v.wheels) w.w = V / s.r; v.rpmW = k * s.redline / 9.5493;
  const go = (g) => v.update(DT, { throttle: g, brake: 0, handbrake: 0, steer: 0, raw: 0 }), drv = () => v.wheels.filter((w) => w.driven).reduce((a, w) => a + w.w, 0) / v.wheels.filter((w) => w.driven).length;
  for (let i = 0; i < 30; i++) go(gas); const r0 = v.rpm; v.shift(d); let sync = 0, pull = 9, kick = 0, pv = v.speed;
  for (let t = DT; t < 3; t += DT) { go(gas); const want = drv() * Math.abs(s.gears[v.gear]) * s.final * 9.5493; if (Math.abs(v.rpm - want) > 0.06 * s.redline && t < 0.95) sync = t; if (pull > 8 && v.shiftT <= 0 && v.clutch > 0.9) pull = t; kick = Math.max(kick, Math.abs(v.speed - pv) / DT); pv = v.speed; }
  return { sync, pull, kick, r0, r1: v.rpm };
}
for (const key of keys) for (const [n, dry] of [['сухо', true], ['сніг', false]]) for (const [m, from, d, k, gas] of [['1-2 газ', 2, 1, 0.88, 1], ['2-3 газ', 3, 1, 0.88, 1], ['3-4 пів газу', 4, 1, 0.6, 0.5], ['2-3 без газу', 3, 1, 0.7, 0], ['3-2 газ', 4, -1, 0.5, 1], ['4-3 без газу', 5, -1, 0.55, 0]]) {
  const r = run(key, dry, from, d, k, gas); ok(r.sync < 0.5 && r.pull < 0.5, `${key}, ${n}, ${m}: оберти за ${r.sync.toFixed(2)} с, тяга за ${r.pull.toFixed(2)} с, поштовх ${r.kick.toFixed(1)} м/с²`); }
process.exitCode = bad ? 1 : 0;

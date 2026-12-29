// Потік: кільце лише по колу; колона за гравцем, що став посеред дороги, чекає, сигналить і не б'є. Перевірка без браузера.
import { register } from 'node:module';
const root = new URL('../vendor/', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: '${root}three.module.js', shortCircuit: true }; if (s.startsWith('three/addons/')) return { url: '${root}addons/' + s.slice(13), shortCircuit: true }; return n(s, c); }`));
const { ringC, ARMS, byName } = await import('../src/net.js'), { Route, pose } = await import('../src/route.js'), { Traffic } = await import('../src/traffic.js'), { RING_R, RING_HALF, RING_Z, CUT } = await import('../src/base.js');
let seed = +(process.argv[2] ?? 7919); Math.random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
let bad = 0; const check = (n, val, a, b, unit = '') => { const ok = val >= a && val <= b; if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}: ${val.toFixed(2)}${unit} (очікувано ${a}…${b})`); };
const RING = byName['Кільце'], HW = byName['Траса'], [cx, cz] = ringC(), DT = 1 / 60, HALF = [0.88, 2.36];
const still = (road, s, dir, lane, turn = 0) => { const p = pose(road, s, dir, lane), yaw = p.yaw + turn; return { p: [p.x, 0, p.z], v: [0, 0, 0], F: [Math.sin(yaw), 0, Math.cos(yaw)], R: [Math.cos(yaw), 0, -Math.sin(yaw)], spec: { half: HALF }, yaw, speed: 0 }; };

// 1. Кожен шлях із в'їзду q до виїзду e йде колом
{ let min = 99, dry = 0; for (const A of ARMS) for (let e = 0; e < 4; e++) { const s = A.road ? 40 : A.s + A.dir * 40, r = new Route(A.road, s, -A.dir); Object.assign(r, { road: A.road, s, dir: -A.dir, exit: () => e }); r.P.length = 1; r.grow(120); let seen = 0; for (const p of r.P) { min = Math.min(min, Math.hypot(p.x - cx, p.z - cz)); if (p.road === RING) seen++; } if (!seen) dry++; }
  check('Шляхів через кільце, що оминають коло', dry, 0, 0); check('Найближче до середини кільця', min, RING_R - RING_HALF, RING_R + RING_HALF, ' м'); }

// 2. Живий потік біля кільця: ніхто не їде через острів
{ let all = 0, over = 0; for (const [road, s, dir] of [[null, RING_Z - CUT - 60, 1], [null, RING_Z + CUT + 40, -1], [HW, 90, -1], [RING, 60, 1]]) { const v = still(road, s, dir, -1.6), T = new Traffic({ add() {} }, 1), M = new Map(); for (let i = 0; i < 60 / DT; i++) { T.update(DT, v, false, null, i * DT); for (const c of T.cars) { const d = Math.hypot(c.p[0] - cx, c.p[2] - cz); if (d < 48) M.set(c, Math.min(M.get(c) ?? 99, d)); } } all += M.size; for (const d of M.values()) if (d < RING_R - RING_HALF - 1.2) over++; }
  check('Машин проїхало кільце', all, 12, 999); check('З них через острів', over, 0, 0); }

// 3. Гравець стоїть посеред дороги
const cases = [['своя смуга', null, 620, 1, 0], ['посередині', null, 620, 0, 0], ['упоперек', null, 620, 0, 1.5], ['село', null, 390, 1, 0], ['місто', null, 1500, 0.5, 1.3], ['траса', HW, 3000, 0.5, 1.4], ['серпантин', HW, 9000, 1, 0]];
let near = 99, horn = 0, flash = 0, queue = 0, quiet = [];
for (const [name, road, s, lane, turn] of cases) { const v = still(road, s, 1, lane, turn), T = new Traffic({ add() {} }, 1), was = new Map(); let min = 99, h = 0, f = 0, q = 0;
  for (let i = 0; i < 70 / DT; i++) { T.update(DT, v, false, null, i * DT); let n = 0; for (const c of T.cars) { min = Math.min(min, T.toMe(c, v)); const w = was.get(c) ?? [0, 0]; if (c.horn > 0 && !w[0]) h++; if (c.flash > 0 && !w[1]) f++; was.set(c, [c.horn > 0, c.flash > 0]); if (c.v < 0.3 && Math.hypot(c.p[0] - v.p[0], c.p[2] - v.p[2]) < 70) n++; } q = Math.max(q, n); }
  console.log(`     ${name}: колона ${q}, гудків ${h}, блимань ${f}, найближче ${min.toFixed(2)} м`); near = Math.min(near, min); horn += h; flash += f; queue = Math.max(queue, q); if (!h) quiet.push(name); }
check('Найближче до машини гравця, що стоїть', near, 0.25, 99, ' м'); check('Найдовша колона', queue, 4, 99, ' машин'); check('Гудків за 7 зупинок', horn, 30, 400); check('Блимань дальнім', flash, 7, 200); check('Місць, де ніхто не посигналив', quiet.length, 0, 0);

// 4. Гравець раптом спиняється перед машиною, що їде слідом
{ let min = 99; for (const [road, s, v0, gap] of [[null, 620, 18, 16], [null, 620, 22, 12], [HW, 3000, 33, 26]]) for (const a of [6, 8, 9.5]) { const T = new Traffic({ add() {} }, 1), c = T.make(road, s - gap - HALF[1] * 2, 1, v0), v = still(road, s, 1, c.lane); v.speed = v0; const go = () => { for (let k = 0; k < 3; k++) { v.v[k] = v.F[k] * v.speed; v.p[k] += v.v[k] * DT; } }; T.populate = T.add = () => {}; go(); T.update(DT, v, false, null, 0); c.v = v0; T.cars = [c]; let near2 = 99; for (let i = 0; i < 9 / DT; i++) { if (i * DT > 0.5) v.speed = Math.max(0, v.speed - a * DT); go(); T.update(DT, v, false, null, i * DT); const d = T.toMe(c, v); min = Math.min(min, d); near2 = Math.min(near2, d); } console.log(`     ${v0} м/с, гальмо ${a} м/с², спершу ${gap} м: найближче ${near2.toFixed(1)} м`); }
  check('Різке гальмування гравця: найближче до машини ззаду', min, 0.2, 99, ' м'); }
console.log(bad ? `\nНе збіглося: ${bad}` : '\nУсе гаразд'); process.exit(bad ? 1 : 0);

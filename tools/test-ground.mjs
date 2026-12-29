// Земля без ям і дір: збирає всі сітки світу так, як їх малює гра, і звіряє з висотою, якою їде машина. Без браузера, на всіх ядрах.
import { register } from 'node:module'; import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import { availableParallelism } from 'node:os';
const root = new URL('../vendor/', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: '${root}three.module.js', shortCircuit: true }; if (s.startsWith('three/addons/')) return { url: '${root}addons/' + s.slice(13), shortCircuit: true }; return n(s, c); }`));
const PARTS = 12, SPAN = 9600, ZONES = ['дорога', 'узбіччя', 'біля дороги', 'поле'];
if (isMainThread) {
  const sum = {}, bad = []; let next = 0, broke = 0;
  const run = () => new Promise((done) => { const step = () => { if (next >= PARTS) return done(); const w = new Worker(new URL(import.meta.url), { workerData: next++ }); w.on('message', (m) => { for (const k in m.bins) sum[k] = (sum[k] ?? 0) + m.bins[k]; bad.push(...m.bad); }); w.on('error', (e) => { broke++; console.log('FAIL', e.message); }); w.on('exit', step); }; step(); });
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, run));
  const check = (n, v, a, b) => { const ok = v >= a && v <= b; if (!ok) broke++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}: ${v} (очікувано ${a}…${b})`); };
  for (const z of ZONES) { check(`${z}: точок перевірено`, sum[z] ?? 0, 5e4, 1e9); check(`${z}: дір`, sum[z + ' діра'] ?? 0, 0, 0); if (z !== 'поле') { check(`${z}: ям, глибших за 40 см`, sum[z + ' яма'] ?? 0, 0, 0); check(`${z}: горбів, вищих за 40 см`, sum[z + ' горб'] ?? 0, 0, 0); } }
  const n = (sum['поле яма'] ?? 0) + (sum['поле горб'] ?? 0); check('поле: сітка розходиться з висотою на понад 40 см, точок', n, 0, 250); // пологі місця за 14 м від дороги, з 2 мільйонів точок
  check('поле: найбільша розбіжність, см', Math.round(Math.max(0, ...bad.map((b) => Math.abs(b[5]) || 0)) * 100), 0, 90);
  // Стики кільця з дорогами: сніг і асфальт переходять без уступу (межа — на скільки змінюється висота за 25 см їзди)
  { const o = {}, { ARMS, at } = await import('../src/net.js'), { surface } = await import('../src/road.js'); for (const a of ARMS) { const A = at(a.in, 0, 0, {}), B = at(a.out, a.out.len, 0, {}), C = at(a.in, 1, 0, {}), x = (A.x + B.x) / 2, z = (A.z + B.z) / 2, l = Math.hypot(C.x - A.x, C.z - A.z), hx = (C.x - A.x) / l, hz = (C.z - A.z) / l; let m = 0; for (let u = -14; u <= 14; u += 0.25) for (let t = -3, h0; t <= 3; t += 0.25) { const h = surface(x + hx * t + hz * u, z + hz * t - hx * u, o).h; if (h0 !== undefined) m = Math.max(m, Math.abs(h - h0)); h0 = h; } check(`стик кільця, ${a.road?.name ?? 'головна'} ${a.q}: найбільший уступ, см`, Math.round(m * 100), 0, 13); } }
  if (broke) for (const b of bad.slice(0, 12)) console.log('    ', b.join(' '));
  console.log(broke ? `\nНе збіглося: ${broke}` : '\nУсе гаразд'); process.exit(broke ? 1 : 0);
}
const { World } = await import('../src/world.js'), { paths, gather, at, TUNNELS } = await import('../src/net.js'), { surface, toWorldX, edge } = await import('../src/road.js');
const part = workerData, C = 1, T = 64, H = new Map(), zone = (z) => Math.floor((z + SPAN / 2) / SPAN * PARTS); // C — крок перевірки в метрах
const tile = (i, j) => { const a = Math.floor(i / T), b = Math.floor(j / T), k = a * 65536 + b; let t = H.get(k); if (!t) H.set(k, t = { i: a * T, j: b * T, y: new Float32Array(T * T).fill(-1e9) }); return t; };
function tri(X, Y, Z, a, b, c) {
  const ax = X[a], az = Z[a], bx = X[b], bz = Z[b], cx = X[c], cz = Z[c], x0 = Math.ceil(Math.min(ax, bx, cx) / C), x1 = Math.floor(Math.max(ax, bx, cx) / C), z0 = Math.ceil(Math.min(az, bz, cz) / C), z1 = Math.floor(Math.max(az, bz, cz) / C); if (x0 > x1 || z0 > z1) return;
  const d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (Math.abs(d) < 1e-9) return;
  for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) { const x = i * C, z = j * C, u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / d, v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / d; if (u < -2e-3 || v < -2e-3 || u + v > 1.002) continue; const y = Y[a] + (Y[b] - Y[a]) * u + (Y[c] - Y[a]) * v, t = tile(i, j), n = (j - t.j) * T + i - t.i; if (y > t.y[n]) t.y[n] = y; }
}
// Збираємо сітки цієї смуги світу
const W = Object.create(World.prototype); W.q = { rows: 4 }; W.snow = null; W.mesh = (c, t) => { c.ter = t; }; const run = (it) => { while (!it.next().done); };
const jobs = []; for (let i = 0; i <= 108; i++) jobs.push([null, i, i * 40 + 20]); for (const p of paths) for (let k = 0; k < p.nc; k++) jobs.push([p, k, p.Z[Math.round((k + 0.5) * p.cl / p.ds)]]);
for (const [p, k, z] of jobs) { const w = SPAN / PARTS, z0 = part * w - SPAN / 2; if (z < z0 - 90 || z > z0 + w + 90) continue; const c = { group: { add() {} }, own: [], p, cz: z };
  if (p) { c.i = k; c.s0 = k * p.cl; c.m = Math.round((k + 0.5) * p.cl / p.ds); c.cx = p.X[c.m]; run(W.ribbon(c, true)); } else { c.cx = toWorldX(0, z); run(W.terrain(c, k * 40)); }
  const { X, Y, Z, rows, nu, k0, k1, step } = c.ter, quad = (j, j2, n) => { const a = (j + 1) * nu + n, b = (j2 + 1) * nu + n; tri(X, Y, Z, a, b, a + 1); tri(X, Y, Z, a + 1, b, b + 1); };
  for (let n = 0; n < nu - 1; n++) { const s = step > 1 && (n < k0 || n >= k1) ? step : 1; for (let j = 0; j < rows - 1; j += s) quad(j, j + s, n); } }
// Звіряємо: біля порталів тунелів землю малює інша сітка, там не дивимося
const gates = TUNNELS.flatMap((t) => [t.a, t.b].map((s) => at(t.p, s))), o = {}, bins = {}, bad = [], add = (k) => { bins[k] = (bins[k] ?? 0) + 1; };
for (const t of H.values()) for (let b = 0; b < T; b++) for (let a = 0; a < T; a++) { const x = (t.i + a) * C, z = (t.j + b) * C; if (zone(z) !== part) continue; const N = gather(x, z); if (!N.n || gates.some((g) => Math.hypot(g.x - x, g.z - z) < 60)) continue; const c = N.c[0], e = c.e; if (c.p?.tun[c.i] || e > (c.p ? 42 : edge(z) - 4)) continue;
  surface(x, z, o); const d = t.y[b * T + a] - o.h, l = ZONES[e < 0 ? 0 : e < 5 ? 1 : e < 14 ? 2 : 3]; add(l); const what = d < -1e8 ? 'діра' : d < -0.4 ? 'яма' : d > 0.4 ? 'горб' : ''; if (what) { add(l + ' ' + what); bad.push([l, what, c.p?.name ?? 'Головна', x, z, what === 'діра' ? '' : d.toFixed(2)]); } }
parentPort.postMessage({ bins, bad });

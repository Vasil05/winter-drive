// Потік машин. Кожна має план шляху (route.js) і їде ним, як справжня: водій дивиться вперед, крутить кермо зі скінченною швидкістю,
// задня вісь котиться слідом, кузов кренить і клює. Тримає дистанцію, пропускає на кільці й перехрестях, обганяє другою смугою,
// об'їжджає тих, хто став. Від удару її розвертає (crash.js), потім вона сама повертається у свою смугу.
import * as THREE from 'three';
import { surface, press, city, widen, signal, ROAD_HALF } from './road.js';
import { gather, ARMS, byName, RALLY, ringC, at, walls } from './net.js';
import { Route, lanePt, locate, mod } from './route.js';
import { clamp, lerp } from './noise.js';
import { FLEET, PAINTS } from './fleet.js';
import { solids, hull, glide, sway, settle, collide } from './crash.js';

const S = {}, RING = byName['Кільце'], WL = [null, null, false], FAR = 290;
const pick = () => { const sum = FLEET.reduce((a, f) => a + f.share, 0); let r = Math.random() * sum; for (let i = 0; i < FLEET.length; i++) if ((r -= FLEET[i].share) <= 0) return i; return 0; };
const follow = (v, v0, gap, dv) => { const want = 2.8 + Math.max(0, v * 1.3 + v * dv / 4.4); return 1.9 * (1 - (v / Math.max(v0, 0.5)) ** 4 - (gap < 200 ? (want / Math.max(gap, 0.4)) ** 2 : 0)); }; // прискорення «за тим, хто попереду»
const RING_IN = (q) => ARMS[q].si;
const blink = (c) => c.flash > 0 && (c.flash * 3.2) % 1 > 0.45; // дальнє: три короткі спалахи
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Traffic {
  constructor(scene, amount = 1) {
    this.cars = []; this.moved = []; this.amount = amount; this.wait = 0; this.t = 0; this.last = null; this.enabled = true;
    const L = this.light = new THREE.SpotLight(new THREE.Color(1, 0.62, 0.26), 0, 70, 0.62, 0.7, 1.8); L.position.set(0, 0.68, 2.2); L.target.position.set(0.35, 0.05, 12); this.lg = new THREE.Group(); this.lg.add(L, L.target); scene.add(this.lg); // одна справжня фара на весь потік, у найближчої машини: кількість ламп у сцені має бути сталою
  }
  want(l) { if (!l) return 3; if (l.road === RALLY.p) return 3; const z = l.s, wide = l.road ? l.road.hw[Math.min(l.road.n - 1, Math.round(l.s / l.road.ds))] > 5 : widen(z + 60) > 2; return Math.round((l.road ? (wide ? 11 : 4) : 4 + 11 * Math.max(city(z), city(z + 120), city(z - 80)) + (wide ? 4 : 0)) * this.amount); }
  make(road, s, dir, v) {
    const kind = road === RALLY.p ? [1, 3, 2][Math.floor(Math.random() * 3)] : pick(), lane = Math.random() < 0.62 ? 1 : 0, route = new Route(road, s, dir, { turnP: 0.22 }), a = route.P[0], [x, z] = lanePt(a, lane), yaw = Math.atan2(-a.lz, a.lx);
    const c = { kind, plate: Math.floor(Math.random() * 32), route, lane, lf: lane, o: 0, color: PAINTS[Math.floor(Math.random() * PAINTS.length)], snow: 0.15 + Math.random() * 0.5, dirt: road === RALLY.p ? 1 : 0.35 + Math.random() * 0.6, tempo: (0.88 + Math.random() * 0.2) * (lane ? 1 : 1.12), v: Math.min(v ?? 99, route.limit(1)), p: [x, 0, z], yaw, st: 0, vx: 0, vz: 0, w: 0, horn: 0, flash: 0, still: 0, mad: 0, brake: 0, bp: 0, br: 0, wait0: 0, lit: true, cool: 0, shy: 2.8 + Math.random() * 1.7, calm: 24 + Math.random() * 20 };
    route.advance(x, z); this.place(c, 0); return c;
  }
  clear(x, z, r) { this.cars = this.cars.filter((c) => Math.hypot(c.p[0] - x, c.p[2] - z) > r); }
  room(x, z, need) { return !this.cars.some((c) => Math.hypot(c.p[0] - x, c.p[2] - z) < need); }
  // Де може з'явитися машина: йдемо дорогами від гравця й беремо точку на потрібній відстані
  spot(l, d0, d1) { const r = new Route(l.road, l.s, Math.random() < 0.6 ? l.dir : l.road?.closed ? 1 : -l.dir, { turnP: 0.4 }), D = d0 + Math.random() * (d1 - d0); let d = 0; r.grow(Math.ceil(D / 3) + 8); for (let i = 1; i < r.P.length; i++) { const a = r.P[i - 1], b = r.P[i]; d += Math.hypot(b.x - a.x, b.z - a.z); if (d >= D && !b.turn && !b.road?.slip && b.road !== RING) return b; } return null; }
  add(veh, l, d0, d1) { const b = this.spot(l, d0, d1); if (!b) return; const same = Math.random() < 0.5, one = b.road?.closed, dir = one ? 1 : same ? b.dir : -b.dir; if (b.road && !one && (b.s < 25 || b.s > b.road.len - 25)) return; const c = this.make(b.road, b.s, dir); if (this.room(c.p[0], c.p[2], 20) && Math.hypot(c.p[0] - veh.p[0], c.p[2] - veh.p[2]) > d0 * 0.75) { const d = Math.hypot(c.p[0] - veh.p[0], c.p[2] - veh.p[2]); c.v = Math.min(c.v, Math.sqrt(6 * Math.max(0, d - 12))); this.cars.push(c); } }
  populate(veh) { this.cars = []; const l = locate(veh.p[0], veh.p[2], veh.yaw ?? 0, true); if (!l || l.road && !(l.road.long || l.road.one || l.road === RALLY.p)) return; const n = this.want(l); for (let k = 0; k < n * 4 && this.cars.length < n; k++) this.add(veh, l, 32, 250); }
  // Хто попереду на моєму шляху: { gap, v, who }
  leader(c, veh, off = c.o, lane = c.lf, reach = 90) {
    const P = c.route.P, F = FLEET[c.kind], L = F.len / 2, W = F.half ?? 0.86, best = { gap: 1e3, v: 0, who: null, lat: 0, side: 0 }, zip = P[0].w > 2 && (P[16]?.w ?? 0) < 1.5, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    const see = (x, z, vx, vz, len, half, who, yaw) => {
      const dx = x - c.p[0], dz = z - c.p[2], d2 = dx * dx + dz * dz; if (d2 > reach * reach || dx * fx + dz * fz < -1) return; let l = 0, bi = -1, bd = 1e9; for (let i = 0; i < P.length - 1 && l < reach; i++) { const q = P[i], e = (q.x - x) ** 2 + (q.z - z) ** 2; if (e < bd) { bd = e; bi = i; } } if (bi < 0 || bd > 160) return;
      const q = P[bi], n = P[bi + 1], hx = -q.lz, hz = q.lx, o = off - q.b - lane * q.w, lat = (x - q.x) * q.lx + (z - q.z) * q.lz - o, along = vx * hx + vz * hz, side = vx * q.lx + vz * q.lz, turn = Math.abs(Math.sin(yaw - Math.atan2(hx, hz))), wide = half * (1 - turn) + len / 2 * turn, still = who === veh && Math.hypot(vx, vz) < 1.5, w = W + wide + (who === veh ? 0.3 : 0.12); void n;
      let hit = Math.abs(lat) < w || who === veh && dx * fx + dz * fz < 9 && Math.abs(dx * fz - dz * fx) < w - 0.25; if (!hit && Math.abs(lat) < 6 && side * lat < -0.5) hit = Math.abs(lat + side * clamp(Math.sqrt(d2) / 14, 0.3, 1.2)) < w * 0.9; if (!hit && zip && along > 1 && Math.abs(lat) < 4.6) hit = dx * fx + dz * fz > 2; if (!hit) return;
      for (let i = 0; i < bi; i++) l += Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z); l += (x - q.x) * hx + (z - q.z) * hz - ((c.p[0] - P[0].x) * -P[0].lz + (c.p[2] - P[0].z) * P[0].lx); const g = l - L - (len / 2 * (1 - turn) + half * turn) - (still ? c.shy : 0); if (l > 0.5 && g < best.gap) { best.gap = Math.max(g, 0.1); best.v = along; best.who = who; best.lat = lat; best.side = wide; } }; // перед гравцем, що став, лишаємо більше місця
    for (const o of this.cars) if (o !== c && o !== c.pass) see(o.p[0], o.p[2], o.free ? 0 : o.vx, o.free ? 0 : o.vz, FLEET[o.kind].len, FLEET[o.kind].half ?? 0.86, o, o.yaw); for (const o of this.moved) if (o !== c.pass) see(o.p[0], o.p[2], 0, 0, FLEET[o.kind].len, 0.86, o, o.yaw);
    if (veh && c.pass !== veh) see(veh.p[0], veh.p[2], veh.v[0], veh.v[2], (veh.spec.half?.[1] ?? 2.25) * 2, veh.spec.half?.[0] ?? 0.86, veh, veh.yaw); return best;
  }
  // Чи їде хтось кільцем туди, де я маю в'їхати (місце a на колі)
  ringBusy(a, me, veh) { const [cx, cz] = ringC(), hit = (x, z, out) => { const r = Math.hypot(x - cx, z - cz); if (Math.abs(r - 32) > 6.5) return false; const N = gather(x, z, false); let s = null; for (let k = 0; k < N.n; k++) if (N.c[k].p === RING) s = N.c[k].s; if (s === null) return false; const d = mod(a - s, RING.len); return d < 44 && !(out !== undefined && mod(out - s, RING.len) < d - 6) || d > RING.len - 7; };
    for (const c of this.cars) if (c !== me && hit(c.p[0], c.p[2], c.route.P[0].out)) return true; return !!veh && hit(veh.p[0], veh.p[2]); }
  // Чи наближається хтось до точки перехрестя: виїжджати не можна
  crossBusy(q, me, veh) { const hit = (x, z, vx, vz) => { const dx = q[0] - x, dz = q[1] - z, d = Math.hypot(dx, dz), v = Math.hypot(vx, vz); return d < 9 ? v > 0.5 : d < 75 && (dx * vx + dz * vz) / d > 0.86 * v && v > 2 && d / v < 4.6; };
    for (const c of this.cars) if (c !== me && Math.cos(c.yaw - me.yaw) < 0.8 && hit(c.p[0], c.p[2], c.vx, c.vz)) return true; return !!veh && Math.cos(veh.yaw - me.yaw) < 0.8 && hit(veh.p[0], veh.p[2], veh.v[0], veh.v[2]); }
  think(c, dt, veh) {
    const R = c.route, F = FLEET[c.kind], P = R.P, L = F.len / 2; R.advance(c.p[0], c.p[2]); const here = P[0], a = this.leader(c, veh); let v0 = R.limit(c.tempo), gap = a.gap, gv = a.v, hold = false, off = 0;
    // світлофор, кільце, головна дорога: де зупинитися
    let d = -R.f * 3; const ph = signal(this.t); for (let i = 1; i < Math.min(26, P.length); i++) { d += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z); const q = P[i], g = d - L - 0.6; if (g < -2) continue; let stop = false; if (q.light && ph && g > c.v * c.v / (ph === 1 ? 5 : 9)) stop = true; if (q.yield !== undefined && g < 34 && c.wait0 < 9 && this.ringBusy(RING_IN(q.yield), c, veh)) stop = true; if (q.stop && g < 32 && c.wait0 < 9 && this.crossBusy(q.stop, c, veh)) stop = true; if (stop) { hold = true; if (g < gap) { gap = Math.max(0.25, g); gv = 0; } break; } if (q.yield !== undefined || q.stop) break; }
    c.wait0 = hold && c.v < 0.4 ? c.wait0 + dt : hold ? c.wait0 : Math.max(0, c.wait0 - dt * 0.5);
    // На широкій дорозі повільного обганяють сусідньою смугою, потім вертаються
    c.cool -= dt; const far = P[18]; if (here.w > 3 && far?.w > 3 && !here.turn && c.cool < 0 && !c.pass) { const l = 1 - c.lane, slow = a.gap < 14 + c.v * 1.6 && a.who && !hold && a.v < v0 - 1.5, back = c.lane === 0 && !slow && c.tempo < 1.08; if (slow || back) { if (this.sideFree(c, l, veh) && this.leader(c, veh, 0, l).gap > (slow ? a.gap + 12 : 45)) { c.lane = l; c.cool = 4; } } }
    c.lf += clamp(c.lane - c.lf, -0.42 * dt, 0.42 * dt) * clamp(c.v / 5, 0, 1);
    // Хтось стоїть: зачекати, а коли зустрічна вільна, обережно об'їхати. За гравцем чекають довше, і збирається колона
    const who = a.who, me = who === veh, still = a.gap < 9 && Math.abs(a.v) < 0.6 && c.v < 0.8 && who && !hold, block = still && (me || who.free || who.lane === undefined); c.mad = block ? c.mad + dt : Math.max(0, c.mad - dt * 2);
    c.jam = !!still && !c.pass && (me || !!who.jam); this.nag(c, dt, me);
    if (!c.pass && c.mad > (me ? c.calm : 3.4) && !here.road?.one) { const o = me ? a.lat + a.side + (F.half ?? 0.86) + 0.8 : here.w > 2 && c.lane === 1 ? here.w : 3.3, room = here.b + c.lf * here.w + (here.road ? here.road.hw[Math.min(here.road.n - 1, Math.round(here.s / here.road.ds))] : ROAD_HALF + here.w) - (F.half ?? 0.86);
      const far = me ? this.leader(c, veh, o, c.lf, 130) : null, clear = me ? far.gap > 40 + Math.max(0, -far.v) * 6 : this.leader(c, veh, o, c.lf, 60).gap > 34;
      if ((!me || o < room) && clear && !this.cars.some((q) => q !== c && q.pass && Math.hypot(q.p[0] - c.p[0], q.p[2] - c.p[2]) < 40)) { c.pass = who; c.po = o; c.mad = 0; c.held = 0; } }
    if (c.pass) { off = c.po; v0 = Math.min(v0, 6.5); const q = c.pass.p, k = (c.p[0] - q[0]) * Math.sin(c.yaw) + (c.p[2] - q[2]) * Math.cos(c.yaw), mine = c.pass === veh; if (mine && k > L + 2.4) off = 0; if (mine) v0 = Math.min(v0, k < 0 && Math.abs((q[0] - c.p[0]) * Math.cos(c.yaw) - (q[2] - c.p[2]) * Math.sin(c.yaw)) < 2.1 ? 1.5 : 3.4); if (k > L + (mine ? 5 : 3.5) || Math.hypot(c.p[0] - q[0], c.p[2] - q[2]) > 40 || mine && (veh.v[0] ** 2 + veh.v[2] ** 2 > 2 || c.held > 1.5)) c.pass = null; else if (!mine && Math.abs(c.o - off) > 1.4) v0 = Math.min(v0, 2.4); }
    // Гравець пре назустріч: гальмувати, сигналити й тулитися до узбіччя; квапиться ззаду: дати дорогу
    const px = veh.p[0] - c.p[0], pz = veh.p[2] - c.p[2], front = px * Math.sin(c.yaw) + pz * Math.cos(c.yaw), pv = veh.v[0] * Math.sin(c.yaw) + veh.v[2] * Math.cos(c.yaw), lat = px * Math.cos(c.yaw) - pz * Math.sin(c.yaw); if (who === veh && pv < -2 && front > 0 && front < 85) { c.horn = 0.5; off = -1.25; v0 = Math.min(v0, front < 40 ? 0 : 5); } else if (front < 0 && front > -22 && pv > c.v + 2 && Math.abs(lat) < 2 && here.w < 2 && !here.road?.one) off = -0.7;
    c.o += c.pass === veh ? clamp(off - c.o, -3 * dt, 3 * dt) : clamp(off - c.o, -1.5 * dt, 1.5 * dt) * clamp(c.v / 3, 0, 1);
    const dv = c.v - Math.max(0, gv), sharp = who === veh && dv > 0 ? Math.min(16, dv * dv / (2 * Math.max(0.3, a.gap - 0.6))) : 0; // гравець раптом спинився: гальмувати стільки, скільки треба, щоб не вдарити
    let acc = clamp(follow(c.v, v0, gap, c.v - gv), Math.min(here.v > 25 ? -6.5 : -5, -sharp), 1.9); if (v0 <= 0.01) acc = Math.min(acc, -5); c.a = lerp(c.a ?? 0, acc, 1 - Math.exp(-dt * (sharp > 5 ? 25 : 7))); const v1 = c.v; c.v = Math.max(0, c.v + c.a * dt); if (c.v < 0.12 && acc < 0.1) { c.v = 0; c.a = Math.max(0, c.a); }
    c.brake = lerp(c.brake, acc < -0.55 || c.v < 0.3 ? 1 : 0, 1 - Math.exp(-dt * 12)); c.horn = Math.max(0, c.horn - dt);
    const X = c.p[0], Z = c.p[2], Y = c.yaw, near = Math.hypot(X - veh.p[0], Z - veh.p[2]) < 9, d0 = near ? this.toMe(c, veh) : 9; c.tight = c.pass === veh; this.drive(c, dt, (c.v - v1) / (dt || 1));
    // Останній запобіжник: хоч би що, сама машина до гравця впритул не посунеться
    if (near) { const d1 = this.toMe(c, veh); c.held = Math.max(0, (c.held ?? 0) - dt * 0.5); if (d1 < 0.3 && d1 < d0 - 1e-6) { c.p[0] = X; c.p[2] = Z; c.yaw = Y; c.v = Math.min(c.v, Math.max(0, pv)); c.a = Math.min(0, c.a); c.vx = Math.sin(Y) * c.v; c.vz = Math.cos(Y) * c.v; c.held += dt * 1.5; } }
  }
  // Відстань від кузова машини до кузова гравця
  toMe(c, veh) { const s = Math.sin(veh.yaw), k = Math.cos(veh.yaw), [hx, hz] = veh.spec.half ?? [0.86, 2.2]; let m = 99; for (const [x, z, r] of hull(c)) { const dx = x - veh.p[0], dz = z - veh.p[2], a = Math.abs(dx * k - dz * s) - hx, b = Math.abs(dx * s + dz * k) - hz; m = Math.min(m, Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(0, Math.max(a, b)) - r); } return m; }
  // Колона за гравцем: перша машина сигналить і час від часу блимає дальнім, задні озиваються рідше
  nag(c, dt, first) {
    if (c.again > 0 && c.horn <= 0 && (c.again -= dt) <= 0) c.horn = 0.25 + Math.random() * 0.5; if (!c.jam) { c.next = undefined; return; }
    c.next = (c.next ?? (first ? 1.2 : 5) + Math.random() * (first ? 1.3 : 8)) - dt; if (c.next > 0) return; const r = Math.random(), beam = first ? r > 0.55 : r > 0.75; if (beam) c.flash = 1.1; if (!beam || r > 0.85) { c.horn = 0.2 + Math.random() * 0.8; if (Math.random() < 0.45) c.again = 0.16; } c.next = (first ? 3.5 : 9) + Math.random() * (first ? 5.5 : 14);
  }
  // Кермо: дивимося на точку шляху попереду, руки крутять зі скінченною швидкістю, котиться все від задньої осі
  drive(c, dt, a) {
    const ax = FLEET[c.kind].ax ?? 1.32, base = ax * 2, s = Math.sin(c.yaw), k = Math.cos(c.yaw), rx = c.p[0] - s * ax, rz = c.p[2] - k * ax, la = (2.6 + base * 0.55 + c.v * 0.62) * (c.tight ? 0.7 : 1), [tx, tz] = c.route.ahead(la - ax * 0.4, c.lf, c.o), err = wrap(Math.atan2(tx - rx, tz - rz) - c.yaw), D = Math.hypot(tx - rx, tz - rz);
    const want = Math.abs(err) > 1.9 ? Math.sign(err) * 0.62 : clamp(Math.atan(2 * base * Math.sin(err) / Math.max(2.5, D)), -0.62, 0.62), rate = lerp(1.5, 0.55, clamp(c.v / 25, 0, 1)); c.st += clamp((want - c.st) * 7, -rate, rate) * dt;
    const w = c.v * Math.tan(c.st) / base; c.w = w; c.yaw += w * dt; const s1 = Math.sin(c.yaw), k1 = Math.cos(c.yaw), ox = c.p[0], oz = c.p[2]; c.p[0] = rx + s1 * c.v * dt + s1 * ax; c.p[2] = rz + k1 * c.v * dt + k1 * ax; if (dt) { c.vx = (c.p[0] - ox) / dt; c.vz = (c.p[2] - oz) / dt; }
    c.bp += (clamp(-a * 0.0052, -0.014, 0.024) - c.bp) * (1 - Math.exp(-dt * 6)); c.br += (clamp(w * c.v * 0.0075, -0.035, 0.035) - c.br) * (1 - Math.exp(-dt * 4)); // клює носом і кренить у повороті
    if (Math.abs(err) > 2.2 && Math.abs(c.st) > 0.55) c.v = Math.min(c.v, 3);
  }
  sideFree(c, lane, veh) { const q = c.route.P[0], o = (lane - c.lf) * -q.w, s = Math.sin(c.yaw), k = Math.cos(c.yaw), x = c.p[0] + q.lx * o, z = c.p[2] + q.lz * o, bad = (p, v) => { const dx = p[0] - x, dz = p[2] - z, f = dx * s + dz * k, l = Math.abs(dx * k - dz * s); return l < 1.9 && f > -10 - Math.max(0, (v - c.v) * 3) && f < 9; }; return !this.cars.some((d) => d !== c && bad(d.p, d.v)) && !bad(veh.p, Math.hypot(veh.v[0], veh.v[2])); }
  // Безпечна швидкість для машини гравця, коли вона їде сама
  limit(veh) { if (!veh.route) return 99; const c = { kind: 0, route: veh.route, o: 0, lf: 1, p: veh.p, yaw: veh.yaw, v: veh.speed }; const a = this.leader(c, null); let g = a.gap, v = Math.max(0, a.v), d = 0; const P = veh.route.P, ph = signal(this.t); for (let i = 1; i < Math.min(24, P.length); i++) { d += 3; const q = P[i], e = d - 3.5; if (e < 0) continue; if ((q.light && ph && e > veh.speed ** 2 / 9) || (q.yield !== undefined && e < 30 && (this.pw ?? 0) < 9 && this.ringBusy(RING_IN(q.yield), c)) || (q.stop && e < 30 && (this.pw ?? 0) < 9 && this.crossBusy(q.stop, c))) { if (e < g) { g = e + 4; v = 0; } break; } } this.pw = v === 0 && g < 9 && veh.speed < 0.5 ? (this.pw ?? 0) + 1 / 120 : Math.max(0, (this.pw ?? 0) - 1 / 240); return g > 200 ? 99 : Math.sqrt(v ** 2 + 3 * Math.max(0, g - 5)); }
  slide(c, dt, veh) { // після удару: ковзає, крутиться, а як оговтається, рушає далі
    const sp = glide(c, dt); this.fence(c); c.brake = 1; c.horn = Math.max(0, c.horn - dt);
    c.still = sp < 0.3 && Math.abs(c.w) < 0.1 ? c.still + dt : 0; if (c.still > 1.2 + c.hard * 3 && Math.hypot(veh.p[0] - c.p[0], veh.p[2] - c.p[2]) > 5.5) { const l = locate(c.p[0], c.p[2], c.yaw); if (!l || l.e > 3.5) return; c.free = false; c.v = 0; c.still = 0; c.st = 0; c.pass = null; c.route = new Route(l.road, l.s, l.dir, { turnP: 0.22 }); c.route.advance(c.p[0], c.p[2]); c.o = 0; }
  }
  fence(c) { const N = gather(c.p[0], c.p[2], false), q = N.n ? N.c[0] : null; if (!q?.p.rail) return; walls(q.p, q.s, WL); const h = 1, lim = (u, n) => { if (n <= 0) return; const A = at(q.p, q.s, u); c.p[0] = A.x; c.p[2] = A.z; const vn = c.vx * A.nx + c.vz * A.nz; c.vx -= vn * 1.25 * A.nx; c.vz -= vn * 1.25 * A.nz; }; if (WL[0] !== null) lim(WL[0] + h, WL[0] + h - q.u); if (WL[1] !== null) lim(WL[1] - h, q.u - WL[1] + h); }
  place(c, dt, close = true) {
    const p = c.p, cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), k = dt ? 1 - Math.exp(-dt * 14) : 1; if (!close) { surface(p[0], p[2], S); p[1] = lerp(p[1], S.h - S.depth * 0.7, k); const q = c.route?.P; if (q?.[1] && !c.free) { const d = Math.hypot(q[1].x - q[0].x, q[1].z - q[0].z) || 1; c.pit = lerp(c.pit ?? 0, -Math.atan2(q[1].y - q[0].y, d), k); } return; }
    const ax = FLEET[c.kind].ax ?? 1.3, h = (x, z) => { surface(p[0] + x * cs + z * sn, p[2] - x * sn + z * cs, S); return S.h - S.depth * 0.7; }, a = h(0.7, ax), b = h(-0.7, ax), d = h(0.7, -ax), e = h(-0.7, -ax); p[1] = lerp(p[1], (a + b + d + e) / 4, k);
    c.pit = lerp(c.pit ?? 0, Math.atan2(d + e - a - b, 4 * ax), k); c.rol = lerp(c.rol ?? 0, Math.atan2(a + d - b - e, 2.8), k);
    if (dt && c.v > 0.3) for (const [x, z] of [[0.72, ax], [-0.72, ax], [0.72, -ax], [-0.72, -ax]]) { const X = p[0] + x * cs + z * sn, Z = p[2] - x * sn + z * cs; surface(X, Z, S); if (S.depth > 0.05) { press(X, Z, S.h - S.depth * 0.6, 1); c.trod = true; } }
  }
  // Машини поруч, у які гравець може влучити: потік і припарковані
  circles(x, z) {
    const out = [], near = (c) => Math.abs(c.p[2] - z) < 11 && Math.abs(c.p[0] - x) < 11; for (const c of this.cars) if (near(c)) out.push(...solids(c)); for (const c of this.parked(x, z)) out.push(...solids(c)); return out;
  }
  parked(x, z, r = 11) { const out = []; if (this.world) for (const q of this.world.chunks.values()) for (const o of q.parked ?? []) if (Math.abs(o.p[2] - z) < r && Math.abs(o.p[0] - x) < r) out.push(o); return out; }
  // Машини, які хтось зрушив: ковзають, б'ються об сусідні, стовпи й стіни
  wrecks(dt, x, z) {
    const near = (o) => Math.hypot(o.p[0] - x, o.p[2] - z) < 150, go = this.cars.filter((c) => c.free); for (const o of this.parked(x, z, 150)) if (o.free && near(o)) { go.push(o); if (!this.moved.includes(o)) this.moved.push(o); }
    this.moved = this.moved.filter(near);
    for (const c of go) {
      const sp = Math.hypot(c.vx, c.vz) + Math.abs(c.w) * 1.5; sway(c, dt); if (c.lane === undefined) { if (sp > 0.02) { glide(c, dt); settle(c, dt); } c.v = 0; }
      if (sp < 0.15) continue; for (const o of this.cars) if (o !== c && Math.hypot(o.p[0] - c.p[0], o.p[2] - c.p[2]) < 8) this.bang(collide(c, o), c); for (const o of this.parked(c.p[0], c.p[2], 8)) if (o !== c) this.bang(collide(c, o), c);
      for (const o of this.world?.near(c.p[0], c.p[2]) ?? []) if (Math.hypot(o[0] - c.p[0], o[1] - c.p[2]) < 5) this.bang(collide(c, o), c);
    }
  }
  bang(v, c) { if (v > 1) this.crash = Math.max(this.crash ?? 0, v / (1 + 0.04 * this.dist(c))); }
  dist(c) { return Math.hypot(c.p[0] - this.px, c.p[2] - this.pz); }
  update(dt, veh, high, sound, t) {
    this.t = t; const x = veh.p[0], z = veh.p[2]; veh.yaw = Math.atan2(veh.F[0], veh.F[2]); if (this.last === null || Math.hypot(x - this.last[0], z - this.last[1]) > 40) this.populate(veh); this.last = [x, z];
    if ((this.wait -= dt) < 0) { this.wait = 0.3; const l = locate(x, z, veh.yaw, true); if (l && (!l.road || l.road.long || l.road.one || l.road === RALLY.p) && this.cars.length < this.want(l)) this.add(veh, l, 175, 255); }
    this.px = x; this.pz = z; this.wrecks(dt, x, z); if (this.crash) { sound?.crash?.(this.crash); this.crash = 0; }
    let near = null, nd = 1e9, lamp = null, ld = 95;
    for (const c of this.cars) {
      if (c.free) this.slide(c, dt, veh); else this.think(c, dt, veh);
      const dx = c.p[0] - x, dz = c.p[2] - z, d = Math.hypot(dx, dz); this.place(c, dt, d < 70); if (!c.free) c.roll = ((c.roll ?? 0) + c.v * dt / (FLEET[c.kind].r ?? 0.32)) % 6.2832;
      const f = (-Math.sin(c.yaw) * dx - Math.cos(c.yaw) * dz) / (d + 1e-3), my = (Math.sin(veh.yaw) * dx + Math.cos(veh.yaw) * dz) / (d + 1e-3); if (high && f > 0.9 && my > 0.8 && d > 20 && d < 150 && !c.met) { c.met = true; c.flash = 1.1; } c.flash = Math.max(0, c.flash - dt);
      if (d < nd) { nd = d; near = c; } if (f > 0.3 && d < ld) { ld = d; lamp = c; }
    }
    this.cars = this.cars.filter((c) => { const d = Math.hypot(c.p[0] - x, c.p[2] - z); return d < FAR && !(c.free && c.still > 14 && d > 60); });
    // Справжнє світло плавно згасає в однієї машини й розгоряється в іншої
    if (this.lit !== lamp) { this.li = (this.li ?? 0) - dt * 4; if (this.li <= 0) { this.lit = lamp; this.li = 0; } } else this.li = Math.min(1, (this.li ?? 0) + dt * 3); if (this.lit) { this.lg.position.fromArray(this.lit.p); this.lg.rotation.set(this.lit.pit ?? 0, this.lit.yaw, this.lit.rol ?? 0, 'YXZ'); } this.light.intensity = this.lit ? 480 * this.li * clamp(ld / 14, 0.25, 1) * (blink(this.lit) ? 2.2 : 1) : 0;
    if (near) { const dx = near.p[0] - x, dz = near.p[2] - z, right = -(dx * veh.R[0] + dz * veh.R[2]) / (nd + 1), closing = -(dx * (near.vx - veh.v[0]) + dz * (near.vz - veh.v[2])) / (nd + 1); sound?.traffic(nd, right, clamp(closing, -60, 60), this.cars.some((c) => c.horn > 0 && this.dist(c) < 70)); } else sound?.traffic(999, 0, 0, false);
  }
  // Найяскравіші зустрічні фари: від них на об'єктиві відблиск
  beams() { return (this.flare ?? []).sort((a, b) => a[4] - b[4]).slice(0, 4); }
  draw(fleet, glows, cam, t) { this.flare = [];
    for (const c of this.cars) {
      const hz = c.free && c.still > 0.4 && t % 0.9 < 0.45, F = FLEET[c.kind]; c.brakeL = 0.5 + 3 * c.brake; fleet.add({ plate: c.plate, roll: c.roll, st: c.st, kind: c.kind, p: c.p, yaw: c.yaw, pit: (c.pit ?? 0) + (c.sp ?? 0) + (c.bp ?? 0), rol: (c.rol ?? 0) + (c.sr ?? 0) + (c.br ?? 0), color: c.color, snow: c.snow, dirt: c.dirt, brake: c.brakeL, lit: true });
      const s = Math.sin(c.yaw), k = Math.cos(c.yaw), dx = cam.x - c.p[0], dz = cam.z - c.p[2], d = Math.hypot(dx, dz) + 1e-3, f = (dx * s + dz * k) / d, fl = blink(c) ? 2.4 : 1, front = f > 0, [lx, ly, lz] = front ? F.lamp : F.rear, pit = c.pit ?? 0;
      for (const q of [lx, -lx]) { const x = c.p[0] + q * k + lz * s, y = c.p[1] + ly - lz * Math.sin(pit), z = c.p[2] - q * s + lz * k;
        if (front) { const I = fl * Math.pow(f, 5); if (I > 0.08) this.flare.push([x, y, z, Math.min(1.2, I), d]); glows.add(x, y, z, 0.4 + 4.6 * I, 0.25 + 2.9 * I, 0.11 + 1.3 * I, 0.5 + 1.5 * I * Math.min(1, d / 25)); if (hz) glows.add(x, y, z, 5, 1.8, 0.1, 0.8); }
        else { const b = 0.25 - f * 0.9 * (0.5 + 1.9 * c.brake); glows.add(x, y, z, 1.6 * b, 0.05 * b, 0.02 * b, 0.45 + 0.5 * c.brake); if (hz) glows.add(x, y, z, 5, 1.8, 0.1, 0.8); } }
    }
  }
}

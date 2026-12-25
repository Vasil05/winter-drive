// Потік машин в обох напрямках. Кожна тримає смугу й дистанцію до того, хто попереду (хай це інша машина, ти чи червоне світло),
// пригальмовує, коли ти їдеш на неї, тулиться до узбіччя, об'їжджає тих, хто став. Від удару її розвертає, потім вона рушає далі.
import * as THREE from 'three';
import { surface, roadU, roadDX, toWorldX, curvature, press, city, clean, deep, village, widen, laneU, stopLines, signal, busStop, laneSlope, laneMore, flatU, ringCap, ringC, ringNear, ringUT, ringXZ, RING_R } from './road.js';
import { clamp, lerp } from './noise.js';
import { FLEET, PAINTS } from './fleet.js';
import { solids, glide, sway, settle, collide } from './crash.js';

const S = {}, FAR = 285, BACK = -175;
const pick = () => { const sum = FLEET.reduce((a, f) => a + f.share, 0); let r = Math.random() * sum; for (let i = 0; i < FLEET.length; i++) if ((r -= FLEET[i].share) <= 0) return i; return 0; };
// Прискорення «за тим, хто попереду»: gap — вільна відстань, dv — швидкість зближення
const follow = (v, v0, gap, dv) => { const want = 2.6 + Math.max(0, v * 1.35 + v * dv / 4.4); return 1.9 * (1 - (v / Math.max(v0, 0.5)) ** 4 - (gap < 200 ? (want / Math.max(gap, 0.4)) ** 2 : 0)); };

// Кільце. Кут росте за рухом: 90° південний в'їзд, 180° правий бік, 270° північ (місто), 360° лівий бік
const RAD = Math.PI / 180, mod = (a) => ((a % 360) + 360) % 360, polar = (x, z) => { const [u, t] = ringUT(x, z); return [mod(-Math.atan2(t, u) / RAD), Math.hypot(u, t)]; };
const EXIT = { 1: 270, '-1': 90 }, LINE = 21; // хто їде трасою, виїжджає навпроти; LINE — де чекають перед кільцем
// Шлях через кільце з в'їзду A на виїзд B: точки через ~0,7 м
function ringPath(A, B, c, lin, lout) {
  if (B <= A + 45) B += 360; const P = [], at = (a, r) => P.push([r * Math.cos(a * RAD), -r * Math.sin(a * RAD)]), lane = (a, l, s) => { const r = 18.1 + l; at(a + s * Math.atan2(1.68, r) / RAD, Math.hypot(1.68, r)); };
  const seg = (f, n) => { for (let i = 0; i < n; i++) f(i / n); }, diag = (a, s, q) => { const p = [1.68, 18.1], e = RING_R * Math.SQRT1_2, x = p[0] + (e - p[0]) * q, y = p[1] + (e - p[1]) * q; at(a + s * Math.atan2(x, y) / RAD, Math.hypot(x, y)); };
  if (lin) seg((q) => lane(A, lin * (1 - q), 1), Math.ceil(lin / 0.7)); seg((q) => diag(A, 1, q), 16); const n = Math.max(1, Math.round((B - A - 90) * RAD * RING_R / 0.7)); seg((q) => at(A + 45 + (B - A - 90) * q, RING_R), n); seg((q) => diag(B, -1, 1 - q), 16); seg((q) => lane(B, lout * q, -1), Math.ceil(lout / 0.7) + 1);
  const W = P.map(([u, t]) => ringXZ(u, t, c)), S = [0]; for (let i = 1; i < W.length; i++) S.push(S[i - 1] + Math.hypot(W[i][0] - W[i - 1][0], W[i][1] - W[i - 1][1]));
  return { W, S, len: S[S.length - 1], A, B, line: lin ? lin + 18.1 - LINE : -1, out: S[S.length - 1] - lout };
}
const along = (P, s, o) => { s = clamp(s, 0, P.len - 0.01); let a = 0, b = P.S.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (P.S[m] <= s) a = m; else b = m; } const f = (s - P.S[a]) / (P.S[b] - P.S[a] || 1); o[0] = P.W[a][0] + (P.W[b][0] - P.W[a][0]) * f; o[1] = P.W[a][1] + (P.W[b][1] - P.W[a][1]) * f; return o; };
const q0 = [0, 0], q1 = [0, 0];

export class Traffic {
  constructor(scene, amount = 1) {
    this.cars = []; this.moved = []; this.amount = amount; this.wait = 0; this.t = 0; this.last = null; this.enabled = true;
    const L = this.light = new THREE.SpotLight(new THREE.Color(1, 0.62, 0.26), 0, 70, 0.62, 0.7, 1.8); L.position.set(0, 0.68, 2.2); L.target.position.set(0.35, 0.05, 12); this.lg = new THREE.Group(); this.lg.add(L, L.target); scene.add(this.lg); // одна справжня фара на весь потік, у найближчої машини: кількість ламп у сцені має бути сталою
  }
  want(z) { return Math.round((3 + 10 * Math.max(city(z), city(z + 120), city(z - 80)) + 5 * clamp(widen(z + 60) / 3, 0, 1)) * this.amount); }
  make(z, dz, v) {
    const lane = Math.random() < 0.65 ? 1 : 0, c = { z, dz, lane, kind: pick(), color: PAINTS[Math.floor(Math.random() * PAINTS.length)], snow: 0.15 + Math.random() * 0.5, dirt: 0.35 + Math.random() * 0.6, tempo: (0.86 + Math.random() * 0.24) * (lane ? 1 : 1.12), u: laneU(z, -dz, lane), v, p: [0, 0, 0], vx: 0, vz: 0, yaw: 0, yo: 0, w: 0, wait0: 0, horn: 0, flash: 0, still: 0, mad: 0, brake: 0, lit: true };
    this.place(c, 0); return c;
  }
  clear(z, r) { this.cars = this.cars.filter((c) => Math.abs(c.z - z) > r); }
  roomAt(z, dz, need) { return !this.cars.some((c) => c.dz === dz && Math.abs(c.z - z) < need); }
  populate(z) { this.cars = []; const n = this.want(z); for (let k = 0; k < n * 4 && this.cars.length < n; k++) { const dz = Math.random() < 0.5 ? 1 : -1, q = z - 120 + Math.random() * 370; if (q < 60 || Math.abs(q - z) < 32 || ringNear(q, 32) || !this.roomAt(q, dz, 24)) continue; this.cars.push(this.make(q, dz, this.cruise(q, dz, 1))); } }
  cruise(z, dz, tempo) { let v = lerp(16 + 3 * clean(z) - 4 * deep(z), 21, clamp(widen(z) / 3, 0, 1)); v = lerp(v, 13, village(z)); v = lerp(v, 12, city(z)); v = ringCap(z, dz, v * tempo); for (let k = 0; k < 60; k += 12) v = Math.min(v, Math.sqrt(1.9 / (Math.abs(curvature(z + k * dz)) + 1e-4) + 2.4 * k)); return v; }
  // Найближча перешкода в моїй смузі. Повертає { gap, v, who }
  ahead(me, u, z, dz, veh, skip) {
    const rz = ringNear(z, 130), more = rz ? laneMore(z, -dz) : 0, far = (q) => (rz ? Math.abs(laneMore(q, -dz) - more) : 0); u = flatU(u, z);
    const k = Math.hypot(1, roadDX(z)), L = me ? FLEET[me.kind].len / 2 : 2.25, best = { gap: 1e3, v: 0, who: null }, see = (gap, v, who) => { if (gap > -2.5 && gap < best.gap) { best.gap = Math.max(gap, 0.1); best.v = v; best.who = who; } };
    const zip = me && widen(z) > 0.2 && widen(z + dz * 55) < 2; // дві смуги сходяться в одну: пропускаємо того, хто попереду, хоч він і в сусідній
    for (const c of this.moved.length ? [...this.cars, ...this.moved] : this.cars) { if (c === me || c === skip) continue; const d = (c.z - z) * dz, z2 = zip && c.dz === dz; if (d <= 0 || d > 90 || (!z2 && Math.abs((rz ? flatU(c.u, c.z) : c.u) - u) > 1.95)) continue; const g = d * k + far(c.z) - 0.2 - L - FLEET[c.kind].len / 2; see(z2 ? Math.max(-2.4, g) : g, c.free ? 0 : c.v * c.dz * dz, c); }
    if (veh && skip !== veh) { const d = (veh.p[2] - z) * dz; if (d > 0 && d < 95) {
      const pu = rz ? flatU(this.pu, veh.p[2]) : this.pu, soon = pu + this.pl * clamp(d / 18, 0.4, 1.4), near = Math.abs(pu - u) < 2.05 || (Math.abs(soon - u) < 1.75 && Math.abs(pu) < 9); // дивиться й на те, куди тебе зараз винесе
      if (near) see(d * k + far(veh.p[2]) - 2.75 - L, this.pv * dz, veh); } }
    const ph = signal(this.t); if (ph) for (const l of stopLines(z)) if (city(l) > 0.5) { const d = (l - 4 * dz - z) * dz * k - L + 0.75; if (d > -1 && d < 80 && d > (me ? me.v * me.v : 144) / (ph === 1 ? 5 : 9)) see(d, 0, 'light'); }
    // Перед кільцем пропускаємо тих, хто вже на ньому
    if (rz) { const [, t] = ringUT(toWorldX(u, z), z), d = -t * dz - LINE; if (d > -1.5 && d < 45 && this.busy(dz > 0 ? 90 : 270, me, veh) && !(me && me.wait0 > 9)) { see(Math.max(0.3, d - L + 0.5), 0, 'light'); if (me) me.yield = true; } }
    return best;
  }
  // Чи їде хтось кільцем туди, де я маю в'їхати
  busy(a, me, veh) {
    const hit = (x, z, out) => { if (!ringNear(z, 24)) return false; const [f, r] = polar(x, z); if (Math.abs(r - RING_R) > 5) return false; let d = mod(a - f); if (d > 180) d -= 360; return d > -16 && d < 112 && (out === null || (mod(out - a) !== 0 && mod(out - f) > d)); };
    for (const c of this.cars) if (c !== me && hit(c.p[0], c.p[2], c.free ? null : c.path ? c.path.B : EXIT[c.dz])) return true;
    return !!veh && hit(veh.p[0], veh.p[2], null);
  }
  // Машини, що звертають на кільці або приїхали бічною вулицею
  thinkRing(c, dt, veh) {
    const P = c.path, L = FLEET[c.kind].len / 2; let gap = 1e3, v1 = 0; const s0 = P.out - 10, v0 = c.s < s0 ? Math.min(11, Math.sqrt(40 + 2.6 * Math.max(0, P.line - c.s))) : Math.min(11, 6.3 + (c.s - s0) * 0.25);
    for (let d = L + 1; d < 26 && gap > 900; d += 1.5) { along(P, c.s + d, q0); for (const o of this.cars) if (o !== c && Math.hypot(o.p[0] - q0[0], o.p[2] - q0[1]) < 2.2 + (FLEET[o.kind].bus ? 1.4 : 0)) { gap = Math.max(0.1, d - L - FLEET[o.kind].len / 2 + 1); v1 = o.free ? 0 : o.v * 0.8; } if (Math.hypot(veh.p[0] - q0[0], veh.p[2] - q0[1]) < 2.4) { gap = Math.max(0.1, d - L - 1.4); v1 = Math.max(0, this.pv * 0.5); if (c.v < 0.3 && c.wait0 > 3 && c.wait0 < 3.6) c.horn = 0.6; } }
    const dl = P.line - c.s - L; if (P.line > 0 && dl > -1.5 && dl < 40 && c.wait0 < 9 && this.busy(P.A, c, veh) && dl < gap) { gap = Math.max(0.3, dl + 0.5); v1 = 0; }
    c.wait0 = c.v < 0.4 ? c.wait0 + dt : c.s > P.line ? 0 : Math.max(0, c.wait0 - dt * 0.2); const acc = clamp(follow(c.v, v0, gap, c.v - v1), -5.5, 1.9); c.v = Math.max(0, c.v + acc * dt); if (c.v < 0.12 && acc < 0.1) c.v = 0;
    c.brake = lerp(c.brake, acc < -0.55 || c.v < 0.3 ? 1 : 0, 1 - Math.exp(-dt * 12)); c.horn = Math.max(0, c.horn - dt); c.s += c.v * dt; c.yo *= Math.exp(-c.v * dt * 0.28); c.turn = 0;
    if (c.s > P.out + 1.5 && (P.B % 180 === 90)) { c.path = null; c.dz = mod(P.B) === 270 ? 1 : -1; c.z = c.p[2]; c.u = roadU(c.p[0], c.p[2]); c.lane = 1; } // виїхав на трасу: далі як усі
  }
  ringSpawn(z, dt) {
    if (!ringNear(z, 230)) return; const c0 = ringC(z), n = this.cars.filter((c) => c.path).length; if (n >= Math.round(5 * this.amount) || (this.rw = (this.rw ?? 0) - dt) > 0) return; this.rw = 2.2 + Math.random() * 4;
    const A = Math.random() < 0.5 ? 180 : 360, B = [90, 180, 270, 360][Math.floor(Math.random() * 4)], P = ringPath(A, B === A && Math.random() < 0.6 ? A + 180 : B, c0, 78, 80); along(P, 0, q0); if (this.cars.some((c) => Math.hypot(c.p[0] - q0[0], c.p[2] - q0[1]) < 16)) return;
    const c = this.make(q0[1], 1, 9); while (FLEET[c.kind].bus) c.kind = pick(); c.path = P; c.s = 0; this.place(c, 0); this.cars.push(c);
  }
  // Безпечна швидкість для машини гравця, коли вона їде сама
  limit(veh) { const u = roadU(veh.p[0], veh.p[2]); this.sense(veh); const a = this.ahead(null, u, veh.p[2], 1, null, null); return a.gap > 200 ? 99 : Math.sqrt(Math.max(0, a.v) ** 2 + 3 * Math.max(0, a.gap - 5)); }
  sense(veh) { const z = veh.p[2], d = roadDX(z), k = Math.hypot(1, d); this.pu = roadU(veh.p[0], z); this.pv = (veh.v[2] + veh.v[0] * d) / k; this.pl = (veh.v[0] - veh.v[2] * d) / k; }
  think(c, dt, veh) {
    if (c.path) return this.thinkRing(c, dt, veh); c.yield = false;
    // Дехто з траси звертає на кільці
    if (ringNear(c.z, 30) && !c.pass) { const R = ringC(c.z), [, t] = ringUT(c.p[0], c.p[2], R); if (-t * c.dz < 19.6 && -t * c.dz > 17.5 && c.asked !== R) { c.asked = R; if (Math.random() < 0.3 && !FLEET[c.kind].bus) { const A = c.dz > 0 ? 90 : 270; c.path = ringPath(A, A + (Math.random() < 0.6 ? 90 : 270), R, 2.5, 80); c.s = Math.max(0, 20.6 + t * c.dz); c.wait0 = 0; return this.thinkRing(c, dt, veh); } } }
    const lane = laneU(c.z, -c.dz, c.lane), side = -c.dz; let a = this.ahead(c, c.u, c.z, c.dz, veh, c.pass), v0 = this.cruise(c.z, c.dz, c.tempo), to = lane;
    // На широкій трасі повільного обганяють сусідньою смугою
    if (widen(c.z) > 3 && widen(c.z + c.dz * 90) > 3 && !c.pass && a.gap < 34 && a.who !== 'light' && a.v < v0 - 2) { const l = 1 - c.lane, u = laneU(c.z, -c.dz, l), rear = this.cars.some((o) => o !== c && (Math.abs(o.u - u) < 1.9 || (o.dz === c.dz && o.lane === l)) && Math.abs(o.z - c.z) < 12 + Math.max(0, (o.v - c.v) * 3)) || (Math.abs(this.pu - u) < 2 && Math.abs(veh.p[2] - c.z) < 16); if (!rear && this.ahead(c, u, c.z, c.dz, veh).gap > a.gap + 15) c.lane = l; }
    // Хтось стоїть у смузі: зачекати, посигналити, а коли зустрічна вільна, обережно об'їхати
    const queue = a.who !== veh && !a.who?.free && !(a.who?.wait < 7) || ringNear(c.z, 45) || (signal(this.t) && stopLines(c.z).some((l) => city(l) > 0.5 && (l - c.z) * c.dz > 0 && (l - c.z) * c.dz < 45)), block = a.gap < 9 && Math.abs(a.v) < 0.6 && c.v < 0.8 && a.who !== 'light' && !queue; // стоять у черзі на світлофор чи кільце: не об'їжджати c.mad = block ? c.mad + dt : Math.max(0, c.mad - dt * 2);
    if (block && a.who === veh && c.mad > 1.6 && c.mad < 2.3) c.horn = 0.7;
    if (c.pass?.pass) c.pass = null; // той, кого об'їжджаю, сам пішов на об'їзд
    if (!c.pass && c.mad > 3.6 && !a.who?.pass) { const u = lane - side * 3.3, zq = c.z, clearWay = !this.cars.some((o) => o !== c && o.pass && Math.abs(o.z - zq) < 60) && !this.cars.some((o) => o !== c && o !== a.who && Math.abs(o.u - u) < 2 && (o.z - zq) * c.dz > -8 && (o.z - zq) * c.dz < 75) && (a.who === veh || !(Math.abs(this.pu - u) < 2.2 && (veh.p[2] - zq) * c.dz > -10 && (veh.p[2] - zq) * c.dz < 80)); if (clearWay) { c.pass = a.who; c.mad = 0; } }
    if (c.pass) { const q = c.pass === veh ? veh.p[2] : c.pass.z; to = lane - side * 3.3; v0 = Math.min(v0, 6.5); if ((c.z - q) * c.dz > 7 || Math.abs(q - c.z) > 40) c.pass = null; else if (Math.abs(c.u - to) > 1.3) v0 = 2.2; }
    // Гравець пре назустріч моєю смугою: гальмувати, сигналити й тулитися до узбіччя
    const dp = (veh.p[2] - c.z) * c.dz, meet = this.pv * c.dz < -2 && dp > 0 && dp < 85 && a.who === veh; if (meet) { c.horn = 0.5; to = lane + side * 1.25; v0 = Math.min(v0, dp < 40 ? 0 : 5); }
    else if (dp < 0 && dp > -22 && this.pv * c.dz > c.v + 2 && Math.abs(this.pu - c.u) < 2) to = lane + side * 0.75; // хтось квапиться ззаду: дати дорогу
    // Автобус зупиняється біля павільйону, висаджує людей і рушає
    if (FLEET[c.kind].bus && c.dz > 0) { const st = busStop(c.z - 1); if (st && st !== c.done) { const d = st - c.z; if (d < 60) { v0 = Math.min(v0, Math.sqrt(Math.max(0, 2.4 * (d - 0.4)))); to = lane + side * 0.9; } if (d < 1.2 && c.v < 0.4) { v0 = 0; c.wait = (c.wait ?? 7) - dt; if (c.wait < 0) { c.done = st; c.wait = 7; } } } }
    c.wait0 = c.yield && c.v < 0.4 ? c.wait0 + dt : c.yield ? c.wait0 : 0;
    let acc = follow(c.v, v0, a.gap, c.v - a.v); const grip = lerp(4.6, 6.5, Math.max(city(c.z), clean(c.z))); acc = clamp(acc, -grip, 1.9); if (v0 <= 0.01) acc = -grip;
    c.v = Math.max(0, c.v + acc * dt); if (c.v < 0.12 && acc < 0.1) c.v = 0; c.brake = lerp(c.brake, acc < -0.55 || c.v < 0.3 ? 1 : 0, 1 - Math.exp(-dt * 12)); c.horn = Math.max(0, c.horn - dt);
    const du = clamp(to - c.u, -1, 1) * Math.min(1.5, c.v * (c.pass ? 0.8 : 0.3)) * dt; const old = laneU(c.z, -c.dz, 0); c.u += du; c.z += c.dz * c.v * dt / Math.hypot(1, ringNear(c.z, 26) ? laneSlope(c.z, -c.dz) : roadDX(c.z)); if (ringNear(c.z, 27)) c.u += laneU(c.z, -c.dz, 0) - old; c.yo *= Math.exp(-c.v * dt * 0.28); c.turn = lerp(c.turn ?? 0, c.v > 0.3 ? du / (c.v * dt) : 0, 1 - Math.exp(-dt * 5));
  }
  slide(c, dt, veh) { // після удару: ковзає, крутиться, а як оговтається, рушає далі
    const sp = glide(c, dt);
    c.z = c.p[2]; c.u = roadU(c.p[0], c.p[2]); c.brake = 1; c.horn = Math.max(0, c.horn - dt);
    c.still = sp < 0.3 && Math.abs(c.w) < 0.1 ? c.still + dt : 0; if (c.still > 1.2 + c.hard * 3 && Math.abs(flatU(c.u, c.z)) < 6 + widen(c.z) && Math.hypot(veh.p[0] - c.p[0], veh.p[2] - c.p[2]) > 5.5) { c.free = false; c.v = 0; c.still = 0; if (c.path) { c.path = null; c.dz = c.u < 0 ? 1 : -1; c.lane = 1; } const y = Math.atan(roadDX(c.z)) + (c.dz < 0 ? Math.PI : 0); c.yo = Math.atan2(Math.sin(c.yaw - y), Math.cos(c.yaw - y)); }
  }
  // Напрям кузова: хорда шляху між осями, тож довгий автобус на кільці не змітає сусідню смугу
  way(c) { if (!ringNear(c.z, 32)) return Math.atan(roadDX(c.z)); const e = (FLEET[c.kind].ax ?? 1.3) / Math.hypot(1, laneSlope(c.z, -c.dz)), X = (z) => toWorldX(laneU(z, -c.dz, 0), z); return Math.atan2(X(c.z + e) - X(c.z - e), 2 * e); }
  place(c, dt, close = true) {
    const p = c.p; if (!c.free && c.path) { along(c.path, c.s, q0); const a = along(c.path, c.s + 1.6, q1), yx = a[0], yz = a[1]; along(c.path, c.s - 1.6, q1); if (dt) { c.vx = (q0[0] - p[0]) / dt; c.vz = (q0[1] - p[2]) / dt; } p[0] = q0[0]; p[2] = c.z = q0[1]; c.u = roadU(p[0], p[2]); c.yaw = Math.atan2(yx - q1[0], yz - q1[1]) + c.yo; c.dz = yz >= q1[1] ? 1 : -1; } else if (!c.free) { const x = toWorldX(c.u, c.z), y = this.way(c) + (c.dz < 0 ? Math.PI : 0); if (dt) { c.vx = (x - p[0]) / dt; c.vz = (c.z - p[2]) / dt; } p[0] = x; p[2] = c.z; c.yaw = y + c.yo + c.dz * (c.turn ?? 0) * 0.9; }
    const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), k = dt ? 1 - Math.exp(-dt * 14) : 1; if (!close) { surface(p[0], p[2], S); p[1] = lerp(p[1], S.h - S.depth * 0.7, k); return; }
    const ax = FLEET[c.kind].ax ?? 1.3, h = (x, z) => { surface(p[0] + x * cs + z * sn, p[2] - x * sn + z * cs, S); return S.h - S.depth * 0.7; }, a = h(0.7, ax), b = h(-0.7, ax), d = h(0.7, -ax), e = h(-0.7, -ax); p[1] = lerp(p[1], (a + b + d + e) / 4, k);
    c.pit = lerp(c.pit ?? 0, Math.atan2(d + e - a - b, 4 * ax) + (c.brake > 0.5 && c.v > 1 ? 0.014 : 0), k); c.rol = lerp(c.rol ?? 0, Math.atan2(a + d - b - e, 2.8), k);
    if (dt) for (const [x, z] of [[0.72, ax], [-0.72, ax], [0.72, -ax], [-0.72, -ax]]) { const X = p[0] + x * cs + z * sn, Z = p[2] - x * sn + z * cs; surface(X, Z, S); if (S.depth > 0.05) { press(X, Z, S.h - S.depth * 0.6, 1); c.trod = true; } }
  }
  // Машини поруч, у які гравець може влучити: потік і припарковані
  circles(x, z) {
    const out = [], near = (c) => Math.abs(c.p[2] - z) < 11 && Math.abs(c.p[0] - x) < 11; for (const c of this.cars) if (near(c)) out.push(...solids(c)); for (const c of this.parked(x, z)) out.push(...solids(c)); return out;
  }
  parked(x, z, r = 11) { const out = []; if (this.world) for (const q of this.world.chunks.values()) for (const o of q.parked ?? []) if (Math.abs(o.p[2] - z) < r && Math.abs(o.p[0] - x) < r) out.push(o); return out; }
  // Машини, які хтось зрушив: ковзають, б'ються об сусідні, стовпи й стіни
  wrecks(dt, z) {
    const go = this.cars.filter((c) => c.free); for (const o of this.parked(0, z, 1e9)) if (o.free && Math.abs(o.p[2] - z) < 150) { go.push(o); if (!this.moved.includes(o)) this.moved.push(o); }
    this.moved = this.moved.filter((o) => { if (Math.abs(o.p[2] - z) > 150) return false; o.z = o.p[2]; o.u = roadU(o.p[0], o.p[2]); return true; });
    for (const c of go) {
      const sp = Math.hypot(c.vx, c.vz) + Math.abs(c.w) * 1.5; sway(c, dt); if (c.lane === undefined) { if (sp > 0.02) { glide(c, dt); settle(c, dt); } c.v = 0; c.dz = 1; }
      if (sp < 0.15) continue; for (const o of this.cars) if (o !== c && Math.hypot(o.p[0] - c.p[0], o.p[2] - c.p[2]) < 8) this.bang(collide(c, o), c); for (const o of this.parked(c.p[0], c.p[2], 8)) if (o !== c) this.bang(collide(c, o), c);
      for (const o of this.world?.near(c.p[0], c.p[2]) ?? []) if (Math.hypot(o[0] - c.p[0], o[1] - c.p[2]) < 5) this.bang(collide(c, o), c);
    }
  }
  bang(v, c) { if (v > 1) this.crash = Math.max(this.crash ?? 0, v / (1 + 0.04 * this.dist(c))); }
  dist(c) { return Math.hypot(c.p[0] - this.px, c.p[2] - this.pz); }
  update(dt, veh, high, sound, t) {
    this.t = t; const z = veh.p[2]; this.sense(veh); if (this.last === null || Math.abs(z - this.last) > 40) this.populate(z); this.last = z;
    if ((this.wait -= dt) < 0) { this.wait = 0.35; const n = this.want(z); if (this.cars.filter((c) => !c.path).length < n) { const dz = Math.random() < 0.55 ? -1 : 1, back = dz > 0 && Math.random() < (this.pv < 11 ? 0.6 : 0.2), q = z + (back ? -150 - Math.random() * 20 : 185 + Math.random() * 75); if (q > 40 && !ringNear(q, 30) && this.roomAt(q, dz, 16)) this.cars.push(this.make(q, dz, this.cruise(q, dz, 1))); } }
    this.ringSpawn(z, dt);
    this.px = veh.p[0]; this.pz = z; this.wrecks(dt, z); if (this.crash) { sound?.crash?.(this.crash); this.crash = 0; }
    let near = null, nd = 1e9, lamp = null, ld = 95;
    for (const c of this.cars) {
      if (c.free) this.slide(c, dt, veh); else this.think(c, dt, veh);
      const dx = c.p[0] - veh.p[0], dz = c.p[2] - z, d = Math.hypot(dx, dz); const y0 = c.yaw; this.place(c, dt, d < 70); if (!c.free && c.v > 0.05) { // колеса котяться без проковзування й повертаються за дорогою
        const F = FLEET[c.kind], dy = Math.atan2(Math.sin(c.yaw - y0), Math.cos(c.yaw - y0)); c.roll = ((c.roll ?? 0) + c.v * dt / (F.r ?? 0.32)) % 6.2832; c.st = lerp(c.st ?? 0, clamp(Math.atan(2 * (F.ax ?? 1.3) * dy / (c.v * dt + 1e-4)) * 1.15, -0.6, 0.6), 1 - Math.exp(-dt * 9)); }
      if (high && c.dz < 0 && dz > 20 && dz < 150 && !c.met) { c.met = true; c.flash = 1.1; } c.flash = Math.max(0, c.flash - dt);
      if (d < nd) { nd = d; near = c; } const f = (-Math.sin(c.yaw) * dx - Math.cos(c.yaw) * dz) / (d + 1e-3); if (f > 0.3 && d < ld) { ld = d; lamp = c; }
    }
    this.cars = this.cars.filter((c) => { const d = c.z - z; return d > BACK && d < FAR && !(c.path && c.s > c.path.len - 1); });
    // Справжнє світло плавно згасає в однієї машини й розгоряється в іншої
    if (this.lit !== lamp) { this.li = (this.li ?? 0) - dt * 4; if (this.li <= 0) { this.lit = lamp; this.li = 0; } } else this.li = Math.min(1, (this.li ?? 0) + dt * 3); if (this.lit) { this.lg.position.fromArray(this.lit.p); this.lg.rotation.set(this.lit.pit ?? 0, this.lit.yaw, this.lit.rol ?? 0, 'YXZ'); } this.light.intensity = this.lit ? 480 * this.li * clamp(ld / 14, 0.25, 1) * (this.lit.flash > 0 ? 1.8 : 1) : 0;
    if (near) { const dx = near.p[0] - veh.p[0], dz = near.p[2] - z, right = -(dx * veh.R[0] + dz * veh.R[2]) / (nd + 1), closing = -(dx * (near.vx - veh.v[0]) + dz * (near.vz - veh.v[2])) / (nd + 1); sound?.traffic(nd, right, clamp(closing, -60, 60), this.cars.some((c) => c.horn > 0 && Math.abs(c.z - z) < 70)); } else sound?.traffic(999, 0, 0, false);
  }
  draw(fleet, glows, cam, t) {
    for (const c of this.cars) {
      const hz = c.free && c.still > 0.4 && t % 0.9 < 0.45, F = FLEET[c.kind]; c.brakeL = 0.5 + 3 * c.brake; fleet.add({ roll: c.roll, st: c.st, kind: c.kind, p: c.p, yaw: c.yaw, pit: (c.pit ?? 0) + (c.sp ?? 0), rol: (c.rol ?? 0) + (c.sr ?? 0), color: c.color, snow: c.snow, dirt: c.dirt, brake: c.brakeL, lit: true });
      const s = Math.sin(c.yaw), k = Math.cos(c.yaw), dx = cam.x - c.p[0], dz = cam.z - c.p[2], d = Math.hypot(dx, dz) + 1e-3, f = (dx * s + dz * k) / d, fl = c.flash > 0 && (c.flash * 3.2) % 1 > 0.45 ? 2.4 : 1, front = f > 0, [lx, ly, lz] = front ? F.lamp : F.rear, pit = c.pit ?? 0;
      for (const q of [lx, -lx]) { const x = c.p[0] + q * k + lz * s, y = c.p[1] + ly - lz * Math.sin(pit), z = c.p[2] - q * s + lz * k;
        if (front) { const I = fl * Math.pow(f, 5); glows.add(x, y, z, 0.4 + 4.6 * I, 0.25 + 2.9 * I, 0.11 + 1.3 * I, 0.5 + 1.5 * I * Math.min(1, d / 25)); if (hz) glows.add(x, y, z, 5, 1.8, 0.1, 0.8); }
        else { const b = 0.25 - f * 0.9 * (0.5 + 1.9 * c.brake); glows.add(x, y, z, 1.6 * b, 0.05 * b, 0.02 * b, 0.45 + 0.5 * c.brake); if (hz) glows.add(x, y, z, 5, 1.8, 0.1, 0.8); } }
    }
  }
}

// Потік машин в обох напрямках. Кожна тримає смугу й дистанцію до того, хто попереду (хай це інша машина, ти чи червоне світло),
// пригальмовує, коли ти їдеш на неї, тулиться до узбіччя, об'їжджає тих, хто став. Від удару її розвертає, потім вона рушає далі.
import * as THREE from 'three';
import { surface, roadU, roadDX, toWorldX, curvature, press, city, clean, deep, village, widen, laneU, stopLines, signal } from './road.js';
import { clamp, lerp } from './noise.js';
import { FLEET, PAINTS } from './fleet.js';

const S = {}, FAR = 285, BACK = -175;
const pick = () => { const sum = FLEET.reduce((a, f) => a + f.share, 0); let r = Math.random() * sum; for (let i = 0; i < FLEET.length; i++) if ((r -= FLEET[i].share) <= 0) return i; return 0; };
// Прискорення «за тим, хто попереду»: gap — вільна відстань, dv — швидкість зближення
const follow = (v, v0, gap, dv) => { const want = 2.6 + Math.max(0, v * 1.35 + v * dv / 4.4); return 1.9 * (1 - (v / Math.max(v0, 0.5)) ** 4 - (gap < 200 ? (want / Math.max(gap, 0.4)) ** 2 : 0)); };

export class Traffic {
  constructor(scene, amount = 1) {
    this.cars = []; this.amount = amount; this.wait = 0; this.t = 0; this.last = null; this.enabled = true;
    const L = this.light = new THREE.SpotLight(new THREE.Color(1, 0.62, 0.26), 0, 70, 0.62, 0.7, 1.8); L.position.set(0, 0.68, 2.2); L.target.position.set(0.35, 0.05, 12); this.lg = new THREE.Group(); this.lg.add(L, L.target); scene.add(this.lg); // одна справжня фара на весь потік, у найближчої машини: кількість ламп у сцені має бути сталою
  }
  want(z) { return Math.round((3 + 10 * Math.max(city(z), city(z + 120), city(z - 80)) + 5 * clamp(widen(z + 60) / 3, 0, 1)) * this.amount); }
  make(z, dz, v) {
    const lane = Math.random() < 0.65 ? 1 : 0, c = { z, dz, lane, kind: pick(), color: PAINTS[Math.floor(Math.random() * PAINTS.length)], snow: 0.15 + Math.random() * 0.5, dirt: 0.35 + Math.random() * 0.6, tempo: (0.86 + Math.random() * 0.24) * (lane ? 1 : 1.12), u: laneU(z, -dz, lane), v, p: [0, 0, 0], vx: 0, vz: 0, yaw: 0, yo: 0, w: 0, horn: 0, flash: 0, still: 0, mad: 0, brake: 0, lit: true };
    this.place(c, 0); return c;
  }
  clear(z, r) { this.cars = this.cars.filter((c) => Math.abs(c.z - z) > r); }
  roomAt(z, dz, need) { return !this.cars.some((c) => c.dz === dz && Math.abs(c.z - z) < need); }
  populate(z) { this.cars = []; const n = this.want(z); for (let k = 0; k < n * 4 && this.cars.length < n; k++) { const dz = Math.random() < 0.5 ? 1 : -1, q = z - 120 + Math.random() * 370; if (q < 60 || Math.abs(q - z) < 32 || !this.roomAt(q, dz, 22)) continue; this.cars.push(this.make(q, dz, this.cruise(q, dz, 1))); } }
  cruise(z, dz, tempo) { let v = lerp(16 + 3 * clean(z) - 4 * deep(z), 21, clamp(widen(z) / 3, 0, 1)); v = lerp(v, 13, village(z)); v = lerp(v, 12, city(z)); v *= tempo; for (let k = 0; k < 60; k += 12) v = Math.min(v, Math.sqrt(1.9 / (Math.abs(curvature(z + k * dz)) + 1e-4) + 2.4 * k)); return v; }
  // Найближча перешкода в моїй смузі. Повертає { gap, v, who }
  ahead(me, u, z, dz, veh, skip) {
    const k = Math.hypot(1, roadDX(z)), best = { gap: 1e3, v: 0, who: null }, see = (gap, v, who) => { if (gap > -2.5 && gap < best.gap) { best.gap = Math.max(gap, 0.1); best.v = v; best.who = who; } };
    const zip = me && widen(z) > 0.2 && widen(z + dz * 55) < 2; // дві смуги сходяться в одну: пропускаємо того, хто попереду, хоч він і в сусідній
    for (const c of this.cars) { if (c === me || c === skip) continue; const d = (c.z - z) * dz, z2 = zip && c.dz === dz; if (d <= 0 || d > 90 || (!z2 && Math.abs(c.u - u) > 1.95)) continue; see(z2 ? Math.max(-2.4, d * k - 4.7) : d * k - 4.7, c.free ? 0 : c.v * c.dz * dz, c); }
    if (veh && skip !== veh) { const d = (veh.p[2] - z) * dz; if (d > 0 && d < 95) {
      const pu = this.pu, soon = pu + this.pl * clamp(d / 18, 0.4, 1.4), near = Math.abs(pu - u) < 2.05 || (Math.abs(soon - u) < 1.75 && Math.abs(pu) < 9); // дивиться й на те, куди тебе зараз винесе
      if (near) see(d * k - 5, this.pv * dz, veh); } }
    const ph = signal(this.t); if (ph) for (const l of stopLines(z)) if (city(l) > 0.5) { const d = (l - 4 * dz - z) * dz * k - 1.5; if (d > -1 && d < 80 && d > (me ? me.v * me.v : 144) / (ph === 1 ? 5 : 9)) see(d, 0, 'light'); }
    return best;
  }
  // Безпечна швидкість для машини гравця, коли вона їде сама
  limit(veh) { const u = roadU(veh.p[0], veh.p[2]); this.sense(veh); const a = this.ahead(null, u, veh.p[2], 1, null, null); return a.gap > 200 ? 99 : Math.sqrt(Math.max(0, a.v) ** 2 + 3 * Math.max(0, a.gap - 5)); }
  sense(veh) { const z = veh.p[2], d = roadDX(z), k = Math.hypot(1, d); this.pu = roadU(veh.p[0], z); this.pv = (veh.v[2] + veh.v[0] * d) / k; this.pl = (veh.v[0] - veh.v[2] * d) / k; }
  think(c, dt, veh) {
    const lane = laneU(c.z, -c.dz, c.lane), side = -c.dz; let a = this.ahead(c, c.u, c.z, c.dz, veh, c.pass), v0 = this.cruise(c.z, c.dz, c.tempo), to = lane;
    // На широкій трасі повільного обганяють сусідньою смугою
    if (widen(c.z) > 3 && widen(c.z + c.dz * 90) > 3 && !c.pass && a.gap < 34 && a.who !== 'light' && a.v < v0 - 2) { const l = 1 - c.lane, u = laneU(c.z, -c.dz, l), rear = this.cars.some((o) => o !== c && (Math.abs(o.u - u) < 1.9 || (o.dz === c.dz && o.lane === l)) && Math.abs(o.z - c.z) < 12 + Math.max(0, (o.v - c.v) * 3)) || (Math.abs(this.pu - u) < 2 && Math.abs(veh.p[2] - c.z) < 16); if (!rear && this.ahead(c, u, c.z, c.dz, veh).gap > a.gap + 15) c.lane = l; }
    // Хтось стоїть у смузі: зачекати, посигналити, а коли зустрічна вільна, обережно об'їхати
    const block = a.gap < 9 && Math.abs(a.v) < 0.6 && c.v < 0.8 && a.who !== 'light'; c.mad = block ? c.mad + dt : Math.max(0, c.mad - dt * 2);
    if (block && a.who === veh && c.mad > 1.6 && c.mad < 2.3) c.horn = 0.7;
    if (c.pass?.pass) c.pass = null; // той, кого об'їжджаю, сам пішов на об'їзд
    if (!c.pass && c.mad > 3.6 && !a.who?.pass) { const u = lane - side * 3.3, zq = c.z, clearWay = !this.cars.some((o) => o !== c && o !== a.who && Math.abs(o.u - u) < 2 && (o.z - zq) * c.dz > -8 && (o.z - zq) * c.dz < 75) && (a.who === veh || !(Math.abs(this.pu - u) < 2.2 && (veh.p[2] - zq) * c.dz > -10 && (veh.p[2] - zq) * c.dz < 80)); if (clearWay) { c.pass = a.who; c.mad = 0; } }
    if (c.pass) { const q = c.pass === veh ? veh.p[2] : c.pass.z; to = lane - side * 3.3; v0 = Math.min(v0, 6.5); if ((c.z - q) * c.dz > 7 || Math.abs(q - c.z) > 40) c.pass = null; else if (Math.abs(c.u - to) > 1.3) v0 = 2.2; }
    // Гравець пре назустріч моєю смугою: гальмувати, сигналити й тулитися до узбіччя
    const dp = (veh.p[2] - c.z) * c.dz, meet = this.pv * c.dz < -2 && dp > 0 && dp < 85 && a.who === veh; if (meet) { c.horn = 0.5; to = lane + side * 1.25; v0 = Math.min(v0, dp < 40 ? 0 : 5); }
    else if (dp < 0 && dp > -22 && this.pv * c.dz > c.v + 2 && Math.abs(this.pu - c.u) < 2) to = lane + side * 0.75; // хтось квапиться ззаду: дати дорогу
    let acc = follow(c.v, v0, a.gap, c.v - a.v); const grip = lerp(4.6, 6.5, Math.max(city(c.z), clean(c.z))); acc = clamp(acc, -grip, 1.9); if (v0 <= 0.01) acc = -grip;
    c.v = Math.max(0, c.v + acc * dt); if (c.v < 0.12 && acc < 0.1) c.v = 0; c.brake = lerp(c.brake, acc < -0.55 || c.v < 0.3 ? 1 : 0, 1 - Math.exp(-dt * 12)); c.horn = Math.max(0, c.horn - dt);
    const du = clamp(to - c.u, -1, 1) * Math.min(1.5, c.v * 0.3) * dt; c.u += du; c.z += c.dz * c.v * dt / Math.hypot(1, roadDX(c.z)); c.yo *= Math.exp(-c.v * dt * 0.28); c.turn = lerp(c.turn ?? 0, c.v > 0.3 ? du / (c.v * dt) : 0, 1 - Math.exp(-dt * 5));
  }
  slide(c, dt, veh) { // після удару: ковзає, крутиться, а як оговтається, рушає далі
    const sp = Math.hypot(c.vx, c.vz), cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), lat = c.vx * cs - c.vz * sn, k = Math.min(1, (3.4 + Math.abs(lat) * 0.2) * dt / (sp + 1e-3)); c.vx -= c.vx * k; c.vz -= c.vz * k; c.w *= Math.exp(-dt * 1.1);
    c.p[0] += c.vx * dt; c.p[2] += c.vz * dt; c.yaw += c.w * dt; c.z = c.p[2]; c.u = roadU(c.p[0], c.p[2]); if (Math.abs(c.u) > 4.4 + widen(c.z)) { const f = Math.exp(-dt * 4); c.vx *= f; c.vz *= f; } c.brake = 1; c.horn = Math.max(0, c.horn - dt);
    c.still = sp < 0.3 && Math.abs(c.w) < 0.1 ? c.still + dt : 0; if (c.still > 1.2 + c.hard * 3 && Math.abs(c.u) < 6 + widen(c.z) && Math.hypot(veh.p[0] - c.p[0], veh.p[2] - c.p[2]) > 5.5) { c.free = false; c.v = 0; c.still = 0; const y = Math.atan(roadDX(c.z)) + (c.dz < 0 ? Math.PI : 0); c.yo = Math.atan2(Math.sin(c.yaw - y), Math.cos(c.yaw - y)); }
  }
  place(c, dt, close = true) {
    const p = c.p; if (!c.free) { const x = toWorldX(c.u, c.z), y = Math.atan(roadDX(c.z)) + (c.dz < 0 ? Math.PI : 0); if (dt) { c.vx = (x - p[0]) / dt; c.vz = (c.z - p[2]) / dt; } p[0] = x; p[2] = c.z; c.yaw = y + c.yo + c.dz * (c.turn ?? 0) * 0.9; }
    const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), k = dt ? 1 - Math.exp(-dt * 14) : 1; if (!close) { surface(p[0], p[2], S); p[1] = lerp(p[1], S.h - S.depth * 0.7, k); return; }
    const h = (x, z) => { surface(p[0] + x * cs + z * sn, p[2] - x * sn + z * cs, S); return S.h - S.depth * 0.7; }, a = h(0.7, 1.3), b = h(-0.7, 1.3), d = h(0.7, -1.3), e = h(-0.7, -1.3); p[1] = lerp(p[1], (a + b + d + e) / 4, k);
    c.pit = lerp(c.pit ?? 0, Math.atan2(d + e - a - b, 5.2) + (c.brake > 0.5 && c.v > 1 ? 0.014 : 0), k); c.rol = lerp(c.rol ?? 0, Math.atan2(a + d - b - e, 2.8), k);
    if (dt) for (const [x, z] of [[0.72, 1.3], [-0.72, 1.3], [0.72, -1.3], [-0.72, -1.3]]) { const X = p[0] + x * cs + z * sn, Z = p[2] - x * sn + z * cs; surface(X, Z, S); if (S.depth > 0.05) { press(X, Z, S.h - S.depth * 0.6, 1); c.trod = true; } }
  }
  // Три круги вздовж кузова — перешкоди для фізики гравця
  circles(x, z) {
    const out = []; for (const c of this.cars) { if (Math.abs(c.p[2] - z) > 8 || Math.abs(c.p[0] - x) > 8) continue; const s = Math.sin(c.yaw), k = Math.cos(c.yaw);
      for (const o of [-1.45, 0, 1.45]) out.push([c.p[0] + s * o, c.p[2] + k * o, 0.86, c.vx, c.vz, (jx, jz, vn) => { if (!c.free) { c.free = true; c.hard = 0; c.pass = null; } c.hard = Math.min(1, Math.max(c.hard, vn / 6)); c.still = 0; c.w += ((k * o) * jx - (s * o) * jz) / 2600; c.vx += jx / 1500; c.vz += jz / 1500; }]); }
    return out;
  }
  update(dt, veh, high, sound, t) {
    this.t = t; const z = veh.p[2]; this.sense(veh); if (this.last === null || Math.abs(z - this.last) > 40) this.populate(z); this.last = z;
    if ((this.wait -= dt) < 0) { this.wait = 0.35; const n = this.want(z); if (this.cars.length < n) { const dz = Math.random() < 0.55 ? -1 : 1, back = dz > 0 && Math.random() < (this.pv < 11 ? 0.6 : 0.2), q = z + (back ? -150 - Math.random() * 20 : 185 + Math.random() * 75); if (q > 40 && this.roomAt(q, dz, 16)) this.cars.push(this.make(q, dz, this.cruise(q, dz, 1))); } }
    let near = null, nd = 1e9, lamp = null, ld = 95;
    for (const c of this.cars) {
      if (c.free) this.slide(c, dt, veh); else this.think(c, dt, veh);
      const dx = c.p[0] - veh.p[0], dz = c.p[2] - z, d = Math.hypot(dx, dz); this.place(c, dt, d < 70);
      if (high && c.dz < 0 && dz > 20 && dz < 150 && !c.met) { c.met = true; c.flash = 1.1; } c.flash = Math.max(0, c.flash - dt);
      if (d < nd) { nd = d; near = c; } const f = (-Math.sin(c.yaw) * dx - Math.cos(c.yaw) * dz) / (d + 1e-3); if (f > 0.3 && d < ld) { ld = d; lamp = c; }
    }
    this.cars = this.cars.filter((c) => { const d = c.z - z; return d > BACK && d < FAR; });
    // Справжнє світло плавно згасає в однієї машини й розгоряється в іншої
    if (this.lit !== lamp) { this.li = (this.li ?? 0) - dt * 4; if (this.li <= 0) { this.lit = lamp; this.li = 0; } } else this.li = Math.min(1, (this.li ?? 0) + dt * 3); if (this.lit) { this.lg.position.fromArray(this.lit.p); this.lg.rotation.set(this.lit.pit ?? 0, this.lit.yaw, this.lit.rol ?? 0, 'YXZ'); } this.light.intensity = this.lit ? 480 * this.li * clamp(ld / 14, 0.25, 1) * (this.lit.flash > 0 ? 1.8 : 1) : 0;
    if (near) { const dx = near.p[0] - veh.p[0], dz = near.p[2] - z, right = -(dx * veh.R[0] + dz * veh.R[2]) / (nd + 1), closing = -(dx * (near.vx - veh.v[0]) + dz * (near.vz - veh.v[2])) / (nd + 1); sound?.traffic(nd, right, clamp(closing, -60, 60), this.cars.some((c) => c.horn > 0 && Math.abs(c.z - z) < 70)); } else sound?.traffic(999, 0, 0, false);
  }
  draw(fleet, glows, cam, t) {
    for (const c of this.cars) {
      const hz = c.free && c.still > 0.4 && t % 0.9 < 0.45, F = FLEET[c.kind]; c.brakeL = 0.5 + 3 * c.brake; fleet.add({ kind: c.kind, p: c.p, yaw: c.yaw, pit: c.pit, rol: c.rol, color: c.color, snow: c.snow, dirt: c.dirt, brake: c.brakeL, lit: true });
      const s = Math.sin(c.yaw), k = Math.cos(c.yaw), dx = cam.x - c.p[0], dz = cam.z - c.p[2], d = Math.hypot(dx, dz) + 1e-3, f = (dx * s + dz * k) / d, fl = c.flash > 0 && (c.flash * 3.2) % 1 > 0.45 ? 2.4 : 1, front = f > 0, [lx, ly, lz] = front ? F.lamp : F.rear, pit = c.pit ?? 0;
      for (const q of [lx, -lx]) { const x = c.p[0] + q * k + lz * s, y = c.p[1] + ly - lz * Math.sin(pit), z = c.p[2] - q * s + lz * k;
        if (front) { const I = fl * Math.pow(f, 5); glows.add(x, y, z, 0.4 + 4.6 * I, 0.25 + 2.9 * I, 0.11 + 1.3 * I, 0.5 + 1.5 * I * Math.min(1, d / 25)); if (hz) glows.add(x, y, z, 5, 1.8, 0.1, 0.8); }
        else { const b = 0.25 - f * 0.9 * (0.5 + 1.9 * c.brake); glows.add(x, y, z, 1.6 * b, 0.05 * b, 0.02 * b, 0.45 + 0.5 * c.brake); if (hz) glows.add(x, y, z, 5, 1.8, 0.1, 0.8); } }
    }
  }
}

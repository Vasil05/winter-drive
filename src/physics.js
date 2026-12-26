// Фізика авто: тверде тіло 6 ступенів свободи, 4 незалежні підвіски,
// шини з комбінованим ковзанням, двигун + зчеплення + коробка + диференціали,
// пухкий сніг (просідання, опір, «сів на днище»).
// Без залежностей: ті самі формули ганяються тестами в tools/test-physics.mjs.
import { surface, press, pile, toWorldX, roadDX } from './road.js';
import { clamp, lerp, smooth } from './noise.js';
import { TUNE } from './tune.js';

export const CARS = {
  bmw: { // S38B35: 286 к.с., 340 Нм, 5 ступенів, задній привід із блокуванням 25%
    name: 'BMW M5 E28, 1988', drive: 'rwd', mass: 1510, inertia: [2300, 2600, 570], // тангаж, рискання, крен
    a: 1.23, b: 1.387, track: 1.45, cg: 0.52, r: 0.314,
    kF: 27000, kR: 29000, cF: 2800, cR: 2900, arbF: 15000, arbR: 9000,
    torque: [[600, 170], [1500, 240], [2500, 275], [3500, 310], [4750, 340], [5500, 325], [6500, 305], [7000, 270], [7300, 0]],
    gears: [-3.71, 0, 3.51, 2.08, 1.35, 1.0, 0.81], final: 3.73, redline: 6900, engI: 0.2,
    brake: 2700, brakeBias: 0.64, lsdPre: 60, lsdK: 0.25, cdA: 0.76,
  },
  audi: { // 2.7 V6 biturbo: 265 к.с., 400 Нм, 6 ступенів, quattro з Torsen
    name: 'Audi S4 B5, 2000', drive: 'awd', mass: 1590, inertia: [2400, 2700, 600],
    a: 1.10, b: 1.505, track: 1.47, cg: 0.53, r: 0.32,
    kF: 32000, kR: 27000, cF: 3000, cR: 2750, arbF: 16000, arbR: 10000,
    torque: [[600, 150], [1300, 240], [1850, 400], [3600, 400], [4500, 370], [5800, 322], [6400, 285], [7000, 210], [7200, 0]],
    gears: [-3.2, 0, 3.5, 1.89, 1.32, 1.03, 0.79, 0.67], final: 3.89, redline: 6800, engI: 0.22,
    brake: 2900, brakeBias: 0.66, lsdPre: 25, lsdK: 0.1, cdA: 0.66, turbo: true, centrePre: 90, centreK: 0.45,
  },
  // Джип: рамний позашляховик 90-х. Довгоходова м'яка підвіска (strut, arb), високий кліренс (clear), зубаті шини (grip, float),
  // блокування диференціалів і стабілізація (esp). Повільніший, зате лізе всюди й майже не зривається в занос.
  defender: {
    name: 'Land Rover Defender 90', drive: 'awd', offroad: true, mass: 1880, inertia: [3000, 3300, 1050],
    a: 1.16, b: 1.20, track: 1.41, cg: 0.62, r: 0.37, strut: 0.29, clear: 0.33, half: [0.9, 1.9],
    kF: 23500, kR: 23500, cF: 3300, cR: 3300, arbF: 5200, arbR: 2600,
    torque: [[600, 250], [1200, 350], [1900, 410], [3000, 400], [3800, 340], [4500, 240], [4900, 0]],
    gears: [-4.1, 0, 4.2, 2.45, 1.5, 1.05], final: 4.1, redline: 4600, shiftUp: 0.66, engI: 0.32,
    brake: 3600, brakeBias: 0.62, lsdPre: 260, lsdK: 0.7, cdA: 1.35, centrePre: 500, centreK: 0.7, grip: 1.5, float: 0.42, esp: 1.4, top: 29,
  },
};
// Довший, ширший і трохи прудкіший американець 1967 року на тій самій схемі
CARS.bokaroo = { ...CARS.defender, name: 'Bokaroo 67', mass: 1960, inertia: [3300, 3650, 1150], a: 1.27, b: 1.345, track: 1.565, cg: 0.63, r: 0.385, half: [0.95, 2.2], kF: 24500, kR: 24000, cF: 3450, cR: 3400, torque: CARS.defender.torque.map(([n, t]) => [n, t * 1.12]), top: 32, grip: 1.5, float: 0.38 };
// Ралійна Audi Sport quattro S1 (група B): коротка база, наддув, жорсткі самоблоки, шипи й глибокий протектор (loose — тримає
// на ґрунті, снігу й грязюці), довгий хід підвіски, більший виворот коліс. Керується ковзанням, а не проти нього.
CARS.s1 = { name: 'Audi Sport quattro S1, 1986', drive: 'awd', rally: true, mass: 1090, inertia: [1500, 1650, 420], a: 1.02, b: 1.185, track: 1.56, cg: 0.47, r: 0.315, strut: 0.25, clear: 0.21, half: [0.92, 2.05],
  kF: 27000, kR: 25500, cF: 3300, cR: 3150, arbF: 6500, arbR: 8500, torque: [[600, 110], [2000, 190], [3000, 330], [4200, 450], [5500, 480], [7000, 460], [7800, 410], [8400, 0]],
  gears: [-3.4, 0, 3.5, 2.24, 1.6, 1.2, 0.93], final: 4.3, redline: 8000, shiftUp: 1.18, engI: 0.13, brake: 2700, brakeBias: 0.56, lsdPre: 160, lsdK: 0.5, centrePre: 160, centreK: 0.5, cdA: 0.95, turbo: true, loose: 1.42, lock: 0.72, float: 0.6, steady: 0.95, ang: 1.35 };
// Audi A8 4.2 quattro: довга, важка, м'яка. Стабілізація (esp) і тяга за потреби: знесла — система вже пригальмувала колесо
CARS.a8 = { name: 'Audi A8 4.2 quattro, 1997', drive: 'awd', mass: 1780, inertia: [3300, 3650, 680], a: 1.27, b: 1.612, track: 1.56, cg: 0.54, r: 0.35, half: [0.94, 2.46], strut: 0.21, clear: 0.17,
  kF: 27000, kR: 23500, cF: 3500, cR: 3200, arbF: 15000, arbR: 8500, torque: [[600, 230], [1500, 330], [2500, 385], [3500, 410], [4500, 395], [5700, 380], [6300, 330], [6900, 0]],
  gears: [-4.0, 0, 3.57, 2.2, 1.51, 1.0, 0.8], final: 3.2, redline: 6500, engI: 0.26, brake: 3500, brakeBias: 0.64, lsdPre: 60, lsdK: 0.2, centrePre: 160, centreK: 0.45, cdA: 0.63, calm: 1.32, esp: 1.55, tc: true };
CARS.e34 = { name: 'BMW M5 E34 3.8, 1995', drive: 'rwd', mass: 1725, inertia: [2700, 3050, 640], a: 1.33, b: 1.431, track: 1.51, cg: 0.52, r: 0.325, half: [0.88, 2.36],
  kF: 29000, kR: 31000, cF: 3000, cR: 3150, arbF: 16000, arbR: 9500, torque: [[600, 210], [1500, 290], [2500, 330], [3500, 365], [4750, 400], [5800, 385], [6900, 345], [7300, 280], [7600, 0]],
  gears: [-3.75, 0, 4.23, 2.51, 1.67, 1.23, 1.0, 0.83], final: 3.23, redline: 7200, engI: 0.22, brake: 3000, brakeBias: 0.64, lsdPre: 60, lsdK: 0.25, cdA: 0.72 };
CARS.rs2 = { name: 'Audi RS2 Avant, 1995', drive: 'awd', mass: 1595, inertia: [2450, 2750, 610], a: 1.07, b: 1.54, track: 1.47, cg: 0.53, r: 0.305, half: [0.86, 2.27],
  kF: 33000, kR: 28500, cF: 3150, cR: 2850, arbF: 17000, arbR: 11000, torque: [[600, 140], [1500, 205], [2300, 310], [3000, 410], [4500, 400], [5500, 370], [6500, 340], [7100, 220], [7400, 0]],
  gears: [-3.5, 0, 3.5, 1.89, 1.32, 1.03, 0.79, 0.68], final: 4.11, redline: 7000, engI: 0.2, brake: 3100, brakeBias: 0.66, lsdPre: 30, lsdK: 0.12, cdA: 0.72, turbo: true, centrePre: 100, centreK: 0.45 };
// Мотор за задньою віссю: зад тягне й заноситься маятником, перед легкий
CARS.p911 = { name: 'Porsche 911 Carrera RS, 1995', drive: 'rwd', mass: 1310, inertia: [1750, 1950, 500], a: 1.39, b: 0.882, track: 1.45, cg: 0.47, r: 0.32, half: [0.87, 2.1],
  kF: 23000, kR: 35000, cF: 2500, cR: 3500, arbF: 15000, arbR: 11000, torque: [[600, 170], [1500, 235], [2500, 285], [3500, 315], [5400, 355], [6500, 325], [6900, 280], [7200, 0]],
  gears: [-3.15, 0, 3.15, 2.0, 1.52, 1.22, 1.0, 0.82], final: 3.44, redline: 6800, engI: 0.15, brake: 2700, brakeBias: 0.55, lsdPre: 110, lsdK: 0.4, cdA: 0.68, rear: 1.2 };
const G = 9.81;
// Аркадна поступка: поки машина не в заносі, шини на втоптаному снігу тримають краще, ніж насправді. Ручник вимикає її разом з електронікою, замети лишаються важкими
const EASE = 0.42;
const S1 = {}, S2 = {};
// Скільки снігу лишається під колесом: тонкий шар ущільнюється, товстий продавлюється майже до землі
const crust = (d, frac) => 0.13 * (1 - Math.exp(-d * (1 - frac) / 0.13));
const firm = (x, z, frac) => { surface(x, z, S2); return S2.h - S2.depth + crust(S2.depth, frac); };

// Нормована крива шини: 1 на піку (s=1), плавний спад у повному ковзанні
function tyreCurve(s, fall) { return s < 1 ? Math.sin(1.5708 * Math.pow(s, 0.8) * (1 - 0.0 * s)) : 1 - fall * (1 - Math.exp(-(s - 1) * 0.45)); }

export class Vehicle {
  constructor(spec) { this.setSpec(spec); this.obstacles = () => []; this.assist = { abs: true, asc: false, esp: true }; this.auto = true; this.reset(0); }
  setSpec(spec) {
    this.spec = spec;
    const L = spec.a + spec.b, t = spec.track / 2, W = spec.mass * G;
    this.wheels = [[t, spec.a, 1], [-t, spec.a, 1], [t, -spec.b, 0], [-t, -spec.b, 0]].map(([x, z, front]) => {
      const load = W * (front ? spec.b : spec.a) / L / 2, k = front ? spec.kF : spec.kR;
      return { x, z, front: !!front, k, c: front ? spec.cF : spec.cR, L0: (spec.strut ?? 0.2) + load / k, load0: load, comp: load / k, w: 0, rot: 0, steer: 0,
        load, fx: 0, fy: 0, slip: 0, kap: 0, tanA: 0, sink: 0, depth: 0, ice: 0, y: 0, contact: true, cx: 0, cy: 0, cz: 0, vlat: 0, vlong: 0, dig: 0, frac: 0.7 };
    });
  }
  reset(z, u = -1.68, turn = 0) { this.place(toWorldX(u, z), z, Math.atan(roadDX(z)) + turn); }
  place(x, z, yaw) { this.winch = this.route = null; this.planes ??= [];
    this.p = [0, 0, 0]; this.v = [0, 0, 0]; this.o = [0, 0, 0]; // o — кутова швидкість у світі
    this.q = [0, 0, 0, 1];
    this.p[0] = x; this.p[2] = z;
    this.p[1] = surface(x, z, S1).h - S1.depth * 0.6 + this.spec.cg + 0.03;
    this.q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    this.rpmW = 80; this.gear = 2; this.clutch = 0; this.shiftT = 0; this.steer = 0; this.stuck = 0; this.hit = 0; this.acc = [0, 0, 0]; this.belly = 0; this.load = 0; this.reverseWish = 0; this.limiter = false; this.boost = 0; this.plow = 0; this.trod = 1; this.rock = 0; this.swings = 0; this.rockDir = 0; this.rockT = 9; this.air = 0; this.jump = null; this.drift = 0; this.wish = 0; this.held = 0; this.lean = 0; this.hold = 0; this.mu = 0.5;
    for (const w of this.wheels) { w.w = 0; w.comp = w.load0 / w.k; w.dig = 0; }
    this.basis();
  }
  basis() {
    const [x, y, z, w] = this.q;
    this.R = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)];   // локальна вісь x (вліво)
    this.U = [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)];   // вгору
    this.F = [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];   // вперед
  }
  toWorld(x, y, z, o = [0, 0, 0]) {
    const { R, U, F, p } = this;
    for (let i = 0; i < 3; i++) o[i] = p[i] + R[i] * x + U[i] * y + F[i] * z;
    return o;
  }
  velAt(r, o = [0, 0, 0]) {
    const w = this.o, v = this.v;
    o[0] = v[0] + w[1] * r[2] - w[2] * r[1]; o[1] = v[1] + w[2] * r[0] - w[0] * r[2]; o[2] = v[2] + w[0] * r[1] - w[1] * r[0];
    return o;
  }
  addForce(r, f) {
    const { Fo, To } = this;
    for (let i = 0; i < 3; i++) Fo[i] += f[i];
    To[0] += r[1] * f[2] - r[2] * f[1]; To[1] += r[2] * f[0] - r[0] * f[2]; To[2] += r[0] * f[1] - r[1] * f[0];
  }
  engineTorque(rpm) {
    const t = this.spec.torque;
    if (rpm <= t[0][0]) return t[0][1];
    for (let i = 1; i < t.length; i++) if (rpm < t[i][0]) return lerp(t[i - 1][1], t[i][1], (rpm - t[i - 1][0]) / (t[i][0] - t[i - 1][0]));
    return 0;
  }
  get speed() { return this.v[0] * this.F[0] + this.v[1] * this.F[1] + this.v[2] * this.F[2]; }
  get rpm() { return this.rpmW * 9.5493; }

  shift(d) { const g = clamp(this.gear + d, 0, this.spec.gears.length - 1); if (g !== this.gear) { this.gear = g; this.shiftT = 0.32; this.cool = 1.1; } }

  // Керування: throttle, brake 0..1, handbrake 0..1, steer -1..1 (вліво +)
  update(dt, input) {
    const n = Math.max(1, Math.round(dt * 600)), h = dt / n;
    const v0 = [...this.v];
    this.hit *= Math.exp(-dt * 6);
    this.control(dt, input);
    for (let i = 0; i < n; i++) this.step(h);
    this.tread(dt); this.rocking(dt);
    if (this.wheels.some((w) => w.contact)) { if (this.air > 0.28) this.jump = { t: this.air, d: Math.hypot(this.p[0] - this.air0[0], this.p[2] - this.air0[2]) }; this.air = 0; } else { if (!this.air) this.air0 = [...this.p]; this.air = (this.air ?? 0) + dt; }
    for (let i = 0; i < 3; i++) this.acc[i] = lerp(this.acc[i], (this.v[i] - v0[i]) / dt, 1 - Math.exp(-dt * 14));
    const moving = Math.hypot(...this.v);
    this.stuck = this.throttle > 0.4 && moving < 0.7 ? this.stuck + dt : Math.max(0, this.stuck - dt * 3);
  }
  // Розгойдування: кожен хід вперед-назад утрамбовує сніг під колесами й відсуває його від кузова.
  // rock (0..1) — наскільки машина вже розгойдана; кілька ходів, і замет відпускає.
  rocking(dt) {
    const sp = Math.hypot(this.v[0], this.v[2]), dir = this.shiftT > 0 || this.throttle < 0.12 || this.gear === 1 ? 0 : this.gear === 0 ? -1 : 1;
    let deep = 0; for (const w of this.wheels) if (w.contact) deep += w.depth / 4;
    this.bogged = sp < 2.2 && (deep > 0.07 || this.plow > 0.02); this.rockT += dt;
    if (dir && dir !== this.rockDir) {
      if (this.rockDir && this.bogged && this.rockT > 0.35) { this.rock = Math.min(1, this.rock + 0.24); this.swings++; }
      this.rockDir = dir; this.rockT = 0;
    }
    // Утрамбоване тримається, поки машина ще борсається, а на ходу швидко минає
    if (this.rockT > 5 || sp > 4) this.rock = Math.max(0, this.rock - dt * (sp > 4 ? 0.6 : 0.2)); if (this.rock === 0) this.swings = 0;
  }
  // Слід у снігу: колеса лишають колію, бампер і днище зрізають вал і розкидають його в боки
  tread(dt) {
    const v = this.v, sp = Math.hypot(v[0], v[2]); if (sp < 0.15) return;
    this.trod += sp * dt; if (this.trod < 0.07) return; this.trod = 0;
    const dx = v[0] / sp, dz = v[2] / sp, { R, F } = this;
    for (const w of this.wheels) {
      if (!w.contact || w.sink < 0.012) continue;
      const x = w.cx - dx * 0.2, z = w.cz - dz * 0.2; let d = 0;
      for (const o of [-0.1, 0, 0.1]) d += press(x + R[0] * o, z + R[2] * o, w.cy + (o ? 0.012 : 0), 1);
      if (d > 0.09) for (const o of [-0.29, 0.29]) pile(x + R[0] * o, z + R[2] * o, Math.min(d * 0.05, 0.03));
    }
    const P = [0, 0, 0], low = -this.spec.cg + (this.spec.clear ?? 0.16) + 0.09;
    for (const [z0, on] of [[2.0, this.speed > 0], [-1.95, this.speed < 0]]) if (on) {
      let gone = 0;
      for (let o = -0.8; o <= 0.81; o += 0.1) { this.toWorld(o, low, z0, P); gone += press(P[0], P[2], P[1], 0.45); }
      if (gone > 0.12) for (const o of [-1.02, -1.18, 1.02, 1.18]) { this.toWorld(o, 0, z0 - 0.4, P); pile(P[0], P[2], Math.min(gone * 0.012, 0.035)); }
    }
    // Боком: пороги загрібають так само
    const lat = v[0] * R[0] + v[2] * R[2]; if (Math.abs(lat) > 0.5) for (let o = -1.8; o <= 1.81; o += 0.12) { this.toWorld(Math.sign(lat) * 0.8, low - 0.03, o, P); press(P[0], P[2], P[1], 0.45); }
  }
  control(dt, inp) {
    const v = this.speed, s0 = this.spec;
    let th = inp.throttle, br = inp.brake;
    if (this.auto) {
      // У автоматі «назад» після зупинки вмикає задній хід
      if (this.gear === 0) { [th, br] = [br, th]; if (inp.throttle > 0.1 && v > (this.bogged ? -1.2 : -0.6)) { this.gear = 2; this.shiftT = this.bogged ? 0.16 : 0.3; } }
      else if (inp.brake > 0.1 && inp.throttle < 0.05 && v < (this.bogged ? 1.2 : 0.5)) { this.reverseWish += dt; if (this.reverseWish > (this.bogged ? 0.08 : 0.25)) { this.gear = 0; this.shiftT = this.bogged ? 0.18 : 0.35; this.reverseWish = 0; } }
      else this.reverseWish = 0;
      this.cool = Math.max(0, (this.cool ?? 0) - dt);
      if (this.gear >= 2 && this.cool <= 0) {
        const sh = this.spec.shiftUp ?? 1, up = lerp(2300, 6100, Math.pow(th, 1.5)) * sh, down = lerp(1150, 2900, th * th) * sh;
        // Перемикаємось за швидкістю кузова: буксування не змушує коробку стрибати
        const rpmAt = (g) => Math.abs(v) / this.spec.r * this.spec.gears[g] * this.spec.final * 9.55;
        if (rpmAt(this.gear) > up && this.gear < this.spec.gears.length - 1) this.shift(1);
        else if (this.gear > 2 && rpmAt(this.gear) < down && rpmAt(this.gear - 1) < up * 0.86 && this.rpm < 4200 * sh) this.shift(-1);
        else if (this.rpm > lerp(3300, 6000, th * th) * sh && this.rpm > rpmAt(this.gear) * 1.35 && this.gear < 4 && v > 1.5) this.shift(1); // буксує: вища передача чіпляється краще
      }
    }
    if ((this.assist.asc || s0.tc && this.drift < 0.3) && this.gear > 1) {
      let s = 0; for (const w of this.wheels) if (w.driven) s = Math.max(s, w.w * this.spec.r - Math.max(v, 0));
      this.ascCut = lerp(this.ascCut ?? 1, clamp(1 - (s - 0.9) * 0.55, 0.12, 1), 1 - Math.exp(-dt * 12));
      th *= this.ascCut;
    }
    this.gasWish = Math.max(inp.throttle, this.gear === 0 ? inp.brake : 0);
    this.ascOn = this.assist.asc && (this.ascCut ?? 1) < 0.8;
    if (this.spec.top) th *= clamp((this.spec.top - Math.abs(v)) * 0.5, 0, 1);
    // Зрив: ручник відпускає електроніку й корму. Далі занос веде slide(): lean (−1..1) каже, наскільки машина лягла в дугу, + ліворуч
    const sp = Math.hypot(this.v[0], this.v[2]), beta = Math.atan2(this.v[0] * this.R[0] + this.v[2] * this.R[2], v), hand = inp.handbrake > 0.3, off = !this.assist.esp, W = clamp(this.wish, -1, 1);
    if (hand && Math.abs(v) > 3 || off && sp > 6 && v > 0 && this.held > 0.22) this.drift = Math.min(1, this.drift + dt * 8); else this.drift = Math.max(this.lean ? Math.min(this.drift, 0.75) : 0, this.drift - dt * 1.6);
    if (this.drift > 0.3 && sp > 4 && v > -2) {
      if (!this.lean) this.lean = W ? Math.sign(W) * 0.05 : Math.abs(beta) > 0.12 ? -Math.sign(beta) * Math.min(0.8, Math.abs(beta) / TUNE.side) : 0; // почався занос: куди тиснуть або куди вже веде
      const t = Math.sign(this.lean), k = W * t, to = k > 0 ? W : k < 0 && off ? W : 0, rate = k > 0 ? 2.6 : k < 0 ? 3.2 : inp.throttle > 0.25 || hand ? 1.1 : 2.4; // у поворот — глибше, відпустив — машина сама випрямляється, назустріч — швидко вирівнює, а без стабілізації перекладає
      this.lean += clamp(to - this.lean, -rate * dt, rate * dt); if (to === 0 && this.lean * t < 0.03) { if (Math.abs(beta) > 0.07) this.lean = 0.03 * t; else { this.lean = 0; this.drift = Math.min(this.drift, 0.2); } } // вирівнялась — далі звичайна їзда
    } else this.lean = 0;
    this.throttle = th; this.brake = br; this.hand = inp.handbrake;
    this.boost += (th * clamp((this.rpm - 1500) / 1300, 0, 1) - this.boost) * (1 - Math.exp(-dt * (th > this.boost ? 2.6 : 7)));
    this.steer = inp.steer * (s0.lock ?? 0.6); // рад на колесах, максимум ~34°
    this.shiftT = Math.max(0, this.shiftT - dt);
  }
  step(dt) {
    const s = this.spec, W = this.wheels;
    this.Fo = [0, -s.mass * G, 0]; this.To = [0, 0, 0];
    this.basis();
    const { R, U, F, p } = this;
    const L = s.a + s.b, st = this.steer;
    const base = Math.abs(st) > 1e-3 ? L / Math.tan(Math.abs(st)) : 1e6;
    const inner = Math.atan(L / (base - s.track / 2)), outer = Math.atan(L / (base + s.track / 2));

    const loosen = (1 - 0.75 * this.rock) * (s.float ?? 1), strut = s.strut ?? 0.2;
    // --- Підвіска й шини
    for (const w of W) {
      w.steer = w.front ? (st >= 0 ? (w.x > 0 ? inner : outer) : (w.x > 0 ? -outer : -inner)) : 0;
      const ay = -s.cg + s.r + strut; // верхня точка ходу підвіски відносно ЦМ
      const at = this.toWorld(w.x, ay, w.z);
      surface(at[0], at[2], S1);
      // Колесо відчуває не видимий сніг, а те, що лишилося під ним після продавлювання
      const frac = w.frac += (clamp(0.62 + 0.12 * (w.load / 3600) - 0.005 * Math.hypot(this.v[0], this.v[2]), 0.5, 0.88) - w.frac) * Math.min(1, dt * 12);
      const slopeX = (firm(at[0] + 0.2, at[2], frac) - firm(at[0] - 0.2, at[2], frac)) / 0.4;
      const slopeZ = (firm(at[0], at[2] + 0.2, frac) - firm(at[0], at[2] - 0.2, frac)) / 0.4;
      const nl = 1 / Math.hypot(slopeX, 1, slopeZ), n = [-slopeX * nl, nl, -slopeZ * nl];
      w.depth = S1.depth; w.ice = S1.ice; w.rut = S1.rut; w.off = Math.abs(S1.s) > 3.6;
      // Просідання: залежить від навантаження; буксуюче колесо закопується, швидке — «спливає»
      const vh = Math.hypot(this.v[0], this.v[2]);
      const spin = Math.abs(w.w * s.r - w.vlong);
      const digRate = w.depth > 0.12 && w.contact ? clamp((spin - 2) * 0.05, 0, 0.35) : 0;
      w.dig = clamp(w.dig + (digRate - 0.5 * vh * (w.dig)) * dt, 0, 0.12);
      w.sink = Math.min(w.depth, w.depth - crust(w.depth, frac) + w.dig);
      const ground = S1.h - w.sink;
      const dist = (at[1] - ground) * n[1] / Math.max(0.3, U[1] * n[1] + (U[0] * n[0] + U[2] * n[2]) * 1);
      let comp = w.L0 - (dist - s.r);
      const compV = (comp - w.comp) / dt; w.comp = comp;
      w.hub = clamp(dist - s.r, -0.02, w.L0);
      if (comp <= 0) { w.load = 0; w.contact = false; w.fx = w.fy = 0; continue; }
      w.contact = true;
      const other = W[(w.front ? 0 : 2) + (w.x > 0 ? 1 : 0)];
      const arb = (w.front ? s.arbF : s.arbR) * (comp - Math.max(0, other.comp));
      let N = w.k * comp + clamp(compV, -3, 3) * w.c * (compV > 0 ? 0.75 : 1.15) + arb;
      const bump = comp - (w.L0 - 0.035); if (bump > 0) N += 260000 * bump * (compV > 0 ? 1 : 0.2); // відбійник підвіски гумовий: удар приймає, а назад майже не віддає, інакше машину підкидає
      N = clamp(N, 0, 32000); w.load = N;

      const cp = [at[0] - U[0] * (dist), at[1] - U[1] * (dist), at[2] - U[2] * (dist)];
      const r = [cp[0] - p[0], cp[1] - p[1], cp[2] - p[2]];
      const vc = this.velAt(r);
      // Напрямки шини в площині дороги
      const cs = Math.cos(w.steer), sn = Math.sin(w.steer);
      let f = [F[0] * cs + R[0] * sn, F[1] * cs + R[1] * sn, F[2] * cs + R[2] * sn];
      const fn = f[0] * n[0] + f[1] * n[1] + f[2] * n[2];
      f = f.map((c, i) => c - fn * n[i]); const fl = 1 / Math.hypot(...f); f = f.map((c) => c * fl);
      const l = [n[1] * f[2] - n[2] * f[1], n[2] * f[0] - n[0] * f[2], n[0] * f[1] - n[1] * f[0]]; // вліво
      const vx = vc[0] * f[0] + vc[1] * f[1] + vc[2] * f[2], vy = vc[0] * l[0] + vc[1] * l[1] + vc[2] * l[2];
      w.vlong = vx; w.vlat = vy;
      // Зчеплення: накатана колія слизька, лід — дуже, пухкий сніг дає шині «зачепитись»
      const loose = smooth(0.03, 0.16, w.depth);
      const bare = S1.bare ?? 0, mud = S1.mud ?? 0; let mu = lerp(0.44, 0.46, loose); mu = lerp(mu, 0.5, mud); mu = lerp(mu, lerp(0.66, 0.84, S1.dry ?? 0), bare); // суха траса тримає майже як улітку
      mu = lerp(mu, s.grip ? 0.33 : 0.25, w.ice); if (s.grip) mu *= lerp(s.grip, 1.12, bare); if (s.loose) mu *= lerp(s.loose, 1.06, bare); if (s.calm) mu *= lerp(lerp(s.calm, 1.1, bare), 1, this.drift); mu *= 1 + EASE * (s.grip || s.calm || s.loose ? 0.4 : 1) * (1 - 0.55 * bare) * (1 - loose) * (1 - 0.5 * w.ice) * (1 - this.drift); w.bare = bare; w.mud = mud; w.dry = S1.dry ?? 0; if (!w.front) mu *= lerp(s.rear ?? 1.13, (s.rear ?? 1.13) * (s.esp ? 0.7 : 0.94), this.drift); this.mu += (mu - this.mu) * Math.min(1, dt * 3); // шиповані шини; корма тримається трохи краще за ніс
      mu *= (1 - 0.06 * (N / 3600 - 1)) * (1 + 0.45 * this.rock * smooth(0.02, 0.1, w.depth));
      const kp = lerp(0.11, 0.24, loose), ap = lerp(0.13, 0.22, loose) * (s.ang ?? 1), fall = lerp(lerp(0.12, 0.02, loose), 0.24, w.ice);
      const D = Math.max(Math.abs(vx), 0.6);
      const tK = (w.w * s.r - vx) / D, tA = -vy / D;
      // Довжина релаксації: сила наростає не миттєво, а за частину оберту
      const rel = Math.min(1, dt * Math.max(Math.abs(vx), 3) / 0.28);
      w.kap += (tK - w.kap) * Math.min(1, rel * 2.2); w.tanA += (tA - w.tanA) * rel;
      const a = w.kap / kp, b = w.tanA / ap, sl = Math.hypot(a, b);
      w.slip = sl;
      const c = sl > 1e-5 ? mu * N * tyreCurve(sl, fall) / sl : 0;
      let fx = c * a, fy = c * b;
      w.tyreFx = fx; w.dFx = mu * N * 1.4 / kp * s.r / D;
      // Опір снігу: шина пхає перед собою вал, тим більше, чим глибше просіла
      const sk = Math.max(0, w.sink - 0.015);
      const plow = 4300 * Math.pow(sk, 1.25) * (1 + 0.035 * Math.min(vh, 32)) * loosen;
      const sat = Math.min(1, Math.hypot(vx, vy) / 0.35);
      const vt = Math.hypot(vx, vy) + 1e-4;
      fx -= (plow * 0.95 + 0.014 * N) * sat * vx / vt;
      fy -= plow * 2.3 * sat * vy / vt; // боком сніг тримає сильніше
      w.fx = fx; w.fy = fy;
      this.addForce(r, [n[0] * N + f[0] * fx + l[0] * fy, n[1] * N + f[1] * fx + l[1] * fy, n[2] * N + f[2] * fx + l[2] * fy]);
      w.cx = cp[0]; w.cy = ground; w.cz = cp[2];
    }

    this.driveline(dt);
    this.body(dt);
    if (s.esp) this.stabilize(); this.steadyUp();
    if (this.winch) this.pull(dt);

    // --- Інтегрування
    const v = this.v, spd = Math.hypot(...v), dr = 0.5 * 1.29 * s.cdA * spd;
    for (let i = 0; i < 3; i++) this.v[i] += (this.Fo[i] - dr * v[i]) / s.mass * dt;
    const I = s.inertia, T = this.To, o = this.o;
    const tl = [dot(T, R), dot(T, U), dot(T, F)], ol = [dot(o, R), dot(o, U), dot(o, F)];
    ol[0] += (tl[0] - (I[2] - I[1]) * ol[1] * ol[2]) / I[0] * dt;
    ol[1] += (tl[1] - (I[0] - I[2]) * ol[2] * ol[0]) / I[1] * dt;
    ol[2] += (tl[2] - (I[1] - I[0]) * ol[0] * ol[1]) / I[2] * dt;
    for (let i = 0; i < 3; i++) o[i] = R[i] * ol[0] + U[i] * ol[1] + F[i] * ol[2];
    for (let i = 0; i < 3; i++) p[i] += this.v[i] * dt;
    const q = this.q, [qx, qy, qz, qw] = q, hx = o[0] * dt / 2, hy = o[1] * dt / 2, hz = o[2] * dt / 2;
    q[0] += hx * qw + hy * qz - hz * qy; q[1] += hy * qw + hz * qx - hx * qz; q[2] += hz * qw + hx * qy - hy * qx; q[3] += -hx * qx - hy * qy - hz * qz;
    const ql = 1 / Math.hypot(...q); for (let i = 0; i < 4; i++) q[i] *= ql;
  }

  // Стабілізація джипа: пригальмовує потрібне колесо, щоб машина повертала саме туди, куди дивляться колеса
  stabilize() {
    const { R, F, U, spec: s } = this, v = this.speed; let on = 0; for (const w of this.wheels) if (w.contact) on += 0.25; if (on < 0.5 || Math.abs(v) < 2.5) return;
    const lat = this.v[0] * R[0] + this.v[2] * R[2], lim = 5.2 / Math.abs(v), want = clamp(v * Math.tan(this.steer) / (s.a + s.b), -lim, lim), yaw = this.o[1];
    const M = clamp((want - yaw) * 15000 + Math.atan2(lat, Math.abs(v)) * Math.sign(v) * 22000, -9000, 9000) * on * s.esp * (1 - this.drift) * clamp((Math.abs(v) - 2.5) / 3, 0, 1);
    const roll = -R[1], rate = this.o[0] * F[0] + this.o[1] * F[1] + this.o[2] * F[2], T = Math.abs(roll) > 0.3 ? clamp(roll * 9000 - rate * 2600, -9000, 9000) : 0; // на межі перекидання система підхоплює
    for (let i = 0; i < 3; i++) this.To[i] += U[i] * M + F[i] * T;
  }
  // Занос вільний до ~32°, далі водій і диференціали ловлять корму: машина йде боком, а не крутиться дзиґою. У ралійної (steady) хапка міцніша.
  // На великій швидкості корпус гасить рискання, а на межі перекидання підхоплює крен
  steadyUp() {
    const { R, U, F, spec: s } = this, v = this.speed; let on = 0; for (const w of this.wheels) if (w.contact) on += 0.25; 
    const roll = -R[1], rate = this.o[0] * F[0] + this.o[1] * F[1] + this.o[2] * F[2], sp = Math.hypot(this.v[0], this.v[2]); // межа перекидання: масу тримає земля, доки машина не стала на бік
    if (!s.esp && sp > 4 && U[1] > 0.1 && Math.abs(roll) > 0.22) { const T = clamp((Math.abs(roll) - 0.22) * Math.sign(roll) * 42000 - rate * 6500, -20000, 20000) * s.mass / 1500 * Math.max(on, 0.35); for (let i = 0; i < 3; i++) this.To[i] += F[i] * T; }
    if (on < 0.5) return; if (v < 4) return this.slide(sp, on);
    const m = s.mass / 1090, b = Math.atan2(this.v[0] * R[0] + this.v[2] * R[2], v), x = Math.abs(b) - 0.55, g = clamp((v - 4) / 5, 0, 1) * on * m, k = (s.steady ?? 1.15) * g, y = this.o[1];
    let M = s.steady ? -y * 700 * k : 0; if (x > 0) M += (Math.sign(b) * Math.min(x, 0.6) * 16000 - y * 2600) * k; if (this.hand > 0.3) M *= 0.45; M -= y * 8000 * m * on * smooth(24, 50, v) * (1 - this.drift);
    // Поворот на швидкості: ніс іде туди, куди дивиться кермо, а бічна сила не дає машині пливти назовні. Діє, доки її не зірвали ручником
    const help = this.help(v) * on, cap = (0.85 * this.mu * 9.81 + help) / v, want = clamp(v * Math.tan(this.steer) / (s.a + s.b), -cap, cap), turn = Math.max(smooth(0.02, 0.12, Math.abs(want)), 0.4 * smooth(0.2, 0.08, Math.abs(b)) * smooth(8, 14, v)); // і на прямій: відпустив кермо — машина одразу заспокоюється
    if (help > 0) { M += clamp((want - y) * 6, -7, 7) * s.inertia[1] * help / 8 * turn; const lat = this.v[0] * R[0] + this.v[2] * R[2], f = clamp(-lat * 7, -help, help) * s.mass * turn; for (const k of [0, 2]) this.Fo[k] += R[k] * f; }
    for (let i = 0; i < 3; i++) this.To[i] += U[i] * M;
    this.slide(sp, on);
  }
  // Дрифт, яким легко керувати на будь-якій швидкості, як у NFS і Forza: кермо задає не силу, а саму дугу й кут, а решту робить машина.
  // Рахуємо, скільки сили вже дали шини, і докладаємо лише різницю, тож занос однаковий на снігу й на асфальті, і дзиґою машина не йде.
  // Клавіша в поворот — глибше й крутіше, відпустив — вирівнюється, гальмо й ручник скидають швидкість, не зриваючи дуги
  slide(sp, on) {
    const L = this.lean, A = Math.abs(L), k = this.hold = smooth(0.2, 0.5, this.drift) * smooth(3, 6, sp) * on * (L ? 1 : 0); if (k < 0.01) return;
    const { U, R, F, v, spec: s } = this, m = s.mass, I = s.inertia[1], b = Math.atan2(v[0] * R[0] + v[2] * R[2], v[0] * F[0] + v[2] * F[2]), hand = this.hand > 0.3, nx = v[2] / sp, nz = -v[0] / sp; // n — ліворуч від напрямку руху
    const a = L * Math.min(9.2, sp * sp / 9), top = lerp(34, 16 + 5 * smooth(0.82, 1, this.throttle), Math.pow(A, 1.5)), go = hand ? -4 : this.brake > 0.1 ? -2 - 5 * this.brake : this.throttle > 0.25 ? clamp((top - sp) * 0.6, -2.6, 2.8) : -2.2; // газ тягне дугу, зайва швидкість поволі стирається об дорогу
    const Fn = this.Fo[0] * nx + this.Fo[2] * nz, Ft = (this.Fo[0] * v[0] + this.Fo[2] * v[2]) / sp, dn = clamp(m * a - Fn, -12 * m, 12 * m) * k, df = clamp(m * go - Ft, -7 * m, 7 * m) * k;
    this.Fo[0] += nx * dn + v[0] / sp * df; this.Fo[2] += nz * dn + v[2] / sp * df;
    const best = Math.sign(L) * TUNE.side * Math.pow(Math.min(1, A * 1.7), 0.8) * (hand ? 1.25 : 1) * lerp(1, 0.75, smooth(28, 55, sp)), yaw = a / sp + clamp((best + b) * 3.2, -2.4, 2.4), T = this.To[0] * U[0] + this.To[1] * U[1] + this.To[2] * U[2], q = clamp(I * clamp((yaw - this.o[1]) * 8, -14, 14) - T, -18 * I, 18 * I) * k;
    for (let i = 0; i < 3; i++) this.To[i] += U[i] * q;
  }
  // Скільки допомоги зараз: у глибокому снігу, на льоду й на дуже великій швидкості менше, у заносі від ручника жодної
  help(v = this.speed) { let d = 0, ice = 0; for (const w of this.wheels) { d += w.depth / 4; ice += w.ice / 4; } return TUNE.bite * clamp(1 - 2 * this.drift, 0, 1) * smooth(3, 7, v) * lerp(0.6, 1, smooth(7, 14, v)) * lerp(1, 0.3, smooth(28, 58, v)) * (1 - 0.7 * smooth(0.1, 0.3, d)) * (1 - 0.5 * ice); }
  // Лебідка: трос від переднього бампера до дерева чи стовпа
  pull(dt) {
    const w = this.winch, h = this.toWorld(0, -this.spec.cg + 0.62, this.spec.half?.[1] ?? 2.15), d = [w.x - h[0], w.y - h[1], w.z - h[2]], l = Math.hypot(...d); w.hook = h; w.t = (w.t ?? 0) + dt;
    if (l < 1.7 || l > 60) { this.winch = null; return; } if (w.t < 0.7) return; // трос натягується
    const r = [h[0] - this.p[0], h[1] - this.p[1], h[2] - this.p[2]], v = this.velAt(r), in_ = (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / l, f = clamp((1.7 - in_) * 26000, 0, 21000); this.addForce(r, d.map((q) => q / l * f));
  }
  driveline(dt) {
    const s = this.spec, W = this.wheels, Iw = 1.15, awd = s.drive === 'awd';
    const drv = awd ? W : [W[2], W[3]];
    const ratio = s.gears[this.gear] * s.final;
    const rpm = this.rpm;
    // Двигун
    this.limiter = rpm > s.redline || (this.limiter && rpm > s.redline - 180);
    const thr = this.limiter ? 0 : this.throttle * (this.shiftT > 0 && this.gear > 1 ? 0.12 : 1);
    const idle = clamp((820 - rpm) / 260, 0, 1);
    const fric = 16 + 0.0062 * rpm;
    const Tmax = this.engineTorque(rpm) * (s.turbo ? lerp(0.6, 1, this.boost) : 1);
    let Te = Math.max(thr, idle * 0.55) * (Tmax + fric) - fric;
    let load = 0;
    if (ratio !== 0) {
      const wd = drv.reduce((a, w) => a + w.w, 0) / drv.length * ratio;
      const Id = drv.length * Iw / (ratio * ratio);
      // Зчеплення (в автоматі — плавне, як гідротрансформатор)
      let eng = this.shiftT > 0 ? 0 : clamp((rpm - 780) / 1100, 0, 1);
      if (Math.abs(wd) * 9.55 > 1050 && this.shiftT <= 0) eng = 1;
      this.clutch += clamp(eng - this.clutch, -dt * 14, dt * 5);
      const want = (this.rpmW - wd) / (dt * (1 / s.engI + 1 / Id)) * 0.8;
      const hold = (s.hold ??= Math.max(330, 1.3 * Math.max(...s.torque.map((q) => q[1])))) * this.clutch; load = clamp(want, -hold, hold); // зчеплення мусить тримати свій мотор
    }
    this.load = load;
    this.rpmW = Math.max(30, this.rpmW + (Te - load) / s.engI * dt);
    // Диференціали: обмежені моменти блокування
    const Taxle = load * ratio * 0.92;
    const tq = [0, 0, 0, 0];
    const lock = (i, j, T, pre, k) => {
      const m = clamp((W[i].w - W[j].w) * Iw / (2 * dt) * 0.8, -(pre + k * Math.abs(T)), pre + k * Math.abs(T));
      tq[i] += T / 2 - m; tq[j] += T / 2 + m;
    };
    if (awd) {
      const d = (W[0].w + W[1].w - W[2].w - W[3].w) / 2;
      const cap = s.centrePre + s.centreK * Math.abs(Taxle);
      const m = clamp(d * Iw / dt * 0.8, -cap, cap);
      lock(0, 1, Taxle / 2 - m, 10, 0.05); lock(2, 3, Taxle / 2 + m, s.lsdPre, s.lsdK);
    } else lock(2, 3, Taxle, s.lsdPre, s.lsdK);

    W.forEach((w, i) => {
      w.driven = awd || i > 1;
      let Tb = this.brake * s.brake * (w.front ? s.brakeBias : 1 - s.brakeBias);
      if (this.assist.abs && Tb > 0 && Math.abs(w.vlong) > 1.6) {
        const k = (w.w * s.r - w.vlong) / Math.abs(w.vlong) * Math.sign(w.vlong);
        w.absM = clamp((w.absM ?? 1) + (k < -0.16 ? -28 : 9) * dt, 0.04, 1); Tb *= w.absM;
        this.absOn = w.absM < 0.9;
      } else w.absM = 1;
      if (!w.front) Tb += this.hand * 1500;
      const fx = w.contact ? w.tyreFx : 0, k = w.contact ? w.dFx : 0;
      const nw = w.w + dt * (tq[i] - fx * s.r) / Iw / (1 + dt * k * s.r / Iw * 0.5);
      const db = dt * (Tb + 3) / Iw;
      w.w = Math.abs(nw) <= db ? 0 : nw - Math.sign(nw) * db;
      w.rot += w.w * dt;
    });
    if (!this.brake) this.absOn = false;
  }

  // Днище, бампери й дах у снігу та об землю; дерева, стовпи, паркани
  body() {
    const s = this.spec, y0 = -s.cg + (s.clear ?? 0.16), fl = s.float ?? 1;
    let belly = 0, plow = 0;
    for (const [bx, by, bz, area] of BODY) {
      const P = this.toWorld(bx, by === 0 ? y0 : by, bz);
      surface(P[0], P[2], S1);
      const pen = S1.h - P[1]; if (pen <= 0) continue;
      const r = [P[0] - this.p[0], P[1] - this.p[1], P[2] - this.p[2]], v = this.velAt(r), sp = Math.hypot(...v) + 1e-3;
      const hard = pen - S1.depth;
      // Пухкий сніг під днищем ущільнюється: трохи тримає вагу й гальмує
      const soft = Math.min(pen, S1.depth);
      let N = area * soft * 3200 * (1 + soft * 7) * (1 - 0.65 * this.rock), drag = area * soft * (2600 + 260 * sp) * (1 - 0.75 * this.rock) * fl;
      if (v[1] < 0) N -= v[1] * area * soft * 6000;
      if (hard > 0) { N += hard * 90000 * (v[1] > 0 ? 0.35 : 1) - Math.min(0, v[1]) * 5000; drag += 0.35 * N; }
      N = Math.min(N, 40000);
      const sat = Math.min(1, sp / 0.4) * drag / sp;
      this.addForce(r, [-v[0] * sat, N - v[1] * sat * 0.3, -v[2] * sat]);
      belly += drag * sat / (drag + 1) * sp;
    }
    // Кузов як плуг: щоб іти крізь сніг, треба його розштовхати. Опір = зрізаний переріз × (міцність + ρ·v²),
    // тому на швидкості замет б'є важко й з'їдає хід, а повільно машина просто грузне.
    for (const [bx, bz, nx, nz, width] of EDGE) {
      const P = this.toWorld(bx, -s.cg + (s.clear ?? 0.16) + 0.06, bz); surface(P[0], P[2], S1);
      const pen = Math.min(S1.h - P[1], S1.depth, 0.85); if (pen <= 0.01) continue;
      const r = [P[0] - this.p[0], P[1] + pen * 0.4 - this.p[1], P[2] - this.p[2]], v = this.velAt(r), { R, F } = this;
      const n = [R[0] * nx + F[0] * nz, R[1] * nx + F[1] * nz, R[2] * nx + F[2] * nz], vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2]; if (vn <= 0) continue;
      const f = Math.min(width * pen * (3600 * Math.min(1, vn / 0.4) + 125 * vn * vn), 14000) * (1 - 0.75 * this.rock) * (0.5 + 0.5 * fl);
      const side = r[0] * R[0] + r[2] * R[2], ease = side * 0.6 * nz * nz; r[0] -= R[0] * ease; r[2] -= R[2] * ease; // край бампера в снігу гальмує, але не вириває кермо з рук
      this.addForce(r, [-n[0] * f, -n[1] * f, -n[2] * f]); plow += f * vn;
    }
    this.belly = belly; this.plow += (plow / 60000 - this.plow) * 0.02;
    for (const c of this.obstacles(this.p[0], this.p[2])) this.collide(c); if (this.planes.length) this.fence();
  }
  // Довгі рівні стінки (тунель, розділювач, відбійник): площини [nx, nz, d], машина мусить лишатися там, де n·p ≥ d
  fence() {
    const { R, F, p, spec: s } = this, [HX, HZ] = s.half ?? [0.86, 2.2]; for (const [nx, nz, d] of this.planes) for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const r = [R[0] * HX * a + F[0] * HZ * b, 0, R[2] * HX * a + F[2] * HZ * b], pen = d - (nx * (p[0] + r[0]) + nz * (p[2] + r[2])); if (pen <= 0 || pen > 2) continue; p[0] += nx * pen * 0.35; p[2] += nz * pen * 0.35;
      const v = this.velAt(r), vn = v[0] * nx + v[2] * nz; if (vn >= 0) continue; const rn = r[2] * nx - r[0] * nz, j = -vn * 1.12 / (1 / s.mass + rn * rn / s.inertia[1]), vt = -v[0] * nz + v[2] * nx, jt = clamp(-vt * s.mass * 0.3, -0.22 * j, 0.22 * j), jx = nx * j - nz * jt, jz = nz * j + nx * jt; this.v[0] += jx / s.mass; this.v[2] += jz / s.mass; this.o[1] += (r[2] * jx - r[0] * jz) / s.inertia[1]; if (-vn > 0.5) this.hit = Math.max(this.hit, -vn);
    }
  }
  collide([cx, cz, cr, cvx = 0, cvz = 0, onHit, body]) { // body: у того, в кого влучили, є маса й обертання; без нього це стіна або дерево
    const B = body?.c; if (B) { cvx = B.vx ?? 0; cvz = B.vz ?? 0; } // швидкість беремо живу: за один кадр ударів може бути кілька
    const { R, F, p, spec: s } = this, [HX, HZ] = s.half ?? [0.86, 2.2];
    const dx = cx - p[0], dz = cz - p[2];
    if (dx * dx + dz * dz > 9) return;
    const lx = dx * R[0] + dz * R[2], lz = dx * F[0] + dz * F[2];
    const px = clamp(lx, -HX, HX), pz = clamp(lz, -HZ, HZ);
    let nx = px - lx, nz = pz - lz, d = Math.hypot(nx, nz);
    if (d > cr) return;
    if (d < 1e-4) { const ex = HX - Math.abs(lx), ez = HZ - Math.abs(lz); if (ex < ez) { nx = -Math.sign(lx); nz = 0; d = -ex; } else { nx = 0; nz = -Math.sign(lz); d = -ez; } }
    else { nx /= d; nz /= d; }
    const wn = [R[0] * nx + F[0] * nz, 0, R[2] * nx + F[2] * nz], nl = Math.hypot(wn[0], wn[2]); wn[0] /= nl; wn[2] /= nl;
    const r = [R[0] * px + F[0] * pz, 0, R[2] * px + F[2] * pz];
    const X = p[0] + r[0], Z = p[2] + r[2], qx = B ? X - B.p[0] : 0, qz = B ? Z - B.p[2] : 0, w2 = B?.w ?? 0;
    const v = this.velAt(r); v[0] -= cvx + w2 * qz; v[2] -= cvz - w2 * qx; const vn = v[0] * wn[0] + v[2] * wn[2];
    const pen = cr - d;
    const give = body ? 0.12 : 0.3; p[0] += wn[0] * pen * give; p[2] += wn[2] * pen * give;
    if (vn >= 0) return;
    const rn = r[2] * wn[0] - r[0] * wn[2], qn = qz * wn[0] - qx * wn[2], e = body ? clamp(0.32 + 0.025 * vn, 0.06, 0.3) : 0.12, j = -vn * (1 + e) / (1 / s.mass + rn * rn / s.inertia[1] + (body ? 1 / body.m + qn * qn / body.I : 0));
    const t = [-wn[2], 0, wn[0]], vt = v[0] * t[0] + v[2] * t[2], jt = clamp(-vt * s.mass * 0.3, -0.35 * j, 0.35 * j);
    const J = [wn[0] * j + t[0] * jt, 0, wn[2] * j + t[2] * jt];
    this.v[0] += J[0] / s.mass; this.v[2] += J[2] / s.mass;
    this.o[1] += (r[2] * J[0] - r[0] * J[2]) / s.inertia[1];
    this.o[0] += wn[2] * j * 0.00006; this.o[2] -= wn[0] * j * 0.00006;
    onHit?.(-J[0], -J[2], -vn, X, Z);
    if (-vn > 0.5) this.hit = Math.max(this.hit, -vn);
  }
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// x, y (0 = рівень днища), z, площа; дах — для перевертання
const BODY = [
  [0.55, 0, 1.0, 0.7], [-0.55, 0, 1.0, 0.7], [0.55, 0, 0, 0.7], [-0.55, 0, 0, 0.7], [0.55, 0, -1.1, 0.7], [-0.55, 0, -1.1, 0.7],
  [0.55, 0.85, 0.1, 0.7], [-0.55, 0.85, 0.1, 0.7], [0.55, 0.85, -0.9, 0.7], [-0.55, 0.85, -0.9, 0.7],
];
// Периметр кузова: x, z, зовнішня нормаль, ширина ділянки
const EDGE = [
  ...[-0.63, -0.21, 0.21, 0.63].flatMap((x) => [[x, 2.15, 0, 1, 0.42], [x, -2.1, 0, -1, 0.42]]),
  ...[-1.6, -0.5, 0.5, 1.6].flatMap((z) => [[0.85, z, 1, 0, 1.05], [-0.85, z, -1, 0, 1.05]]),
];

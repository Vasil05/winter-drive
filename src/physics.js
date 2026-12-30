// Фізика авто: тверде тіло 6 ступенів свободи, 4 незалежні підвіски,
// шини з комбінованим ковзанням, двигун + зчеплення + коробка + диференціали,
// пухкий сніг (просідання, опір, «сів на днище»).
// Без залежностей: ті самі формули ганяються тестами в tools/test-physics.mjs.
import { surface, press, pile, toWorldX, roadDX } from './road.js';
import { clamp, lerp, smooth } from './noise.js';
import { Rally, feel } from './rally.js';

// Числа справжні. Ще кілька необов'язкових: spool — як швидко розкручується турбіна (менше — довше провалля), rise — з яких обертів рушає під повним газом, even — рушаючи, притримує зчеплення, поки колеса буксують,
// swap — скільки триває перемикання, с, eff — скільки тяги доходить до коліс, sway — як м'яко хилиться кузов, hug — тримання, якщо не за вагою. Вдачу машини (feel у rally.js) пораховано з маси, розваги, приводу й мотора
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
    brake: 2900, brakeBias: 0.66, lsdPre: 25, lsdK: 0.1, cdA: 0.66, turbo: true, spool: 3.4, rise: 2200, tail: 1.03, centrePre: 90, centreK: 0.45,
  },
};
// Ралійна Audi Sport quattro S1 (група B): коротка база, наддув, жорсткі самоблоки, шипи й глибокий протектор (loose — тримає
// на ґрунті, снігу й грязюці), довгий хід підвіски, більший виворот коліс. Керується ковзанням, а не проти нього.
CARS.s1 = { name: 'Audi Sport quattro S1, 1986', drive: 'awd', rally: true, mass: 1090, inertia: [1500, 1650, 420], a: 1.02, b: 1.185, track: 1.56, cg: 0.47, r: 0.315, strut: 0.25, clear: 0.21, half: [0.92, 2.05],
  kF: 27000, kR: 25500, cF: 3300, cR: 3150, arbF: 6500, arbR: 8500, torque: [[600, 110], [2000, 190], [3000, 330], [4200, 450], [5500, 480], [7000, 460], [7800, 410], [8400, 0]],
  gears: [-3.4, 0, 3.5, 2.24, 1.6, 1.2, 0.93], final: 4.3, redline: 8000, shiftUp: 1.18, engI: 0.13, brake: 2700, brakeBias: 0.56, lsdPre: 160, lsdK: 0.5, centrePre: 160, centreK: 0.5, cdA: 0.95, turbo: true, spool: 2, rise: 3800, swap: 0.24, sway: 0.9, loose: 1.42, lock: 0.72, float: 0.6, ang: 1.35, front: 0.45 };
// Audi A8 4.2 quattro: довга, важка, м'яка. Стабілізація (esp) і тяга за потреби: знесла — система вже пригальмувала колесо
CARS.a8 = { name: 'Audi A8 4.2 quattro, 1997', drive: 'awd', mass: 1780, inertia: [3300, 3650, 680], a: 1.27, b: 1.612, track: 1.56, cg: 0.54, r: 0.35, half: [0.94, 2.46], strut: 0.21, clear: 0.17,
  kF: 27000, kR: 23500, cF: 3500, cR: 3200, arbF: 15000, arbR: 8500, torque: [[600, 230], [1500, 330], [2500, 385], [3500, 410], [4500, 395], [5700, 380], [6300, 330], [6900, 0]],
  gears: [-4.0, 0, 3.57, 2.2, 1.51, 1.0, 0.8], final: 3.2, redline: 6500, engI: 0.26, brake: 3500, brakeBias: 0.64, lsdPre: 60, lsdK: 0.2, centrePre: 160, centreK: 0.45, cdA: 0.53, calm: 1.32, tail: 1.08, tc: true, swap: 0.46, eff: 0.83, sway: 1.2 };
CARS.e34 = { name: 'BMW M5 E34 3.8, 1995', drive: 'rwd', mass: 1725, inertia: [2700, 3050, 640], a: 1.33, b: 1.431, track: 1.51, cg: 0.52, r: 0.325, half: [0.88, 2.36],
  kF: 29000, kR: 31000, cF: 3000, cR: 3150, arbF: 16000, arbR: 9500, torque: [[600, 210], [1500, 290], [2500, 330], [3500, 365], [4750, 400], [5800, 385], [6900, 345], [7300, 280], [7600, 0]],
  gears: [-3.75, 0, 4.23, 2.51, 1.67, 1.23, 1.0, 0.83], final: 3.23, redline: 7200, engI: 0.22, brake: 3000, brakeBias: 0.64, lsdPre: 60, lsdK: 0.25, cdA: 0.72 };
CARS.rs2 = { name: 'Audi RS2 Avant, 1995', drive: 'awd', mass: 1595, inertia: [2450, 2750, 610], a: 1.07, b: 1.54, track: 1.47, cg: 0.53, r: 0.305, half: [0.86, 2.27],
  kF: 33000, kR: 28500, cF: 3150, cR: 2850, arbF: 17000, arbR: 11000, torque: [[600, 140], [1500, 205], [2300, 310], [3000, 410], [4500, 400], [5500, 370], [6500, 340], [7100, 220], [7400, 0]],
  gears: [-3.5, 0, 3.5, 1.89, 1.32, 1.03, 0.79, 0.68], final: 4.11, redline: 7000, engI: 0.2, brake: 3100, brakeBias: 0.66, lsdPre: 30, lsdK: 0.12, cdA: 0.72, turbo: true, spool: 1.9, rise: 2600, tail: 1.02, centrePre: 100, centreK: 0.45 };
// Мотор за задньою віссю: зад тягне й заноситься маятником, перед легкий
CARS.p911 = { name: 'Porsche 911 Carrera RS, 1995', drive: 'rwd', mass: 1310, inertia: [1750, 1950, 500], a: 1.39, b: 0.882, track: 1.45, cg: 0.47, r: 0.32, half: [0.87, 2.1],
  kF: 23000, kR: 35000, cF: 2500, cR: 3500, arbF: 15000, arbR: 11000, torque: [[600, 170], [1500, 235], [2500, 285], [3500, 315], [5400, 355], [6500, 325], [6900, 280], [7200, 0]],
  gears: [-3.15, 0, 3.15, 2.0, 1.52, 1.22, 1.0, 0.82], final: 3.44, redline: 6800, engI: 0.15, brake: 2700, brakeBias: 0.55, lsdPre: 110, lsdK: 0.4, cdA: 0.68, rear: 1.2, swap: 0.27, sway: 0.85 };
// --- Машини 2026-12-29: маса, мотор, коробка й головна передача заводські.
// S62 V8: 400 к.с., 500 Нм, 6 ступенів, блокування 25%
CARS.e39 = { name: 'BMW M5 E39, 2003', drive: 'rwd', mass: 1720, inertia: [2750, 3100, 650], a: 1.345, b: 1.485, track: 1.52, cg: 0.52, r: 0.325, half: [0.9, 2.39],
  kF: 29500, kR: 32000, cF: 3050, cR: 3200, arbF: 17000, arbR: 10000, torque: [[600, 250], [1500, 380], [2500, 430], [3800, 500], [5000, 480], [6600, 426], [7000, 385], [7300, 0]],
  gears: [-3.75, 0, 4.23, 2.53, 1.67, 1.23, 1.0, 0.83], final: 3.15, redline: 7000, engI: 0.25, brake: 3200, brakeBias: 0.64, lsdPre: 60, lsdK: 0.25, cdA: 0.79 };
// RB26DETT: 280 к.с., 392 Нм, 6 ступенів Getrag. ATTESA везе задом і лише в ковзанні підкидає тягу вперед
CARS.r34 = { name: 'Nissan Skyline GT-R V-Spec II Nur, 2002', drive: 'awd', mass: 1560, inertia: [2350, 2600, 590], a: 1.2, b: 1.465, track: 1.48, cg: 0.5, r: 0.327, half: [0.89, 2.3],
  kF: 33000, kR: 30000, cF: 3200, cR: 3000, arbF: 17000, arbR: 12000, torque: [[600, 150], [1500, 225], [2500, 305], [3500, 370], [4400, 392], [5500, 368], [6800, 290], [7600, 250], [8000, 215], [8300, 0]],
  gears: [-3.28, 0, 3.827, 2.36, 1.685, 1.312, 1.0, 0.793], final: 3.545, redline: 8000, engI: 0.19, brake: 3100, brakeBias: 0.62, lsdPre: 70, lsdK: 0.3, cdA: 0.65, turbo: true, spool: 3, rise: 3000, even: true, swap: 0.24, centrePre: 60, centreK: 0.35, front: 0.28 };
// EJ22G, опозитна четвірка з турбіною: 280 к.с., 363 Нм, 5 ступенів, тяга 35/65
CARS.s22b = { name: 'Subaru Impreza 22B STi, 1998', drive: 'awd', mass: 1270, inertia: [1750, 1950, 480], a: 1.06, b: 1.46, track: 1.49, cg: 0.5, r: 0.31, half: [0.885, 2.18],
  kF: 28000, kR: 24000, cF: 2700, cR: 2450, arbF: 13500, arbR: 10500, torque: [[600, 130], [1500, 190], [2500, 305], [3200, 363], [4500, 350], [6000, 328], [6500, 302], [7500, 240], [8000, 200], [8300, 0]],
  gears: [-3.42, 0, 3.083, 2.062, 1.545, 1.151, 0.825], final: 4.444, redline: 8000, engI: 0.15, brake: 2600, brakeBias: 0.63, lsdPre: 80, lsdK: 0.3, cdA: 0.67, turbo: true, spool: 3.4, rise: 2300, even: true, swap: 0.24, centrePre: 80, centreK: 0.4, front: 0.35 };
// 1JZ-GTE: 280 к.с., 363 Нм, механіка R154
CARS.mark2 = { name: 'Toyota Mark II JZX81, 1990', drive: 'rwd', mass: 1500, inertia: [2300, 2650, 570], a: 1.21, b: 1.47, track: 1.46, cg: 0.5, r: 0.32, half: [0.86, 2.36],
  kF: 30000, kR: 28000, cF: 2900, cR: 2750, arbF: 16000, arbR: 9000, torque: [[600, 150], [1500, 215], [2500, 290], [3500, 340], [4800, 363], [6200, 317], [6800, 272], [7100, 235], [7400, 0]],
  gears: [-3.19, 0, 3.251, 1.955, 1.31, 1.0, 0.753], final: 4.1, redline: 7000, engI: 0.2, brake: 2800, brakeBias: 0.64, lsdPre: 120, lsdK: 0.45, cdA: 0.7, turbo: true, spool: 3, rise: 1700, shiftUp: 0.96, even: true, swap: 0.25 };
// S50B32: 321 к.с., 350 Нм, 6 ступенів, розважування майже рівне
CARS.e36 = { name: 'BMW M3 E36, 1997', drive: 'rwd', mass: 1460, inertia: [2100, 2400, 540], a: 1.35, b: 1.35, track: 1.435, cg: 0.5, r: 0.314, half: [0.855, 2.22],
  kF: 27500, kR: 29500, cF: 2750, cR: 2900, arbF: 16000, arbR: 10500, torque: [[600, 180], [1500, 270], [2500, 325], [3250, 350], [5000, 342], [6500, 326], [7400, 305], [7700, 272], [7950, 0]],
  gears: [-3.75, 0, 4.23, 2.51, 1.67, 1.23, 1.0, 0.83], final: 3.23, redline: 7600, engI: 0.18, brake: 2800, brakeBias: 0.63, lsdPre: 60, lsdK: 0.25, cdA: 0.59 };
const G = 9.81;
// Аркадна поступка: поки машина не в заносі, шини на втоптаному снігу тримають краще, ніж насправді. Ручник вимикає її разом з електронікою, замети лишаються важкими
const EASE = 0.42;
// Частка від граничних обертів, з якої мотор починає і вже повністю тягне машину в заносі
const ZONE = [0.225, 0.29];
const S1 = {}, S2 = {};
// Скільки снігу лишається під колесом: тонкий шар ущільнюється, товстий продавлюється майже до землі
const crust = (d, frac) => 0.13 * (1 - Math.exp(-d * (1 - frac) / 0.13));
const firm = (x, z, frac) => { surface(x, z, S2); return S2.h - S2.depth + crust(S2.depth, frac); };

// Нормована крива шини: 1 на піку (s=1), плавний спад у повному ковзанні
function tyreCurve(s, fall) { return s < 1 ? Math.sin(1.5708 * Math.pow(s, 0.8) * (1 - 0.0 * s)) : 1 - fall * (1 - Math.exp(-(s - 1) * 0.45)); }

export class Vehicle {
  constructor(spec) { this.rally = new Rally(); this.setSpec(spec); this.obstacles = () => []; this.assist = { abs: true, asc: false, esp: true }; this.auto = true; this.run = true; this.reset(0); }
  setSpec(spec) {
    this.spec = spec; this.feel = feel(spec);
    const L = spec.a + spec.b, t = spec.track / 2, W = spec.mass * G;
    this.wheels = [[t, spec.a, 1], [-t, spec.a, 1], [t, -spec.b, 0], [-t, -spec.b, 0]].map(([x, z, front]) => {
      const load = W * (front ? spec.b : spec.a) / L / 2, k = front ? spec.kF : spec.kR;
      return { x, z, front: !!front, k, c: front ? spec.cF : spec.cR, L0: (spec.strut ?? 0.2) + load / k, load0: load, comp: load / k, w: 0, rot: 0, steer: 0,
        load, fx: 0, fy: 0, slip: 0, kap: 0, tanA: 0, sink: 0, depth: 0, ice: 0, y: 0, contact: true, cx: 0, cy: 0, cz: 0, vlat: 0, vlong: 0, dig: 0, frac: 0.7 };
    });
  }
  reset(z, u = -1.68, turn = 0) { this.place(toWorldX(u, z), z, Math.atan(roadDX(z)) + turn); }
  place(x, z, yaw) { this.route = null; this.planes ??= [];
    this.p = [0, 0, 0]; this.v = [0, 0, 0]; this.o = [0, 0, 0]; // o — кутова швидкість у світі
    this.q = [0, 0, 0, 1];
    this.p[0] = x; this.p[2] = z;
    this.p[1] = surface(x, z, S1).h - S1.depth * 0.6 + this.spec.cg + 0.03;
    this.q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    this.rpmW = this.run ? 80 : 0; this.gear = 2; this.clutch = 0; this.shiftT = this.snap = 0; this.steer = 0; this.stuck = 0; this.hit = 0; this.acc = [0, 0, 0]; this.belly = 0; this.load = 0; this.reverseWish = 0; this.limiter = false; this.boost = 0; this.plow = 0; this.trod = 1; this.rock = 0; this.swings = 0; this.rockDir = 0; this.rockT = 9; this.air = 0; this.jump = null; this.drift = 0; this.wish = 0; this.held = 0; this.push = 0; this.zone = 1; this.crank = this.cough = this.flare = this.cold = this.free = this.launch = this.whirl = this.burn = this.grind = this.dug = this.coast = this.gasT = 0; this.rally.reset();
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

  shift(d) { const g = clamp(this.gear + d, 0, this.spec.gears.length - 1); if (g !== this.gear) { this.gear = g; this.shiftT = this.spec.quick ?? this.spec.swap ?? 0.32; if (!this.auto) { this.shiftT = Math.min(0.17, this.shiftT * 0.5); this.snap = 0.4; } this.cool = this.spec.quick ? 0.6 : 1.1; } }

  // Двигун: ключ крутить стартер, часом довго. crank — скільки ще крутити, late — чи цього разу заводиться важко, dabs — скільки разів підгазували, sec — скільки триває звичайний запуск
  start(late = false, r = Math.random(), sec = 0.75 + r * 0.35) { if (this.run || this.crank > 0) return false; this.late = late; this.dabs = this.sinceDab = 0; this.dabOn = true; this.crankAll = this.crank = late ? 3.9 + r * 0.9 : sec; return true; }
  stop() { this.run = false; this.crank = 0; }
  // Обертів на хвилину на цій передачі, якби колеса котилися без буксування
  revs(g, v = this.speed) { return Math.abs(v) / this.spec.r * Math.abs(this.spec.gears[g]) * this.spec.final * 9.5493; }
  // Мотор, зчеплення й буксування на місці: ручник із газом крутить до відсічки, старт з обертів і бернаут зривають ведучі колеса
  antics(dt, inp) {
    const s = this.spec, sp = Math.hypot(this.v[0], this.v[2]), gas = this.gear === 0 && this.auto ? inp.brake : inp.throttle, near = (x, to, k) => x + (to - x) * (1 - Math.exp(-dt * k));
    if (this.crank > 0 && (this.crank -= dt) <= 0) { this.crank = 0; this.run = true; this.flare = 1; this.cold = 1; }
    if (this.crank > 0 && this.late && this.crankAll - this.crank > 1 && (this.nextCough = (this.nextCough ?? 0.4) - dt) < 0) { this.cough = 1; this.nextCough = 0.6 + Math.random() * 0.9; } this.cough = Math.max(0, this.cough - dt * 5); // важко заводиться: схопить і знову глухне
    // Важко заводиться: кожен короткий натиск газу підкидає пального, мотор підхоплює й заводиться раніше. Просто тримати газ не допоможе
    this.sinceDab += dt; if (gas < 0.12) this.dabOn = false; else if (gas > 0.3 && !this.dabOn) { this.dabOn = true; if (this.crank > 0 && this.late && this.sinceDab > 0.16) { const cut = clamp(Math.min(this.crank - 0.12, this.crankAll - 1.3), 0, 0.62); this.crank -= cut; this.crankAll -= cut; this.cough = 1.7; this.dabs++; this.sinceDab = 0; this.nextCough = 0.7; } }
    this.flare = Math.max(0, this.flare - dt * 2.4); this.cold = Math.max(0, this.cold - dt / 9);
    // Пробіл і газ на місці: зчеплення вижате. Відпустив пробіл на високих обертах — колеса зриваються, доки не зачепляться
    const was = this.free; this.free = this.run && inp.handbrake > 0.5 && sp < 1.5 && this.gear > 0 ? 1 : 0; const wet = this.wheels.reduce((a, w) => a + (w.bare ? w.bare * (w.dry ?? 0) : 0), 0) / 4, ice = this.wheels.reduce((a, w) => a + (w.ice ?? 0), 0) / 4, bare = this.wheels.reduce((a, w) => a + (w.bare ?? 0), 0) / 4;
    const slick = (lerp(1.9, 1.35, bare) - 0.35 * wet + 0.4 * ice) * (s.drive === 'awd' ? 0.8 : s.drive === 'fwd' ? 0.85 : 1), hot = smooth(0.5, 0.85, this.rpm / s.redline);
    if (was && !this.free && gas > 0.3 && hot > 0 && this.gear > 1) this.launch = slick * lerp(0.6, 1, hot);
    // Бернаут: газ уже тримають, а тоді дотискають гальмо. Перед стоїть на гальмах, зад крутиться. На швидкості «назад» просто гальмує
    this.gasT = gas > 0.25 && this.gear > 1 ? this.gasT + (inp.brake < 0.1 ? dt : 0) : 0; const both = gas > 0.3 && inp.brake > 0.3; if (!both) this.both = false; else if (!this.both) { this.both = true; this.burnOk = s.drive === 'rwd' && this.run && this.gasT > 0.3 && sp < 7.5 && this.gear > 1 && this.gear < 4 && inp.handbrake < 0.3; }
    const burn = both && this.burnOk && sp < 9; if (!burn && this.burn > 0.6 && gas > 0.3 && inp.brake < 0.3) this.launch = slick * 0.9; this.burn = burn ? Math.min(1, this.burn + dt * 6) : Math.max(0, this.burn - dt * 8);
    this.launch = gas < 0.15 || inp.brake > 0.3 && !burn || !this.run ? 0 : Math.max(0, this.launch - dt); this.whirl = near(this.whirl, Math.max(this.burn, smooth(0, 0.45, this.launch)), 14); if (this.whirl < 0.004) this.whirl = 0; if (this.whirl > 0.05) this.cool = Math.max(this.cool ?? 0, 0.5);
    this.dug = gas > 0.015 && inp.handbrake < 0.3 && (this.gear === 0 || inp.brake < 0.1) && sp < 0.9 && this.run ? this.dug + dt : Math.max(0, this.dug - dt * 4); this.grind = this.whirl || this.assist.asc ? 0 : smooth(0.6, 2.6, this.dug); // застряг: нога тисне глибше, колеса розкручуються
    // Газ відпущено: мотор, шини й сніг поволі спиняють машину
    const roll = inp.throttle < 0.05 && (this.gear !== 0 || inp.brake < 0.05); this.coast = near(this.coast, roll ? 1 - inp.brake : 0, roll ? 2.5 : 10);
  }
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
    this.antics(dt, inp); const v = this.speed, s0 = this.spec;
    let th = inp.throttle, br = inp.brake; if (s0.vmax) th *= clamp((s0.vmax / 3.6 - v) * 1.5, 0, 1);
    if (this.auto) {
      // У автоматі «назад» після зупинки вмикає задній хід
      if (this.gear === 0) { [th, br] = [br, th]; if (inp.throttle > 0.1 && v > (this.bogged ? -1.2 : -0.6)) { this.gear = 2; this.shiftT = this.bogged ? 0.16 : 0.3; } }
      else if (inp.brake > 0.1 && inp.throttle < 0.05 && v < (this.bogged ? 1.2 : 0.5)) { this.reverseWish += dt; if (this.reverseWish > (this.bogged ? 0.08 : 0.25)) { this.gear = 0; this.shiftT = this.bogged ? 0.18 : 0.35; this.reverseWish = 0; } }
      else this.reverseWish = 0;
      this.cool = Math.max(0, (this.cool ?? 0) - dt);
      if (this.gear > 2 && this.shiftT <= 0 && this.drift > 0.3 && inp.throttle > 0.15 && this.revs(this.gear, Math.hypot(this.v[0], this.v[2])) < ZONE[1] * s0.redline) { this.shift(-1); this.shiftT = 0.14; } // у заносі автомат сам тримає передачу, на якій мотор тягне
      if (this.gear >= 2 && this.cool <= 0) {
        const sh = this.spec.shiftUp ?? 1, up = lerp(2300, 6100, Math.pow(th, 1.5)) * sh, down = lerp(1150, 2900, th * th) * sh;
        // Перемикаємось за швидкістю кузова: буксування не змушує коробку стрибати
        const rpmAt = (g) => Math.abs(v) / this.spec.r * this.spec.gears[g] * this.spec.final * 9.55;
        if ((rpmAt(this.gear) > up || this.spec.quick && this.limiter) && this.gear < this.spec.gears.length - 1) this.shift(1);
        else if (this.gear > 2 && rpmAt(this.gear) < down && rpmAt(this.gear - 1) < up * 0.86 && this.rpm < 4200 * sh) this.shift(-1);
        else if (this.rpm > lerp(3300, 6000, th * th) * sh && this.rpm > rpmAt(this.gear) * 1.35 && this.gear < 4 && v > 1.5) this.shift(1); // буксує: вища передача чіпляється краще
      }
    }
    if ((this.assist.asc || s0.tc && this.drift < 0.3 && !this.whirl && !this.grind) && this.gear > 1) {
      let s = 0; for (const w of this.wheels) if (w.driven) s = Math.max(s, w.w * this.spec.r - Math.max(v, 0));
      this.ascCut = lerp(this.ascCut ?? 1, clamp(1 - (s - 0.9) * 0.55, 0.12, 1), 1 - Math.exp(-dt * 12));
      th *= this.ascCut;
    }
    this.gasWish = Math.max(inp.throttle, this.gear === 0 ? inp.brake : 0);
    this.ascOn = this.assist.asc && (this.ascCut ?? 1) < 0.8;
    // Кожна передача веде занос на своїй швидкості: зависока на малому ходу душить мотор, занизька впирається у відсічку
    { const k = this.revs(this.gear, Math.hypot(this.v[0], this.v[2])) / s0.redline, z = this.auto || this.gear < 1 ? 1 : (this.gear < 3 ? 1 : smooth(ZONE[0], ZONE[1], k)) * (1 - smooth(1.06, 1.14, k)); if (this.shiftT <= 0) this.zone += (z - this.zone) * (1 - Math.exp(-dt * 9)); if (!this.run) this.zone = 0; }
    // Далі педалі, кермо й занос веде модель із rally.js, а звичайні шини лишаються для рушання, заметів і польоту
    const R = this.rally; R.drive(this, inp, th, br, dt); const on = R.on, away = Math.hypot(this.v[0], this.v[2]) > 4 ? smooth(0.12, 0.35, Math.abs(R.beta)) : 0;
    this.drift = Math.max(inp.handbrake > 0.3 && Math.abs(v) > 3 ? Math.min(1, this.drift + dt * 8) : this.drift - dt * 1.6, away, 0);
    this.throttle = lerp(th, R.gas, on); this.brake = lerp(br, R.brake, on); this.hand = inp.handbrake;
    this.boost += (th * clamp((this.rpm - 1500) / 1300, 0, 1) - this.boost) * (1 - Math.exp(-dt * (th > this.boost ? s0.spool ?? 2.6 : 7)));
    this.steer = lerp(inp.steer * (s0.lock ?? 0.6), R.delta, on); if (on < 0.05) R.delta = this.steer; // рад на колесах, максимум ~34°
    this.shiftT = Math.max(0, this.shiftT - dt); this.snap = Math.max(0, this.snap - dt);
  }
  step(dt) {
    const s = this.spec, W = this.wheels;
    this.Fo = [0, -s.mass * G, 0]; this.To = [0, 0, 0];
    this.basis();
    const { R, U, F, p } = this;
    const L = s.a + s.b, st = this.steer;
    const base = Math.abs(st) > 1e-3 ? L / Math.tan(Math.abs(st)) : 1e6;
    const inner = Math.atan(L / (base - s.track / 2)), outer = Math.atan(L / (base + s.track / 2));

    const rl = this.rally, on = rl.on; if (on) rl.tyres(this, dt);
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
      const digRate = w.depth > 0.12 && w.contact ? clamp((Math.min(spin, 6 - 3.9 * Math.min(1, this.grind * 5)) - 2) * 0.05, 0, 0.35) : 0;
      w.dig = clamp(w.dig + (digRate - 0.5 * vh * (w.dig)) * dt, 0, 0.12);
      w.sink = Math.min(w.depth, w.depth - crust(w.depth, frac) + w.dig);
      const ground = S1.h - w.sink;
      w.gy = ground; const dist = (at[1] - ground) * n[1] / Math.max(0.3, U[1] * n[1] + (U[0] * n[0] + U[2] * n[2]) * 1);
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
      mu = lerp(mu, 0.25, w.ice); if (s.loose) mu *= lerp(s.loose, 1.06, bare); if (s.calm) mu *= lerp(lerp(s.calm, 1.1, bare), 1, Math.max(this.drift, this.grind)); mu *= 1 + EASE * (s.calm || s.loose ? 0.4 : 1) * (1 - 0.55 * bare) * (1 - loose) * (1 - 0.5 * w.ice) * (1 - this.drift); w.bare = bare; w.mud = mud; if (this.whirl && w.driven) mu *= 1 - 0.34 * this.whirl - 0.16 * this.burn; if (this.grind) mu *= 1 + 0.1 * this.grind; w.dry = S1.dry ?? 0; if (!w.front) mu *= lerp(s.rear ?? 1.13, (s.rear ?? 1.13) * (s.esp ? 0.7 : 0.94), this.drift); // шиповані шини; корма тримається трохи краще за ніс
      mu *= (1 - 0.06 * (N / 3600 - 1)) * (1 + 0.45 * this.rock * smooth(0.02, 0.1, w.depth));
      const kp = lerp(0.11, 0.24, loose), ap = lerp(0.13, 0.22, loose) * (s.ang ?? 1), fall = lerp(lerp(0.12, 0.02, loose), 0.24, w.ice);
      const D = Math.max(Math.abs(vx), 0.6);
      const tK = (w.w * s.r - vx) / D, tA = -vy / D;
      // Довжина релаксації: сила наростає не миттєво, а за частину оберту
      const rel = Math.min(1, dt * Math.max(Math.abs(vx), 3) / 0.28);
      w.kap += (tK - w.kap) * Math.min(1, rel * 2.2); w.tanA += (tA - w.tanA) * rel;
      const a = w.kap / kp, b = w.tanA / ap, sl = Math.hypot(a, b);
      w.slip = sl;
      const c = sl > 1e-5 ? mu * N * tyreCurve(sl, fall) / sl * (1 - on) : 0; if (on) w.slip = lerp(sl, w.over, on);
      let fx = c * a, fy = c * b;
      w.tyreFx = fx; w.dFx = mu * N * 1.4 / kp * s.r / D * (1 - on);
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

    if (on) { // Бічна сила хилить кузов, але не більше, ніж треба, щоб колеса лишались на землі: далі плече коротшає
      const tip = Math.abs(rl.L * on) * s.cg / (s.mass * G * s.track / 2) + 1e-6, h = s.cg * (s.sway ?? 1) * (tip < 0.45 ? 1 : (0.45 + 0.47 * (1 - Math.exp((0.45 - tip) / 0.47))) / tip); this.addForce([-U[0] * h, -U[1] * h, -U[2] * h], [0, 1, 2].map((i) => (F[i] * rl.F + R[i] * rl.L) * on)); for (let i = 0; i < 3; i++) this.To[i] += U[i] * rl.M * on; }
    { const vx = this.v[0], vz = this.v[2], sp = Math.hypot(vx, vz), on = W.reduce((a, w) => a + (w.contact ? 0.25 : 0), 0); if (this.coast > 0.01 && sp > 0.01) {
      const eng = Math.min(0.6, this.run && this.shiftT <= 0 ? 0.9 * (16 + 0.0062 * this.rpm) * Math.abs(s.gears[this.gear] * s.final) / s.r / s.mass : 0), k = -s.mass * this.coast * on * (0.18 + eng + 0.35 * (1 - smooth(1, 5, sp))) * (1 - 0.5 * smooth(0.15, 0.5, Math.abs(rl.beta))) * Math.min(1, sp / 0.4) / sp; this.Fo[0] += vx * k; this.Fo[2] += vz * k; } }
    this.driveline(dt);
    this.body(dt);
    this.steadyUp();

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

  // Машина не перевертається: хилитись може градусів на п'ять від дороги під нею, а далі її м'яко, але впевнено ставить на колеса.
  // Так само ніс: після стрибка чи валу вона не стає сторчма. У повітрі вирівнює повільніше, щоб сіла на всі чотири
  steadyUp() {
    const { R, U, F, wheels: W, spec: s } = this, m = s.mass / 1500; let on = 0; for (const w of W) if (w.contact) on += 0.25;
    const right = (axis, lean, free, k, c, max, air) => { // lean — на скільки нахилена відносно землі, axis — навколо чого вертати
      const over = Math.max(0, Math.abs(lean) - free) * Math.sign(lean), rate = dot(this.o, axis);
      const T = m * (on ? (over ? clamp(over * k, -max, max) - rate * c * Math.min(1, Math.abs(over) * 25) : 0) : clamp(lean * air, -air, air) - rate * Math.sqrt(air) * 45);
      if (T) for (let i = 0; i < 3; i++) this.To[i] += axis[i] * T;
    };
    const side = Math.atan(clamp((W[0].gy + W[2].gy - W[1].gy - W[3].gy) / 2 / s.track, -0.6, 0.6)), up = Math.atan(clamp((W[0].gy + W[1].gy - W[2].gy - W[3].gy) / 2 / (s.a + s.b), -0.6, 0.6));
    const off = (a, g) => (a > Math.max(0, g) ? a - Math.max(0, g) : a < Math.min(0, g) ? a - Math.min(0, g) : 0); // між горизонтом і схилом усе гаразд: на вал машина піднімається сама
    right(F, off(Math.atan2(-R[1], U[1]), -side), 0.09, 190000, 9000, 45000, 5000);
    right(R, off(Math.atan2(F[1], Math.hypot(F[0], F[2])), up), 0.17, 260000, 20000, 60000, 9000);
  }
  driveline(dt) {
    const s = this.spec, W = this.wheels, Iw = 1.15, awd = s.drive === 'awd', fwd = s.drive === 'fwd';
    const drv = awd ? W : fwd ? [W[0], W[1]] : [W[2], W[3]];
    const ratio = s.gears[this.gear] * s.final;
    const rpm = this.rpm;
    // Двигун
    this.limiter = rpm > s.redline || (this.limiter && rpm > s.redline - 180);
    const thr = !this.run || this.limiter ? 0 : Math.max(this.throttle, 0.4 * this.flare) * (this.shiftT > 0 && this.gear > 1 ? (s.quick ? 0.8 : 0.12) : 1);
    const idleAt = 820 + 260 * this.cold, idle = this.run ? clamp((idleAt - rpm) / 260, 0, 1) : 0;
    const fric = 16 + 0.0062 * rpm;
    const Tmax = this.engineTorque(rpm) * (s.turbo ? lerp(0.6, 1, this.boost) : 1);
    let Te = Math.max(thr, idle * 0.55) * (Tmax + fric) - fric;
    let load = 0; this.push = thr * Tmax * Math.abs(ratio) * (s.eff ?? 0.89) / s.r;
    if (ratio !== 0) {
      const wd = drv.reduce((a, w) => a + w.w, 0) / drv.length * ratio;
      const Id = drv.length * Iw / (ratio * ratio);
      // Зчеплення (в автоматі — плавне, як гідротрансформатор)
      // Швидка коробка (quick) рушає з обертів, як із launch control, і під час перемикання майже не рве тягу
      const go = s.quick ? lerp(780, 2500, this.gasWish > 0.5 ? 1 : thr) : lerp(idleAt - 40, s.rise ?? 0, s.rise && !this.bogged ? smooth(0.3, 0.8, this.gasWish) : 0) + 1900 * this.grind; // застряг: дає обертів, перш ніж кинути зчеплення
      let eng = this.shiftT > 0 ? (s.quick && this.gear > 2 ? 0.7 : 0) : clamp((rpm - go) / 1100, 0, 1);
      if (Math.abs(wd) * 9.55 > go + 270 && this.shiftT <= 0) eng = 1; if (this.free || !this.run) eng = 0;
      if (s.even && this.gear > 1 && this.gasWish < 0.95 && this.rally.on < 1) { let k = 0; for (const w of drv) k = Math.max(k, Math.abs(w.w) * s.r - Math.abs(this.speed)); eng *= lerp(clamp(1 - (k - 0.4) * 0.8, 0.1, 1), 1, this.rally.on); } // рушає з обертів турбіни: колеса забуксували — зчеплення притримує тягу, а не хапає й кидає
      this.clutch += clamp(eng - this.clutch, -dt * (this.snap ? 40 : 14), dt * (this.snap ? 14 : 5));
      // На механіці водій сам підводить оберти під нову передачу: угору скидає, вниз підгазовує. Тож мотор сідає на неї одразу й без ривка
      if (this.snap && this.shiftT > 0 && this.run && !this.free) this.rpmW += (clamp(Math.abs(wd), idleAt / 9.55, s.redline / 9.55) - this.rpmW) * (1 - Math.exp(-dt * 26));
      const want = (this.rpmW - wd) / (dt * (1 / s.engI + 1 / Id)) * 0.8;
      const hold = (s.hold ??= Math.max(330, 1.3 * Math.max(...s.torque.map((q) => q[1])))) * this.clutch; load = clamp(want, -hold, hold); // зчеплення мусить тримати свій мотор
    }
    this.load = load;
    this.rpmW = Math.max(this.run ? 30 : 0, this.rpmW + (Te - load) / (s.engI * (this.free || this.gear === 1 ? 1.7 : 1)) * dt);
    if (this.crank > 0) { const t = this.crankAll - this.crank; this.rpmW += ((205 + 45 * Math.sin(t * 52) - (this.late ? 40 * smooth(0.6, 2.5, t) : 0) + 190 * this.cough) / 9.55 * smooth(0, 0.12, t) - this.rpmW) * Math.min(1, dt * 40); } // стартер провертає мотор поштовхами
    // Диференціали: обмежені моменти блокування
    const Taxle = load * ratio * ((s.eff ?? 0.89) + 0.03);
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
    } else if (fwd) lock(0, 1, Taxle, s.lsdPre, s.lsdK); else lock(2, 3, Taxle, s.lsdPre, s.lsdK);

    W.forEach((w, i) => {
      w.driven = awd || fwd === i < 2;
      let Tb = this.brake * s.brake * (w.front ? s.brakeBias : (1 - s.brakeBias) * (1 - this.burn));
      if (this.assist.abs && Tb > 0 && Math.abs(w.vlong) > 1.6) {
        const k = (w.w * s.r - w.vlong) / Math.abs(w.vlong) * Math.sign(w.vlong);
        w.absM = clamp((w.absM ?? 1) + (k < -0.16 ? -28 : 9) * dt, 0.04, 1); Tb *= w.absM;
        this.absOn = w.absM < 0.9;
      } else w.absM = 1;
      if (!w.front) Tb += this.hand * 1500;
      const fx = w.contact ? w.tyreFx + (w.driven && this.whirl ? (w.pull ?? 0) * this.whirl * this.rally.on : 0) : 0, k = w.contact ? w.dFx : 0;
      const nw = w.w + dt * (tq[i] - fx * s.r) / Iw / (1 + dt * k * s.r / Iw * 0.5);
      const db = dt * (Tb + 3) / Iw;
      w.w = Math.abs(nw) <= db ? 0 : nw - Math.sign(nw) * db;
      w.rot += w.w * dt;
    });
    if (this.rally.on) for (const w of W) { const n = lerp(w.w, w.spin, this.rally.on * (w.driven ? 1 - this.whirl : 1)); w.rot += (n - w.w) * dt; w.w = n; }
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

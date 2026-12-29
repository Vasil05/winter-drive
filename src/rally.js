// Їзда по снігу: як руки ловлять занос, як тримають шини і що робить ручник. Плоска модель: хід уперед u, хід ліворуч v і рискання y;
// підвіску, пагорби, замети й удари рахує physics.js. Кут заносу beta: + коли машина їде лівіше, ніж дивиться ніс.
// Усередині все в «рідних» одиницях моделі: машина 1445 кг і зчеплення накатаного снігу. Чіпкість G пришвидшує весь світ у √G разів,
// тому машина тримає дорогу міцніше, а поводиться так само.
import { smooth, clamp, lerp } from './noise.js';
import { TUNE } from './tune.js';
import { bend } from './road.js';
const { abs, max, min, sign, tanh, sqrt, atan2, sin, cos, tan, hypot, exp } = Math;
const MASS = 1445, A = 1.35, B = 1.411, WB = A + B, SPIN = 2480, LOCK = 0.555;
const SEAT = [[0.735, A], [-0.735, A], [0.7475, -B], [-0.7475, -B]]; // де стоять колеса моделі: ліворуч +, уперед +
// Вдача машини з її справжніх даних, відносно BMW M5 E28 (там усюди 1): agile — як охоче крутиться (довга й важка ледачіша), nose — чи тягне передок назовні
// (важкий ніс) чи всередину, hold — з яким кутом вона йде боком (повний і передній привід рівніше), power — скільки тяги має в заносі, stop — гальма, hug — тримання (важку раніше несе), quick — як жваво мотор слухає педаль
export function feel(s) {
  const L = s.a + s.b, spin = s.inertia[1] / s.mass, top = Math.max(...s.torque.map(([n, t]) => n * t)) / 9549; // найбільша потужність, кВт
  return { agile: clamp((1.722 / spin) ** 0.8, 0.84, 1.17), nose: clamp(1 - 0.7 * (s.b / L - 0.53), 0.95, 1.07), hug: s.hug ?? clamp((1510 / s.mass) ** 0.35, 0.94, 1.07), quick: clamp(0.2 / s.engI, 0.75, 1.35), hold: s.drive === 'rwd' ? 1 : s.drive === 'awd' ? 0.92 : 0.7, power: clamp((top / s.mass / 0.135) ** 0.4, 0.86, 1.2), stop: clamp(1 + 0.35 * (s.brake / s.r / s.mass / 5.69 - 1), 0.94, 1.1) };
}
const near = (x, to, rate, dt) => x + (to - x) * (1 - exp(-dt * rate)), sat = (x) => clamp(x, 0, 1);

export class Rally {
  constructor() { this.reset(); }
  reset() {
    this.on = this.gas = this.brake = this.hand = this.delta = this.turn = this.beta = this.ax = this.az = 0; // on: 0 — повзе, як на старих шинах, 1 — їде за цією моделлю
    this.trim = this.catchHold = this.catchTime = this.side = this.press = this.back = this.coast = 0; this.armed = true; this.pullTime = this.pull = 0;
    this.lift = this.exitTime = this.exitSide = this.exitDrive = this.exitGrip = this.exitWish = 0; this.F = this.L = this.M = this.tow = this.esp = this.guard = this.watch = this.flow = this.shock = this.arc = this.wide = this.swing = this.from = this.swingTime = this.halt = 0; this.ebb = this.dry = this.aim = this.pace = this.soft = 0; this.way ??= {};
  }
  // Хід машини в одиницях моделі
  read(veh) {
    const q = this.q = sqrt(this.G = TUNE.grip * veh.feel.hug), { v, o, R, U, F } = veh;
    this.u = (v[0] * F[0] + v[1] * F[1] + v[2] * F[2]) / q; this.v = (v[0] * R[0] + v[1] * R[1] + v[2] * R[2]) / q; this.y = (o[0] * U[0] + o[1] * U[1] + o[2] * U[2]) / q;
    this.sp = hypot(this.u, this.v); this.beta = atan2(this.v, max(abs(this.u), 1.85));
  }
  // Занос, зірваний ручником: модель пам'ятає його бік, доки водій не випрямить машину
  drifting(raw, hand, dt) {
    const slip = abs(this.beta); if (this.rev || this.sp < 3.5 || this.brake > 0.28) return this.side = this.press = this.back = 0;
    if (hand > 0.08 && this.hand > 0.4 && abs(this.y) > 0.12) { this.side = slip > 0.055 ? sign(this.beta) : -sign(this.y); this.press = this.back = 0; }
    this.back = max(0, this.back - dt); if (!this.side) return 0;
    const fix = this.side * raw; this.press = hand > 0.08 ? 0 : clamp(this.press + dt * (fix > 0.38 ? smooth(0.38, 0.93, fix) : -2.8), 0, 0.55);
    if (this.hand < 0.14 && (this.beta * this.side < 0.052 || this.press >= 0.54 || this.catchTime <= 0)) { this.back = 1.1; return this.side = this.press = 0; }
    return (1 - smooth(0.16, 0.54, this.press)) * (1 - smooth(0.405, 0.73, slip)) * smooth(0.052, 0.15, slip) * smooth(0, 0.7, this.catchTime) * (1 - smooth(0.16, 0.82, this.hand)) * smooth(3.5, 8, this.sp);
  }
  // Скинув газ перед поворотом і знову натиснув: машина витягує себе з дуги
  leave(th, raw, dt) {
    if (this.rev || this.u < 15 || this.deep > 0.34 || this.brake > 0.08 || this.hand > 0.06) { this.lift = this.exitTime = this.exitSide = this.exitDrive = this.exitGrip = this.exitWish = 0; return; }
    const st = this.turn, b = this.beta;
    if (th < 0.13) { this.lift = min(0.6, this.lift + dt); this.exitTime = 0; }
    else if (th > 0.28) { if (this.lift >= 0.105 && abs(st) > 0.46 && st * this.delta > 0 && raw * st > 0.12) { this.exitTime = 1.2; this.exitSide = sign(st); this.exitWish = 0; } this.lift = 0; }
    const side = this.exitSide; if (raw * side < -0.06 || this.y * side < -0.12 || b * side > 0.055 || abs(b) > 0.29) this.exitTime = 0;
    const bend = smooth(0.46, 0.87, st * side); if (this.exitTime > 0) this.exitWish = max(this.exitWish, bend);
    const to = (0.64 * this.exitWish + 0.36 * bend) * smooth(0.14, 0.8, th) * smooth(15, 21, this.u) * smooth(0, 0.59, this.exitTime) * (1 - smooth(0.09, 0.24, abs(b)));
    this.exitDrive = near(this.exitDrive, to, to > this.exitDrive ? 24 : 17, dt); this.exitTime = max(0, this.exitTime - dt);
    this.exitGrip = near(this.exitGrip, this.exitDrive, this.exitDrive > this.exitGrip ? 40 : 5 - 2 * smooth(0.065, 0.19, abs(b)), dt);
  }
  // Перекладка: у заносі крутнув у другий бік, тримає клавішу й газ — корма переходить на другий бік одним змахом. Відпустив раніше, ніж машина
  // стала рівно, — це звичайне контркермо: занос спіймано, і машина їде прямо
  swap(veh, raw, th, hb, dt0) {
    const slip = abs(this.beta), b = this.beta * this.from;
    if (slip > 0.2 && this.sp > 5 && !this.rev && (this.side || !veh.assist.esp || this.arc > 0.05) && (this.swing < 0.05 || b < -0.3)) { this.from = sign(this.beta); this.swingTime = 1.3; }
    this.swingTime = max(0, this.swingTime - dt0);
    const go = this.from && this.swingTime > 0 && raw * this.from > 0.5 && th > 0.25 && hb < 0.1 && this.brake < 0.1 && this.sp > 4.5 && this.deep < 0.6, to = go ? smooth(0.1, 0.3, veh.held) : 0;
    if (go) this.halt = this.swing > 0.15 && b > -0.24 ? 0.8 : 0; else this.halt = raw || hb > 0.1 ? 0 : max(0, this.halt - dt0);
    if (go && b < -0.07) { this.side = -this.from; this.catchTime = max(this.catchTime, 2.4); this.press = this.back = 0; } else if (!go && this.halt) { this.side = this.back = 0; if (this.halt < 0.05) this.from = 0; }
    this.swing = near(this.swing, to, to > this.swing ? 14 * veh.feel.agile ** 2 : 18, dt0);
  }
  // Кільце й серпантин боком: на такій дузі їхати по колу довше, ніж триває звичайний занос. Поки гравець тисне в поворот і на газ, машина тримає дугу,
  // швидкість і кут; відпустив, крутнув назовні чи виїхав з дуги — усе одразу звичайне
  curve(veh, raw, th, hb, dt0) {
    const o = this.way, side = -sign(this.beta), slip = abs(this.beta), sp = hypot(veh.v[0], veh.v[2]); let to = 0;
    if (!this.rev && hb < 0.3 && sp > 4 && slip > 0.06 && (this.side || !veh.assist.esp || this.arc > 0.05) && bend(veh.p[0], veh.p[2], veh.v[0], veh.v[2], side, o)) {
      const hold = raw * side; to = smooth(1 / 75, 1 / 50, abs(o.k)) * smooth(0.07, 0.2, slip) * smooth(4.5, 7.5, sp) * (1 - smooth(0.1, 0.4, this.brake)) * lerp(0.8, 1, smooth(0.1, 0.5, th)) * (hold > 0.1 ? 1 : hold > -0.1 ? 0.8 : 0) * (1 - smooth(0.9, 1.3, slip)) * (1 - this.ebb);
      this.wide = near(this.wide, clamp(-hold, -1, 1), 3, dt0);
    }
    this.arc = near(this.arc, to, to > this.arc ? 7 : 5, dt0); if (this.arc > 0.3 && !this.dry) { this.side ||= sign(this.beta); this.catchTime = max(this.catchTime, 0.9); this.press = this.back = 0; }
  }
  // Вихід із заносу без газу (або на зависокій передачі, коли мотор не тягне). Кут спадає до нуля сам, за плавною кривою без ривка на початку й наприкінці:
  // aim — кут, який зараз має бути, pace — як швидко він тане, рад/с (не швидше, ніж хід машини встигає за носом). Натиснув газ посеред цього — занос триває, де був
  ease(veh, raw, th, hb, dt0) {
    const slip = abs(this.beta), out = (th < 0.1 || veh.zone < 0.35) && hb < 0.1 && !this.rev && this.sp > 1.2;
    this.dry = out ? this.dry + dt0 : 0; const go = this.dry > 0.1 && (this.ebb > 0.02 ? slip > 0.03 || this.side : slip > 0.12) && slip < 1.45;
    if (go && this.ebb < 0.02) { this.aim = this.beta; this.pace = 0; }
    if (go) { const meet = raw * sign(this.beta), fast = 1 + 0.5 * max(0, meet) + 0.6 * (1 - smooth(3.5, 8, this.sp)); this.pace = near(this.pace, clamp(this.aim * 1.9, -0.46, 0.46) * fast, 8, dt0); this.aim -= this.pace * dt0; if (abs(this.aim) < 0.05 && slip < 0.09) this.side = this.back = this.press = 0; }
    this.ebb = near(this.ebb, +go, go ? 7 : out ? 3 : 8, dt0); if (this.ebb < 0.01) this.ebb = 0; this.soft = this.ebb > 0.3 ? 1 : max(0, this.soft - dt0);
  }
  // Сила вздовж і впоперек ходу та обертання, яких шинам бракує, щоб пройти дугу боком
  steer(veh, F, L, M) {
    const o = this.way, { G, q, beta, y, u, v, sp, arc } = this, side = sign(o.k), k = abs(o.k), V = sp * q, X = u / sp, Y = v / sp, ahead = F * X + L * Y, across = L * X - F * Y, m = MASS;
    const line = clamp((side * (o.loop ? 0.4 - 0.9 * this.wide : 0) + (o.loop ? 0 : -0.7) - o.u) * 0.085, -0.3, 0.3), course = Math.atan2(veh.v[0], veh.v[2]), err = o.yaw + line - course, turn = Math.atan2(sin(err), cos(err));
    const best = sqrt(7.2 / k), a = clamp(V * V * o.k + turn * V * 2.4, -12, 12) / G, b = clamp((best - V) * 1.3, -4, 3.4) / G * (V > best ? 1 : this.gas);
    const dA = clamp(a * m - across, -7 * m, 7 * m) * arc, dB = clamp(b * m - ahead, -4 * m, 6 * m) * arc, want = -side * (0.50 - 0.10 * this.wide) * veh.feel.hold;
    return [dB * X - dA * Y, dB * Y + dA * X, SPIN * arc * (clamp(11 * (beta - want), -5, 5) - 5 * (y - sp * o.k)) - M * 0.75 * arc];
  }
  // Газ посеред заносу після короткого скидання: колеса чіпляються і тягнуть машину туди, куди дивиться ніс
  dig(th, br, hand, dt) {
    const slip = abs(this.beta);
    if (this.rev || br > 0.04 || hand > 0.08) { this.pullTime = this.pull = 0; this.armed = th < 0.13 || hand > 0.08 && this.armed && this.gas < 0.72; return this.tow = 0; }
    if (th < 0.13) { this.pullTime = 0; if (this.gas < 0.47) this.armed = true; } else if (this.armed && th > 0.26) { this.armed = false; if (slip > 0.16 && this.sp > 3 && this.u > 0) this.pullTime = 1.15; }
    const to = smooth(0, 0.37, this.pullTime) * smooth(0.12, 0.85, th) * smooth(0.04, 0.55, this.gas); this.pull = near(this.pull, to, to > this.pull ? 30 : 22, dt); this.pullTime = max(0, this.pullTime - dt);
    this.tow = this.pull * smooth(0.01, 0.32, this.u / max(1, this.sp)) * smooth(0.165, 0.52, slip) * smooth(3, 8, this.sp) * (1 - smooth(0.04, 0.57, this.hand)) * (1 - smooth(0.02, 0.35, this.brake));
  }
  // Педалі й руки. inp.raw — куди тисне гравець (−1..1), модель сама веде кермо; без raw кермо вже повернуте на inp.steer
  drive(veh, inp, th, br, dt0) {
    this.read(veh); const { sp, beta, y } = this, dt = dt0 * this.q, slip = abs(beta), rev = this.rev = veh.gear === 0, hb = sat(inp.handbrake ?? 0); let deep = 0; for (const w of veh.wheels) deep = max(deep, smooth(0.1, 0.4, w.depth)); this.deep = deep;
    // Повільно, у глибокому снігу й у повітрі їде звичайна шина: рушання, розгойдування, стрибки
    const go = hypot(veh.v[0], veh.v[2]); this.on = clamp(this.on + clamp(smooth(2.6, 5, go) - this.on, -4 * dt0, 4 * dt0), 0, smooth(1.6, 3.4, go));
    this.gas = near(this.gas, th, th > this.gas ? 7 * veh.feel.quick : 13, dt); this.brake = near(this.brake, br, 16, dt); this.hand = near(this.hand, hb, hb ? 20 : 11, dt);
    // Скинутий газ на швидкості кладе вагу на ніс: у поворот заходить охочіше
    const fast = smooth(18.9, 25, this.u), roll = this.roll = fast * (1 - smooth(0.04, 0.55, this.gas)) * (1 - this.brake) * (1 - this.hand); this.coast = near(this.coast, roll, roll > this.coast ? 10 : 2.08, dt);
    this.set = fast * this.coast * (1 - smooth(0.085, 0.2, slip)) * (1 - this.hand); this.offGas = this.coast * roll * (1 - smooth(0.105, 0.235, slip));
    this.catchTime = this.hand > 0.12 ? 2.85 : max(0, this.catchTime - dt);
    const byHand = inp.raw !== undefined, raw = byHand ? clamp(inp.raw, -1, 1) : clamp(inp.steer, -1, 1); if (byHand) this.swap(veh, raw, th, hb, dt0); else this.swing = 0;
    const drift = this.drifting(raw, hb, dt), dir = sign(beta), help = !rev;
    const free = 1 - smooth(0.04, 0.65, this.hand), after = smooth(0, 0.7, this.catchTime) * free * smooth(0.136, 0.48, slip) * smooth(3, 10, sp) * +help; // щойно відпустив ручник
    const severe = help ? smooth(0.26, 0.55, slip) * smooth(1.4, 4.2, sp) * (1 - smooth(0.04, 0.64, this.hand)) * smooth(-0.48, 0.02, this.u / max(sp, 1)) : 0, catching = severe * smooth(0.035, 0.68, max(dir * raw, dir * this.turn)), rec = max(after, catching);
    const quick = help ? smooth(15, 25, sp) * smooth(0.1, 0.3, slip) * (1 - smooth(0.12, 0.55, this.hand)) : 0;
    if (byHand) {
      // Клавіша — не кермо: рука довертає його поступово, а на короткий дотик по прямій відповідає м'якше
      const firm = smooth(0.38, 0.87, dir * this.turn), calm = lerp(TUNE.soft, 1, max(smooth(0.18, 0.5, veh.held), smooth(0.05, 0.16, slip), smooth(12, 7, sp))), rate = raw === 0 ? 10 + 3.8 * rec + 5.3 * catching : (raw * this.turn < 0 ? 14 : 5.2 * calm) + rec * 3.55 + catching * (2.35 + 5.9 * firm);
      this.turn = near(this.turn, raw, (inp.analog ? 18 + 4 * catching : rate) * (1 - 0.18 * quick * smooth(0, 0.55, raw * dir) * (1 - 0.22 * drift)), dt);
      const st = this.turn, low = help ? smooth(0.5, 7, sp) : 0, lock = 0.066 + 0.497 / (1 + 0.012 * sp * sp), meet = st * dir; // meet > 0 — кермо в бік заносу
      // Руки самі ловлять машину: трохи контркерма залежно від кута й обертання
      this.trim = near(this.trim, low * clamp(0.66 * beta - 0.096 * y, -0.36, 0.36) * smooth(0.028, 0.22, slip + abs(y) * 0.09) * (1 - drift * (0.2 - 0.155 * this.gas)), 10, dt);
      const caught = rec * max(low, catching) * smooth(0.12, 0.76, meet) * (1 - 0.85 * drift), rise = raw * dir > 0 ? min(caught, this.catchHold + 7.75 * dt) : 0;
      this.catchHold = max(rise, max(0, this.catchHold - dt * lerp(1.42, 0.82, smooth(0.24, 0.86, this.catchHold)))) * (rev || hb ? 0 : 1);
      const undo = clamp(slip - (0.21 + 0.06 * quick) * dir * y, 0.085, LOCK), reach = lerp(lerp(lock, LOCK, rec), undo, this.catchHold * smooth(0, 0.6, meet));
      const plain = reach * st * (0.64 + 0.36 * st * st) + this.trim * (1 - max(this.catchHold, rec) * smooth(0, 0.82, abs(st)));
      const along = meet > 0 ? max(severe, after) * smooth(0, 0.15, dir * this.trim) : 0, more = lerp(this.trim, dir * lerp(LOCK, undo, this.catchHold), abs(st) ** 4.5), fine = lerp(this.trim, dir * min(0.52, 0.92 * slip + 0.015), smooth(0, 1, meet));
      const home = dir * y, settle = max(this.side ? 1 : smooth(0, 0.65, this.back), 0.48 * quick) * low * smooth(0.06, 0.57, home) * smooth(0.04, 0.74, meet) * (1 - smooth(0.27, 0.59, slip)), end = dir * max(0.028, slip - (0.14 + 0.07 * quick) * home);
      const want = lerp(lerp(lerp(plain, more, along), fine, smooth(0.02, 0.52, meet) * drift), end, (0.81 + 0.1 * quick) * settle), spare = quick * smooth(0.36, 0.92, meet) * (1 - smooth(0.62, 1.05, slip)) * (1 - 0.36 * drift);
      const wheel = (1.72 * veh.feel.agile + 1.08 * rec + catching * (0.42 + 0.76 * firm)) * dt; this.delta += clamp(clamp(want * (1 - 0.13 * spare), -LOCK, LOCK) - this.delta, -wheel, wheel);
    } else { this.turn = raw; this.delta = raw * (veh.spec.lock ?? 0.6); this.catchHold = this.trim = 0; }
    // Скільки корма віддає або повертає, коли занос ловлять, тримають чи закінчують
    const meet = this.turn * dir, need = clamp(2.6 * slip - dir * y, -0.65, 1), grow = smooth(0, 0.85, -dir * y); this.meet = meet; this.dir = dir; this.rec = rec; this.drift = drift;
    this.keep = this.side ? 0.29 * smooth(0.26, 0.56, slip) * smooth(0.025, 0.49, -dir * y) * (1 - smooth(0.12, 0.75, this.hand)) : 0;
    this.out = this.side ? max(smooth(0.29, 0.54, this.press), 1 - smooth(0.052, 0.15, slip), 1 - smooth(0, 0.46, this.catchTime)) * (1 - smooth(0.14, 0.66, this.hand)) : smooth(0, 0.75, this.back);
    this.bite = (meet > 0 ? rec * meet * need * (1 + 0.44 * catching * grow * (1 - 0.65 * this.gas)) : 0.48 * after * meet) * (1 - 0.79 * drift);
    this.leave(th, raw, dt); this.dig(th, br, hb, dt); if (byHand) { this.ease(veh, raw, th, hb, dt0); this.curve(veh, raw, th, hb, dt0); } else this.arc = this.ebb = this.dry = 0;
    // Стабілізація не дає машині зірватися самій. Ручник її вимикає, доки занос не скінчиться
    this.flow = near(this.flow, byHand && this.side && raw * this.side < -0.3 ? 1 - smooth(0.42, 0.62, slip) : 0, 6, dt0); // тримає клавішу в поворот: корма лишається вільною, і дуга боком не обривається
    this.idle = byHand && !raw && !hb; this.watch = byHand && !rev ? 1 - this.hand : 0; this.guard = near(this.guard, +veh.assist.esp, 8, dt0);
    this.shock = max(this.shock - 1.2 * dt0, min(1, veh.hit / 3)); // після удару машину закручує по-справжньому
    this.esp = near(this.esp, (1 - this.shock) * (veh.assist.esp || !byHand ? 1 : 0) * (this.side || this.hand > 0.1 || this.back > 0.4 || this.swing > 0.1 ? 0 : 1) * (1 - smooth(0.3, 0.6, slip)), this.soft ? 2 : 8, dt0);
  }
  // Сили шин за один крок фізики: F уперед, L ліворуч, M обертання. Заодно крутить колеса
  tyres(veh, dt0) {
    this.read(veh); const { u, v, y, sp, beta, G, q, dir, meet, esp, tow, rec, drift } = this, s = veh.spec, dt = dt0 * q, W = veh.wheels, slip = abs(beta), tail = (s.tail ?? 1) * (1 - 0.16 * TUNE.tail), fwd = s.drive === 'fwd', { agile, nose, power: rich, stop } = veh.feel, whirl = veh.whirl, front4 = fwd ? 1 - 0.75 * max(this.side ? 1 : 0, smooth(0.1, 0.2, slip)) : (s.drive === 'awd' ? s.front ?? 0.4 : 0) * (1 - 0.85 * max(this.guard < 0.5 || this.side ? 1 : 0, smooth(0.1, 0.2, slip))); // повний привід у заносі віддає тягу назад, інакше ніс витягує машину з дуги; передньому теж допомагаємо, щоб занос тримався
    const d = this.delta, bend = smooth(0.02, 0.09, abs(d)), spun = (W[2].w + W[3].w) * s.r / 2 / q, way = this.rev ? -1 : 1;
    // Тяга мотора; у заносі не більша, ніж треба, щоб тримати дугу, а не крутитися
    const force = veh.push * MASS / s.mass / G, enough = 84000 * rich / max(sp, 17); this.power = way * lerp(force, min(force, enough), smooth(0.03, 0.12, slip)) * (1 - 0.98 * this.hand) * (1 - 0.9 * this.brake) * (1 + max(0.5 * this.exitDrive, 0.38 * tow));
    const scrub = this.rev || this.brake < 1e-4 ? 0 : this.brake * smooth(10, 16.7, sp) * smooth(0.102, 0.28, slip) * (1 - smooth(0.04, 0.55, this.hand)) * smooth(-0.8, 0, u / max(sp, 1));
    const ease = 1 + 0.9 * esp * lerp(1, 0.4, smooth(24, 46, sp)); // поки машина не в заносі, у поворот вона заходить охочіше, ніж дозволяє сніг
    let F = 0, L = 0, M = 0, hold = 0;
    for (let i = 0; i < 4; i++) {
      const w = W[i], f = i < 2, [b, z] = SEAT[i], a = f ? atan2(tan(d), 1 - b * tan(d) / WB) : 0, sn = sin(a), cs = cos(a), across = v + y * z, along = u - y * b, long = along * cs + across * sn, lat = across * cs - along * sn;
      const fz = max(420, MASS * ((f ? B : A) * 9.81 + (f ? -1 : 1) * 0.52 * this.az) / WB / 2 - sign(b) * MASS * 0.52 * this.ax / (f ? 2.77 : 3.18)) * clamp(w.load / w.load0 * 2.5, 0.001, 1); // колесо в повітрі не тримає
      const loose = smooth(0.03, 0.16, w.depth), deep = smooth(0.1, 0.4, w.depth), rally = s.loose ? lerp(1.12, 1, w.bare ?? 0) : 1, mu = (0.583 * lerp(1, lerp(1.14, 1.34, w.dry ?? 0), w.bare ?? 0) * lerp(1, 0.58, w.ice) - 0.157 * loose * (s.float ?? 1)) * rally * (f ? nose : 1.034 * tail * (1 + 0.14 * esp) * (1 - 0.1 * this.flow));
      const grab = tow * (1 - 0.85 * deep), cap = fz * mu * (f ? 1 + 0.031 * this.set + 0.035 * this.offGas + 0.18 * this.exitGrip : 1 + 0.034 * this.offGas + 0.31 * this.exitGrip + 0.32 * this.bite + 0.18 * this.catchHold) * (1 + (f ? 0.17 : 0.21) * grab), pull = f ? cap : cap * (1 + 0.22 * grab);
      const ang = atan2(lat, max(3.7, abs(long))), hand = f ? 0 : this.hand, roll = tanh(long * 2.7);
      const drag = f !== fwd ? 0 : (1 - this.gas) * (min(295, abs(long) * 14) + 106 * this.roll), diff = f || fwd ? 0 : clamp((spun - w.w * s.r / q) * 52, -340, 340), share = f ? front4 / 2 : (0.5 - clamp(0.024 * this.ax, -0.14, 0.14) * sign(b) * this.exitDrive) * (1 - front4);
      const ask = share * this.power + diff - (drag + this.brake * stop * (f ? 0.32 : 0.18) * MASS * 7.7) * roll;
      const spare = f ? 0 : max(0.19 * this.exitGrip * smooth(0.055, 0.185, slip), 0.51 * max(this.catchHold, rec * smooth(0.025, 0.68, meet) * (1 - 0.8 * drift)), this.keep, 0.29 * this.out, 0.5 * esp * bend); hold += mu * fz;
      const slow = f ? 0.93 : 0.93 - 0.34 * scrub, fd = clamp(ask, -slow * pull, (0.93 - spare) * pull * (1 - 0.22 * whirl)), left = sqrt(max(0.01, 1 - (fd / pull) ** 2));
      const flex = tanh(ang * (f ? 14 * (1 + 0.066 * this.set + 0.048 * this.offGas) : 15.5 * (1 + 0.05 * this.offGas))) * (1 - 0.15 * smooth(0.135, 0.51, abs(ang)));
      const side = -cap * ease * left * flex * (f ? 1 - 0.56 * this.bite * smooth(0, 0.15, ang * dir) : 1 - 0.085 * this.set * this.gas * smooth(0.014, 0.073, abs(d))), lock = -0.78 * cap / max(1.7, hypot(lat, long));
      const fx = lerp(fd, lock * long, hand), fy = lerp(side, lock * lat, hand), fl = fx * cs - fy * sn, fr = fy * cs + fx * sn; F += fl; L += fr; M += fr * z - fl * b;
      const over = clamp(ask / pull, -1, 1) * 0.091 + clamp((ask - fd) / pull, -0.26, 0.59) * 0.98 * (1 - 0.7 * esp); w.spin = near(w.w * s.r / q, (long + over * max(3, abs(long))) * (1 - hand), 21, dt) * q / s.r; w.over = hypot(ang / 0.13, over * 8); w.pull = share > 0 ? fd * G * s.mass / MASS : 0;
    }
    if (tow > 0) { const k = tow * (1 - 0.83 * smooth(0.12, 0.94, this.deep)) * min(4.5, 1.1 * abs(v)) * MASS / max(sp, 1); F += k * abs(v); L -= k * sign(v) * u; }
    if (scrub > 0) { const k = 0.5 * scrub * hold / sp; F -= k * u; L -= k * v; }
    L -= 0.84 * v * abs(v); M -= y * (470 + 1700 * sat(slip * 2.5) + max(0, 4 - sp) * 375);
    // Стабілізація: ніс не обертається швидше, ніж тримають шини, і не відходить від напрямку руху
    if (esp > 0.01) { const lim = ease * hold / MASS / max(sp, 3), ref = clamp(u * tan(d) / WB, -lim, lim), extra = y - clamp(y, min(0, ref), max(0, ref)); M += SPIN * esp * smooth(3, 8, sp) * (clamp(-extra * 5, -5, 5) + 14 * (beta - clamp(beta, -0.06, 0.06))) * (this.rev ? 0 : 1); }
    // У заносі вона лише страхує: далі ~40° корму не пускає, а коли клавіші відпущено, поволі вирівнює. Вимкнена — боронить тільки від дзиґи, далі ~55°
    { const k = this.guard, a = lerp(0.95, 0.66, k); M += SPIN * smooth(3, 8, sp) * this.watch * (14 * (beta - clamp(beta, -a, a)) - 3.5 * y * smooth(a - 0.26, a + 0.09, slip) * smooth(0, 0.3, -dir * y) + (this.idle ? 2.2 * k * clamp(beta, -0.5, 0.5) : 0)); }
    if (this.swing > 0.01 && sp > 1) { // перекладка: корма йде на другий бік до ~30°, а хід машина майже не губить
      const k = this.swing * (1 - smooth(0.38, 0.58, -beta * this.from)), along = 2.4 * MASS * k * this.gas / sp; M += SPIN * k * (clamp(12 * (beta + 0.62 * this.from), -8 * agile, 8 * agile) - 4.5 / agile * (y - (L * u - F * v) / (sp * sp * MASS))) - M * 0.6 * k; F += along * u; L += along * v; }
    if (this.halt > 0 && this.swing < 0.5 && this.idle) { const k = smooth(0, 0.35, this.halt) * (1 - this.swing); M += SPIN * k * (clamp(12 * beta, -5, 5) - 7 * (y - (L * u - F * v) / (sp * sp * MASS + 1))); }
    if (this.arc > 0.01 && sp > 1) { const [f, l, m] = this.steer(veh, F, L, M); F += f; L += l; M += m; }
    if (this.ebb && sp > 1) { const y1 = (L * u - F * v) / (sp * sp * MASS) + this.pace / q + 4 * (beta - this.aim); M = lerp(M, SPIN * clamp(9 * (y1 - y), -6, 6), this.ebb); } // хід повертає на y1, решта — ніс наздоганяє хід
    this.ax = near(this.ax, clamp(L / MASS, -16, 16), 16, dt); this.az = near(this.az, clamp(F / MASS, -17, 17), 16, dt);
    const m = G * s.mass / MASS; this.F = F * m; this.L = L * m; this.M = M * G / SPIN * s.inertia[1] * agile;
  }
}

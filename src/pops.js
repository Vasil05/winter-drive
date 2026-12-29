// Коли труба стріляє і коли з неї вихоплюється вогник. Вирішує одне місце, щоб постріл у колонках (exhaust.js) і спалах на зрізі труби (fx.js) збігалися.
// Попкорн на відсічці йде чергами час від часу; на найвищій передачі, коли машина просто впирається в максимальну швидкість, його немає.
// Вогник найчастіше вихоплюється, коли на високих обертах кинув газ або скинув передачу: кілька спалахів поспіль, щоразу менших, разом із попкорном.
// На відсічці й на перемиканні вгору він рідший, а після спалаху труба «відпочиває», тож постійним не буває
import { clamp } from './noise.js';

export class Pops {
  constructor(rnd = Math.random) { this.rnd = rnd; this.reset(); }
  reset() { this.left = 0; this.wait = 0; this.next = 0.4; this.rest = 2; this.heat = 0; this.gear = 2; this.gas = 0; this.cough = 0; this.cutT = 0; this.fire = false; this.over = 0; this.overT = 0; this.hard = false; this.out = { bang: 0, flame: 0, puff: 0 }; }
  span(a, b) { return a + (b - a) * this.rnd(); }
  // Чи буде вогник цього разу: chance — імовірність, rest — скільки секунд після нього труба мовчить
  spark(chance, a, b) { if (this.rest > 0 || this.heat < 0.25 || this.rnd() > chance) return false; this.rest = this.span(a, b); return true; }
  // veh → { bang: сила пострілу або 0, flame: розмір вогника або 0, puff: хмарка диму } на цей кадр
  update(dt, v) {
    const o = this.out, s = v.spec, gas = v.gasWish > 0.05 ? v.throttle ?? 0 : 0, hi = clamp(v.rpm / s.redline, 0, 1.1), top = v.gear >= s.gears.length - 1; o.bang = o.flame = o.puff = 0;
    this.rest -= dt; this.wait -= dt; this.heat = clamp(this.heat + dt * (gas > 0.35 ? 0.9 * gas * hi * hi : -0.35), 0, 1); // на обертах труба розжарюється, без газу холоне
    this.cutT = v.limiter && v.gasWish > 0.3 && v.run && v.shiftT <= 0 ? 0.15 : this.cutT - dt; this.cut = this.cutT > 0 && v.gasWish > 0.3 ? (top && !v.free ? 2 : 1) : 0; // 2 — відсічка без пострілів
    if (this.cut === 1) {
      if (this.left < 1 && (this.next -= dt) < 0) { this.left = 2 + Math.floor(this.rnd() * 4); this.fire = this.spark(0.65, 2.5, 5); this.next = this.span(1.2, 3.2); }
    } else { this.next = Math.max(this.next, 0.35); if (!this.gas || this.cut === 2) this.left = 0; }
    if (this.left > 0 && this.wait < 0) { this.left--; this.wait = this.span(0.055, 0.15); o.bang = this.span(0.55, 1); if (this.fire) { o.flame = this.span(0.7, 1.15); if (this.rnd() < 0.45) this.fire = false; } }
    // Кинув газ на високих обертах або без газу скинув передачу: постріл із вогником, а за ним ще кілька дрібніших, поки труба гаряча
    const off = gas < 0.1 && v.run, lift = off && this.hard; if (gas > 0.5) this.hard = true; else if (off) this.hard = false; if (!off) this.over = 0; // автомат, коли кинути газ, одразу скидає оберти, але труба ще гаряча
    if (off && (lift && hi > 0.5 || v.gear < this.gear && v.gear > 1 && hi > 0.42) && this.spark(0.85, 1.4, 2.8)) { this.over = 1 + Math.floor(this.rnd() * 3 + hi * 1.2); this.size = this.span(0.85, 1.2); this.overT = 0.03; }
    if (this.over > 0 && (this.overT -= dt) < 0) { this.over--; this.overT = this.span(0.09, 0.34); o.bang = Math.max(o.bang, 0.55 + 0.35 * this.size); o.flame = this.size; this.size *= this.span(0.68, 0.92); }
    // Перемикання вгору під газом: постріл щоразу, вогник зрідка
    if (v.gear > this.gear && this.gear > 1 && gas > 0.5 && hi > 0.55) { o.bang = Math.max(o.bang, 0.45 + 0.4 * gas); if (this.spark(0.35, 3, 6)) o.flame = 0.8; }
    if (v.cough > this.cough + 0.5) { o.bang = 0.22; o.puff = 1; } if (v.flare > 0.9) o.puff = 1; // чхає, коли заводиться важко, і випускає клуб диму, коли завівся
    this.gear = v.gear; this.gas = gas > this.gas ? gas : Math.max(gas, this.gas - dt * 5); this.cough = v.cough; return o;
  }
}

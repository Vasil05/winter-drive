// Вихлоп, порахований наживо: кожен циліндр стріляє своїм порядком у свій колектор, хвиля ходить трубами, відбивається
// від клапанів, стиків і зрізу труби, проходить глушник і вилітає назовні. Тому кожна машина має свій голос, оберти й газ
// чути без стрибків між записами, а постріли звучать крізь ту саму трубу. Файл працює в AudioWorklet (див. audio.js) і в Node (tools/test-sound.mjs).

// fire — кут спалаху кожного циліндра в циклі 720°, bank — у який колектор він дме; pipe — довжини труб від циліндрів, м; tail — від колектора до зрізу, м;
// cross — скільки одного боку чути в другому; open — зріз глушника, Гц; boom — на якій частоті гуде труба, Гц, і наскільки; rasp — злість під газом; hiss — шум потоку;
// pops — густота попкорну, bang — сила пострілу; cut — відсічка: тиша й газ, с; red — відсічка, об/хв; vol — вирівнює гучність між машинами
const six = (order) => order.map((_, i) => order.indexOf(i + 1) * 120);
export const PIPES = {
  // Рядні шістки BMW: рівний співучий рев, 1-5-3-6-2-4
  bmw: { fire: six([1, 5, 3, 6, 2, 4]), bank: [0, 0, 0, 1, 1, 1], pipe: [0.62, 0.55, 0.5, 0.52, 0.58, 0.66], tail: [2.5, 2.62], cross: 0.35, open: 3000, boom: [82, 9], rasp: 2.7, hiss: 0.12, pops: 0.55, bang: 0.9, cut: [0.07, 0.05], red: 6900, vol: 1 },
  e34: { fire: six([1, 5, 3, 6, 2, 4]), bank: [0, 0, 0, 1, 1, 1], pipe: [0.44, 0.4, 0.37, 0.38, 0.42, 0.47], tail: [2.1, 2.16], cross: 0.55, open: 4200, boom: [92, 9], rasp: 3.6, hiss: 0.14, pops: 0.65, bang: 1, cut: [0.06, 0.045], red: 7200, vol: 1 },
  // 2.7 V6 biturbo: рівні спалахи, але труби боків різні, тому гарчить із хрипом
  audi: { fire: [0, 240, 480, 360, 600, 120], bank: [0, 0, 0, 1, 1, 1], pipe: [0.36, 0.3, 0.26, 0.42, 0.36, 0.31], tail: [2.5, 3.0], cross: 0.12, open: 2700, boom: [74, 8], rasp: 2, hiss: 0.17, pops: 0.7, bang: 1.05, cut: [0.075, 0.05], red: 6800, vol: 1 },
  // П'ятициліндрові: 1-2-4-5-3 через 144°, голос групи B
  rs2: { fire: [0, 144, 576, 288, 432], bank: [0, 0, 0, 0, 0], pipe: [0.52, 0.42, 0.34, 0.42, 0.55], tail: [2.7], cross: 0, open: 3100, boom: [86, 7], rasp: 2.3, hiss: 0.18, pops: 0.75, bang: 1.1, cut: [0.07, 0.05], red: 7000, vol: 1 },
  s1: { fire: [0, 144, 576, 288, 432], bank: [0, 0, 0, 0, 0], pipe: [0.6, 0.45, 0.34, 0.46, 0.63], tail: [1.3], cross: 0, open: 6500, boom: [96, 8], rasp: 2.6, hiss: 0.24, pops: 1.15, bang: 1.45, cut: [0.05, 0.045], red: 8000, vol: 1 },
  // V8 4.2: 1-5-4-8-6-3-7-2, спалахи на кожен бік нерівні, звідси булькотіння
  a8: { fire: [0, 630, 450, 180, 90, 360, 540, 270], bank: [0, 0, 0, 0, 1, 1, 1, 1], pipe: [0.5, 0.44, 0.4, 0.46, 0.46, 0.4, 0.45, 0.52], tail: [2.9, 3.05], cross: 0.15, open: 2100, boom: [58, 10], rasp: 3.4, hiss: 0.1, pops: 0.4, bang: 1, cut: [0.09, 0.06], red: 6500, vol: 1 },
  // Опозитна шістка з повітряним охолодженням: коротка труба, сухий тріск, 1-6-2-4-3-5
  p911: { fire: [0, 240, 480, 360, 600, 120], bank: [0, 0, 0, 1, 1, 1], pipe: [0.7, 0.62, 0.55, 0.57, 0.65, 0.74], tail: [0.9, 0.98], cross: 0.45, open: 5200, boom: [104, 8], rasp: 2.6, hiss: 0.22, pops: 0.8, bang: 1.1, cut: [0.06, 0.045], red: 6800, vol: 1 },
  // S62: той самий порядок 1-5-4-8-6-3-7-2, але вільніший випуск на чотири труби: глухий гуркіт, що згори переходить у крик
  e39: { fire: [0, 630, 450, 180, 90, 360, 540, 270], bank: [0, 0, 0, 0, 1, 1, 1, 1], pipe: [0.4, 0.36, 0.34, 0.38, 0.38, 0.34, 0.37, 0.42], tail: [2.6, 2.7], cross: 0.4, open: 3500, boom: [66, 10], rasp: 4.2, hiss: 0.12, pops: 0.6, bang: 1.05, cut: [0.07, 0.05], red: 7000, vol: 0.92 },
  // RB26: дві турбіни, одна товста труба, гладкий металевий рев
  r34: { fire: six([1, 5, 3, 6, 2, 4]), bank: [0, 0, 0, 1, 1, 1], pipe: [0.36, 0.33, 0.3, 0.31, 0.34, 0.37], tail: [2.9, 2.96], cross: 0.85, open: 3700, boom: [78, 8], rasp: 2.9, hiss: 0.24, pops: 0.85, bang: 1.2, cut: [0.055, 0.045], red: 8000, vol: 0.95 },
  // EJ22G: колектор із нерівними трубами (дві короткі, дві довгі), звідси булькання опозитки, 1-3-2-4
  s22b: { fire: [0, 360, 180, 540], bank: [0, 0, 0, 0], pipe: [0.42, 1.25, 0.48, 1.34], tail: [2.7], cross: 0, open: 3300, boom: [72, 9], rasp: 2.5, hiss: 0.22, pops: 0.9, bang: 1.2, cut: [0.06, 0.05], red: 8000, vol: 0.68 },
  // 1JZ-GTE: дрифтова пряма труба, хрипко й голосно, стріляє найчастіше
  mark2: { fire: six([1, 5, 3, 6, 2, 4]), bank: [0, 0, 0, 1, 1, 1], pipe: [0.56, 0.46, 0.38, 0.4, 0.5, 0.6], tail: [3.1, 3.3], cross: 0.6, open: 5200, boom: [70, 9], rasp: 3.3, hiss: 0.28, pops: 1.1, bang: 1.35, cut: [0.055, 0.05], red: 7000, vol: 0.95 },
  // S50B32: рівні труби на кожен циліндр, високий металевий голос
  e36: { fire: six([1, 5, 3, 6, 2, 4]), bank: [0, 0, 0, 1, 1, 1], pipe: [0.34, 0.33, 0.32, 0.32, 0.33, 0.34], tail: [1.8, 1.84], cross: 0.3, open: 5600, boom: [100, 9], rasp: 4.4, hiss: 0.15, pops: 0.7, bang: 1.05, cut: [0.055, 0.045], red: 7600, vol: 0.88 },
};

const TAU = Math.PI * 2, HOT = 520, WARM = 420; // швидкість звуку в розпечених трубах і далі, м/с
const biquad = (fs, f, db, q) => { // підйом навколо частоти
  const A = 10 ** (db / 40), w = TAU * f / fs, al = Math.sin(w) / 2 / q, c = Math.cos(w), a0 = 1 + al / A, k = [(1 + al * A) / a0, -2 * c / a0, (1 - al * A) / a0, (1 - al / A) / a0]; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => { const y = k[0] * x + k[1] * x1 + k[2] * x2 - k[1] * y1 - k[3] * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
};
const line = (fs, m, c) => ({ b: new Float32Array(Math.max(2, Math.round(m / c * fs))), i: 0 });
const lp = (fs, f) => 1 - Math.exp(-TAU * f / fs);

export class Exhaust {
  constructor(fs, name) { this.fs = fs; this.rpm = 850; this.load = 0; this.t = 0; this.rnd = 1; this.pops = this.ticks = 0; this.set(name); }
  set(name) {
    const P = this.P = PIPES[name] ?? PIPES.bmw, fs = this.fs, n = P.fire.length;
    this.n = n; this.ph = P.fire.map((a) => (720 - a) % 720 / 720); this.amp = new Float32Array(n); this.last = new Float32Array(n);
    this.go = P.pipe.map((m) => line(fs, m, HOT)); this.ret = P.pipe.map((m) => line(fs, m, HOT)); this.loss = new Float32Array(n);
    this.tail = P.tail.map((m, i) => ({ go: line(fs, m, WARM), ret: line(fs, m, WARM), lo: 0, mu: 0, mu2: 0, back: 0, in: 0, w: 2 / (P.bank.filter((b) => b === i).length + 1.6) }));
    this.boom = biquad(fs, P.boom[0], P.boom[1], 0.8); this.body = biquad(fs, P.boom[0] * 2.7, 4, 0.9);
    this.kO = lp(fs, P.open * 1.8); this.kL = lp(fs, 5200); this.kR = lp(fs, 1400); this.kN = lp(fs, 2000); this.kD = lp(fs, 26); this.kS = lp(fs, 8500); this.dc = this.ns = this.out = this.y0 = 0;
    this.burst = Array.from({ length: 10 }, () => ({ a: 0, e: 0, r: 0, d: 0, n: 0, dn: 0, b: 0 })); this.bi = 0;
    this.thump = biquad(fs, 95, 10, 1); this.th1 = this.h1 = this.h2 = 0; this.kH = lp(fs, 42); this.kT = lp(fs, 160); this.heat = 0; this.wait = 0; this.clock = 0; this.was = 0; this.echo = new Float32Array(Math.round(fs * 0.4)); this.ei = 0; this.el = 0;
  }
  rand() { this.rnd = (Math.imul(this.rnd, 1664525) + 1013904223) | 0; return this.rnd / 2147483648; } // −1…1
  // Незгорілий бензин спалахує вже в трубі: різкий тріск і за ним низький удар
  bang(a, bank = 0) {
    const B = this.burst[this.bi = (this.bi + 1) % this.burst.length], fs = this.fs; if (a > 0.24) this.pops++; else this.ticks++; // тихе торохтіння відсічки й гучні постріли рахуємо окремо
    B.a = a * this.P.bang; B.e = 1; B.r = 1; B.n = 1; B.d = Math.exp(-1 / fs / (0.0022 + 0.0035 * a)); B.dn = Math.exp(-1 / fs / (0.0025 + 0.006 * a)); B.b = bank % this.tail.length;
  }
  // rpm, load 0…1 (газ), cut: мотор уперся у відсічку (1 — торохтить, гучні постріли додає pops.js; 2 — найвища передача, лише рветься тяга)
  // room — скільки лишити сталої луни: справжню луну місця додає place.js
  render(out, rpm, load, cut, room = 1) {
    const { P, fs, n } = this, dt = 1 / fs, two = this.tail.length > 1, kr = lp(fs, 14), kl = lp(fs, 11);
    for (let s = 0; s < out.length; s++) {
      this.rpm += (rpm - this.rpm) * kr; this.load += (load - this.load) * kl; const r = this.rpm, L = this.load, step = r / 120 * dt, hi = Math.min(1, r / P.red), live = r > 650 ? 1 : r < 330 ? 0.12 : 0.12 + 0.88 * (r - 330) / 320; // live: стартер лише перепомповує повітря, без спалахів
      // Відсічка: запалювання вмикається й вимикається кілька разів на секунду
      let dead = false; if (cut) { this.clock += dt; const c = P.cut[0] + P.cut[1]; if (this.clock > c) this.clock -= c * (1 + 0.12 * this.rand()); dead = this.clock < P.cut[0]; } else this.clock = 0;
      if (cut && !dead && this.was && cut < 2) this.bang(0.17 + 0.06 * this.rand(), this.bi); this.was = cut && dead; // газ повернувся
      // Попкорн: труба розжарюється під газом і тріщить, коли його кинули
      if (load > 0.35) this.heat = Math.min(1, this.heat + dt * (0.35 + 1.3 * load) * hi * hi * 1.6); else this.heat = Math.max(0, this.heat - dt * (r > 1800 ? 0.6 : 2.5));
      this.wait -= dt; const over = load < 0.1 && this.heat > 0.12 && r > 1900;
      const air = this.rand(); this.ns += (air - this.ns) * this.kN;
      const wide = 13 + r * 0.0026, charge = live * (dead ? 0.05 : 0.2 + 0.8 * L * (0.55 + 0.45 * hi));
      for (const T of this.tail) { const R = T.ret; T.back = R.b[R.i]; T.in = T.back * 1.6; }
      // Циліндри
      for (let i = 0; i < n; i++) {
        let p = this.ph[i] + step; if (p >= 1) { p -= 1;
          this.amp[i] = charge * (1 + this.rand() * (0.05 + 0.16 * (1 - L)));
          if (dead && cut < 2 && this.wait < 0) { this.bang(0.06 + 0.09 * Math.abs(this.rand()), P.bank[i]); this.wait = 0.02 + 0.04 * Math.abs(this.rand()); }
          else if (over && this.wait < 0) { const q = this.heat * P.pops; if (Math.abs(this.rand()) < 0.2 + 0.6 * q) { const x = Math.abs(this.rand()); this.bang((0.26 + 0.7 * x * x * x) * (0.5 + 0.5 * this.heat), P.bank[i]); this.wait = 0.018 + 0.15 * Math.abs(this.rand()) ** 2 / (0.4 + q); } else this.wait = 0.03; } }
        this.ph[i] = p; const d = p * 720, open = d < 235; let src = 0;
        if (open) { const x = d / wide; src = this.amp[i] * Math.min(1, r / 300) * (x * Math.exp(1 - x) * (1 + this.ns * P.hiss * 4) + 0.22 * Math.sin(d * 0.013369)); }
        const G = this.go[i], R = this.ret[i], b = R.b[R.i]; G.b[G.i] = src + b * (open ? 0.42 : 0.9);
        const j = G.i + 1 < G.b.length ? G.i + 1 : 0; this.last[i] = G.b[j]; G.i = j; this.tail[P.bank[i]].in += this.last[i];
      }
      // Колектори: хвиля ділиться між трубами циліндрів і спільною трубою
      for (let k = 0; k < this.tail.length; k++) { const T = this.tail[k]; T.p = T.in * T.w; }
      let y = 0, crack = 0;
      for (const B of this.burst) if (B.r > 0.0008 || B.n > 0.0008) { const v = B.a * (B.r * 1.5 - B.e * 1.5 + this.ns * B.n * 2.6); B.r *= B.d; B.e *= 0.94; B.n *= B.dn; crack += v + B.a * B.n * air * 0.9; this.tail[B.b].p += v * 1.3; }
      for (let k = 0; k < this.tail.length; k++) {
        const T = this.tail[k], O = this.tail[two ? 1 - k : k], mix = two ? P.cross : 0; let f = T.p * (1 - mix * 0.5) + O.p * mix * 0.5 - T.back;
        const G = T.go; f = f + 0.1 * f * Math.abs(f) / (1 + Math.abs(f)); G.b[G.i] = f; G.i = G.i + 1 < G.b.length ? G.i + 1 : 0;
        let e = G.b[G.i]; T.mu += (e - T.mu) * this.kO; T.mu2 += (T.mu - T.mu2) * this.kO; e = T.mu2; // глушник
        T.lo += (e - T.lo) * this.kR; const R = T.ret; R.b[R.i] = -0.62 * T.lo; R.i = R.i + 1 < R.b.length ? R.i + 1 : 0; y += e;
      }
      for (let i = 0; i < n; i++) { const R = this.ret[i], T = this.tail[P.bank[i]]; this.loss[i] += (T.p - this.last[i] - this.loss[i]) * this.kL; R.b[R.i] = this.loss[i] * 0.93; R.i = R.i + 1 < R.b.length ? R.i + 1 : 0; }
      // Зріз труби: тиск назовні — це зміна потоку, плюс шипіння самого потоку
      y /= this.tail.length; this.dc += (y - this.dc) * this.kD; const flow = y - this.dc; let o = flow * 0.55 + (y - this.y0) * (fs / 48000) * 2.2 + this.ns * P.hiss * (0.05 * live + Math.abs(flow)) * (0.3 + L); this.y0 = y;
      o = this.body(this.boom(o)); const g = P.rasp * (2.6 + 1.4 * L); o = Math.tanh(o * g + 0.25) - 0.245; // перевантажена хвиля обрізається нерівно, звідси хрипи й гармоніки
      this.th1 += (crack - this.th1) * this.kT; o += crack * 2.1 + this.thump(this.th1) * 0.42; // тріск пострілу й важкий поштовх під ним
      this.h1 += (o - this.h1) * this.kH; o -= this.h1; this.h2 += (o - this.h2) * this.kH; o -= this.h2; // нижче 40 Гц колонки лише хриплять
      // Луна від дороги, стін і лісу: пострілам дає простір
      const E = this.echo, m = E.length, at = (t) => E[(this.ei - Math.round(t * fs) + m) % m]; this.el += ((at(0.011) * 0.22 + at(0.029) * 0.16 + at(0.083) * 0.12 + at(0.171) * 0.13 + at(0.31) * 0.08) - this.el) * this.kR; E[this.ei] = o + this.el * 0.35; this.ei = this.ei + 1 < m ? this.ei + 1 : 0;
      this.out += ((o + this.el * room) * (0.62 + 0.38 * Math.max(L, hi * 0.6)) * P.vol - this.out) * this.kS; out[s] = Math.tanh(this.out * 0.8);
    }
    return out;
  }
}

if (typeof registerProcessor === 'function') registerProcessor('exhaust', class extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [['rpm', 850], ['load', 0], ['cut', 0], ['room', 1]].map(([name, defaultValue]) => ({ name, defaultValue, automationRate: 'k-rate' })); }
  constructor(o) { super(); this.x = new Exhaust(sampleRate, o.processorOptions?.car); this.port.onmessage = ({ data: d }) => { if (d.car) this.x.set(d.car); else if (d.bang) this.x.bang(d.bang, this.x.bi); }; }
  process(_, [[out]], p) { if (out) this.x.render(out, p.rpm[0], p.load[0], Math.round(p.cut[0]), p.room[0]); return true; }
});

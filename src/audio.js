// Звук: вихлоп машини гравця рахує наживо exhaust.js (AudioWorklet). Де його немає, двигун зібрано з петель на сталих обертах
// (1000, 2000 … 7000), між якими йде плавний перехід. Чужі машини завжди грають петлю. Сніг, вітер, сигнал і удари — записи. Звідки що взято — у README.
import { clamp, lerp } from './noise.js';
import { VER } from './layers.js';
import { squeal } from './skid.js';
import { PIPES } from './exhaust.js';
import { Rooms } from './place.js';

const WRAP = 0.12, IDLE = 0.2; // запас навколо петлі, щоб MP3 не клацав на шві
const LOOPS = ['turbo', 'snow-roll', 'snow-plow', 'wind', 'horn'], HITS = ['hit-1', 'hit-2', 'hit-3', 'hit-4', 'thump', 'shift', 'tick-on', 'tick-off'];
// Запуск двигуна, справжні записи: [довге прокручування, запис зі схопленням, чи грати його цілим у звичайному запуску, темп першого, темп другого]
const START = { bmw: ['crank-4', 'start-6', 0, 1.06, 1.04], e34: ['crank-4', 'start-6', 0, 1.1, 1.1], audi: ['crank-6', 'start-6', 1, 1, 1], rs2: ['crank-6', 'start-6', 1, 0.95, 0.95], s1: ['crank-6', 'start-6', 1, 1.05, 1.06], a8: ['crank-8', 'start-8', 1, 1, 1], p911: ['crank-6', 'start-6', 0, 1.12, 1.16],
  e39: ['crank-8', 'start-8', 1, 1.05, 1.06], r34: ['crank-6', 'start-6', 1, 1.04, 1.03], s22b: ['crank-4', 'start-6', 0, 0.96, 0.93], mark2: ['crank-6', 'start-6', 1, 0.97, 0.98], e36: ['crank-4', 'start-6', 0, 1.08, 1.07] };
const CATCH = { 'start-6': 0.855, 'start-8': 0.905 }; // на якій секунді запису мотор схоплює
const fetchBuf = async (c, n) => { const r = await fetch(`sounds/${n}.mp3${VER}`); if (!r.ok) throw new Error(n); return c.decodeAudioData(await r.arrayBuffer()); };

export class Sound {
  constructor() {
    const C = this.c = new (window.AudioContext || window.webkitAudioContext)();
    this.muted = this.away = this.asleep = false; this.buf = {}; this.eng = {}; this.ex = null; this.wasHit = 0; this.lastGear = 1; this.pop = 0;
    this.master = this.G(0, C.destination);
    const comp = C.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3.5; comp.connect(this.master); this.mix = this.F('highpass', 32, 0.7, comp); // гул, якого не чути, лише з'їдав гучність
    // Два регулятори гравця: середовище (вітер, сніг, шини, удари, чужі машини) і своя машина (вихлоп, турбіна, передачі)
    this.vol = { car: 1, env: 1 }; this.out = this.G(1, this.mix); this.own = this.G(1, this.mix); this.demoT = 0;
    // Луна місця (place.js): крізь неї йде все, що звучить надворі. Гучність у неї та сама, що в самих звуків
    this.rooms = new Rooms(this); this.envEcho = this.G(1, this.rooms.in); this.ownEcho = this.G(1, this.rooms.in); this.exEcho = this.G(0, this.rooms.in);
    // Кабіна: усе, що звучить зовні, приходить у салон приглушеним
    this.cabF = this.F('lowpass', 20000, 0.5, this.out); this.cab = this.G(1, this.cabF); this.cab.connect(this.envEcho); this.near = this.G(1, this.out); this.near.connect(this.envEcho); this.engCab = this.F('lowpass', 20000, 0.5, this.own); this.boom = this.F('peaking', 95, 0.9, this.engCab); this.boom.gain.value = 0;
    this.engBus = this.G(1, this.boom); this.engBus.connect(this.ownEcho); this.engLp = this.F('lowpass', 3000, 0.6, this.engBus); this.engIn = this.G(1, this.engLp);
    // Легке насичення під навантаженням робить випуск злішим
    const ws = C.createWaveShaper(), k = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; k[i] = Math.tanh(x * 2.6 + 0.12) * 0.72; } ws.curve = k; ws.oversample = '2x';
    this.drive = this.G(0, ws); this.dry = this.G(1, this.engIn); ws.connect(this.engIn); this.engSum = this.G(1, this.dry); this.engSum.connect(this.drive);
    this.noise = this.makeNoise(); this.wipeG = this.noiseChan('bandpass', 620, 1.6); this.popG = this.noiseChan('lowpass', 420, 0.8, this.engCab);
    // Асфальт: низький гул протектора й мокре шипіння замість хрускоту
    this.humG = this.noiseChan('bandpass', 190, 1.1); this.wetG = this.noiseChan('bandpass', 2600, 0.5);
    // Вихлоп гучніший за решту й має власний шлях: у салоні його глушить обшивка, але низ і постріли лишаються
    const lim = C.createWaveShaper(), lk = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 2, a = Math.abs(x); lk[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.38 * Math.tanh((a - 0.6) / 0.38)); } lim.curve = lk; // удар не має хрипіти, хоч який гучний
    this.master.disconnect(); this.master.connect(this.G(0.5, lim)); this.tap = this.G(1, C.destination); lim.connect(this.tap); // tap — кран на самому виході: повз нього не йде нічого, навіть радіо
    this.exG = this.G(0, this.master); this.exLow = this.F('lowshelf', 130, 0.7, this.exG); this.exLow.gain.value = 5; this.exAir = this.F('highshelf', 1400, 0.7, this.exLow); this.exAir.gain.value = 0; this.exLp = this.F('lowpass', 12000, 0.5, this.exAir);
    // Занос: вереск гуми на асфальті й шурхіт снігу, який гребуть шини боком
    this.skidG = this.G(0, this.cab); this.skidF = this.F('peaking', 1500, 0.8, this.skidG); this.skidF.gain.value = 5; const sq = squeal(C.sampleRate), sb = C.createBuffer(1, sq.length, C.sampleRate), sk = this.skid = C.createBufferSource(); sb.getChannelData(0).set(sq); sk.buffer = sb; sk.loop = true; sk.connect(this.skidF); sk.start();
    this.scrubF = this.F('highpass', 500, 0.6, this.cab); this.gritG = this.noiseChan('bandpass', 1700, 0.6);
    this.keys = Promise.all(['start-6', 'crank-4', 'crank-6', 'start-8', 'crank-8'].map(async (n) => { this.buf[n] = await fetchBuf(this.c, n).catch(() => null); })); this.ready = this.load();
  }
  G(v, to) { const g = this.c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
  F(type, f, q, to) { const b = this.c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; }
  makeNoise() { const C = this.c, b = C.createBuffer(1, C.sampleRate * 2, C.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = C.createBufferSource(); s.buffer = b; s.loop = true; s.start(); return s; }
  noiseChan(type, f, q, to = this.cab) { const g = this.G(0, to), b = this.F(type, f, q, g); this.noise.connect(b); return g; }
  loop(name, to, gain = 0) {
    const b = this.buf[name]; if (!b) return null; const s = this.c.createBufferSource(), g = this.G(gain, to);
    s.buffer = b; s.loop = true; s.loopStart = WRAP; s.loopEnd = WRAP + this.len(name); s.connect(g); s.start(0, WRAP); return { s, g: g.gain, r: s.playbackRate, node: g };
  }
  len(name) { return /^bmw-/.test(name) ? 1.92 : { turbo: 3, 'snow-roll': 4, 'snow-plow': 4, wind: 4.4, horn: 56807 / 44100 }[name]; }
  async load() {
    await Promise.all([...LOOPS, ...HITS].map(async (n) => { this.buf[n] = await fetchBuf(this.c, n).catch(() => null); }));
    this.roll = this.loop('snow-roll', this.cab); this.plow = this.loop('snow-plow', this.cab); this.scrub = this.loop('snow-plow', this.scrubF); this.wind = this.loop('wind', this.out); this.gust = this.loop('wind', this.out); this.turbo = this.loop('turbo', this.engBus); this.hornL = this.loop('horn', this.cab);
    this.buf['bmw-3'] ??= await fetchBuf(this.c, 'bmw-3').catch(() => null); // голос чужих машин
    try {
      await this.c.audioWorklet.addModule('src/exhaust.js' + VER); this.exCar = this.car ?? 'bmw';
      const x = new AudioWorkletNode(this.c, 'exhaust', { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { car: this.exCar } }); x.connect(this.exLp); x.connect(this.exEcho); this.ex = x; if (this.car && this.car !== this.exCar) this.engine(this.car);
    } catch (e) { console.warn(e); this.loaded = true; await this.engine(this.car ?? 'bmw'); }
    this.loaded = true; await this.rooms.load((n) => fetchBuf(this.c, n));
  }
  async engine(name) {
    this.car = name; if (this.ex) { if (this.exCar !== name) this.ex.port.postMessage({ car: this.exCar = name }); return; }
    if (!this.loaded && this.c.audioWorklet && !this.exCar) return; // вихлоп ще готується й сам візьме потрібну машину
    if (this.eng.l) return; this.eng = { l: [] }; await Promise.all([1, 2, 3, 4, 5, 6, 7].map(async (k) => { this.buf[`bmw-${k}`] ??= await fetchBuf(this.c, `bmw-${k}`).catch(() => null); }));
    this.eng = { l: [1, 2, 3, 4, 5, 6, 7].map((k) => this.loop(`bmw-${k}`, this.engSum)) };
  }
  // Плавно до потрібного значення. Те саме двічі не посилаємо: параметр, який стоїть, браузер не перераховує
  to(p, x, k = 0.05, t = this.c.currentTime) { if (!p || Math.abs(x - p.aim) <= 1e-4 * Math.max(1, Math.abs(x))) return; p.aim = x; p.setTargetAtTime(x, t, k); }
  // Тиша справжня: кран на виході закрито, а за мить зупинено весь звук разом із радіо, тож грати вже нічому. Вимикає гравець (muted) або схована вкладка (away)
  get quiet() { return this.muted || this.away; }
  resume() { this.gate(); }
  mute(v = !this.muted) { this.muted = v; this.gate(); return v; }
  hide(v) { this.away = v; this.gate(); }
  gate() {
    const g = this.tap.gain, t = this.c.currentTime, off = this.quiet; this.radio?.hold(off); clearTimeout(this.nap); if (off && this.asleep) { if (this.c.state === 'running') this.c.suspend(); return; }
    if (off) { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + 0.05); this.unstart(); this.demoT = 0; const sleep = () => { this.asleep = true; this.c.suspend(); }; if (this.away) sleep(); else this.nap = setTimeout(sleep, 150); return; }
    this.c.resume(); if (this.asleep || g.value < 1) { g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.linearRampToValueAtTime(1, t + 0.12); } this.asleep = false;
  }
  // Скільки секунд крутити звичайний запуск, щоб запис дійшов до схоплення без жодного шва; де цілого запису немає, вирішує фізика
  crankTime() { const [, take, whole, , k] = START[this.car] ?? START.bmw; this.turn = k * (0.97 + 0.07 * Math.random()); return whole ? CATCH[take] / this.turn : undefined; }
  play(name, rate, from, k, inside) { const C = this.c, t = C.currentTime, s = C.createBufferSource(), lp = this.F('lowpass', inside ? 2600 : 14000, 0.5, this.own); lp.connect(this.ownEcho); const g = this.G(0, lp); s.buffer = this.buf[name]; s.playbackRate.value = rate; s.connect(g); g.gain.linearRampToValueAtTime(k, t + 0.012); s.start(t, Math.max(0, from)); return { s, g: g.gain, rate }; }
  // Стартер крутить, доки крутить фізика: update щокадру звіряється з нею, тож підгазував — і мотор схоплює раніше
  starter(v, inside) {
    if (this.quiet) return;
    const [crank, take, whole, kc, kt] = START[this.car] ?? START.bmw, solo = whole && !v.late, name = solo ? take : crank, rate = solo ? this.turn ?? kt : kc; if (!this.buf[name] || !this.buf[take]) return;
    this.st = { ...this.play(name, rate, solo ? CATCH[take] - v.crank * rate : (v.crankAll - v.crank) * rate, inside ? 0.62 : 0.6, inside), solo, take, kt };
  }
  // Мотор схопив: запис «схоплення» за пів секунди розчиняється в живому вихлопі
  caught(inside) {
    let q = this.st; const t = this.c.currentTime, cut = (x, at, k) => { x.g.cancelScheduledValues(t); x.g.setValueAtTime(inside ? 0.62 : 0.6, t); x.g.setTargetAtTime(0, t + at, k); x.s.stop(t + at + k * 7); };
    if (!q.solo) { cut(q, 0, 0.03); q = this.play(q.take, q.kt, CATCH[q.take] - 0.02, inside ? 0.62 : 0.6, inside); q.g.setTargetAtTime(0, t + 0.24, 0.2); q.s.stop(t + 1.7); } else cut(q, 0.24, 0.2);
    this.st = null; this.tail = q; this.woke = t;
  }
  unstart() { const t = this.c.currentTime; for (const x of [this.st, this.tail]) if (x) { x.g.cancelScheduledValues(t); x.g.setTargetAtTime(0, t, 0.025); } this.st = this.tail = null; }
  // Реле поворотів, справжній запис: увімкнення й вимкнення клацають по-різному
  relay(on, inside) { this.hit(on ? 'tick-on' : 'tick-off', inside ? 0.34 : 0.16, 1, this.mix); }
  // Гучність 0…1,5 з меню; demo дає одразу почути її, бо гра тим часом стоїть
  volume(k, v) { this.vol[k] = clamp(v, 0, 1.5); }
  level(k) { const v = this.vol[k]; return v < 1 ? v ** 1.6 : v; }
  demo(k) {
    if (this.quiet || !this.loaded) return; const t = this.c.currentTime, S = (p, x, d = 0, q = 0.05) => { if (p) p.aim = NaN; p?.cancelScheduledValues(t + d); p?.setTargetAtTime(x, t + d, q); }, car = k === 'car';
    if (car && !this.ex) return; const go = !(t < this.demoT && this.demoK === k); this.demoT = t + 1.6; this.demoK = k;
    S(this.master.gain, 0.85); S(this.own.gain, 0); S(this.out.gain, car ? 0 : this.level('env')); S(this.exG.gain, car ? 1.3 * this.level('car') : 0);
    if (!car) { S(this.wind?.g, 0.3); S(this.wind?.r, 1.3); S(this.roll?.g, 0.7); S(this.roll?.r, 1); S(this.plow?.g, 0.2); return; }
    if (!go) return; const P = this.ex.parameters; S(this.exLp.frequency, 12000); P.get('cut').value = 0; S(P.get('rpm'), 5200, 0, 0.25); S(P.get('load'), 1); S(P.get('load'), 0, 0.8, 0.02); S(P.get('rpm'), 1500, 0.8, 0.5);
  }
  hush() { if (this.c.currentTime < this.demoT) return; this.to(this.master.gain, 0, 0.12); } // меню: гра стоїть, двигуна не чути
  hit(name, gain, rate = 1, to = this.cab) { const b = this.buf[name]; if (!b || this.quiet) return; const s = this.c.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; s.connect(this.G(gain, to)); s.start(); }
  update(v, inside, wph, on, o = {}) {
    if (this.quiet) return; const t = this.c.currentTime, S = (p, x, k) => this.to(p, x, k, t), sp = Math.hypot(v.v[0], v.v[2]);
    S(this.master.gain, o.playing ? 0.85 : 0, 0.12);
    this.demoT = 0; const env = this.level('env'), own = this.level('car'); S(this.out.gain, env); S(this.own.gain, own); S(this.envEcho.gain, env * 0.8); S(this.ownEcho.gain, own);
    // --- місце: ліс глушить верхи, у тунелі гуде низ, у полі більше вітру
    const pl = o.place, tun = pl?.tun ?? 0, wood = (1 - tun) * (pl ? (pl.wood[0] + pl.wood[1]) / 2 : 0), wall = (1 - tun) * (pl ? (pl.wall[0] + pl.wall[1]) / 2 : 0), field = (1 - tun) * (1 - wood) * (1 - wall); if (pl) this.rooms.update(pl, inside);
    S(this.cabF.frequency, inside ? 1500 : 16000 - 7000 * wood); S(this.engCab.frequency, inside ? 1500 : 16000); S(this.boom.gain, inside ? 6 : 1);
    // --- двигун
    if (o.playing && v.crank > 0 && !this.st) this.starter(v, inside); else if (this.st && !(v.crank > 0)) { if (v.run) this.caught(inside); else this.unstart(); } else if (this.st && !this.st.solo) S(this.st.s.playbackRate, this.st.rate * (1 + 0.17 * Math.min(1, v.cough)), 0.03); // підхоплює: стартерові на мить легше
    const rpm = clamp(v.rpm, v.run ? 550 : 0, 8600), th = v.limiter || !v.run ? 0 : (v.throttle ?? 0) * (v.shiftT > 0 ? 0.25 : 1); this.th = lerp(this.th ?? 0, th, 0.25);
    const live = rpm * (1 + (rpm < 1100 ? 0.012 * Math.sin(t * 7.3) + 0.008 * Math.sin(t * 17.1) : 0)), x = clamp(live / 1000, 1, 7), a = Math.min(6, Math.floor(x)), f = x - a;
    this.eng.l?.forEach((e, i) => { if (!e) return; const k = i + 1, w = k === a ? Math.cos(f * 1.5708) : k === a + 1 ? Math.sin(f * 1.5708) : 0; S(e.r, live / (k * 1000), 0.018); S(e.g, w, 0.03); });
    const T = this.th, over = T < 0.08 && rpm > 1900 ? 1 : 0; // 1 — гальмування двигуном
    S(this.dry.gain, IDLE + 0.62 * T + 0.2 * (rpm / 7000)); S(this.drive.gain, T * T * 0.55 + (rpm > 4500 ? 0.12 : 0)); S(this.engLp.frequency, (inside ? 420 : 1100) + rpm * (0.18 + T * (inside ? 0.42 : 0.95)));
    S(this.engBus.gain, (inside ? 1.15 : 1) * (v.run ? 1 : 0));
    const bang = o.pops?.out.bang ?? 0; if (!this.ex && (bang > 0.3 || over && Math.random() < 0.035 && rpm > 2600)) this.pop = 1; S(this.popG.gain, this.pop * (inside ? 0.12 : 0.3), 0.004); this.pop *= 0.55; // «прострілює» на скиданні газу
    if (this.ex) {
      const X = (n, x, k) => S(this.ex.parameters.get(n), x, k), gas = v.gasWish < 0.05 || !v.run ? 0 : v.throttle ?? 0;
      X('rpm', live, 0.012); X('load', v.crank > 0 ? 0.55 * Math.min(1, v.cough) : gas * (v.shiftT > 0 ? 0.2 : 1), 0.015); // стартер крутить: чути, як мотор підхоплює, коли підгазовують
      this.ex.parameters.get('cut').value = o.pops?.cut ?? 0; // відсічка
      if (bang) this.ex.port.postMessage({ bang }); // коли стріляти, вирішує pops.js: разом із пострілом буває вогник
      const up = this.woke ? clamp(0.3 + (t - this.woke) * 1.5, 0, 1) : 1; S(this.exG.gain, (inside ? 1.25 : 1.3) * own * up); S(this.exLp.frequency, (inside ? 3000 : 12000) * (1 - 0.35 * wood)); S(this.exLow.gain, (inside ? 4 : 3) + 2.5 * tun);
      S(this.exAir.gain, -8 * wood, 0.3); S(this.exEcho.gain, 1.25 * own * up); X('room', pl ? 1 - 0.55 * field - 0.35 * tun - 0.25 * Math.min(1, wood + wall) : 1, 0.3); // сталу луну самого вихлопу заступає справжня
    }
    if (this.turbo) { const b = v.spec.turbo ? v.boost * clamp((rpm - 1300) / 2500, 0, 1) : 0; S(this.turbo.r, 0.5 + 0.75 * b + rpm / 16000, 0.08); S(this.turbo.g, b * b * (inside ? 0.05 : 0.11), 0.06); }
    if (v.gear !== this.lastGear && v.gear !== 1) this.hit('shift', 0.35, 0.9 + Math.random() * 0.2, this.own); this.lastGear = v.gear;
    // --- колеса на снігу
    let rub = 0, plough = 0, slip = 0, deep = 0, con = 0, ice = 0, bare = 0; for (const w of v.wheels) if (w.contact) { const on = w.bare ?? 0, z = Math.hypot((w.w * v.spec.r - w.vlong) * 0.7, w.vlat); rub += on * clamp((z - 1.6) / 6, 0, 1) * (0.7 + 0.3 * (w.dry ?? 0)) / 4; plough += (1 - on) * (1 - 0.5 * (w.ice ?? 0)) * clamp((z - 1) / 7, 0, 1) / 4; bare += (w.bare ?? 0) / 4; slip += Math.hypot(w.w * v.spec.r - w.vlong, w.vlat) / 4; deep += w.sink / 4; con += 0.25; ice += w.ice / 4; }
    const s1 = Math.min(6, slip), act = sp + s1 * 1.6, dry = this.dryK = lerp(this.dryK ?? 0, bare, 0.12);
    S(this.humG.gain, dry * Math.min(0.55, sp * 0.02) * (inside ? 1.5 : 0.8), 0.08); S(this.wetG.gain, dry * Math.min(0.12, sp * 0.0055) * (inside ? 0.9 : 1.3), 0.08);
    S(this.roll?.g, con * Math.min(1.15, act * 0.045 + Math.min(1, act * 0.3) * deep * 1.6) * (1 - 0.6 * ice) * (1 - 0.82 * dry) * (inside ? 1.5 : 1)); S(this.roll?.r, clamp(0.62 + act * 0.024, 0.6, 1.35));
    S(this.plow?.g, Math.min(1.7, Math.min(1.4, v.plow * 0.9) + (1 - 0.85 * dry) * con * Math.min(0.75, act * 0.02 + deep * Math.min(1, sp) * 1.1)) * (inside ? 1.8 : 1), 0.04); S(this.plow?.r, clamp(0.55 + sp * 0.03 + slip * 0.03, 0.55, 1.4));
    // --- занос: що більше ковзання, то голосніше й вище
    S(this.skidG.gain, Math.pow(rub, 0.7) * (inside ? 1.15 : 0.95), rub > (this.rub ?? 0) ? 0.05 : 0.09); S(this.skid.playbackRate, 0.84 + 0.26 * rub + Math.min(0.12, sp * 0.004), 0.08); this.rub = rub;
    S(this.scrub?.g, Math.pow(plough, 0.8) * (inside ? 2 : 1.6), 0.06); S(this.scrub?.r, 1.15 + 0.6 * plough, 0.08); S(this.gritG.gain, Math.pow(plough, 0.8) * (inside ? 0.2 : 0.13), 0.06);
    // --- вітер
    const g = o.wind ?? 1, q = 0.5 + 0.5 * Math.sin(t * 0.41) * Math.sin(t * 0.17 + 1);
    S(this.wind?.g, Math.min(0.85, sp * sp * 0.00075) * (inside ? 0.6 : 1) * (1 - 0.35 * tun), 0.15); S(this.wind?.r, 0.9 + sp * 0.022, 0.2); S(this.gust?.g, (0.05 + 0.1 * g * q) * g * (inside ? 0.5 : 1) * (1 - tun) * (1 - 0.45 * wood - 0.3 * wall) * (1 + 0.3 * field), 0.4); S(this.gust?.r, 0.6 + 0.3 * q, 0.5);
    S(this.wipeG.gain, on ? 0.03 * Math.pow(Math.abs(Math.sin(wph * 6.283)), 1.5) : 0, 0.02); if (on && ((this.wp ?? 0) < 0.5) !== (wph < 0.5)) this.hit('shift', 0.09, 0.62, this.out); this.wp = wph;
    if (o.playing && !!o.flash !== !!this.flash) { this.flash = o.flash; this.relay(o.flash, inside); }
    S(this.hornL?.g, o.horn ? 0.95 : 0, 0.012);
    if (v.hit > 1 && this.wasHit < 0.6) { const h = clamp(v.hit / 9, 0.15, 1); this.hit('hit-' + (1 + Math.floor(Math.random() * 4)), h * 1.4, 0.85 + Math.random() * 0.25, this.near); this.hit('thump', h * 1.5, 0.8, this.near); } this.wasHit = v.hit;
    if (v.plow > 1.1 && !this.bank) { this.bank = true; this.hit('thump', clamp(v.plow * 0.45, 0.3, 1.3), 0.6, this.near); } else if (v.plow < 0.3) this.bank = false;
  }
  // Зустрічна машина: двигун і шурхіт коліс із боку, з ефектом Доплера
  crash(v) { const h = clamp(v / 9, 0.1, 0.9); this.hit('hit-' + (1 + Math.floor(Math.random() * 4)), h, 0.8 + Math.random() * 0.3, this.cab); this.hit('thump', h, 0.7, this.cab); } // хтось ударив когось поруч
  traffic(d, side, closing, horn) {
    if (!this.buf['bmw-3'] || this.quiet) return; const C = this.c, t = C.currentTime, S = (p, x, k) => this.to(p, x, k, t);
    if (!this.tr) { const pan = C.createStereoPanner(); pan.connect(this.cab); this.tr = { pan, e: this.loop('bmw-3', pan), r: this.loop('snow-plow', pan), h: this.loop('horn', pan) }; }
    const T = this.tr, a = d < 90 ? 1 / (1 + (d / 7) ** 2) : 0, k = 343 / (343 - closing); S(T.pan.pan, clamp(side, -0.9, 0.9), 0.04); S(T.e?.g, a * 0.55, 0.05); S(T.e?.r, 0.82 * k, 0.05); S(T.r?.g, a * 1.8, 0.05); S(T.r?.r, 1.15 * k, 0.05); S(T.h?.g, horn ? 0.6 / (1 + d / 25) : 0, 0.03); S(T.h?.r, 0.9 * k, 0.05);
  }
}

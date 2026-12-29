// Автомагнітола: грає файли користувача. Файли не виходять за межі його браузера.
const DB = 'peremety-radio';
const open = () => new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('t', { keyPath: 'id', autoIncrement: true }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async (mode, f) => { const d = await open(); try { return await new Promise((ok, no) => { const t = d.transaction('t', mode), q = f(t.objectStore('t')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } };
const LIMIT = 60 * 1048576; // більші файли граються, але не запам'ятовуються

export class Radio {
  constructor(onChange, toast) {
    this.list = []; this.i = 0; this.on = false; this.vol = 0.7; this.el = new Audio(); this.el.loop = false; this.change = onChange; this.toast = toast; this.bad = 0;
    this.el.addEventListener('ended', () => this.next(1, true)); this.el.addEventListener('playing', () => { this.bad = 0; });
    this.el.addEventListener('error', () => { if (!this.on || !this.list.length) return; this.toast('Не вдалося відтворити: ' + this.name); if (++this.bad < this.list.length) this.next(1, true); else this.stop(); });
    tx('readonly', (s) => s.getAll()).then((a) => { if (a?.length) { this.list = [...a.map((x) => ({ id: x.id, name: x.name, blob: x.blob })), ...this.list]; this.change(); } }).catch(() => { /* сховище недоступне: радіо працює до закриття вкладки */ });
  }
  get name() { return this.list[this.i]?.name ?? ''; }
  // Підключити до звуку гри: у салоні грають динаміки, зовні чути глухий бас
  wire(sound) {
    if (this.node) return; const C = sound.c; this.node = C.createMediaElementSource(this.el); this.hp = sound.F('highpass', 70, 0.7); this.lp = sound.F('lowpass', 11000, 0.6); this.mid = sound.F('peaking', 1400, 0.8); this.mid.gain.value = 2.5; this.g = sound.G(this.vol);
    this.node.connect(this.hp).connect(this.mid).connect(this.lp).connect(this.g).connect(sound.master); this.c = C; this.an = C.createAnalyser(); this.an.fftSize = 64; this.an.smoothingTimeConstant = 0.5; this.node.connect(this.an); /* рівні на дисплеї */ sound.radio = this; this.hold(sound.quiet);
  }
  async add(files) {
    const ok = [...files].filter((f) => /^(audio|video)\//.test(f.type) || /\.(mp3|m4a|aac|ogg|oga|opus|flac|wav|webm|mp4)$/i.test(f.name)); if (!ok.length) { this.toast('Це не схоже на музику. Підійдуть MP3, M4A, OGG, FLAC, WAV'); return; }
    const first = this.list.length; for (const f of ok) { const t = { name: f.name.replace(/\.[^.]+$/, ''), blob: f }; this.list.push(t); if (f.size < LIMIT) tx('readwrite', (s) => s.add({ name: t.name, blob: f })).then((id) => { t.id = id; }).catch(() => {}); }
    this.i = first; this.play();
  }
  play() {
    const t = this.list[this.i]; if (!t) { this.toast('Перетягни файл із музикою на гру або додай його в меню'); return; }
    if (this.cur !== t) { if (this.url) URL.revokeObjectURL(this.url); this.url = URL.createObjectURL(t.blob); this.el.src = this.url; this.cur = t; }
    this.on = true; if (!this.held) this.el.play().catch((e) => { if (e.name === 'NotAllowedError') this.wait = true; }); this.toast('♪ ' + t.name); this.change();
  }
  stop() { this.on = false; this.el.pause(); this.change(); }
  toggle() { if (this.on) { this.stop(); this.toast('Радіо вимкнено'); } else this.play(); }
  next(d = 1, auto = false) { if (!this.list.length) return this.play(); this.i = (this.i + d + this.list.length) % this.list.length; if (auto && this.list.length === 1) this.cur = null; this.play(); }
  pick(i) { this.i = i; this.play(); }
  remove(i) { const [t] = this.list.splice(i, 1); if (t.id != null) tx('readwrite', (s) => s.delete(t.id)).catch(() => {}); if (t === this.cur) { this.stop(); this.cur = null; } if (this.i >= i && this.i > 0) this.i--; this.change(); }
  // Звук вимкнено або вкладку сховано: музика стає на паузу, а не грає тихо сама собі
  hold(v) { this.held = this.el.muted = v; if (v) this.el.pause(); else if (this.on && this.el.paused) this.el.play().catch(() => { this.wait = true; }); }
  volume(v) { this.vol = Math.max(0, Math.min(1, v)); }
  update(inside, playing, muted) {
    if (this.on && this.wait && playing && !this.held) { this.wait = false; this.el.play().catch(() => {}); }
    if (!this.g) return; const t = this.c.currentTime; this.lp.frequency.setTargetAtTime(inside ? 11000 : 260, t, 0.1); this.g.gain.setTargetAtTime(muted ? 0 : this.vol * this.vol * (inside ? 1.6 : 0.9) * (playing ? 1 : 0.5), t, 0.1);
  }
}

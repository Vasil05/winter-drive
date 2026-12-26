// Екрани BMW M3: приборка перед водієм і головний екран CarPlay посередині. Обидва малюються на полотні, значки намальовані тут же.
import * as THREE from 'three';
import { clamp, lerp } from './noise.js';
const F = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', W = 1024, H = 360, CW = 1024, CH = 396;
const RED = '#ff2d2d', AMBER = '#ffb02a', DIM = '#8795a8', OFF = '#1b222d', M3 = ['#5fc3f0', '#2a4ea2', '#e4252c'];
const rows = { top: [[0.1313, 1.0035, 0.4444], [0.0560, 1.0036, 0.4337], [-0.0421, 1.0037, 0.4203], [-0.1271, 1.0038, 0.4080]], low: [[0.1370, 0.9080, 0.4081], [0.0704, 0.9091, 0.3984], [-0.0274, 0.9093, 0.3845], [-0.1239, 0.9094, 0.3709]] }; // точки скла екрана в самій моделі
function centreGlass() { // вигнута поверхня по точках моделі, на 2 мм ближче до водія
  const P = [], U = [], I = [], a = rows.top, b = rows.low; for (let i = 0; i < 4; i++) { P.push(a[i][0], a[i][1] + 0.0007, a[i][2] - 0.002, b[i][0], b[i][1] + 0.0007, b[i][2] - 0.002); const u = (a[0][0] - a[i][0]) / (a[0][0] - a[3][0]); U.push(u, 1, u, 0); if (i < 3) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}

export class Screens {
  constructor(add) {
    const make = (n, w, h, geo) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; add('cockpit_' + n, new THREE.MeshStandardMaterial({ name: 'display_' + n, map: t, roughness: 0.35 }), geo); return { g: c.getContext('2d'), t }; };
    this.a = make('cluster', W, H, new THREE.PlaneGeometry(0.3, 0.1055).rotateX(-0.2).rotateY(Math.PI).translate(0.376, 0.957, 0.462)); this.b = make('centre', CW, CH, centreGlass());
    this.wait = 0; this.born = 0; this.warm = 0; this.minute = -1; this.mode = 0;
  }
  // dash: { live, on, high, fog, odo } — те, чого сама машина не знає
  update(dt, veh, lit, dash = {}) {
    if (dash.live !== false) this.born += dt; if (veh.rpm > 600) this.warm = Math.min(1, this.warm + dt / 150); this.mode = lerp(this.mode, veh.assist.esp ? 0 : 1, 1 - Math.exp(-dt * 9));
    const now = new Date(), m = now.getHours() * 60 + now.getMinutes(); if (m !== this.minute) { this.minute = m; this.home(now); this.b.t.needsUpdate = true; }
    if ((this.wait -= dt) > 0) return; this.wait = 0.045; this.cluster(veh, dash, now); this.a.t.needsUpdate = true;
  }

  // --- приборка: ROAD зі стабілізацією (швидкість ліворуч, оберти праворуч), SPORT без неї (стрічка обертів угорі, велика передача)
  cluster(veh, dash, now) {
    const { g } = this.a, sweep = this.born < 1.7 ? Math.sin(Math.min(1, this.born / 1.7) * Math.PI) : 0; // вмикання: шкали пробігають до кінця й назад
    const top = veh.spec.redline, kmh = Math.abs(veh.speed) * 3.6 * 1.02, sp = Math.max(kmh, sweep * 300), rpm = Math.max(veh.rpm, sweep * 8000), red = lerp(5800, top, this.warm), warn = red - 700; // холодний мотор: червона зона нижче й піднімається, доки він гріється
    const gear = veh.gear === 0 ? 'R' : veh.gear === 1 ? 'N' : (veh.auto ? 'D' : 'M') + (veh.gear - 1), blink = now.getMilliseconds() % 160 < 80;
    g.globalAlpha = 1; g.fillStyle = '#030508'; g.fillRect(0, 0, W, H); g.textBaseline = 'alphabetic';
    const txt = (s, x, y, size, w = 600, c = '#fff', al = 'center') => { g.font = `${w} ${size}px ${F}`; g.fillStyle = c; g.textAlign = al; g.fillText(s, x, y); };
    const tone = (v) => (v >= red ? RED : v >= warn ? AMBER : '#eef3fa');
    // індикатор перемикання: жовті, далі червоні, біля обмежувача блимають
    const q = clamp((rpm - (red - 1500)) / 1400, 0, 1), lit = Math.ceil(q * 5); if (veh.gear > 1 && lit) for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const on = i >= 5 - lit && (rpm < top - 250 || blink); g.fillStyle = !on ? OFF : i < 2 ? RED : AMBER; g.fillRect(W / 2 + s * (16 + i * 34) - 13, 8, 26, 9); }
    if (this.mode < 0.5) this.road(g, txt, tone, { sp, rpm, red, kmh, gear, veh }); else this.sport(g, txt, tone, { sp, rpm, red, kmh, gear, veh });
    // нижній рядок і контрольні лампи
    txt(now.toTimeString().slice(0, 5), 200, 346, 23, 500, DIM); txt('−6 °C', 300, 346, 23, 500, DIM); txt(`${Math.floor(18204 + (dash.odo ?? 0) / 1000)} км`, W - 270, 346, 23, 500, DIM);
    const lamps = []; if (dash.on) lamps.push(dash.high ? ['beam', '#3b8cff'] : ['beam', '#35d06a']); if (dash.fog) lamps.push(['fog', '#35d06a']); if (!veh.assist.esp) lamps.push(['off', AMBER]); else if (veh.brake < 0.1 && veh.rally.guard > 0.5 && Math.abs(veh.rally.beta) > 0.12 && blink) lamps.push(['dsc', AMBER]); if (veh.hand > 0.3) lamps.push(['park', RED]);
    lamps.forEach(([k, c], i) => this.lamp(g, k, c, W / 2 + (i - (lamps.length - 1) / 2) * 58, 337, dash.high));
  }
  // похила шкала з поділок, як у приладах M: side −1 ліворуч, 1 праворуч
  ladder(g, txt, side, f, marks, tone) {
    const N = 40, x0 = W / 2 + side * 236, y0 = 300, y1 = 42, at = (k) => [x0 + side * (190 * Math.sin(Math.min(1, k * 1.18) * Math.PI / 2)), lerp(y0, y1, k)];
    for (let i = 0; i < N; i++) { const k = i / (N - 1), [x, y] = at(k), on = k <= f; g.fillStyle = on ? tone(k) : tone(k) === '#eef3fa' ? OFF : '#4a1216'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + side * 30, y - 5); g.lineTo(x + side * 30, y - 1); g.lineTo(x, y + 4); g.fill(); }
    marks.forEach(([t, k]) => { const [x, y] = at(k); txt(t, x + side * 40, y + 6, 19, 500, DIM, side < 0 ? 'right' : 'left'); });
  }
  road(g, txt, tone, { sp, rpm, red, kmh, gear, veh }) {
    this.ladder(g, txt, -1, sp / 300, [0, 50, 100, 150, 200, 250, 300].map((v) => [String(v), v / 300]), () => '#eef3fa'); this.ladder(g, txt, 1, rpm / 8000, [0, 1, 2, 3, 4, 5, 6, 7, 8].map((v) => [String(v), v / 8]), (k) => (k * 8000 >= red ? RED : k * 8000 >= red - 700 && rpm >= red - 700 ? AMBER : '#eef3fa'));
    txt(String(Math.round(kmh)), 312, 206, 100, 600); txt('км/год', 312, 246, 24, 500, DIM); txt(gear, W - 312, 206, 100, 600, tone(rpm)); txt('×1000 об/хв', W - 312, 246, 24, 500, DIM);
    // посередині смуга дороги з машиною
    g.lineWidth = 4; g.lineCap = 'round'; for (const s of [-1, 1]) { g.strokeStyle = '#5d6b7e'; g.beginPath(); g.moveTo(W / 2 + s * 74, 292); g.lineTo(W / 2 + s * 22, 112); g.stroke(); }
    g.setLineDash([16, 18]); g.lineDashOffset = -(this.way = ((this.way ?? 0) + veh.speed * 0.7) % 34); g.strokeStyle = '#38445a'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(W / 2 + s * 130, 292); g.lineTo(W / 2 + s * 40, 112); g.stroke(); } g.setLineDash([]);
    this.badge(g, W / 2 - 34, 62); txt('ROAD', W / 2, 98, 19, 600, DIM); this.rear(g, W / 2, 236, veh.brake > 0.05);
  }
  sport(g, txt, tone, { rpm, red, kmh, gear, veh }) {
    const x0 = 70, L = W - 140, N = 64; for (let i = 0; i < N; i++) { const k = i / N, v = k * 8000, h = 34 + 26 * k; g.fillStyle = v <= rpm ? tone(rpm >= red - 700 ? rpm : v) : v >= red ? '#4a1216' : OFF; g.fillRect(x0 + k * L, 104 - h, L / N - 4, h); }
    for (let i = 0; i <= 8; i++) txt(String(i), x0 + i / 8 * L - (i === 8 ? 6 : 0), 132, 21, 500, i * 1000 >= red ? RED : DIM);
    txt(gear.replace(/^[DM](?=\d)/, ''), W / 2, 288, 168, 700, tone(rpm)); txt(String(Math.round(kmh)), 236, 252, 88, 600); txt('км/год', 236, 290, 22, 500, DIM);
    const T = Math.round(Math.max(0, veh.push ? veh.throttle * veh.engineTorque(veh.rpm) * lerp(0.6, 1, veh.boost) : 0) / 10) * 10; txt(String(T), W - 236, 208, 44, 600); txt('Нм', W - 178, 208, 20, 500, DIM, 'left'); txt((veh.boost * 1.7).toFixed(1).replace('.', ','), W - 236, 272, 44, 600); txt('бар', W - 190, 272, 20, 500, DIM, 'left'); this.badge(g, 62, 338); txt(veh.auto ? 'SPORT' : 'TRACK', W - 62, 346, 21, 700, RED, 'right');
  }
  badge(g, x, y) { M3.forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.moveTo(x + i * 11 + 7, y - 20); g.lineTo(x + i * 11 + 16, y - 20); g.lineTo(x + i * 11 + 9, y); g.lineTo(x + i * 11, y); g.fill(); }); g.font = `italic 800 28px ${F}`; g.textAlign = 'left'; g.fillStyle = '#fff'; g.fillText('M', x + 42, y); }
  rear(g, x, y, stop) { g.fillStyle = '#c3ccd8'; g.beginPath(); g.moveTo(x - 24, y - 34); g.lineTo(x + 24, y - 34); g.lineTo(x + 33, y - 8); g.lineTo(x + 36, y + 22); g.lineTo(x - 36, y + 22); g.lineTo(x - 33, y - 8); g.fill(); g.fillStyle = '#10161f'; g.beginPath(); g.moveTo(x - 20, y - 29); g.lineTo(x + 20, y - 29); g.lineTo(x + 26, y - 10); g.lineTo(x - 26, y - 10); g.fill(); g.fillStyle = stop ? '#ff2020' : '#8c1418'; g.fillRect(x - 33, y - 3, 19, 6); g.fillRect(x + 14, y - 3, 19, 6); g.fillStyle = '#05070a'; g.fillRect(x - 34, y + 22, 13, 8); g.fillRect(x + 21, y + 22, 13, 8); }
  lamp(g, k, c, x, y, high) {
    g.strokeStyle = g.fillStyle = c; g.lineWidth = 3; g.lineCap = 'round'; const line = (...p) => { g.beginPath(); for (let i = 0; i < p.length; i += 4) { g.moveTo(x + p[i], y + p[i + 1]); g.lineTo(x + p[i + 2], y + p[i + 3]); } g.stroke(); };
    if (k === 'beam' || k === 'fog') { g.beginPath(); g.arc(x + 2, y, 10, -Math.PI / 2, Math.PI / 2); g.closePath(); g.stroke(); const d = high && k === 'beam' ? 0 : 5; line(-18, -8 + d, -4, -8, -18, d, -4, 0, -18, 8 + d, -4, 8); if (k === 'fog') line(-12, -10, -12, 12); }
    else if (k === 'park') { g.beginPath(); g.arc(x, y, 12, 0, 7); g.stroke(); g.font = `700 18px ${F}`; g.textAlign = 'center'; g.fillText('P', x, y + 7); }
    else { g.fillRect(x - 9, y - 9, 18, 8); line(-7, 3, -10, 9, 7, 3, 10, 9); if (k === 'off') { g.font = `700 12px ${F}`; g.textAlign = 'left'; g.fillText('OFF', x + 13, y + 5); } }
  }

  // --- магнітола: головний екран CarPlay
  home(now) {
    const { g } = this.b, bg = g.createLinearGradient(0, 0, CW, CH); bg.addColorStop(0, '#0d2a5e'); bg.addColorStop(0.45, '#3b3f9c'); bg.addColorStop(0.75, '#a2447f'); bg.addColorStop(1, '#e0745a'); g.fillStyle = bg; g.fillRect(0, 0, CW, CH);
    for (const [x, y, r, c] of [[300, 460, 330, '#1d6fd06e'], [860, -60, 300, '#ff9a5c55'], [640, 420, 240, '#6a2fb866']]) { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c); q.addColorStop(1, c.slice(0, 7) + '00'); g.fillStyle = q; g.fillRect(0, 0, CW, CH); }
    g.fillStyle = '#0008'; g.fillRect(0, 0, 112, CH); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = `600 28px ${F}`; g.fillText(now.toTimeString().slice(0, 5), 56, 40); for (let i = 0; i < 4; i++) g.fillRect(24 + i * 7, 62 - i * 4 - 4, 5, 4 + i * 4); g.font = `600 18px ${F}`; g.textAlign = 'left'; g.fillText('5G', 58, 63);
    ['maps', 'music', 'phone'].forEach((k, i) => this.app(g, k, 25, 80 + i * 74, 62)); for (let i = 0; i < 4; i++) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(38 + (i % 2) * 20, 332 + (i >> 1) * 20, 16, 16, 4); g.fill(); }
    [['phone', 'Телефон'], ['music', 'Музика'], ['maps', 'Карти'], ['chat', 'Повідомлення'], ['car', 'BMW'], ['play', 'Зараз грає'], ['mic', 'Подкасти'], ['book', 'Книги'], ['date', 'Календар'], ['gear', 'Параметри']].forEach(([k, t], i) => { const x = 158 + (i % 5) * 172, y = 34 + (i / 5 | 0) * 172; this.app(g, k, x, y, 106, now); g.font = `500 23px ${F}`; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText(t, x + 53, y + 136); });
    for (let i = 0; i < 2; i++) { g.fillStyle = i ? '#ffffff70' : '#fff'; g.beginPath(); g.arc(566 + i * 22, 380, 5, 0, 7); g.fill(); }
  }
  app(g, k, x, y, s, now = new Date()) {
    const C = { phone: ['#6af07a', '#12b83c'], music: ['#ff6378', '#f7203f'], maps: ['#e9f3e4', '#bfe0b4'], chat: ['#6af07a', '#12b83c'], car: ['#fdfdfd', '#d9dde3'], play: ['#ffffff', '#e2e2e8'], mic: ['#c77df5', '#8a35d6'], book: ['#ffb347', '#ff7f11'], date: ['#ffffff', '#f3f3f5'], gear: ['#b9bcc4', '#70747d'] }[k], f = g.createLinearGradient(0, 0, 0, 100); f.addColorStop(0, C[0]); f.addColorStop(1, C[1]);
    g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.fillStyle = f; g.beginPath(); g.roundRect(0, 0, 100, 100, 23); g.fill(); g.clip(); g.fillStyle = g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; const P = (d) => new Path2D(d), circle = (a, b, r) => { g.beginPath(); g.arc(a, b, r, 0, 7); };
    if (k === 'phone') g.fill(P('M31 22c4-3 9-2 11 2l6 11c2 4 1 7-2 10l-4 4c3 6 8 11 14 14l4-4c3-3 6-4 10-2l10 6c4 2 5 7 2 11-6 9-15 11-26 6C41 73 29 61 24 47c-4-10-2-19 7-25z'));
    else if (k === 'music') g.fill(P('M40 27l36-8v45a11 10 0 1 1-7-9V36l-22 5v30a11 10 0 1 1-7-9z'));
    else if (k === 'maps') { g.lineWidth = 15; g.strokeStyle = '#fff'; g.stroke(P('M-5 78L60 40 105 62M38-5L70 105')); g.lineWidth = 9; g.strokeStyle = '#ffd04a'; g.stroke(P('M-5 78L60 40 105 62')); g.fillStyle = '#6fc3f7'; g.fill(P('M0 0h30L16 40 0 46z')); g.fillStyle = '#fff'; circle(56, 52, 21); g.fill(); g.fillStyle = '#1577f2'; circle(56, 52, 17); g.fill(); g.fillStyle = '#fff'; g.fill(P('M56 40l9 21-9-5-9 5z')); }
    else if (k === 'chat') g.fill(P('M50 20c20 0 34 12 34 27S70 74 50 74c-4 0-7 0-10-1-5 5-11 7-17 7 4-4 6-8 6-12-8-5-13-12-13-21 0-15 14-27 34-27z'));
    else if (k === 'car') { g.fillStyle = '#10141b'; circle(50, 50, 34); g.fill(); g.fillStyle = '#fff'; circle(50, 50, 22); g.fill(); g.fillStyle = '#1c7fd6'; g.fill(P('M50 50V28a22 22 0 0 0-22 22zM50 50v22a22 22 0 0 0 22-22z')); }
    else if (k === 'play') { g.strokeStyle = '#f7203f'; g.lineWidth = 7; circle(50, 50, 29); g.stroke(); g.fillStyle = '#f7203f'; g.fill(P('M43 36l22 14-22 14z')); }
    else if (k === 'mic') { g.lineWidth = 6; g.beginPath(); g.arc(50, 46, 29, 2.3, 7.1); g.stroke(); g.beginPath(); g.arc(50, 46, 17, 2.4, 7); g.stroke(); circle(50, 45, 8); g.fill(); g.beginPath(); g.roundRect(43, 57, 14, 27, 6); g.fill(); }
    else if (k === 'book') g.fill(P('M47 32c-8-6-19-7-30-5v43c11-2 22-1 30 5zM53 32c8-6 19-7 30-5v43c-11-2-22-1-30 5z'));
    else if (k === 'date') { g.textAlign = 'center'; g.fillStyle = '#f7203f'; g.font = `600 19px ${F}`; g.fillText(['НД', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'][now.getDay()], 50, 28); g.fillStyle = '#16181c'; g.font = `400 54px ${F}`; g.fillText(String(now.getDate()), 50, 79); }
    else { g.strokeStyle = '#2f3339'; g.lineWidth = 8; circle(50, 50, 24); g.stroke(); circle(50, 50, 7); g.lineWidth = 6; g.stroke(); g.lineWidth = 7; for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; g.beginPath(); g.moveTo(50 + Math.cos(a) * 27, 50 + Math.sin(a) * 27); g.lineTo(50 + Math.cos(a) * 35, 50 + Math.sin(a) * 35); g.stroke(); } }
    g.restore();
  }
}

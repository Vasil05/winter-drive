// Чого бракує деяким моделям, щоб ними їхати від першої особи: кермо, що крутиться, живі прилади, дзеркала.
// Кузови готує tools/fit-car.mjs; тут лише деталі салону з тими самими іменами, що й в інших моделей.
import * as THREE from 'three';
import { RoundedBox } from './shapes.js';
const RIG = {
  // Тут прилади намальовані в самій моделі: додаємо лише живі стрілки, а в Porsche ще й кермо з дзеркалом
  a8: { overlay: true, dials: [[0.366, 0.795], [0.51, 0.795]], face: 1.0, r: 0.05, needle: 0.04 },
  g81: { digital: true }, // справжня M3 має екрани замість стрілок, малює їх Screens
  p911: { overlay: true, wheel: [0.34, 0.785, 0.215, 0.36, 0.172], bars: 'x', dials: [[0.29, 0.9], [0.345, 0.9]], face: 0.4, r: 0.045, needle: 0.034, mirror: [0, 1.14, 0.195, 0.23, 0.055], shell: true },
};
// Вигнутий дисплей сучасної машини: швидкість, оберти й передача перед водієм, занос і перевантаження посередині
class Screens {
  constructor(add) {
    const make = (n, w, h, W, H, [x, y, z], ry, rx) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; add('cockpit_' + n, new THREE.MeshStandardMaterial({ name: 'display_' + n, map: t, roughness: 0.2 }), new THREE.PlaneGeometry(W, H).rotateX(rx).rotateY(Math.PI + ry).translate(x, y, z)); return { g: c.getContext('2d'), w, h, t }; };
    this.a = make('cluster', 640, 256, 0.235, 0.094, [0.376, 0.955, 0.462], 0, -0.2); this.b = make('centre', 640, 256, 0.25, 0.094, [0.005, 0.955, 0.40], 0, -0.2); this.wait = 0; this.gx = this.gz = 0;
  }
  update(dt, veh, lit) {
    const a = veh.acc, d = (v) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2], k = 1 - Math.exp(-dt * 6); this.gx += (d(veh.R) / 9.81 - this.gx) * k; this.gz += (d(veh.F) / 9.81 - this.gz) * k;
    if ((this.wait -= dt) > 0) return; this.wait = 0.07; const F = '"Sofia Sans Extra Condensed", "Arial Narrow", Arial, sans-serif', dim = lit ? 1 : 0.85, sp = Math.abs(veh.speed) * 3.6, R = veh.spec.redline;
    { const { g, w, h, t } = this.a; g.globalAlpha = 1; g.fillStyle = '#04060a'; g.fillRect(0, 0, w, h); g.globalAlpha = dim; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; const n = 32, on = veh.rpm / R * n;
      for (let i = 0; i < n; i++) { const q = i / n; g.fillStyle = i < on ? (q > 0.88 ? '#ff2a2a' : q > 0.72 ? '#ffb02a' : '#e9eef6') : '#1a212c'; g.fillRect(24 + i * 18.6, 22, 13, 34); }
      g.fillStyle = '#fff'; g.font = `800 150px ${F}`; g.fillText(String(Math.round(sp)), w / 2, 196); g.font = `500 30px ${F}`; g.fillStyle = '#9fb0c8'; g.fillText('км/год', w / 2, 234); g.fillText('об/хв', 92, 234);
      g.fillStyle = '#fff'; g.font = `800 58px ${F}`; g.fillText(String(Math.round(veh.rpm / 50) * 50), 92, 190); g.fillStyle = '#6db7ff'; g.font = `800 92px ${F}`; g.fillText(veh.gear === 0 ? 'R' : veh.gear === 1 ? 'N' : (veh.auto ? 'D' : 'M') + (veh.gear - 1), w - 92, 198); t.needsUpdate = true; }
    { const { g, w, h, t } = this.b; g.globalAlpha = 1; g.fillStyle = '#04060a'; g.fillRect(0, 0, w, h); g.globalAlpha = dim; g.strokeStyle = '#33425a'; g.lineWidth = 3; for (const r of [45, 90]) { g.beginPath(); g.arc(132, 128, r, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(42, 128); g.lineTo(222, 128); g.moveTo(132, 38); g.lineTo(132, 218); g.stroke();
      const q = Math.min(1, 1 / (Math.hypot(this.gx, this.gz) || 1)); g.fillStyle = '#ff4a3a'; g.beginPath(); g.arc(132 + this.gx * q * 90, 128 + this.gz * q * 90, 11, 0, 7); g.fill();
      g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#9fb0c8'; g.font = `500 34px ${F}`; g.fillText('Кут заносу', 270, 62); g.fillText('Стабілізація', 270, 178); const v = veh.v, u = d2(v, veh.F), l = d2(v, veh.R), sl = Math.hypot(u, l) > 3 && u > 0 ? Math.abs(Math.atan2(l, u)) * 57.3 : 0; g.fillStyle = '#fff'; g.font = `800 76px ${F}`; g.fillText(Math.round(sl) + '°', 270, 130); g.font = `800 50px ${F}`; g.fillStyle = veh.assist.esp ? '#6db7ff' : '#ffb02a'; g.fillText(veh.assist.esp ? 'увімкнена' : 'вимкнена', 270, 226); t.needsUpdate = true; }
  }
}
const d2 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function fitCabin(key, model) {
  const C = RIG[key], root = new THREE.Group(), M = {}, mat = (n, c, o = {}) => (M[n] ??= new THREE.MeshStandardMaterial({ name: n, color: c, roughness: 0.6, metalness: 0, ...o }));
  const add = (name, m, ...gs) => gs.forEach((g, i) => { if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); const q = new THREE.Mesh(g, m); q.name = `${name}_${i}`; root.add(q); });
  root.add(model.scene.clone()); // той самий файл можуть просити знову: оригінал не чіпаємо
  if (C.digital) return { scene: root, screens: new Screens(add) };
  // Кермо: нахилене до водія, поздовжня вісь дивиться на нього
  const plastic = mat('bump_plastic', 0x131314); if (C.wheel) { const [wx, wy, wz, tilt, R] = C.wheel, at = (g) => g.rotateX(tilt).translate(wx, wy, wz), leather = mat('bump_leather', 0x0e0e0f, { roughness: 0.7 });
  add('cockpit_steering_wheel', leather, at(new THREE.TorusGeometry(R, 0.0145, 12, 56)));
  const spoke = (a, w = 0.034) => new THREE.BoxGeometry(R * 0.98, w, 0.012).translate(R * 0.49, 0, 0.006).rotateZ(a); add('cockpit_steering_wheel_sp', plastic, ...(C.bars === 'x' ? [0, Math.PI, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45] : [-0.22, Math.PI + 0.22]).map((a) => at(spoke(a))), at(RoundedBox(0.13, 0.1, 0.04, 0.016).translate(0, -0.006, 0.004)));
  add('cockpit_column', plastic, new THREE.CylinderGeometry(0.034, 0.045, 0.3, 14).rotateX(Math.PI / 2).translate(0, 0, 0.16).rotateX(tilt).translate(wx, wy, wz)); }
  if (C.box) { const [x, y, z, w, h, d] = C.box; add('cockpit_binnacle', mat('dash_plastic2', 0x121110, { roughness: 0.85 }), RoundedBox(w, h, d, 0.03).translate(x, y, z)); }
  // Прилади: шкала з полотна, стрілка окремо
  const face = (n, [x, y], txt, a0, a1, k) => {
    if (C.overlay) { const put = (q, z) => q.rotateY(Math.PI).rotateX(0.12).translate(x, y, z), l = C.needle; add('cockpit_' + n + '_min', mat('gauge_needle', 0xff5522), put(new THREE.BoxGeometry(0.003, l * 1.2, 0.0015).translate(0, l * 0.45, 0), C.face - 0.004)); add('cockpit_' + n + '_min_hub', mat('gauge_hub', 0x111111), put(new THREE.CircleGeometry(0.007, 12), C.face - 0.006)); return; }
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#060606'; g.fillRect(0, 0, 256, 256); g.strokeStyle = g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 30px Arial';
    const tick = (a, r0, w) => { const s = Math.sin(a), q = -Math.cos(a); g.lineWidth = w; g.beginPath(); g.moveTo(128 + s * 120, 128 + q * 120); g.lineTo(128 + s * r0, 128 + q * r0); g.stroke(); return [128 + s * 78, 128 + q * 78]; }, N = txt.length - 1;
    txt.forEach((t, i) => { const p = tick((a0 + (a1 - a0) * i / N) * Math.PI / 180, 102, 6); g.fillText(t, ...p); if (i < N) tick((a0 + (a1 - a0) * (i + 0.5) / N) * Math.PI / 180, 110, 3); }); g.font = '500 20px Arial'; g.fillText(k, 128, 178);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const put = (q, z) => q.rotateY(Math.PI).rotateX(0.12).translate(x, y, z), m = new THREE.MeshStandardMaterial({ name: 'gauge_emissive_' + n, map: t });
    add('cockpit_' + n + '_face', m, put(new THREE.CircleGeometry(C.r, 32), C.face)); add('cockpit_' + n + '_ring', mat('chrome', 0x9a9da1, { metalness: 0.9, roughness: 0.3 }), put(new THREE.TorusGeometry(C.r + 0.002, 0.004, 8, 32), C.face - 0.002));
    add('cockpit_' + n + '_min', mat('gauge_needle', 0xff5522), put(new THREE.BoxGeometry(0.0035, 0.046, 0.002).translate(0, 0.018, 0), C.face - 0.007)); add('cockpit_' + n + '_min_hub', mat('gauge_hub', 0x111111), put(new THREE.CircleGeometry(0.007, 12), C.face - 0.009));
  };
  face('speed', C.dials[0], ['0', '20', '40', '60', '80', '100', '120', '140'], -125, 125, 'км/год'); face('tach', C.dials[1], ['0', '1', '2', '3', '4', '5', '6'], -120, 120, '×1000');
  // Дзеркала
  const glass = ([x, y, z, w, h]) => new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(x, y, z); if (C.mirror) add('cockpit_mirrorInGlass', mat('mirrorMiddle', 0xffffff), glass(C.mirror));
  if (C.shell) { const [x, y, z, w, h] = C.mirror; add('cockpit_mirrorIn', plastic, RoundedBox(w + 0.02, h + 0.02, 0.03, 0.012).translate(x, y, z + 0.018), new THREE.BoxGeometry(0.02, 0.06, 0.02).translate(x, y + 0.05, z + 0.03)); }
  if (C.side) { const [x, ...o] = C.side; add('cockpit_mirrorL', mat('mirrorLeft', 0xffffff), glass([x, ...o])); add('cockpit_mirrorR', mat('mirrorRight', 0xffffff), glass([-x, ...o])); }
  return { scene: root };
}

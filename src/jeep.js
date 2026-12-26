// Чого бракує моделям джипів, щоб ними їхати від першої особи: кермо, що крутиться, живі прилади, дзеркала.
// Кузови готує tools/fit-car.mjs; тут лише деталі салону з тими самими іменами, що й в інших моделей.
import * as THREE from 'three';
import { RoundedBox } from './shapes.js';
const RIG = {
  defender: { wheel: [0.425, 1.335, -0.275, 0.58, 0.198], bars: 'x', dials: [[0.497, 1.335], [0.353, 1.335]], face: -0.158, r: 0.055, box: [0.425, 1.33, -0.08, 0.32, 0.15, 0.15], mirror: [0, 1.735, -0.2, 0.24, 0.062], shell: true },
  bokaroo: { wheel: [0.4, 1.245, 0.255, 0.58, 0.172], bars: 'y', dials: [[0.495, 1.295], [0.345, 1.295]], face: 0.447, r: 0.054, mirror: [-0.01, 1.675, 0.345, 0.235, 0.06], side: [1.02, 1.42, 0.514, 0.14, 0.155] },
  // Тут прилади намальовані в самій моделі: додаємо лише живі стрілки, а в Porsche ще й кермо з дзеркалом
  a8: { overlay: true, dials: [[0.366, 0.795], [0.51, 0.795]], face: 1.0, r: 0.05, needle: 0.04 },
  p911: { overlay: true, wheel: [0.34, 0.785, 0.215, 0.36, 0.172], bars: 'x', dials: [[0.29, 0.9], [0.345, 0.9]], face: 0.4, r: 0.045, needle: 0.034, mirror: [0, 1.14, 0.195, 0.23, 0.055], shell: true },
};
export function fitJeep(key, model) {
  const C = RIG[key], root = new THREE.Group(), M = {}, mat = (n, c, o = {}) => (M[n] ??= new THREE.MeshStandardMaterial({ name: n, color: c, roughness: 0.6, metalness: 0, ...o }));
  const add = (name, m, ...gs) => gs.forEach((g, i) => { if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); const q = new THREE.Mesh(g, m); q.name = `${name}_${i}`; root.add(q); });
  root.add(model.scene.clone()); // той самий файл можуть просити знову: оригінал не чіпаємо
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

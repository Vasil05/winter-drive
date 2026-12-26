// Написи й знаки малюються під час запуску. Усі поверхні (сніг, дорога, ліс, стіни, дерево, метал) — фотоскани в textures/, їх читають layers.js, ground.js, walls.js, props.js і trees.js
import * as THREE from 'three';

export function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
export function ctex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
export function signTex(kind, text) {
  return ctex(canvas(512, kind === 'name' ? 176 : 512, (g, w, h) => {
    if (kind === 'name') {
      g.fillStyle = '#e9ecef'; g.fillRect(0, 0, w, h); g.strokeStyle = '#15171a'; g.lineWidth = 9; g.strokeRect(12, 12, w - 24, h - 24);
      g.fillStyle = '#15171a'; g.textAlign = 'center'; g.textBaseline = 'middle';
      let s = 92; do { g.font = `600 ${s}px "Arial Narrow", Arial, sans-serif`; s -= 4; } while (g.measureText(text).width > w - 70); g.fillText(text, w / 2, h / 2 + 4);
    } else {
      const tri = (m, c) => { g.fillStyle = c; g.lineJoin = 'round'; g.lineWidth = 40; g.strokeStyle = c; g.beginPath(); g.moveTo(w / 2, 46 + m * 1.9); g.lineTo(w - 36 - m * 1.65, h - 62 - m * 0.9); g.lineTo(36 + m * 1.65, h - 62 - m * 0.9); g.closePath(); g.fill(); g.stroke(); };
      tri(0, '#c4161c'); tri(34, '#eef0f2');
      g.strokeStyle = '#121315'; g.lineWidth = 36; g.lineCap = 'butt'; g.lineJoin = 'round'; g.beginPath();
      const s = kind === 'right' ? 1 : -1, X = (v) => w / 2 + s * v;
      if (kind === 'slip') { g.lineWidth = 20; for (const o of [-42, 42]) { g.moveTo(w / 2 + o - 20, 410); g.bezierCurveTo(w / 2 + o + 60, 370, w / 2 + o - 70, 330, w / 2 + o, 285); } g.stroke(); g.fillStyle = '#121315'; g.fillRect(w / 2 - 62, 210, 124, 56); g.fillRect(w / 2 - 40, 172, 80, 44); }
      else { g.moveTo(X(-34), 418); g.lineTo(X(-34), 330); g.quadraticCurveTo(X(-34), 262, X(44), 240); g.stroke(); g.fillStyle = '#121315'; g.beginPath(); g.moveTo(X(92), 226); g.lineTo(X(26), 194); g.lineTo(X(48), 284); g.fill(); }
    }
  }));
}
export function softDot() { return ctex(canvas(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.4, 'rgba(255,255,255,.45)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); })); }

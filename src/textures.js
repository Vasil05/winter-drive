// Візерунки, що малюються під час запуску. Картинками приходять лише стіни міста (textures/, див. walls.js).
import * as THREE from 'three';
import { hash2, rng, smooth, clamp } from './noise.js';

function pnoise(x, y, px, py, seed) { // періодичний шум
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash2(((a % px) + px) % px + seed * 131, ((b % py) + py) % py);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function finish(tex, aniso = 8) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = aniso; tex.needsUpdate = true; return tex;
}
function heightToTexture(H, w, h, k, extra) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const dx = H[y * w + (x + 1) % w] - H[y * w + (x + w - 1) % w], dy = H[((y + 1) % h) * w + x] - H[((y + h - 1) % h) * w + x];
    d[i * 4] = clamp(128 - dx * k * 127, 0, 255); d[i * 4 + 1] = clamp(128 - dy * k * 127, 0, 255);
    d[i * 4 + 2] = clamp(H[i] * 255, 0, 255); d[i * 4 + 3] = extra ? extra[i] : 255;
  }
  return finish(new THREE.DataTexture(d, w, h));
}
// Пухкий сніг: брили, грудочки, зерно
export function snowDetail(n = 512) {
  const H = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n;
    let h = 0.46 * pnoise(u * 6, v * 6, 6, 6, 1) + 0.26 * pnoise(u * 15, v * 15, 15, 15, 2) + 0.16 * pnoise(u * 41, v * 41, 41, 41, 3) + 0.12 * pnoise(u * 128, v * 128, 128, 128, 4);
    const c = pnoise(u * 27, v * 27, 27, 27, 5); if (c > 0.74) h += (c - 0.74) * 1.1; // грудки
    H[y * n + x] = h;
  }
  return heightToTexture(H, n, n, 5);
}
// Дорога 8×10 м: сліди протектора в колії, розсипаний сніг між ними
export function roadDetail(w = 1024, h = 1024) {
  const H = new Float32Array(w * h), A = new Uint8Array(w * h), R = [-2.42, -0.94, 0.94, 2.42];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x / w - 0.5) * 8, v = y / h * 10;
    const n1 = pnoise(x / w * 40, y / h * 50, 40, 50, 7), n2 = pnoise(x / w * 150, y / h * 190, 150, 190, 8), n3 = pnoise(x / w * 14, y / h * 9, 14, 9, 9);
    let hh = 0.5 + (n1 - 0.5) * 0.34 + (n2 - 0.5) * 0.2, worn = 0;
    for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) { // кілька проїздів, що накладаються
      const off = R[k] + (j - 1) * 0.13 + 0.07 * Math.sin(v * Math.PI * 2 / 10 * (1 + j) + k * 2 + j);
      const t = (u - off) / 0.1; if (Math.abs(t) > 1.15) continue;
      const m = 1 - smooth(0.85, 1.12, Math.abs(t));
      const chev = Math.sin((v * 62.8318 * (j === 1 ? 2 : 2.4) + Math.abs(t) * 5) ) > 0.1 ? 1 : 0;
      const rib = Math.abs(Math.abs(t) - 0.45) < 0.09 || Math.abs(t) < 0.07 ? 1 : 0;
      const fadeP = smooth(0.25, 0.6, n3 + j * 0.12);
      hh = hh * (1 - m * 0.75) + m * 0.75 * (0.3 + 0.16 * Math.max(chev, rib) * fadeP + 0.12 * n2);
      worn = Math.max(worn, m * (0.45 + 0.55 * n1));
    }
    H[y * w + x] = hh; A[y * w + x] = clamp(worn * 255, 0, 255);
  }
  return heightToTexture(H, w, h, 3.4, A);
}
export function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
export function ctex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

export function spruceBranch() {
  return ctex(canvas(512, 512, (g, w, h) => {
    const r = rng(5); g.lineCap = 'round';
    const twig = (x, y, a, len, lw, depth) => {
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      g.strokeStyle = '#2b2018'; g.lineWidth = lw; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
      const n = len / 2.2;
      for (let i = 0; i < n; i++) {
        const t = i / n, px = x + (ex - x) * t, py = y + (ey - y) * t, l = 11 + r() * 8;
        for (const s of [-1, 1]) {
          const b = a + s * (0.65 + r() * 0.5), k = r();
          g.strokeStyle = `rgb(${18 + k * 26},${36 + k * 34},${24 + k * 20})`; g.lineWidth = 1.7;
          g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * l, py + Math.sin(b) * l); g.stroke();
        }
      }
      if (depth) for (let i = 1; i < 13; i++) { const t = i / 13; for (const s of [-1, 1]) twig(x + (ex - x) * t, y + (ey - y) * t, a + s * (0.75 + r() * 0.25), len * (0.5 - 0.36 * t) * (0.8 + r() * 0.4), 2.4, 0); }
      return [ex, ey];
    };
    twig(4, h / 2, 0, w - 40, 6, 1);
    // сніг лежить на лапах пухкими плямами
    for (let i = 0; i < 620; i++) {
      const t = Math.pow(r(), 0.8), s = r() < 0.5 ? -1 : 1, sp = (1 - t) * 0.40 * r() * h, x = 20 + t * (w - 60) + sp * 0.6, y = h / 2 + s * sp;
      const d = g.getImageData(clamp(x | 0, 0, w - 1), clamp(y | 0, 0, h - 1), 1, 1).data[3]; if (!d) continue;
      const k = 205 + r() * 45, R = 3 + r() * 9;
      g.fillStyle = `rgba(${k - 12},${k - 4},${k + 4},${0.55 + r() * 0.45})`; g.beginPath(); g.ellipse(x, y, R * 1.5, R * 0.8, s * 0.7, 0, 7); g.fill();
    }
  }));
}
export function twigs(seed = 3, snow = 0.5) { // голі гілки берези та кущі
  return ctex(canvas(512, 512, (g, w, h) => {
    const r = rng(seed); g.lineCap = 'round';
    const go = (x, y, a, len, lw, d) => {
      let px = x, py = y; const n = 5;
      for (let i = 0; i < n; i++) {
        a += (r() - 0.5) * 0.3; const nx = px + Math.cos(a) * len / n, ny = py + Math.sin(a) * len / n;
        g.strokeStyle = d > 1 ? '#54463c' : '#3b2f29'; g.lineWidth = lw * (1 - i / n * 0.5); g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
        if (r() < snow) { g.strokeStyle = 'rgba(214,224,236,.9)'; g.lineWidth = lw * 0.7 + 0.8; g.beginPath(); g.moveTo(px, py - lw * 0.6); g.lineTo(nx, ny - lw * 0.6); g.stroke(); }
        px = nx; py = ny;
        if (d > 0) for (const s of [-1, 1]) if (r() < 0.85) go(px, py, a + s * (0.4 + r() * 0.5), len * (0.45 + r() * 0.2), lw * 0.55, d - 1);
      }
    };
    go(w / 2, h - 2, -Math.PI / 2, h * 0.62, 7, 3);
  }));
}
export function grass() {
  return ctex(canvas(256, 256, (g, w, h) => {
    const r = rng(8); g.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      const x = w * (0.25 + r() * 0.5), l = h * (0.35 + r() * 0.6), b = (r() - 0.5) * 130, k = r();
      g.strokeStyle = `rgb(${96 + k * 70},${80 + k * 58},${50 + k * 36})`; g.lineWidth = 1.3 + r() * 1.8;
      g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + b * 0.2, h - l * 0.7, x + b, h - l); g.stroke();
      if (r() < 0.4) { g.fillStyle = g.strokeStyle; g.beginPath(); g.ellipse(x + b, h - l, 2.5, 8, b * 0.01, 0, 7); g.fill(); }
      if (r() < 0.3) { g.fillStyle = 'rgba(225,233,242,.95)'; g.beginPath(); g.ellipse(x + b * 0.8, h - l * 0.95, 5, 3, 0, 0, 7); g.fill(); }
    }
  }));
}
export function bark(birch) {
  const t = ctex(canvas(128, 512, (g, w, h) => {
    const r = rng(birch ? 21 : 22);
    g.fillStyle = birch ? '#b9b4aa' : '#3d3028'; g.fillRect(0, 0, w, h);
    if (birch) for (let i = 0; i < 130; i++) { const k = r(); g.fillStyle = k < 0.45 ? 'rgba(26,22,20,.9)' : 'rgba(120,112,102,.5)'; g.beginPath(); g.ellipse(r() * w, r() * h, 3 + r() * r() * 30, 0.8 + r() * 3.4, (r() - 0.5) * 0.2, 0, 7); g.fill(); }
    else for (let i = 0; i < 700; i++) { const k = r() * 60; g.fillStyle = `rgba(${34 + k},${26 + k * 0.85},${20 + k * 0.7},.7)`; g.fillRect(r() * w, r() * h, 2 + r() * 6, 8 + r() * 30); }
    for (let i = 0; i < 260; i++) { g.fillStyle = 'rgba(214,224,236,.55)'; const y = r() * h; g.beginPath(); g.ellipse(w * 0.2 + (r() - 0.5) * 34, y, 2 + r() * 7, 3 + r() * 10, 0, 0, 7); g.fill(); }
  }));
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
export function planks() {
  const t = ctex(canvas(512, 512, (g, w, h) => {
    const r = rng(31);
    for (let i = 0; i < 16; i++) {
      const y = i * 32, k = 175 + r() * 60; g.fillStyle = `rgb(${k},${k},${k})`; g.fillRect(0, y, w, 32);
      for (let j = 0; j < 60; j++) { g.fillStyle = `rgba(0,0,0,${r() * 0.12})`; g.fillRect(r() * w, y + r() * 30, 30 + r() * 160, 1 + r() * 1.5); }
      g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(0, y, w, 2.5); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, y + 3, w, 1.5);
      if (r() < 0.8) { g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(r() * w, y, 2, 32); }
    }
  }));
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
export function windowTex() { // вікно з фіранками й рамою
  return ctex(canvas(128, 160, (g, w, h) => {
    const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#ffd28a'); q.addColorStop(1, '#d98a3a'); g.fillStyle = q; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(120,60,24,.55)'; for (const s of [0, 1]) { g.beginPath(); g.moveTo(s * w, 0); g.lineTo(s ? w * 0.6 : w * 0.4, 0); g.quadraticCurveTo(s ? w * 0.72 : w * 0.28, h * 0.6, s ? w * 0.86 : w * 0.14, h); g.lineTo(s * w, h); g.fill(); }
    g.fillStyle = '#1b120b'; g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8); g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h); g.fillRect(w / 2 - 3, 0, 6, h); g.fillRect(0, h * 0.34, w, 6);
  }));
}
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

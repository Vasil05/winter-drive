// М'які тіні в салоні: під панеллю, у складках сидінь, біля килимка світла менше, ніж на видноті. Рахуємо один раз, коли машина завантажилась:
// кладемо деталі в грубу решітку з кубиків і дивимось, скільки кубиків затуляє кожну точку.
const C = 0.034, X0 = -1.02, Y0 = 0.05, Z0 = -2.2, NX = 60, NY = 42, NZ = 104;
const DIRS = []; for (let i = 0; i < 18; i++) { const y = 1 - (i + 0.5) / 18, r = Math.sqrt(1 - y * y), a = i * 2.39996; DIRS.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
// solid — деталі, що затуляють; list — деталі, яким потрібна тінь
export function bakeAO(solid, list) {
  const V = new Uint8Array(NX * NY * NZ), at = (x, y, z) => { const i = (x - X0) / C | 0, j = (y - Y0) / C | 0, k = (z - Z0) / C | 0; return i < 0 || j < 0 || k < 0 || i >= NX || j >= NY || k >= NZ ? -1 : (k * NY + j) * NX + i; };
  for (const g of solid) { const p = g.attributes.position.array, I = g.index?.array, n = I ? I.length : p.length / 3;
    for (let t = 0; t < n; t += 3) { const a = (I ? I[t] : t) * 3, b = (I ? I[t + 1] : t + 1) * 3, c = (I ? I[t + 2] : t + 2) * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], m = Math.min(60, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) / (C * 0.8)));
      for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) { const u = i / m, v = j / m, q = at(p[a] + ux * u + vx * v, p[a + 1] + uy * u + vy * v, p[a + 2] + uz * u + vz * v); if (q >= 0) V[q] = 1; } } }
  for (const g of list) { const p = g.attributes.position.array, q = g.attributes.normal.array, o = g.attributes.aO.array, seen = new Map();
    for (let i = 0; i < o.length; i++) { const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], nx = q[i * 3], ny = q[i * 3 + 1], nz = q[i * 3 + 2]; if (Math.abs(x) > 0.86 || y < 0.1 || y > 1.42 || z < -1.9 || z > 1.25) continue;
      const key = `${x * 60 | 0},${y * 60 | 0},${z * 60 | 0},${nx * 3 | 0},${ny * 3 | 0},${nz * 3 | 0}`; let s = seen.get(key);
      if (s === undefined) { let open = 0, all = 0; const sx = x + nx * 0.05, sy = y + ny * 0.05, sz = z + nz * 0.05;
        for (const [a, b, c] of DIRS) for (const f of [1, -1]) { const d = (a * nx + b * ny + c * nz) * f; if (d < 0.12) continue; let k = 0; for (let l = 0; l < 11; l++) { const r = 0.02 + l * C * 1.05, w = at(sx + a * f * r, sy + b * f * r, sz + c * f * r); if (w >= 0 && V[w]) { k = 1 - (l / 11) ** 2; break; } } all += d; open += d * (1 - k); }
        s = all ? open / all : 1; seen.set(key, s); }
      o[i] = Math.min(1, 0.06 + 1.1 * s); } g.attributes.aO.needsUpdate = true; }
}

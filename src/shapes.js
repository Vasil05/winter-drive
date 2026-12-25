import * as THREE from 'three';
// Коробка з округленими ребрами: на гострих ребрах світло не грає
export function RoundedBox(w, h, d, r, n = 2) {
  const s = n * 2 + 3, g = new THREE.BoxGeometry(1, 1, 1, s, s, s), p = g.attributes.position, q = g.attributes.normal, H = [w / 2 - r, h / 2 - r, d / 2 - r], v = new THREE.Vector3(), c = new THREE.Vector3(), m = (n + 1) / s; // m — частка сітки під заокруглення
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const e = v.toArray().map((x) => { const a = Math.abs(x) * 2, k = 1 - 2 * m; return Math.sign(x) * (a <= k ? 0 : (a - k) / (1 - k)); }), f = v.toArray().map((x) => Math.abs(x) * 2 <= 1 - 2 * m + 1e-6 ? x * 2 / (1 - 2 * m) : Math.sign(x)); c.set(...e).normalize(); if (!c.lengthSq()) c.fromBufferAttribute(q, i); p.setXYZ(i, f[0] * H[0] + c.x * r, f[1] * H[1] + c.y * r, f[2] * H[2] + c.z * r); q.setXYZ(i, c.x, c.y, c.z); }
  return g;
}

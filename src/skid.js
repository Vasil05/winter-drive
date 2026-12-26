// Вереск шин на асфальті: гума чіпляється й зривається сотні разів на секунду, у кожного колеса своя, трохи нестійка нота.
// Рахуємо петлю один раз при запуску, далі audio.js лише змінює гучність і висоту.
export const SKID = 3; // довжина петлі, с
export function squeal(fs) {
  const n = Math.round(SKID * fs), m = Math.round(0.25 * fs), x = new Float32Array(n + m); let seed = 7; const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0) / 2147483648;
  for (const [f0, amp] of [[640, 1], [705, 0.8], [905, 0.5], [1180, 0.28]]) {
    let p = 0, slow = 0, fast = 0, loud = 0, grit = 0; const k1 = 5 / fs, k2 = 90 / fs, k3 = 14 / fs;
    for (let i = 0; i < x.length; i++) {
      slow += (rnd() * 9 - slow) * k1 * 6.3; fast += (rnd() * 3 - fast) * k2 * 6.3; loud += (rnd() * 6 - loud) * k3 * 6.3; grit += (rnd() - grit) * 0.25;
      p += f0 * (1 + 0.22 * slow + 0.12 * fast) / fs; const a = 2 * Math.PI * p, s = Math.sin(a + 0.7 * Math.sin(a)) + 0.35 * Math.sin(2 * a + 1) + 0.16 * Math.sin(3 * a);
      x[i] += amp * Math.max(0.15, 0.8 + loud) * (s + grit * (0.9 + 0.8 * s)); // шорсткість іде в такт зі зривами
    }
  }
  const out = new Float32Array(n); let top = 0; for (let i = 0; i < n; i++) { const w = i < m ? i / m : 1; out[i] = x[i] * Math.sqrt(w) + (i < m ? x[n + i] * Math.sqrt(1 - w) : 0); top = Math.max(top, Math.abs(out[i])); } // кінець петлі перетікає в початок
  for (let i = 0; i < n; i++) out[i] *= 0.9 / top; return out;
}

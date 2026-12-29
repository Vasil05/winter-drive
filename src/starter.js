// Стартер: шестерня виє по зубцях маховика, а кожен стиск у циліндрі його пригальмовує, звідси «вжу-вжу-вжу». Пораховано тут, без записів.
// hard — холодний мотор, що ніяк не схопить: крутить повільніше, важче й помітно сідає
const TAU = Math.PI * 2;
export const starter = (fs, sec, hard) => {
  const n = Math.round(fs * sec), o = new Float32Array(n), dt = 1 / fs; let ph = 0, turn = 0.6, lo = 0, hi = 0, seed = hard ? 7 : 3, was = 0, hitT = 9, slow = 0;
  for (let i = 0; i < n; i++) {
    const t = i * dt, tired = hard ? 1 - 0.3 * Math.min(1, t / 2.6) + 0.05 * Math.sin(t * 2.1) : 1, up = 1 - Math.exp(-t * 26);
    const q = turn % 1, squeeze = q < 0.62 ? (q / 0.62) ** 2 : ((1 - q) / 0.38) ** 2; slow += (squeeze - slow) * Math.min(1, dt * 160); // поршень тисне повітря, а тоді воно його підштовхує
    const v = tired * up * (1 + (hard ? 0.16 : 0.09) - (hard ? 0.42 : 0.22) * slow); turn += 8.4 * v * dt; ph += 452 * v * dt; const a = TAU * ph;
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0; const w = seed / 2147483648; lo += (w - lo) * 0.35; hi += (lo - hi) * 0.04;
    if (q >= 0.62 && was < 0.62) hitT = 0; was = q; hitT += dt;
    const whine = 0.42 * Math.sin(a) + 0.34 * Math.sin(2 * a + 0.6) + 0.26 * Math.sin(3 * a + 1.9) + 0.13 * Math.sin(5 * a) + 0.2 * Math.sin(0.37 * a) + 0.07 * Math.sin(7.3 * a);
    o[i] = Math.tanh(1.5 * (whine * (0.5 + 0.5 * slow) + (lo - hi) * (0.35 + 0.5 * slow))) * 0.62 * up + 0.5 * Math.sin(TAU * 62 * hitT) * Math.exp(-hitT * 24) * up;
  }
  return o;
};
// Втягувальне реле: важке металеве «клац» на початку й у кінці
export const clack = (fs) => { const o = new Float32Array(Math.round(fs * 0.09)); let s = 5; for (let i = 0; i < o.length; i++) { const t = i / fs; s = (Math.imul(s, 1664525) + 1013904223) | 0; o[i] = 0.55 * Math.sin(TAU * 118 * t) * Math.exp(-t * 60) + (0.4 * Math.sin(TAU * 1340 * t) + 0.25 * Math.sin(TAU * 2870 * t)) * Math.exp(-t * 130) + 0.35 * s / 2147483648 * Math.exp(-t * 260); } return o; };

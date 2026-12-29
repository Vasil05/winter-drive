// Голос кожної машини: node tools/test-sound.mjs. Слухати не вміє, але ловить тишу, зависання фільтрів, однакові мотори, мовчазну відсічку й попкорн без причини
import { Exhaust, PIPES } from '../src/exhaust.js';
import { CARS } from '../src/physics.js';
const fs = 48000, bad = [], voice = {}, ok = (c, t) => { if (!c) bad.push(t); };
const rms = (b) => Math.sqrt(b.reduce((s, x) => s + x * x, 0) / b.length);
const order = (b, rpm, k) => { let c = 0, s = 0; for (let i = 0; i < b.length; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / b.length), a = 2 * Math.PI * rpm / 60 * k * i / fs; c += b[i] * w * Math.cos(a); s += b[i] * w * Math.sin(a); } return Math.hypot(c, s); };
for (const [name, P] of Object.entries(PIPES)) {
  const x = new Exhaust(fs, name), R = CARS[name].redline, play = (sec, rpm, load, cut) => { const n = Math.round(sec * fs / 128), o = new Float32Array(n * 128), was = x.pops; x.ticks = 0; for (let i = 0; i < n; i++) x.render(o.subarray(i * 128, i * 128 + 128), typeof rpm === 'function' ? rpm(i / n) : rpm, load, cut); return [o, x.pops - was]; };
  ok(P.red === R, `${name}: відсічка ${P.red}, а у фізиці ${R}`);
  const [idle, p0] = play(1.5, 850, 0), [pull] = play(2, 3000, 1), [top, p1] = play(1.5, (t) => 3000 + (R - 3100) * t, 1), [, p2] = play(1, R - 60, 1, 1), t2 = x.ticks, [, p5] = play(1, R - 60, 1, 2), t5 = x.ticks, [over, p3] = play(2, (t) => R * (1 - 0.6 * t), 0), [, p4] = play(1.5, 1500, 0), [spin] = play(1.5, 205, 0), [off] = play(1.5, 0, 0);
  const steady = pull.slice(fs), v = voice[name] = [1.5, 2, 2.5, 3, 4, 4.5, 5, 6, 7.5, 9].map((k) => order(steady, 3000, k)), m = Math.max(...v); for (let i = 0; i < v.length; i++) v[i] /= m;
  for (const b of [idle, pull, top, over]) ok(b.every((s) => Number.isFinite(s) && Math.abs(s) <= 1), `${name}: сигнал розлетівся`);
  ok(rms(idle) > 0.01 && rms(steady) > rms(idle) * 2, `${name}: газ не гучніший за холостий хід`);
  ok(p0 === 0 && p1 === 0 && p4 <= 2, `${name}: стріляє без причини (${p0}, ${p1}, ${p4})`); ok(t2 >= 8 && p2 === 0, `${name}: відсічка мовчить або гатить без упину (${t2}, ${p2})`); ok(p5 + t5 === 0, `${name}: на максимальній швидкості стріляє (${p5}, ${t5})`); ok(rms(spin) < rms(idle) * 0.6 && rms(off.slice(fs)) < 0.002, `${name}: мотор не працює, а його чути (${rms(spin).toFixed(3)}, ${rms(off.slice(fs)).toFixed(4)})`); ok(p3 >= 5, `${name}: немає попкорну (${p3})`);
  console.log(`     ${name.padEnd(5)} холості ${rms(idle).toFixed(2)}, газ ${rms(steady).toFixed(2)}, відсічка торохтить ${t2}/с, скидання ${p3}`);
}
const names = Object.keys(PIPES); for (const n of Object.keys(CARS)) ok(PIPES[n], `${n}: немає вихлопу`);
for (let i = 0; i < names.length; i++) for (let j = 0; j < i; j++) { const d = Math.hypot(...voice[names[i]].map((v, k) => v - voice[names[j]][k])); ok(d > 0.08, `${names[i]} і ${names[j]} звучать однаково (${d.toFixed(2)})`); }
console.log(bad.length ? 'FAIL ' + bad.join('\nFAIL ') : `ok   ${names.length} машин, у кожної свій голос`); process.exitCode = bad.length ? 1 : 0;

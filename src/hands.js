// Руки на кермі: як натискання «вліво-вправо» стає кутом керма. Окремо від main.js, щоб тест їхав точно тим самим керуванням, що й гравець.
import { clamp, lerp, smooth } from './noise.js';
import { TUNE } from './tune.js';
// st — попереднє кермо (-1..1), want — куди тиснуть (-1..1), повертає нове
export function hands(veh, st, want, dt, hand = 0) {
  veh.held = want && Math.sign(want) === Math.sign(veh.wish) ? veh.held + dt : 0; veh.wish = want;
  const sp = Math.hypot(veh.v[0], veh.v[2]), lat = veh.v[0] * veh.R[0] + veh.v[2] * veh.R[2], beta = sp > 2 && veh.speed > 1 ? Math.atan2(lat, veh.speed) : 0, LK = veh.spec.lock ?? 0.6, free = clamp(beta / LK, -0.6, 0.6) * smooth(3, 9, sp), calm = -0.28 * (veh.o[1] - sp * Math.tan(st * LK) / 2.65 * smooth(30, 8, sp)) * smooth(3, 8, sp), self = free * 0.3 + calm; // руки гасять рискання
  // На швидкості рука не викручує кермо далі, ніж шини здатні повернути машину: кут = база·(µg)/v² і запас на увід гуми. Ручник і занос дають волю
  const grip = (Math.atan((veh.spec.a + veh.spec.b) * (0.62 * veh.mu * 9.81 + 0.9 * veh.help()) / Math.max(sp * sp, 1)) + 0.042 * (veh.spec.ang ?? 1)) / LK, wild = Math.max(hand ? 1 : 0, veh.drift ?? 0) * smooth(45, 25, sp), lim = lerp(lerp(1, 0.34, smooth(4, 24, sp)), Math.min(1, grip), smooth(13, 24, sp) * (1 - wild));
  // Короткий дотик лише переставляє машину в сусідню смугу, а на повну кермо йде, коли клавішу тримають: так видно, що це справді поворот
  const soft = lerp(1, lerp(TUNE.soft, 1, smooth(0.18, 0.5, veh.held)), smooth(7, 13, sp) * (1 - wild));
  if (veh.hold > 0.3) { const g = clamp(beta / LK * 0.8 + want * 0.12, -1, 1), q = 3 * dt; return st + clamp(g - st, -q, q); } // у дрифті руки самі тримають зустрічне кермо
  const slack = want * free < 0 ? 0 : free * 0.75, tgt = want ? clamp(want * lim * soft + slack * Math.abs(want) + calm, -1, 1) : self, rate = (want ? 2.3 * lerp(0.6, 1, soft) * lerp(1, 0.6, smooth(8, 30, sp) * (1 - wild)) : 1.15) * dt; // відпущене кермо повертається спокійно, не крутиться саме
  return st + clamp(tgt - st, -rate, rate);
}
// Нога в крутому повороті: клавішу вбік тримають довше за пів секунди на швидкості, отже поворот тугий. Газ прибираємо і трохи пригальмовуємо, щоб машина вписалась.
// held — скільки секунд тиснуть в один бік; повертає 0..1
export const tuck = (veh, held) => smooth(0.45, 1, held) * smooth(11, 17, veh.speed) * (1 - veh.drift);

// Нога водія на педалі: тисне майже до кінця, але прибирає газ, щойно колеса зриваються або машину веде боком
export function foot(v) {
  const sp = Math.abs(v.speed); let spin = 0; for (const w of v.wheels) if (w.driven) spin = Math.max(spin, Math.abs(w.w) * v.spec.r - sp);
  const slide = Math.abs(v.o[1]) * clamp((sp - 4) / 5, 0, 1), k = v.spec.rally ? 0.55 : 1; // ралійній машині можна більше
  if (v.drift > 0.3) return 0.8; // у дрифті газ не кидають
  return 0.9 * clamp(1.12 - Math.max(0, spin - 0.5 - sp * 0.02) * 0.6 * k - Math.max(0, slide - 0.26) * 1.3 * k, 0.02, 1);
}

// Руки на кермі й нога на педалі. Окремо від main.js, щоб тест їхав точно тим самим керуванням, що й гравець.
import { clamp, lerp, smooth } from './noise.js';
// st — попереднє кермо (-1..1), want — куди тиснуть (-1..1), повертає нове. На ходу кермо веде rally.js, а тут — повзання, паркування й замети
export function hands(veh, st, want, dt) {
  veh.held = want && Math.sign(want) === Math.sign(veh.wish) ? veh.held + dt : 0; veh.wish = want;
  const LK = veh.spec.lock ?? 0.6; if (veh.rally.on > 0.5) return clamp(veh.steer / LK, -1, 1);
  const sp = Math.hypot(veh.v[0], veh.v[2]), beta = sp > 2 && veh.speed > 1 ? Math.atan2(veh.v[0] * veh.R[0] + veh.v[2] * veh.R[2], veh.speed) : 0, rate = (want ? 2.3 : 1.15) * dt; // відпущене кермо повертається спокійно
  return st + clamp((want || clamp(beta / LK, -0.6, 0.6) * smooth(3, 9, sp) * 0.3) - st, -rate, rate);
}
// Нога в крутому повороті: клавішу вбік тримають довше за пів секунди на швидкості, отже поворот тугий. Газ прибираємо і трохи пригальмовуємо, щоб машина вписалась.
// held — скільки секунд тиснуть в один бік; повертає 0..1. Без стабілізації і в заносі газом розпоряджається водій
export const tuck = (veh, held) => (veh.assist.esp && !veh.rally.side ? smooth(0.45, 1, held) * smooth(11, 17, veh.speed) * (1 - veh.drift) : 0);

// Нога водія на педалі: рушає обережно, щоб колеса не буксували, а на ходу тисне до кінця
export function foot(v) {
  if (v.whirl > 0.02 || v.free) return 1; // бернаут, старт із відсічки, газ на місці: педаль у підлогу
  const sp = Math.abs(v.speed); let spin = 0; for (const w of v.wheels) if (w.driven) spin = Math.max(spin, Math.abs(w.w) * v.spec.r - sp);
  return lerp(0.9 * clamp(1.12 - Math.max(0, spin - 0.5 - sp * 0.02 - 9 * (v.grind ?? 0)) * 0.6 * (v.spec.rally || v.spec.quick ? 0.55 : 1), 0.02, 1), 1, v.rally.on); // ралійній і машині з launch control можна більше
}

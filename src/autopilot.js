// Спокійний водій: тримає смугу, контркермує, скидає газ при буксуванні.
import { roadDX, toWorldX, curvature, laneU, laneSlope, ringNear, ringCap } from './road.js';
import { clamp } from './noise.js';
export function autopilot(v, target, lane = null) {
  const sp = Math.hypot(v.v[0], v.v[2]), z = v.p[2], la = 4 + sp * 0.75;
  const tz = z + la / Math.hypot(1, ringNear(z, 26) ? laneSlope(z, -1) : roadDX(z)), tx = toWorldX(lane ?? laneU(tz, -1), tz), yaw = Math.atan2(v.F[0], v.F[2]);
  let err = Math.atan2(tx - v.p[0], tz - v.p[2]) - yaw; err = Math.atan2(Math.sin(err), Math.cos(err));
  const st = Math.atan(2 * 2.72 * Math.sin(err) / la) * 1.3 - 0.12 * (v.o[1] - sp * curvature(z + 3));
  const spin = Math.max(...v.wheels.map((w) => w.w * v.spec.r)) - sp - 0.7, slide = Math.abs(v.o[1] - sp * curvature(z));
  return { throttle: clamp((target - sp) * 0.25, 0, clamp(0.55 - 0.16 * spin - 0.9 * slide, 0.05, 1)), brake: target < 0.4 ? clamp(0.35 + sp * 0.1, 0, 1) : clamp((sp - target - 0.5) * 0.2, 0, 1), handbrake: 0, steer: clamp(st / 0.6, -1, 1) };
}
export function safeSpeed(z, max = 15) { let v = ringCap(z, 1, max, 5.6); for (let d = 0; d < 70; d += 7) { const lat = Math.sqrt(1.6 / (Math.abs(curvature(z + d)) + 1e-4)); v = Math.min(v, Math.sqrt(lat * lat + 2 * 1.0 * d)); } return v; }

// Нога водія на педалі: тисне майже до кінця, але прибирає газ, щойно колеса зриваються або машину веде боком
export function foot(v) {
  const sp = Math.abs(v.speed); let spin = 0; for (const w of v.wheels) if (w.driven) spin = Math.max(spin, Math.abs(w.w) * v.spec.r - sp);
  const slide = Math.abs(v.o[1]) * clamp((sp - 4) / 5, 0, 1);
  return 0.9 * clamp(1.12 - Math.max(0, spin - 0.5 - sp * 0.02) * 0.6 - Math.max(0, slide - 0.26) * 1.3, 0.02, 1);
}

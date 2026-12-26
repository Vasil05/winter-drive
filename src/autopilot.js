// Спокійний водій: тримає смугу, контркермує, скидає газ при буксуванні. Куди їхати, каже route.js.
import { Route, locate, nearestRoad, lanePt } from './route.js';
import { clamp } from './noise.js';
// План шляху машини: той самий, доки вона його тримається, інакше новий від найближчої дороги
export function guide(v, o) {
  let r = v.route; const x = v.p[0], z = v.p[2], yaw = Math.atan2(v.F[0], v.F[2]);
  if (r) { r.advance(x, z); const a = lanePt(r.P[0]); if (Math.hypot(a[0] - x, a[1] - z) > 14) r = null; }
  if (!r) { const l = locate(x, z, yaw) ?? { ...nearestRoad(x, z), dir: 1 }; r = v.route = new Route(l.road, l.s, l.dir, o ?? v.routeOpts); r.advance(x, z); } return r;
}
export function autopilot(v, target, lane = 1) {
  const sp = Math.hypot(v.v[0], v.v[2]), r = guide(v), la = 4 + sp * 0.75, [tx, tz] = r.ahead(la, lane), yaw = Math.atan2(v.F[0], v.F[2]), a = r.P[0], b = r.P[3] ?? a, D = Math.hypot(b.x - a.x, b.z - a.z) || 1, K = Math.asin(clamp(a.lx * b.lz - a.lz * b.lx, -1, 1)) / D * -1;
  let err = Math.atan2(tx - v.p[0], tz - v.p[2]) - yaw; err = Math.atan2(Math.sin(err), Math.cos(err)); const lock = v.spec.lock ?? 0.6, L = v.spec.a + v.spec.b;
  const st = Math.atan(2 * 1.04 * L * Math.sin(err) / la) * 1.3 - 0.12 * (v.o[1] - sp * K);
  const spin = Math.max(...v.wheels.map((w) => w.w * v.spec.r)) - sp - 0.7, slide = Math.abs(v.o[1] - sp * K);
  return { throttle: clamp((target - sp) * 0.25, 0, clamp(0.55 - 0.16 * spin - 0.9 * slide, 0.05, 1)), brake: target < 0.4 ? clamp(0.35 + sp * 0.1, 0, 1) : clamp((sp - target - 0.5) * 0.2, 0, 1), handbrake: 0, steer: clamp(st / lock, -1, 1) };
}
export function safeSpeed(v, max = 15) { const r = guide(v); return Math.min(r.P[0].road?.dry?.[0] !== undefined && r.P[0].v > 25 ? max * 1.7 : max, r.limit(0.92, 1.2, 40)); }

// Нога водія на педалі: тисне майже до кінця, але прибирає газ, щойно колеса зриваються або машину веде боком
export function foot(v) {
  const sp = Math.abs(v.speed); let spin = 0; for (const w of v.wheels) if (w.driven) spin = Math.max(spin, Math.abs(w.w) * v.spec.r - sp);
  const slide = Math.abs(v.o[1]) * clamp((sp - 4) / 5, 0, 1), k = v.spec.rally ? 0.55 : 1; // ралійній машині можна більше
  return 0.9 * clamp(1.12 - Math.max(0, spin - 0.5 - sp * 0.02) * 0.6 * k - Math.max(0, slide - 0.26) * 1.3 * k, 0.02, 1);
}

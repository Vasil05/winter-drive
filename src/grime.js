// Сніг і бруд на кузові: одні й ті самі формули для машини гравця, потоку й припаркованих.
// p — точка в координатах моделі, n — нормаль там же; s — сніг, d — бруд (0..1). Плями беремо з готової картинки шуму (walls.js): і дрібніше, і легше для відеокарти.
import { noise } from './walls.js';
export const soilNoise = () => ({ value: noise() });
export const GRIME_GLSL = /* glsl */`
uniform sampler2D tSoil;
vec2 skew(vec3 p){ return vec2(p.z + p.x * 0.7, p.y + p.x * 0.45); } // одна проєкція на весь кузов, без швів
// x: сніг зверху, y: сіль, каша й бризки знизу та за колесами
float snowH = 0.0;
vec2 grime(vec3 p, vec3 n, float s, float d){
  vec2 a = skew(p), r = vec2(a.x * 0.8 - a.y * 0.6, a.x * 0.6 + a.y * 0.8); vec4 mid = texture2D(tSoil, r * 0.83 + 0.37); vec2 wv = (mid.rg - 0.5) * 0.24;
  vec4 big = texture2D(tSoil, a * vec2(0.21, 0.29) + wv * 0.3), fine = texture2D(tSoil, r * 3.7 + wv), dust = texture2D(tSoil, r.yx * 11.0);
  float back = smoothstep(-1.4, -2.1, p.z), wind = texture2D(tSoil, vec2(p.z * 0.5, (p.x + p.y * 0.6) * 1.35) + wv).g; // пасма, що їх тягне вітер уздовж машини
  float up = s * smoothstep(0.3, 0.88, n.y), soft = 0.5 + ((big.r - 0.5) * 0.60 + (wind - 0.5) * 0.40 + (mid.b - 0.5) * 0.26) * smoothstep(0.0, 0.2, up) + 0.17 * back * smoothstep(0.1, 0.3, up) * smoothstep(0.75, 0.55, p.y), snow = soft + ((fine.a - 0.5) * 0.36 + (dust.r - 0.5) * 0.20) * smoothstep(0.0, 0.2, up);
  snowH = smoothstep(0.86 - up, 1.30 - up, soft + 0.12);
  float w = min(length(p.yz - vec2(0.34, 1.05)), length(p.yz - vec2(0.34, -1.62))), arch = smoothstep(0.85, 0.30, w), low = 1.0 - smoothstep(0.20, 0.92, p.y + (big.g - 0.5) * 0.25);
  float base = clamp(low * 0.85 + back * 0.5 + arch * 0.55 + 0.10, 0.0, 1.0) * (1.0 - 0.6 * smoothstep(0.5, 0.9, n.y)), run = texture2D(tSoil, vec2((p.z + p.x) * 1.6, p.y * 0.12)).b;
  float film = base * (0.42 + 0.62 * mid.r + 0.5 * (run - 0.5) + 0.3 * (dust.g - 0.5)), drops = smoothstep(0.80 - 0.32 * base, 0.88 - 0.26 * base, fine.g * 0.45 + dust.b * 0.55) * base;
  float thin = up * 0.30 * smoothstep(0.35, 0.9, dust.a * 0.55 + fine.r * 0.45); // тонкий іній між латками снігу
  return vec2(max(smoothstep(0.92 - up, 1.16 - up, snow + 0.12), thin), clamp(d * (film * 1.15 + drops * 0.55), 0.0, 0.95)); }
vec3 grimeColor(vec3 c, vec2 g){ c = mix(c, mix(vec3(0.27, 0.255, 0.235), vec3(0.115, 0.098, 0.080), smoothstep(0.55, 0.95, g.y)), g.y); return mix(c, vec3(0.74, 0.80, 0.87), g.x); }
// Сніг має товщину: краї латок ловлять світло
vec3 grimeBump(vec3 n, float h){ vec3 p = -vViewPosition, q0 = dFdx(p), q1 = dFdy(p), a = cross(q1, n), b = cross(n, q0); float k = dot(q0, a); return normalize(abs(k) * n - sign(k) * (dFdx(h) * a + dFdy(h) * b)); }`;

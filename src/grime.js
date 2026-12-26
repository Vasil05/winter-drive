// Сніг і бруд на кузові: одні й ті самі формули для машини гравця, потоку й припаркованих.
// p — точка в координатах моделі, n — нормаль там же; s — сніг, d — бруд (0..1). Плями беремо з готової картинки шуму (walls.js): і дрібніше, і легше для відеокарти.
import { noise } from './walls.js';
export const soilNoise = () => ({ value: noise() });
export const GRIME_GLSL = /* glsl */`
uniform sampler2D tSoil;
vec2 skew(vec3 p){ return vec2(p.z + p.x * 0.7, p.y + p.x * 0.45); } // одна проєкція на весь кузов, без швів
// x: сніг зверху, y: сольовий наліт і бризки. Бруд лежить так, як його кидають колеса: пороги, арки, шлейф за колесом, низ дверей і корма. Капот, дах і скло чисті
float snowH = 0.0;
vec2 grime(vec3 p, vec3 n, float s, float d){
  vec2 a = n.y > 0.62 ? p.zx : skew(p), r = vec2(a.x * 0.8 - a.y * 0.6, a.x * 0.6 + a.y * 0.8); vec4 mid = texture2D(tSoil, r * 0.83 + 0.37), fine = texture2D(tSoil, r * 3.7 + (mid.rg - 0.5) * 0.2), dust = texture2D(tSoil, r.yx * 7.3 + mid.gb * 0.3);
  // Сніг: спершу ледь помітна пудра по горизонтальних поверхнях, далі суцільна шапка з рівним краєм, без латок
  float up = smoothstep(0.45, 0.93, n.y), powder = up * smoothstep(0.02, 0.4, s) * 0.34 * smoothstep(0.30, 0.95, dust.a * 0.5 + fine.r * 0.3 + mid.g * 0.35), cap = up * smoothstep(0.34, 0.62, s), edge = cap + (mid.b - 0.5) * 0.30 + (fine.a - 0.5) * 0.12;
  snowH = smoothstep(0.42, 0.95, edge) * step(0.01, cap); float snow = max(powder, smoothstep(0.42, 0.62, edge) * step(0.01, cap));
  float side = 1.0 - smoothstep(0.35, 0.8, n.y), run = texture2D(tSoil, vec2((p.z + p.x) * 1.6, p.y * 0.12)).b, y = p.y + (mid.g - 0.5) * 0.10;
  vec2 f = vec2(p.z - 1.05, p.y - 0.34), q = vec2(p.z + 1.62, p.y - 0.34); // від осей коліс
  float fan = max(exp(-f.y * f.y * 9.0) * smoothstep(0.42, -0.10, f.x) * smoothstep(-1.5, -0.25, f.x), exp(-q.y * q.y * 9.0) * smoothstep(0.42, -0.10, q.x) * smoothstep(-1.2, -0.25, q.x)), arch = smoothstep(0.52, 0.33, min(length(f), length(q)));
  float sill = 1.0 - smoothstep(0.16, 0.50, y), back = smoothstep(-1.7, -2.15, p.z) * (1.0 - smoothstep(0.35, 0.95, y)), base = clamp(sill * 0.95 + fan * 0.75 + arch * 0.6 + back * 0.65, 0.0, 1.0) * side;
  float film = base * (0.72 + 0.35 * (fine.r - 0.5) + 0.35 * (run - 0.5) + 0.25 * (dust.g - 0.5)), spots = smoothstep(0.86 - 0.36 * base, 0.92 - 0.32 * base, fine.g * 0.4 + dust.b * 0.6) * smoothstep(0.06, 0.3, base) * 0.6;
  return vec2(snow, clamp(d * 2.1 * max(film, spots), 0.0, 0.88)); }
vec3 grimeColor(vec3 c, vec2 g){ c = mix(c, mix(vec3(0.30, 0.285, 0.262), vec3(0.150, 0.132, 0.110), smoothstep(0.45, 0.88, g.y)), g.y); return mix(c, vec3(0.74, 0.80, 0.87), g.x); }
// Сніг має товщину: краї латок ловлять світло
vec3 grimeBump(vec3 n, float h){ vec3 p = -vViewPosition, q0 = dFdx(p), q1 = dFdy(p), a = cross(q1, n), b = cross(n, q0); float k = dot(q0, a); return normalize(abs(k) * n - sign(k) * (dFdx(h) * a + dFdy(h) * b)); }`;

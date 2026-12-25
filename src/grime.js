// Сніг і бруд на кузові: одні й ті самі формули для машини гравця, потоку й припаркованих.
// p — точка в координатах моделі, n — нормаль там же; s — сніг, d — бруд (0..1).
export const GRIME_GLSL = /* glsl */`
float gh(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float gn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(gh(i), gh(i + vec3(1,0,0)), f.x), mix(gh(i + vec3(0,1,0)), gh(i + vec3(1,1,0)), f.x), f.y), mix(mix(gh(i + vec3(0,0,1)), gh(i + vec3(1,0,1)), f.x), mix(gh(i + vec3(0,1,1)), gh(i + vec3(1,1,1)), f.x), f.y), f.z); }
// x: сніг зверху, y: сіра сніжна каша й сіль знизу та ззаду
vec2 grime(vec3 p, vec3 n, float s, float d){
  vec3 q = vec3(p.x * 0.8 - p.z * 0.6, p.y, p.x * 0.6 + p.z * 0.8); float a = gn(q * vec3(4.0, 2.0, 5.0)) * 0.5 + gn(q.zxy * 11.0 + 3.7) * 0.25 + gn(p * 31.0 + 9.1) * 0.15 + gn(q * 83.0) * 0.1;
  float up = s * smoothstep(0.3, 0.85, n.y), low = 1.0 - smoothstep(0.25, 0.95, p.y), back = smoothstep(-1.4, -2.1, p.z);
  float dirt = d * clamp(low * 1.25 + back * 0.55 + 0.12, 0.0, 1.0) * (0.55 + 0.9 * a * gn(p * vec3(3.0, 14.0, 1.5) + 7.0) + 0.25);
  return vec2(smoothstep(0.92 - up, 1.2 - up, a + 0.12), clamp(dirt, 0.0, 0.93)); }
vec3 grimeColor(vec3 c, vec2 g){ c = mix(c, vec3(0.20, 0.185, 0.165), g.y); return mix(c, vec3(0.76, 0.81, 0.87), g.x); }`;

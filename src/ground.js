// Земля: сніг, замети, укочена дорога, асфальт, грязюка, тротуар. Шари (textures/ground-N.webp, track.webp) робить tools/bake-ground.py.
// Що де лежить, записано у вершинах сітки (world.js), а шейдер змішує шари за висотою: сніг лишається в щілинах асфальту, брили стирчать із пухкого.
import * as THREE from 'three';
import { loadLayers, loadImage, flat } from './layers.js';
import { streetGround } from './walls.js';
import { PHONE, dusky } from './phone.js';
import { ROAD_GLSL, ROAD_LIGHT } from './tunnel.js';

const COUNT = 6; // 0 сніг, 1 брили, 2 стоптаний, 3 асфальт, 4 латаний асфальт, 5 грязюка
const G = { tGA: { value: null }, tGN: { value: null }, tTrk: { value: null }, tTrkN: { value: null } };
export async function loadGround(q) {
  const an = q.an ? 4 : q.msaa ? 8 : 4, n = q.tex * 2, [L, a, b] = await Promise.all([loadLayers('ground', COUNT, n, an, [200, 204, 210, 255]), loadImage('textures/track.webp', { size: n * 2, aniso: an, def: [220, 40, 0, 255] }), loadImage('textures/track-n.webp', { size: n * 2, aniso: Math.min(an, 4) })]);
  [G.tGA.value, G.tGN.value] = L; L[1].anisotropy = q.an ?? an; G.tTrk.value = a; G.tTrkN.value = b;
}

// aD: густа сітка біля машини (patch.js): на скільки справжня висота відрізняється від звичайної сітки, її нормаль і розритий сніг (зі знаком мінус). Без неї w = 1
const VERT_HEAD = 'attribute vec4 aS, aP, aM, aD; attribute float aL; uniform vec4 uNear; varying vec4 vM, vS, vPP; varying vec3 vNW; varying float vD, vL;';
const HEAD = /* glsl */`
precision highp sampler2DArray; uniform sampler2DArray tGA, tGN; uniform sampler2D tTrk, tTrkN; uniform float uBlow, uSnowT;
varying vec4 vM, vS, vPP; varying vec3 vNW; varying float vD, vL;
vec3 snowN, snowG; float glint, wetK, snowW, rough, aoK; vec2 gA, gB;
float h31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
// Нахил і висота шару L; k — скільки плиток на метр. Похідні беремо раз, бо далі шари читаються всередині умов
vec3 nrm(float L, vec2 p, float k){ vec3 a = textureGrad(tGN, vec3(p * k, L), gA * k, gB * k).rgb; vec2 t = a.xy * 2.0 - 1.0; return vec3(t / sqrt(max(0.12, 1.0 - dot(t, t))), a.z); }
vec3 nrm90(float L, vec2 p, float k){ vec3 a = textureGrad(tGN, vec3(p.yx * k + 0.37, L), gA.yx * k, gB.yx * k).rgb; vec2 t = a.xy * 2.0 - 1.0; return vec3(t.yx / sqrt(max(0.12, 1.0 - dot(t, t))), a.z); }
vec3 alb(float L, vec2 p, float k){ return textureGrad(tGA, vec3(p * k, L), gA * k, gB * k).rgb; }
float band(float x, float w){ return exp(-x * x / (w * w)); }${ROAD_GLSL}`;

const COLOR = /* glsl */`
// vS: колія, розритий сніг, лід, перемет (мінус — чистий асфальт); vPP: x упоперек, y уздовж, z запас ширини, w відстань до осі ґрунтівки
// vM: світло траси, грязюка, розмітка, відстань до осі «ніби дорога звичайна» (на перехрестях уже зі скругленими кутами)
vec2 vP = vPP.xy, uvm = vec2(vL, vPP.y); gA = dFdx(uvm); gB = dFdy(uvm);
float wide = max(vPP.z, 0.0), rx = vP.x, lx = rx - sign(rx) * 3.36 * step(3.36, abs(rx)) * step(0.6, wide); // друга смуга повторює першу
float mud = clamp(vM.y, 0.0, 1.0), dry = clamp(-vS.w - 1.0, 0.0, 1.0), clear = clamp(-vS.w, 0.0, 1.0), sx = abs(vM.w), onRoad = 1.0 - smoothstep(3.0, 3.9, sx);
vec4 n1 = texture2D(tNoise, uvm * 0.05), n2 = texture2D(tNoise, uvm * 0.4);
float nearK = exp(-vD * 0.05), fluff = clamp(vS.w * 1.4, 0.0, 1.0), rk = onRoad * (1.0 - fluff), dug = clamp(vS.y, 0.0, 1.0);

// Де асфальт почищено начисто, снігу під ним не видно, тож його шари не читаємо: на місто й трасу йде вдвічі менше роботи
float hgt = 0.5, tb = clear + 0.45 * (n2.r - 0.5) + 0.3 * (n1.b - 0.5); bool under = clear < 0.985 || tb < 0.83 || vS.y > 0.03; vec2 slope = vec2(0.0); vec4 rd = vec4(0.0);
vec3 col = vec3(0.4); tubeK = smoothstep(1.02, 1.1, vM.x); aoK = 1.0; rough = 0.93; snowW = 1.0; wetK = 0.0;
if (under) {
// --- незайманий сніг: дрібне зерно й м'які надуви
if (rk < 0.97 || vD < 22.0) { vec3 s0 = nrm(0.0, uvm, 0.4); slope = s0.xy * 0.55; hgt = s0.z; }
if (rk < 0.9 && vD < 90.0) slope += nrm90(0.0, uvm, 0.1).xy * 0.75;
col = vec3(0.80, 0.845, 0.90) * (0.90 + 0.10 * hgt + 0.10 * (n1.r - 0.5));

// --- розтрощений сніг: вал від грейдера й усе, що розрили колесами
float bank = smoothstep(3.15, 3.75, sx) * (1.0 - smoothstep(4.7, 6.6, sx + (n1.g - 0.5) * 2.4));
float brk = clamp(max(bank * (0.62 + 0.5 * n1.b), dug * (1.0 - 0.75 * rk)), 0.0, 1.0);
if (brk > 0.02) {
  vec3 c0 = nrm(1.0, uvm, 0.5), ca = alb(1.0, uvm, 0.5); float w = smoothstep(0.42, 0.72, brk * 0.95 + (c0.z - 0.5) * 0.55 + (n2.r - 0.5) * 0.5);
  if (vD < 28.0) { vec3 c1 = nrm90(1.0, uvm, 1.25); c0.xy = mix(c0.xy, c0.xy * 0.75 + c1.xy * 0.45, 0.8); }
  slope = mix(slope, slope * 0.55 + c0.xy * 0.5, w); col = mix(col, ca * vec3(0.90, 0.925, 0.955), w * 0.6); hgt = mix(hgt, c0.z, w); // брили притрушені свіжим снігом: вал м'який, без різких тріщин
  col *= 1.0 - 0.30 * bank * smoothstep(0.52, 0.85, n2.b * 0.6 + n1.a * 0.55) * vec3(0.55, 0.72, 1.0); // бруд із дороги, що його згорнув грейдер
}
// --- тротуар уздовж вулиці: стоптаний сніг із піском, стежки до проїзної частини
float au = abs(vRoad.x) - live(floor(vRoad.y / 40.0)).z, zq = abs(fract(vRoad.y / 40.0) - 0.5) * 40.0, wob = (n1.g - 0.5) * 0.9 + (n2.g - 0.5) * 0.4;
float path = max(1.0 - smoothstep(0.85, 1.25, abs(au - 10.4) + wob), (1.0 - smoothstep(0.7, 1.05, zq + wob)) * step(4.0, au) * step(au, 10.6)) * cityAt(vRoad.y) * (1.0 - smoothstep(0.02, 0.2, clear)) * (1.0 - onRoad);
if (path > 0.01) { vec3 p0 = nrm(2.0, uvm, 0.5); slope = mix(slope, p0.xy * 0.9, path); col = mix(col, alb(2.0, uvm, 0.5) * mix(vec3(0.86, 0.85, 0.84), vec3(0.62, 0.53, 0.43), smoothstep(0.42, 0.68, n1.b * 0.5 + n2.b * 0.5)), path * 0.92); hgt = mix(hgt, p0.z, path); }

// --- укочена дорога: втертий сніг, сліди шин, пісок, асфальт, що проглядає
if (rk > 0.01) {
  vec2 tuv = vec2(lx / 8.0 + 0.5, vP.y / 10.0), ta = vec2(gA.x / 8.0, gA.y / 10.0), tb = vec2(gB.x / 8.0, gB.y / 10.0);
  vec3 tk = textureGrad(tTrk, tuv, ta, tb).rgb, tn = textureGrad(tTrkN, tuv, ta, tb).rgb; vec2 t = tn.xy * 2.0 - 1.0; t /= sqrt(max(0.12, 1.0 - dot(t, t)));
  float worn = clamp(tk.g * 0.8 + vS.x * 0.5 - 0.12, 0.0, 1.0); rd = vec4(tk, worn);
  slope = mix(slope, slope * 0.35 + t * 0.95, rk);
  vec3 pack = mix(vec3(0.74, 0.765, 0.80), vec3(0.43, 0.445, 0.465), smoothstep(0.25, 0.95, worn)) * (0.35 + 0.65 * tk.r) * (0.90 + 0.2 * n1.r);
  pack = mix(pack, vec3(0.30, 0.245, 0.185) * (0.6 + 0.7 * tk.r), clamp(tk.b * 0.9 * smoothstep(0.35, 0.7, n1.g), 0.0, 0.75));
  col = mix(col, pack, rk); hgt = mix(hgt, tn.z, rk); rough = mix(rough, mix(0.9, 0.5, worn), rk);
  float bare = vS.x * rk * smoothstep(0.50, 0.62, n1.b * 0.55 + n2.r * 0.35 + tk.g * 0.22 - tn.z * 0.10); // втерта до асфальту колія
  if (bare > 0.01) { vec3 a = nrm(3.0, uvm, 0.325); float b = bare * smoothstep(0.05, 0.45, a.z + bare * 0.6); slope = mix(slope, a.xy, b); col = mix(col, alb(3.0, uvm, 0.325) * 0.5, b * 0.9); rough = mix(rough, 0.5, b); snowW *= 1.0 - b; }
}
// --- ґрунтівка: накатана, дві темні колії, між ними пухкіше
float tr = (1.0 - smoothstep(1.9, 3.0, abs(vPP.w) + (n1.r - 0.5) * 1.6)) * (1.0 - onRoad), trk = band(abs(vPP.w) - 0.78, 0.27);
if (tr > 0.01) { vec3 p0 = nrm(2.0, uvm, 0.5); slope = mix(slope, p0.xy * 0.7 + slope * 0.4, tr * 0.8); col = mix(col, vec3(0.58, 0.59, 0.60) * (0.7 + 0.4 * p0.z), tr * 0.55); float e = tr * trk * smoothstep(0.35, 0.65, n2.g * 0.6 + n1.b * 0.5); vec3 m0 = nrm(5.0, uvm, 0.625); slope = mix(slope, m0.xy, e); col = mix(col, alb(5.0, uvm, 0.625) * 0.9, e * 0.9); snowW *= 1.0 - 0.7 * e; }
// --- лід
col = mix(col, vec3(0.19, 0.225, 0.26) * (0.75 + 0.4 * n2.r), vS.z * 0.85); slope *= 1.0 - 0.8 * vS.z; rough = mix(rough, 0.15, vS.z * 0.9);
}

// --- почищений асфальт: місто мокре, з латками й кашею, траса суха
float town = clear * smoothstep(0.25, 0.7, tb + 0.25 * (0.5 - hgt)) * (1.0 - 0.8 * clamp(vS.y * 0.3, 0.0, 1.0)), snake = 0.0, slush = 0.0;
if (town > 0.004) {
  float m0 = (n1.b * 0.75 + n2.a * 0.25) * (1.0 - 0.6 * tubeK), mx = step(0.52, m0); vec3 a, ac, an, asph; // цілий або латаний асфальт; обидва читаємо лише на межі
  if (m0 < 0.68) { a = nrm(3.0, uvm, 0.325); ac = alb(3.0, uvm, 0.325); an = a; asph = ac; }
  if (m0 > 0.36) { vec3 b = nrm(4.0, uvm, 0.25), bc = alb(4.0, uvm, 0.25); if (m0 < 0.68) { mx = smoothstep(0.44, 0.60, m0 + (a.z - b.z) * 0.15); an = mix(a, b, mx); asph = mix(ac, bc, mx); } else { a = an = b; ac = asph = bc; } }
  // латки від ремонту: свіжіший темний асфальт, залитий по краю бітумом
  vec2 cell = vec2(floor(vP.x / 3.36 + 0.02), floor(vP.y / 10.0)), q = vec2(fract(vP.x / 3.36 + 0.02) * 3.36, fract(vP.y / 10.0) * 10.0); float r0 = h31(vec3(cell, 3.0)), r1 = h31(vec3(cell, 7.0)), r2 = h31(vec3(cell, 11.0));
  if (r0 < 0.42 * (1.0 - dry) + 0.06) { vec2 c = vec2(0.8 + 1.7 * r1, 2.0 + 6.0 * r2), hs = vec2(0.45 + 0.75 * r2, 0.5 + 2.2 * r1), d = hs - abs(q - c); float e = min(d.x, d.y) + (n2.b - 0.5) * 0.10, in1 = smoothstep(0.0, 0.02, e), rim = band(e, 0.035) * step(0.35, r1);
    asph = mix(asph, vec3(dot(ac, vec3(0.33))) * vec3(0.60, 0.61, 0.64), in1 * 0.85); an.xy = mix(an.xy, a.xy * 0.6, in1); asph *= 1.0 - 0.6 * rim; }
  if (tubeK > 0.0) { asph = mix(asph, max(asph, textureLod(tGA, vec3(uvm * 0.325, 3.0), 5.0).rgb * 0.84), tubeK); an.xy *= 1.0 - 0.4 * tubeK; } // у тунелі асфальт рівніший, без тріщин
  asph *= 0.80 + 0.40 * n1.r; float tyre = band(abs(abs(lx) - 1.68) - 0.74, 0.34); // накатані смуги під колесами
  float low = smoothstep(0.62, 0.36, an.z * 0.45 + n1.g * 0.55 + 0.12 * (1.0 - tyre)), wet = (1.0 - dry) * clamp(0.35 + 0.8 * low, 0.0, 1.0); // вода стоїть у низинах
  asph *= mix(0.62 - 0.22 * wet, 0.86 - 0.12 * tyre, dry); an.xy *= mix(1.0 - 0.75 * low, 1.0, dry);
  float dbl = step(1.0, wide), ln = mix(abs(rx), abs(abs(rx) - 0.12), dbl), dash = max((1.0 - smoothstep(0.055, 0.075, ln)) * max(dbl, step(fract(vP.y / 8.0), 0.42)), dbl * (1.0 - smoothstep(0.055, 0.075, abs(abs(vP.x) - 3.36))) * step(fract(vP.y / 8.0), 0.42));
  dash = max(dash, dry * (1.0 - smoothstep(0.07, 0.09, abs(abs(vP.x) - wide - 3.1)))) * vM.z; // суцільна біля краю траси
  dash *= smoothstep(0.30 - 0.22 * dry, 0.62 - 0.30 * dry, an.z * 0.55 + n2.g * 0.55 + 0.08 * dry); asph = mix(asph, vec3(0.44, 0.435, 0.41) * (0.75 + 0.35 * an.z), dash * 0.82); // стерта фарба лишилась на верхівках зерен
  // каша між коліями й уздовж осьової
  float jag = (n2.g - 0.5) * 0.9 + (n1.r - 0.5) * 0.7; slush = (1.0 - dry) * smoothstep(0.52, 0.74, n1.a * 0.50 + n2.b * 0.34 + 0.15 * band(abs(lx) - 1.68 + jag * 0.5, 0.34) + 0.16 * band(rx + jag * 0.5, 0.42) + 0.13 * band(abs(rx) - 3.36 + jag * 0.5, 0.40) + 0.24 * smoothstep(2.5, 3.5, sx + jag * 0.5) - 0.17 * tyre) * (1.0 - tubeK);
  if (slush > 0.01) { vec3 c1 = nrm(1.0, uvm, 0.75); slush *= smoothstep(0.18, 0.55, c1.z * 0.6 + slush * 0.5); an.xy = mix(an.xy, c1.xy * 0.55, slush); asph = mix(asph, mix(vec3(0.20, 0.185, 0.165), vec3(0.50, 0.50, 0.50), smoothstep(0.35, 0.8, c1.z)) , slush * 0.88); }
  // поземка: вітер тягне смуги снігу через асфальт
  float bl = texture2D(tNoise, vec2(vP.x * 0.028 + uSnowT * 0.11, vP.y * 0.10 + uSnowT * 0.02)).r * 0.6 + texture2D(tNoise, vec2(vP.x * 0.07 + uSnowT * 0.26, vP.y * 0.19 - uSnowT * 0.03)).g * 0.4;
  snake = (1.0 - tubeK) * (1.0 - 0.75 * dry) * uBlow * smoothstep(0.5, 0.74, bl) * (0.45 + 0.55 * smoothstep(1.0, 12.0, vD)) * (0.7 + 0.6 * (1.0 - an.z)); asph = mix(asph, vec3(0.62, 0.65, 0.69), clamp(snake * 0.7, 0.0, 1.0)); an.xy *= 1.0 - 0.6 * snake;
  col = mix(col, asph, town); slope = mix(slope, an.xy * 0.85, town); hgt = mix(hgt, an.z, town);
  wetK = town * (1.0 - slush * 0.75) * (1.0 - clamp(snake, 0.0, 1.0)) * (1.0 - dry); rough = mix(rough, mix(mix(0.52, 0.20, wet * low), 0.62, dry), town); rough = mix(rough, 0.8, town * max(slush * 0.7, snake)); snowW *= 1.0 - town * (1.0 - 0.6 * max(slush, snake));
}
// --- грязюка: брунатне місиво, у коліях стоїть вода
float md = mud * onRoad;
if (md > 0.01) { vec3 m0 = nrm(5.0, uvm, 0.625), m1 = vD < 45.0 ? nrm90(5.0, uvm, 0.25) : vec3(0.0); vec3 mc = alb(5.0, uvm, 0.625) * (0.75 + 0.5 * n1.r);
  md *= smoothstep(0.22, 0.5, 0.78 - 0.5 * n1.g + vS.x * 0.4 - 0.25 * (0.5 - m0.z)); float lie = smoothstep(0.60, 0.78, n1.g * 0.6 + m0.z * 0.45) * (1.0 - vS.x) * 0.75; // сніг, що ще лежить на горбах
  float pud = smoothstep(0.54, 0.64, vS.x * 0.34 + (1.0 - m0.z) * 0.22 + n1.b * 0.46) * md; vec2 ms = m0.xy * 0.9 + m1.xy * 0.6; ms += (rd.a > 0.0 ? 0.35 : 0.0) * slope;
  mc = mix(mc * 0.72, col, lie); col = mix(col, mc, md); slope = mix(slope, ms * (1.0 - 0.7 * lie), md); col = mix(col, vec3(0.034, 0.027, 0.020), pud * 0.9); slope *= 1.0 - 0.96 * pud;
  wetK = max(wetK, pud); rough = mix(rough, mix(0.42, 0.9, lie), md); rough = mix(rough, 0.07, pud); snowW *= 1.0 - md * (1.0 - lie); }

slope *= 0.55 + 0.45 * nearK; diffuseColor.rgb = col;
{ // нахили з плитки переводимо в простір камери за похідними: дорога може йти куди завгодно
  vec3 ng = normalize((viewMatrix * vec4(mix(vNW, vec3(0.0, 1.0, 0.0), 0.92 * smoothstep(0.2, 0.7, clear)), 0.0)).xyz), q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); float det = gA.x * gB.y - gB.x * gA.y, sg = det < 0.0 ? -1.0 : 1.0;
  vec3 T = (q0 * gB.y - q1 * gA.y) * sg, B = (q1 * gA.x - q0 * gB.x) * sg; T -= ng * dot(T, ng); B -= ng * dot(B, ng); T *= inversesqrt(max(dot(T, T), 1e-20)); B *= inversesqrt(max(dot(B, B), 1e-20));
  snowG = ng; snowN = normalize(ng + T * slope.x + B * slope.y);
  if (tubeK > 0.01) { vec3 r = reflect(normalize(-vViewPosition), normalize(ng + (T * slope.x + B * slope.y) * 0.07)); tunR = vec3(dot(r, T), dot(r, ng), dot(r, B)); tunK = mix(0.05, 0.018, smoothstep(0.35, 0.75, n1.g * 0.6 + n2.r * 0.4)); tunS = (0.45 + 0.55 * wetK) * (0.75 + 0.5 * n1.r); } }
// іскри: окремі кристали, що ловлять світло
glint = 0.0; if (vD < 18.0) { float r = h31(floor(vec3(uvm * 150.0, 1.0)) + floor(vD * 1.7) * 3.0); glint = step(0.9968, r) * exp(-vD * 0.15) * snowW * (1.0 - 0.7 * rd.a * rk); }`;

// Телефон: сніг читаємо одним рівнем різкості (gL) замість дорогої вибірки за похідними; асфальт і накатана дорога лишаються з нею, бо їх видно під гострим кутом.
// Пухкий сніг не блищить, тож відблиск рахуємо лише там, де поверхня гладша
const lite = (head) => { const swap = (t, call) => { const cut = `textureGrad(${t}, ${call}, `; if (!head.includes(cut)) console.warn('ground.js: немає ' + cut); return cut; };
  for (const [t, at, g] of [['tGN', 'vec3(p * k, L)', 'gA * k, gB * k'], ['tGN', 'vec3(p.yx * k + 0.37, L)', 'gA.yx * k, gB.yx * k'], ['tGA', 'vec3(p * k, L)', 'gA * k, gB * k']]) { const old = swap(t, at) + g + ')'; head = head.replace(old, `(L > 2.5 && L < 4.5 ? ${old} : textureLod(${t}, ${at}, gL + log2(k)))`); }
  return head.replace('vec2 gA, gB;', 'vec2 gA, gB; float gL;'); };
// Комп'ютер: рельєф сягає далеко вперед. Поріг, де дрібний шар зникає, далі й з плавним згасанням, а читається він на пів рівня різкіше
const deep = (c) => { for (const [a, b] of [['gB = dFdy(uvm);', 'gB = dFdy(uvm); gA *= 0.7; gB *= 0.7;'], ['exp(-vD * 0.05)', 'exp(-vD * 0.018)'], ['rk < 0.97 || vD < 22.0', 'rk < 0.97 || vD < 80.0'], ['slope = s0.xy * 0.55;', 'slope = s0.xy * 0.55 * (1.0 - smoothstep(50.0, 80.0, vD) * step(0.97, rk));'],
  ['if (vD < 28.0) {', 'if (vD < 90.0) {'], ['c0.xy * 0.75 + c1.xy * 0.45, 0.8)', 'c0.xy * 0.75 + c1.xy * 0.45, 0.8 * (1.0 - smoothstep(60.0, 90.0, vD)))'], ['vD < 45.0 ? nrm90(5.0, uvm, 0.25) :', 'vD < 110.0 ? nrm90(5.0, uvm, 0.25) * (1.0 - smoothstep(75.0, 110.0, vD)) :']]) { if (!c.includes(a)) console.warn('ground.js: немає ' + a); c = c.replace(a, b); } return c; };
const liteColor = (c) => c.replace('gB = dFdy(uvm);', 'gB = dFdy(uvm); { float M = max(dot(gA, gA), dot(gB, gB)), A = abs(gA.x * gB.y - gA.y * gB.x); gL = 0.5 * log2(max(M, 1e-12)) + log2(float(textureSize(tGN, 0).x)) - min(0.5 * log2(max(M / max(A, 1e-12), 1.0)), 1.0); }');

export function groundMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  m.defines = { ...m.defines, TUBED: 'tubeK' }; m.userData = { uBlow: { value: 0 }, uT: { value: 0 }, uNear: { value: new THREE.Vector4(0, 0, 0, 0.01) } };
  G.tGA.value ??= flat((i) => [[205, 212, 220, 255], [200, 206, 214, 255], [150, 150, 150, 255], [90, 90, 92, 255], [86, 86, 85, 255], [84, 66, 50, 255]][i], COUNT); G.tGN.value ??= flat(() => [128, 128, 128, 255], COUNT);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, { uBlow: m.userData.uBlow, uSnowT: m.userData.uT, uNear: m.userData.uNear });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal; float nearW = 0.0; if (aD.w < 0.0) { nearW = 1.0 - smoothstep(uNear.z, uNear.w, distance((modelMatrix * vec4(position, 1.0)).xz, uNear.xy)); objectNormal = normalize(mix(normal, vec3(aD.y, sqrt(max(0.0, 1.0 - aD.y * aD.y - aD.z * aD.z)), aD.z), nearW)); }')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += aD.x * nearW; vS = aS; vS.y = mix(aS.y, -1.0 - aD.w, nearW); vPP = aP; vM = aM; vL = aL; vNW = objectNormal; vD = length((modelViewMatrix * vec4(position, 1.0)).xyz);');
    // Світло розходиться в снігу на кілька сантиметрів, тож дрібний рельєф дає м'якші тіні, ніж на асфальті: половину беремо від рівної поверхні
    let pars = THREE.ShaderChunk.lights_physical_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', 'float dotNL = dot( geometryNormal, directLight.direction ); dotNL = saturate( mix( dotNL, mix( dot( snowG, directLight.direction ), dotNL, 0.52 ) + 0.02, snowW ) );')
      .replace('reflectedLight.directSpecular += irradiance * specularBRDF', 'reflectedLight.directSpecular += saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color * specularBRDF');
    if (PHONE) pars = pars.replace(/vec3 specularBRDF = (BRDF_GGX\([^;]+\));/, 'vec3 specularBRDF = material.roughness < 0.86 ? $1 : vec3( 0.0 );');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + dusky('#define AMBK mix( 1.0, uTod[ 5 ].z, smoothstep( 1.02, 1.1, vM.x ) * ( 1.0 - clamp( vM.w * 0.5, 0.0, 1.0 ) ) )\n#define SUNK mix( uTod[ 5 ].y / ( 1.0 + uTod[ 0 ].w * saturate( dot( snowG, directLight.direction ) ) ), uTod[ 2 ].y, smoothstep( 1.02, 1.1, vM.x ) )\n') + (PHONE ? lite(HEAD) : HEAD)).replace('#include <lights_physical_pars_fragment>', pars).replace('#include <color_fragment>', PHONE ? liteColor(COLOR) : deep(COLOR))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = snowN; vec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 sd, sp; streetFar(inverseTransformDirection(snowN, viewMatrix), normalize(cameraPosition - vWp), wetK, sd, sp); reflectedLight.directDiffuse += diffuseColor.rgb * sd * 0.3183; reflectedLight.directSpecular += sp; }
      // Захід: кристали снігу спалахують, коли ловлять сонце до ока, і міняються, щойно зрушиш із місця
      ${dusky(`if (uTod[4].w > 0.0 && snowW > 0.1 && vD < 60.0 && sunLit.r > 0.2) { vec3 gV = normalize(vViewPosition), gL = (viewMatrix * vec4(uTod[0].xyz, 0.0)).xyz; float face = 0.22 + 0.78 * pow(max(dot(-gV, gL), 0.0), 2.0), lv = log2(clamp(900.0 / max(vD, 1.0), 6.0, 260.0)), l0 = floor(lv), lf = lv - l0, sp = 0.0;
        for (int i = 0; i < 2; i++) { vec2 q = uvm * exp2(l0 + float(i)), id = floor(q); float r = h31(vec3(id, 5.0 + float(i))); if (r < 0.955) continue; vec2 o = fract(q) - 0.5; float ph = fract(r * 731.0 + dot(gV, vec3(7.0, 11.0, 5.0)) + dot(id, vec2(0.37, 0.61))); sp += smoothstep(0.5, 0.12, length(o)) * smoothstep(0.80, 1.0, ph) * (i == 0 ? 1.0 - lf : lf); }
        reflectedLight.directSpecular += sunLit * sp * face * snowW * (1.0 - 0.6 * rk) * 0.55 * smoothstep(60.0, 35.0, vD); }`)}
      reflectedLight.directDiffuse *= 1.0 + glint * 9.0; reflectedLight.indirectDiffuse += diffuseColor.rgb * mix(vM.x, (vM.x - 1.15) * 1.15, tubeK) * vec3(1.0, 0.72, 0.42); // ліхтарі траси й тунелю запечено в сітку
      ${ROAD_LIGHT}`);
    streetGround(s); // міські ліхтарі
  };
  return m;
}

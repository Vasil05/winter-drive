// Захід сонця: низьке тепле світло, довгі тіні, серпанок, небо з хмарами. Клавіша O або меню перемикають ніч і захід.
// Ніч лишається такою, як була: усі надбавки цього файла тоді дорівнюють нулю, тож вона й коштує стільки ж.
// На телефоні заходу немає зовсім: там шейдери без жодного його рядка, лише ніч.
import * as THREE from 'three';
import './light.js'; // спершу латки фар, потім наші
import { noise } from './walls.js';
import { PHONE, CAST, dusky } from './phone.js';
import { clamp, lerp, smooth } from './noise.js';

// Спільне для всіх шейдерів гри. 0: напрям на сонце; w: 0 — ніч, 1 — захід. 1: сяйво довкола сонця. 2: ліхтарі, ніч (1 − захід), —, фари.
// 3: низовий туман — густина, висота землі, 1/товщина; тунель. 4: сонячне світло, сонячний диск. 5: зсув тіні для своєї машини, сніг під сонцем, небо в тунелі, салон. 6: колір неба, сила відблисків
export const TOD = new Float32Array(28), todU = { value: TOD };
export const TOD_GLSL = /* glsl */`
uniform vec4 uTod[7];
vec3 haze(vec3 base, vec3 rd){ float c = dot(rd, uTod[0].xyz), p = max(c, 0.0), p4 = p * p * p * p, q = p4 * p4 * p4 * p4, r = q * q * q * q; return base * mix(1.0, 0.86 + 0.14 * c, uTod[0].w) + uTod[1].rgb * (0.28 * p4 + 0.55 * q + 0.9 * r); }`;
if (!PHONE) {
  const C = THREE.ShaderChunk, swap = (k, a, b) => { if (!C[k].includes(a)) console.warn('sunset.js: немає ' + a); C[k] = C[k].replace(a, b); };
  for (const k of ['lambert', 'standard', 'physical', 'basic', 'phong']) THREE.ShaderLib[k].uniforms.uTod = todU;
  C.common += TOD_GLSL;
  // Туман знає, куди дивимося: біля сонця він світиться. Уночі це той самий рівний туман
  const own = '#if ! defined( LAMBERT ) && ! defined( STANDARD ) && ! defined( PHONG )';
  C.fog_pars_vertex = `#ifdef USE_FOG\n varying float vFogDepth;\n${own}\n varying vec3 vFogP;\n#endif\n#endif`;
  C.fog_vertex = `#ifdef USE_FOG\n vFogDepth = - mvPosition.z;\n${own}\n vFogP = mvPosition.xyz;\n#endif\n#endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; varying float vFogDepth; uniform float fogDensity;\n${own}\n varying vec3 vFogP;\n #define FOGP vFogP\n#else\n #define FOGP ( - vViewPosition )\n#endif\n#endif`;
  C.fog_fragment = /* glsl */`#ifdef USE_FOG
  { float fD = fogDensity * vFogDepth; fD *= fD; vec3 fC = fogColor;
    if ( uTod[ 0 ].w > 0.0 ) { vec3 fv = ( vec4( FOGP, 0.0 ) * viewMatrix ).xyz; float fl = length( fv ); fC = haze( fogColor, fv / max( fl, 1e-4 ) );
      if ( uTod[ 3 ].x > 0.0 ) { float q = clamp( fv.y * uTod[ 3 ].z, - 3.0, 9.0 ); fD += uTod[ 3 ].x * fl * exp( - clamp( ( cameraPosition.y - uTod[ 3 ].y ) * uTod[ 3 ].z, - 0.5, 9.0 ) ) * ( abs( q ) > 0.01 ? ( 1.0 - exp( - q ) ) / q : 1.0 ); } }
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fC, 1.0 - exp( - fD ) ); }
#endif`;
  // Тінь, якої зараз немає (сила 0), не читаємо зовсім. Сонячна тінь за межами своєї карти переходить у рівну напівтінь; свою машину затіняють лише дерева й будинки, а не вона сама
  const L = 'lights_fragment_begin';
  swap(L, 'vec3 geometryPosition = - vViewPosition;', `#ifdef CAR
#ifdef CABIN
#define AMBK mix( 1.0, uTod[ 5 ].z, uTod[ 3 ].w ) * uTod[ 5 ].w
#define SUNK mix( 1.0, uTod[ 2 ].y, uTod[ 3 ].w ) * ( 1.0 - uTod[ 0 ].w * ( 1.0 - 0.75 * smoothstep( 1.20, 1.06, vMp.y ) ) )
#else
#define AMBK mix( 1.0, uTod[ 5 ].z, uTod[ 3 ].w )
#define SUNK mix( 1.0, uTod[ 2 ].y, uTod[ 3 ].w )
#endif
#endif
#ifndef AMBK
#define AMBK 1.0
#endif
#ifndef SUNK
#define SUNK 1.0
#endif
vec3 sunLit = vec3( 0.0 );
vec3 geometryPosition = - vViewPosition;`);
  swap(L, 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap', 'directLight.color *= ( directLight.visible && receiveShadow && spotLightShadow.shadowIntensity > 0.0 ) ? getShadow( spotShadowMap');
  C[L] = C[L].replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( directionalShadowMap\[ i \][^;]+?)vDirectionalShadowCoord\[ i \] \) : 1\.0;/, `if ( receiveShadow && directionalLightShadow.shadowIntensity > 0.0 ) { vec4 sC = vDirectionalShadowCoord[ i ];
      #ifdef CAR
      sC.z -= uTod[ 5 ].x;
      #endif
      vec2 sE = abs( sC.xy * 2.0 - 1.0 ); directLight.color *= mix( $1sC ), 1.0 - 0.45 * directionalLightShadow.shadowIntensity, smoothstep( 0.68, 0.98, max( sE.x, sE.y ) ) ); }`);
  const dir = C[L].indexOf('directionalLight = directionalLights[ i ];'), re = C[L].indexOf('RE_Direct(', dir); if (dir < 0 || !C[L].includes('vec2 sE')) console.warn('sunset.js: сонце не вставлено');
  C[L] = C[L].slice(0, re) + 'directLight.color *= SUNK; sunLit = directLight.color;\n\t\t' + C[L].slice(re);
  swap(L, 'getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal )', 'getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal ) * ( AMBK )');
}
// У тунелі неба немає: там завжди так, як уночі
export const INDOOR = dusky('#define AMBK uTod[ 5 ].z\n#define SUNK uTod[ 2 ].y\n');

const mul = (a, k) => a.map((x) => x * k), rad = Math.PI / 180, mix = (a, b, k) => a.map((x, i) => lerp(x, b[i], k));
const N = { hs: [0.62, 0.78, 1], hg: [0.5, 0.55, 0.62], sun: [0.6, 0.75, 1], fog: [0.0145, 0.0188, 0.0275], amb: [0.2, 0.25, 0.34], town: [0.034, 0.028, 0.026] }, MOON = new THREE.Vector3(-0.55, 0.6, 0.62);
// sun, hs, hg — світло сонця, неба й снігу знизу; fog, zen, band — імла, небо вгорі, смуга над обрієм; lit, shade — хмари; amb, spray — сніжинки й курява; glow — сяйво в імлі довкола сонця; D — густина імли, low — низового туману
const DUSK = { sun: [12, 5.2, 1.9], hs: [0.92, 0.86, 1.32], hg: [0.92, 0.62, 0.66], fog: [0.44, 0.30, 0.36], zen: [0.10, 0.145, 0.36], band: [0.95, 0.30, 0.10], lit: [1.35, 0.50, 0.28], shade: [0.24, 0.19, 0.32], amb: [0.52, 0.4, 0.42], spray: [5.4, 3.6, 2.8], glow: [1.75, 0.60, 0.17], D: 0.0044, low: 0.0026, head: 0.55, boost: 1.5, cab: 0.85, live: 0.62, el: 7.5, az: 17 };
const SUN = new THREE.Vector3(Math.sin(DUSK.az * rad) * Math.cos(DUSK.el * rad), Math.sin(DUSK.el * rad), Math.cos(DUSK.az * rad) * Math.cos(DUSK.el * rad));

const SKY = /* glsl */`varying vec3 vD; uniform float uL, uT, uTown, uEnv; uniform vec3 uFog, uZen, uBand, uLit, uShade, uGnd; uniform sampler2D tN; ${dusky(TOD_GLSL)}
  float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
  vec3 dark(vec3 d){ float y = max(d.y, 0.0); vec2 p = d.xz / (y + 0.22) + uT * 0.004; float c = n(p * 1.3) * 0.5 + n(p * 3.1) * 0.3 + n(p * 7.0) * 0.2;
    vec3 col = mix(vec3(0.021, 0.027, 0.040), vec3(0.0065, 0.0095, 0.0175), smoothstep(0.0, 0.5, y)) * (0.6 + 0.8 * c);
    float mo = max(dot(d, normalize(vec3(-0.55, 0.5, 0.62))), 0.0); col += vec3(0.05, 0.06, 0.075) * (pow(mo, 14.0) * 0.35 + pow(mo, 160.0) * 0.8) * (0.35 + c);
    col = mix(col, vec3(0.046, 0.036, 0.029) * (0.55 + 0.6 * c), uTown * (1.0 - 0.45 * smoothstep(0.0, 0.7, y))); // заграва міста на низьких хмарах
    return col * uL; }
  ${dusky(`vec3 dusk(vec3 d){ float y = max(d.y, 0.0), c = max(dot(d, uTod[0].xyz), 0.0), side = 0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(uTod[0].xz)), near = pow(c, 6.0);
    vec3 col = mix(haze(uFog, d), uZen + uTod[1].rgb * 0.22 * near, 1.0 - exp(-y * 4.6)); col += uBand * exp(-y * 9.0) * smoothstep(0.0, 0.05, y) * (0.18 + 0.82 * side * side);
    // Довгі пасма хмар, знизу їх підсвічує низьке сонце
    vec2 p = d.xz / (y + 0.13); vec4 A = texture2D(tN, vec2(p.x * 0.021, p.y * 0.052) + uT * 0.0005), B = texture2D(tN, p * vec2(0.10, 0.19) + A.xy * 0.10 - uT * 0.0009);
    float a = smoothstep(0.47, 0.74, A.r * 0.62 + B.g * 0.38) * smoothstep(0.015, 0.14, y) * 0.92, thin = 1.0 - smoothstep(0.0, 0.9, a);
    col = mix(col, mix(uShade, uLit, clamp(0.18 + 0.55 * side * side + 0.7 * near + 0.5 * (B.a - 0.5), 0.0, 1.3)) + uTod[1].rgb * near * (0.25 + 1.3 * thin), a);
    if (uEnv < 0.5) col += (uTod[4].rgb * 3.4 * smoothstep(0.99982, 0.99994, c) + uTod[1].rgb * (5.0 * exp(-max(1.0 - c, 0.0) * 2600.0) + 1.2 * exp(-max(1.0 - c, 0.0) * 420.0))) * uTod[4].w * (1.0 - 0.8 * a);
    return col; }`)}
  void main(){ vec3 d = normalize(vD), col; ${PHONE ? 'col = dark(d);' : `if (uEnv > 0.5 && d.y < 0.0) { gl_FragColor = vec4(mix(haze(uFog, normalize(vec3(d.x, 0.0, d.z))), uGnd, smoothstep(0.0, 0.12, -d.y)), 1.0); return; }
    float w = uTod[0].w; if (w <= 0.0) col = dark(d); else { col = dusk(d); if (w < 1.0) col = mix(dark(d), col, w); }`} gl_FragColor = vec4(col, 1.0); }`;
function skyMat(tod) {
  const c = (a) => ({ value: new THREE.Color(...a) });
  return new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { uTod: tod, uL: { value: 1 }, uT: { value: 0 }, uTown: { value: 0 }, uEnv: { value: 0 }, tN: { value: noise() }, uGnd: c([0, 0, 0]), uFog: c(DUSK.fog), uZen: c(DUSK.zen), uBand: c(DUSK.band), uLit: c(DUSK.lit), uShade: c(DUSK.shade) },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); }', fragmentShader: SKY });
}
export function makeSky(scene) { const m = skyMat(todU), s = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 20), m); s.frustumCulled = false; s.renderOrder = -10; scene.add(s); return m; }
// k: 0 — ніч, 1 — захід; s — світло сонця, що спалахує в другій половині переходу
function fill(T, k, s) {
  T.set([SUN.x, SUN.y, SUN.z, k], 0); T.set([...mul(DUSK.glow, s), 0], 4); T.set([1, 1 - k, 0, lerp(1, DUSK.head, k)], 8); T.set([...mul(DUSK.sun, s), s], 16); T[21] = lerp(1, DUSK.boost, k); T[23] = lerp(1, DUSK.cab, k); T.set([...mul(DUSK.zen, k), lerp(1, DUSK.live, k)], 24);
}

// Відблиски на лаку: панорама нічного й вечірнього неба, між ними вона плавно перетікає. Матеріали весь час читають ту саму картинку
class Env {
  constructor(renderer, car) {
    this.r = renderer; this.out = car.envRT; this.night = car.envRT2; this.k = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { a: { value: null }, b: { value: null }, k: { value: 0 }, f: { value: 0 }, lod: { value: 0 } }, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'varying vec2 p; uniform samplerCube a, b; uniform float k, lod; uniform int f; void main(){ float s = p.x, t = p.y; vec3 d = f == 0 ? vec3(1.0, -t, -s) : f == 1 ? vec3(-1.0, -t, s) : f == 2 ? vec3(s, 1.0, t) : f == 3 ? vec3(s, -1.0, -t) : f == 4 ? vec3(s, -t, 1.0) : vec3(-s, -t, -1.0); gl_FragColor = vec4(mix(textureLod(a, d, lod).rgb, textureLod(b, d, lod).rgb, k), 1.0); }' });
    this.scene = new THREE.Scene(); const q = new THREE.Mesh(g, this.m); q.frustumCulled = false; this.scene.add(q); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  bake() { // вечірнє небо, сніг унизу й темні дерева по колу
    const T = new Float32Array(28), m = skyMat({ value: T }), sc = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), m), r = this.r, was = r.getRenderTarget(), auto = r.shadowMap.autoUpdate; fill(T, 1, 1); m.uniforms.uEnv.value = 1; m.uniforms.uGnd.value.setRGB(...DUSK.hs.map((x, j) => (x * 0.8 + DUSK.sun[j] * SUN.y) * 0.8 / Math.PI)); ball.frustumCulled = false; ball.renderOrder = -10; sc.add(ball);
    const wood = new THREE.MeshBasicMaterial({ color: new THREE.Color(...mul(DUSK.fog, 0.16)) }); for (let k = 0; k < 14; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(3 + k % 3, 9 + (k * 5) % 7, 3), wood); b.position.set(Math.cos(k * 0.449 + 0.2) * 24, 1, Math.sin(k * 0.449 + 0.2) * 24); sc.add(b); }
    r.shadowMap.autoUpdate = false; const pm = new THREE.PMREMGenerator(r); this.dusk = pm.fromScene(sc, 0.02, 0.1, 120); pm.dispose(); m.dispose(); wood.dispose(); r.setRenderTarget(was); r.shadowMap.autoUpdate = auto;
  }
  set(k) {
    k = Math.round(k * 30) / 30; if (k === this.k) return; this.k = k; if (!this.dusk) this.bake(); const r = this.r, was = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, u = this.m.uniforms; u.a.value = this.night.texture; u.b.value = this.dusk.texture; u.k.value = k; r.shadowMap.autoUpdate = false;
    this.out.texture.mipmaps.forEach((_, lod) => { u.lod.value = lod; for (let f = 0; f < 6; f++) { u.f.value = f; r.setRenderTarget(this.out, f, lod); r.render(this.scene, this.cam); } }); r.setRenderTarget(was); r.shadowMap.autoUpdate = auto;
  }
}

export class Sunset {
  constructor({ scene, renderer, Q, hemi, sun, sky, fog, car, head, spray, fall }) {
    Object.assign(this, { hemi, sun, sky, fog, car, fleet: null, head, spray, fall, shadows: Q.shadow > 0 }); this.on = false; this.t = 0; this.k = 0; this.b = 0; this.lit = 0; this.gain = 0; fill(TOD, 0, 0); if (PHONE) return; this.env = new Env(renderer, car);
    // Карта тіней одна: на заході її бере сонце, уночі фари
    const n = Q.shadow, h = sun.shadow, c = h.camera; sun.castShadow = n > 0; h.mapSize.set(n > 1024 ? n * 1.5 : n * 2, n > 1024 ? n * 0.75 : n); h.autoUpdate = false; h.intensity = 0; h.radius = 1.6; h.bias = -0.0022 * 299 / 364; h.normalBias = 0.05;
    this.half = [72, 32]; c.left = -this.half[0]; c.right = this.half[0]; c.bottom = -this.half[1]; c.top = this.half[1]; c.near = 1; c.far = 365; c.updateProjectionMatrix(); scene.add(sun.target); sun.position.copy(MOON); TOD[20] = 4.5 / 364; TOD[14] = 1 / 5;
    this.right = new THREE.Vector3(SUN.z, 0, -SUN.x).normalize(); this.up = new THREE.Vector3().crossVectors(SUN, this.right); this.c = new THREE.Vector3();
  }
  set(on, quick) { if (PHONE) return; this.on = on; if (quick) this.t = on ? 1 : 0; }
  // Перехід на три секунди: спершу гасне нічне світло, далі спалахує сонце
  step(dt) { if (PHONE) return; const to = this.on ? 1 : 0; this.t += clamp(to - this.t, -dt / 3, dt / 3); this.k = smooth(0, 1, this.t); this.lit = smooth(0.5, 1, this.k); fill(TOD, this.k, this.lit); this.env.set(this.k); }
  // На заході сама собою хуртовина не здіймається, інакше сонця не видно. Хто вибрав її сам, той її й має
  weather(a, own) { const cap = (v, m) => lerp(v, Math.min(v, m), own ? 0 : this.k); return { snow: cap(a.snow, 0.3), wind: cap(a.wind, 0.6), fog: cap(a.fog, 0.7) }; }
  apply({ veh, air, hwy, tun, town, bright, t, cave = 0 }) {
    const { hemi, sun, sky, fog, k, lit } = this, U = sky.uniforms, S = this.spray.m.uniforms, F = this.fall.m.uniforms, h = sun.shadow, day = lit > 0; this.b = lerp(this.b, bright ? 1 : 0, 0.08); const b = this.b, uL = lerp(1, 3.4, b), e = lerp(0.11, 0.6, b) + 0.1 * hwy + 0.12 * tun, far = lerp(air.fog, Math.min(air.fog, 1) * 0.62, Math.max(hwy, tun));
    hemi.intensity = 1; hemi.color.setRGB(...mix(mul(N.hs, e), DUSK.hs, k)); hemi.groundColor.setRGB(...mix(mul(N.hg, e), DUSK.hg, k)); sun.intensity = 1; if (day) sun.color.setRGB(...mul(DUSK.sun, lit)); else sun.color.setRGB(...mul(N.sun, lerp(0.13, 0.95, b) * (1 - smooth(0, 0.5, k))));
    U.uL.value = uL; U.uTown.value = town; U.uT.value = t; fog.density = lerp(fog.density, lerp(lerp(0.0075, 0.0045, b), DUSK.D, k) * far, 0.08); fog.color.setRGB(...mix(mix(mul(mix(N.fog, N.town, town), uL), DUSK.fog, k), [0.03, 0.022, 0.013], cave)); // у глибині тунелю неба немає, тож і імла тепла й темна
    F.uAmb.value.setRGB(...mix(mix(N.amb, [0.36, 0.3, 0.27], town), DUSK.amb, k)); F.uOp.value = 0.35 * k; const s = uL ** 1.2 * (1 + 1.8 * hwy + tun); S.uL.value.set(...mix([s, s, s], DUSK.spray, k));
    this.y0 = this.y0 === undefined || Math.abs(this.y0 - veh.p[1]) > 25 ? veh.p[1] : lerp(this.y0, veh.p[1], 0.02); TOD[12] = DUSK.low * k * (1 - tun); TOD[13] = this.y0; TOD[15] = tun; TOD[22] = lerp(1, 0.1 / DUSK.hs[1], k);
    const own = this.shadows ? 1 - smooth(0, 0.5, k) : 0; this.head.power = TOD[11]; for (const l of this.head.lamps) { l.shadow.intensity = own; l.shadow.autoUpdate = own > 0; } h.intensity = this.shadows ? Math.min(1, lit * 4) : 0; this.car.cast(h.intensity > 0);
    if (Math.abs(k - this.gain) > 0.03 || k !== this.gain && (k === 0 || k === 1)) { this.gain = k; this.car.day = k; this.car.shine(...(this.car.shone ?? [false, false])); } this.car.sky = k > 0 ? mul(DUSK.amb, k) : null; for (const m of this.fleet?.mats ?? []) m.envMapIntensity = (m.userData.env ??= m.envMapIntensity) * lerp(1, 0.38, k);
    if (day) this.place(veh); else { CAST.value[2] = 0; sun.target.position.set(0, 0, 0); sun.position.copy(MOON); } sun.updateMatrixWorld(); sun.target.updateMatrixWorld(); if (h.intensity > 0) h.needsUpdate = true;
  }
  // Карта тіней їде разом із машиною кроками в цілі точки, тож краї тіней не мерехтять
  place(veh) {
    const { right: r, up: u, c, sun, half: [a, b] } = this, m = sun.shadow.mapSize, f = Math.hypot(veh.F[0], veh.F[2]) || 1, k = 38; c.set(veh.p[0] + veh.F[0] / f * k, veh.p[1] + 2, veh.p[2] + veh.F[2] / f * k);
    const px = 2 * a / m.x, py = 2 * b / m.y, x = Math.round(c.dot(r) / px) * px, y = Math.round(c.dot(u) / py) * py, z = c.dot(SUN); c.copy(r).multiplyScalar(x).addScaledVector(u, y).addScaledVector(SUN, z); sun.target.position.copy(c); sun.position.copy(c).addScaledVector(SUN, 235);
    const F = veh.F, l = 60 / Math.hypot(SUN.x, SUN.z); CAST.value.set([veh.p[0] + SUN.x * l + F[0] / f * 30, veh.p[2] + SUN.z * l + F[2] / f * 30, 165]);
  }
}

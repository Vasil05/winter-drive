// Фари: галогенові, жовті, з чіткою світлотіньовою межею ближнього світла.
// Той самий візерунок бачать дорога, сніжинки, туман і світловідбивачі.
import * as THREE from 'three';
import { smooth } from './noise.js';
import { PHONE } from './phone.js';

// Кожна лампа коштує часу на кожному пікселі, тож рахуємо лише ті, що справді дістають:
// салон не бачить власних фар (перші дві), а світ не бачить лампочок у салоні (після четвертої), а стіни міста (WALL) рахують ліхтарі самі, у walls.js
{
  const k = 'lights_fragment_begin', C = THREE.ShaderChunk, wrap = (src, light, cond) => src.replace(new RegExp(`(for \\( int i = 0; i < ${light}; i \\+\\+ \\) \\{)([\\s\\S]+?)(\\n\\t\\}\\s+#pragma unroll_loop_end)`), `$1\n#if ${cond}$2\n#endif$3`);
  C[k] = wrap(wrap(C[k], 'NUM_POINT_LIGHTS', '( ! defined( CAR ) && UNROLLED_LOOP_INDEX < 4 || defined( CAR ) ) && ( ! defined( WALL ) || UNROLLED_LOOP_INDEX > 2 )'), 'NUM_SPOT_LIGHTS', '! defined( CAR ) || UNROLLED_LOOP_INDEX > 1');
  // Точкове світло номер 3 — задні ліхтарі машини гравця (car.tail). Воно світить із двох місць, від лівого й правого скла, і лише назад, тож відсвіт на снігу
  // починається під самими ліхтарями й гасне далі від бампера. Рахується за один раз, як звичайна лампа: distance у ньому — курс машини, decay — піввідстань між ліхтарями
  C[k] = C[k].replace(/(getPointLightInfo\([^;]+;)/, `$1
    #if UNROLLED_LOOP_INDEX < 3 && defined( TUBED )
    if ( pointLight.decay > 1.9 ) directLight.color *= 1.0 - TUBED; // лампи тунелю (tunnel.js) дорога вже має у вершинах: живі лампи лише для машин
    #endif
    #if UNROLLED_LOOP_INDEX < 3 && defined( CABIN )
    // Світло ламп тунелю входить у салон крізь скло, а дах його спиняє: ідемо від точки до лампи й дивимося, чи не потрапили в дах. Тому смуги світла біжать по торпедо й сидіннях
    if ( pointLight.decay > 1.9 ) { float cH = pointLights[ 3 ].distance; vec3 cL = ( vec4( directLight.direction, 0.0 ) * viewMatrix ).xyz; vec3 cD = vec3( cL.x * cos( cH ) - cL.z * sin( cH ), max( cL.y, 0.06 ), cL.x * sin( cH ) + cL.z * cos( cH ) );
      vec2 cR = vMp.xz + cD.xz * max( 1.27 - vMp.y, 0.02 ) / cD.y; directLight.color *= 4.0 - 3.94 * smoothstep( 0.80, 0.60, abs( cR.x ) ) * smoothstep( - 1.30, - 1.05, cR.y ) * smoothstep( 0.44, 0.24, cR.y ); }
    #endif
    #if UNROLLED_LOOP_INDEX == 3
    { vec3 tB = - ( viewMatrix * vec4( sin( pointLight.distance ), 0.0, cos( pointLight.distance ), 0.0 ) ).xyz, tR = ( viewMatrix * vec4( cos( pointLight.distance ), 0.0, - sin( pointLight.distance ), 0.0 ) ).xyz * pointLight.decay, tP = pointLight.position - geometryPosition;
      #ifdef CAR
      tP += tB * 0.75 - viewMatrix[ 1 ].xyz * 0.55; float tK = 0.1; // саму машину підсвічує лише сніг, на який лягло світло
      #else
      float tK = 1.0;
      #endif
      vec3 tL = tP + tR, tQ = tP - tR; vec2 tD = vec2( dot( tL, tL ), dot( tQ, tQ ) ), tE = vec2( 1.0 );
      #ifndef CAR
      tE = clamp( 0.12 - 0.88 * vec2( dot( tL, tB ), dot( tQ, tB ) ) * inversesqrt( tD + 1e-4 ), 0.0, 1.0 );
      #endif
      tE *= 0.5 * tK / ( ( tD + 0.12 ) * sqrt( tD + 1e-4 ) ); tL = tL * tE.x + tQ * tE.y; float tW = length( tL ), tF = clamp( 1.0 - tD.x / 324.0, 0.0, 1.0 );
      directLight.color = pointLight.color * tW * tF * tF; directLight.direction = tL / max( tW, 1e-6 ); directLight.visible = true; }
    #endif`);
  // Зблизька фара б'є в чужий бампер у сотні разів яскравіше, ніж у дорогу. Око й камера так не бачать: притишуємо те, на що світло падає прямо,
  // тож на машині попереду немає вибілених кругів, а дорога, куди воно лягає навскоси, лишається така сама
  C[k] = C[k].replace(/(inSpotLightMap \? [\s\S]+?)(\n\t\tRE_Direct\()/, `$1
    #if UNROLLED_LOOP_INDEX < 2
    { float hNL = saturate( dot( geometryNormal, directLight.direction ) ); directLight.color /= 1.0 + smoothstep( 0.12, 0.45, hNL ) * hNL * directLight.color.r / HEAD_SOFT; }
    #endif$2`).replace('IncidentLight directLight;', 'IncidentLight directLight;\n#define HEAD_SOFT 6.5');
  // Візерунок фари діє й ближче, ніж починається карта тіней: інакше біля бампера на снігу видно білий клин без візерунка
  C[k] = C[k].replace('abs( spotLightCoord * 2. - 1. )', 'abs( vec3( spotLightCoord.xy, UNROLLED_LOOP_INDEX < 2 ? 0.5 : spotLightCoord.z ) * 2. - 1. )');
  // Телефон: дві фари рахуємо як одну подвійну (друга, з номером 1, випадає), а світло, що до точки не дістає, не рахуємо зовсім
  if (PHONE) C[k] = C[k].replace('HEAD_SOFT 6.5', 'HEAD_SOFT 13.0').replace("#if ! defined( CAR ) || UNROLLED_LOOP_INDEX > 1", "#if ! defined( CAR ) && UNROLLED_LOOP_INDEX != 1 || UNROLLED_LOOP_INDEX > 1").replace(/\n(\t*)(RE_Direct\([^;]+;)/g, '\n$1if ( directLight.color.r + directLight.color.g + directLight.color.b > 0.0 ) { $2 }');
}
export const CONE = 0.66;
const N = 256;
function beam(high, fog) {
  const d = new Uint16Array(N * N * 4), T = Math.tan(CONE), H = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = Math.atan(((i + 0.5) / N * 2 - 1) * T) * 57.3, y = Math.atan(((j + 0.5) / N * 2 - 1) * T) * 57.3; // градуси: вправо, вгору
    const cut = -0.55 + (x > 0 ? Math.min(x * 0.27, 1.7) : 0); // права обочина освітлена далі
    const below = 1 - smooth(cut - 0.35, cut + 0.45, y);
    const down = cut - y;
    const spread = Math.exp(-Math.pow(Math.abs(x) / 25, 2.4));
    // Біля бампера дорога близько, тож туди світла треба зовсім мало, а далеко багато: інакше пляма під носом сліпить, а траси не видно
    let v = below * (1.0 * Math.exp(-((x - 1.0) ** 2) / 260) * Math.exp(-down / 0.95) + 0.42 * spread * Math.exp(-down / 1.6) + 0.03 * spread * Math.exp(-down / 5));
    v += 0.015 * Math.exp(-(x * x) / 700) * Math.exp(-Math.max(0, y) / 13); // розсіяне світло над межею
    if (high) v = v * 0.8 + 0.85 * Math.exp(-(x * x) / 75 - (y - 0.5) ** 2 / (y > 0.5 ? 9 : 2.6)) + 0.14 * Math.exp(-(x * x) / 420 - (y - 1) ** 2 / 30);
    // протитуманні: низько, широко, під завісою снігу
    if (fog) v += 0.3 * Math.exp(-Math.pow(Math.abs(x) / 33, 4)) * (1 - smooth(-2.6, -1.7, y)) * Math.exp(-(-2 - y) / 6.5);
    // скло фари дає вертикальні смуги; під самою машиною їх немає, бо там смуги двох фар перетиналися дрібною сіткою
    v *= 1 + 0.09 * Math.sin(x * 2.3) * (1 - 0.8 * smooth(1.5, 6, down)) + 0.06 * Math.sin(x * 5.1 + 1) * (1 - smooth(0.6, 3, down));
    v *= 1 - 0.86 * smooth(5, 21, down); // перед самим капотом м'яко гасне, без різкого краю плями
    v *= 1 - smooth(0.4, 0.98, Math.hypot(i / N * 2 - 1, j / N * 2 - 1));
    const k = (j * N + i) * 4; d[k] = d[k + 1] = d[k + 2] = H(Math.max(0, v)); d[k + 3] = H(1);
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
// Далекі відрізки світу тіней не кидають (world.js, detail), і вмикаються вони цілим шматком. Тож тінь від фар плавно зникає ще до тієї межі
{ const L = 'lights_fragment_begin', C = THREE.ShaderChunk, a = 'spotLightShadow.shadowIntensity, spotLightShadow.shadowBias'; if (!C[L].includes(a)) console.warn('light.js: немає ' + a);
  C[L] = C[L].replace(a, `spotLightShadow.shadowIntensity * ( 1.0 - smoothstep( ${PHONE ? '32.0, 56.0' : '52.0, 84.0'}, vSpotLightCoord[ i ].w ) ), spotLightShadow.shadowBias`); }
export const HEAD = { // спільні uniform-и
  uHeadM: { value: new THREE.Matrix4() }, uHeadP: { value: new THREE.Vector3() }, uHeadC: { value: new THREE.Vector3() }, uHeadS: { value: new THREE.Vector3() }, uAirR: { value: new THREE.Vector3() }, uAirL: { value: new THREE.Vector3() }, uCookie: { value: null },
};
export const HEAD_GLSL = /* glsl */`
uniform mat4 uHeadM; uniform vec3 uHeadP; uniform vec3 uHeadC; uniform vec3 uHeadS; uniform vec3 uAirR; uniform vec3 uAirL; uniform sampler2D uCookie;
// uHeadS — від середини до правої фари: кожна фара світить зі свого місця
vec3 headOne(vec3 p, float soft, float cap){
  vec4 q = uHeadM * vec4(p, 1.0); if (q.w < 0.05) return vec3(0.0);
  vec2 uv = q.xy / q.w; if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(0.0);
  vec3 d = p - uHeadP; return uHeadC * 0.5 * min(textureLod(uCookie, uv, 0.0).r, cap) / (dot(d, d) + soft);
}
${PHONE ? 'vec3 headlight(vec3 p){ return 2.0 * headOne(p, 0.6, 9.0); }' : 'vec3 headlight(vec3 p){ return headOne(p - uHeadS, 0.6, 9.0) + headOne(p + uHeadS, 0.6, 9.0); }'}
// uAirR, uAirL — звідки промінь видно в повітрі: просто зі скла кожної фари моделі
// Світло в повітрі: м'якше біля самої фари й без сліпучої середини, щоб крізь нього було видно дорогу
${PHONE ? 'vec3 headAir(vec3 p){ return 2.0 * headOne(p - (dot(p - uHeadP, uAirR - uAirL) > 0.0 ? uAirR : uAirL), 6.0, 0.085); }' : 'vec3 headAir(vec3 p){ return headOne(p - uAirR, 6.0, 0.085) + headOne(p - uAirL, 6.0, 0.085); }'}
// Світло, розсіяне снігом і повітрям навколо пучка: підсвічує сніжинки над межею фар
float halo(vec3 p){ vec4 q = uHeadM * vec4(p, 1.0); if (q.w < 0.05) return 0.0; vec2 a = q.xy / q.w * 2.0 - 1.0; a.y -= 0.1; return exp(-a.x * a.x * 2.6 - a.y * a.y * 3.6); }`;
// BACK: лампи світять із глибини кузова, тож пляма на снігу починається просто під бампером, а не за метр попереду (саму машину ці лампи не освітлюють)
const BACK = 0.95, RECESS = 0.25, STEP = 0.066, LEVELS = [-4, 5]; // один крок коректора ≈ 0.38°
export class Headlights {
  constructor(scene, shadowSize) {
    this.maps = [beam(false, false), beam(true, false), beam(false, true), beam(true, true)]; this.isHigh = false; this.fog = false; this.on = true; this.level = 0; this.tilt = 0; this.power = 1;
    this.lamps = [0.56, -0.56].map((x) => {
      const l = new THREE.SpotLight(new THREE.Color(1.0, 0.57, 0.19), 0, 170, CONE, 0.0, 2);
      l.map = this.maps[0]; l.castShadow = shadowSize > 0; l.shadow.mapSize.set(shadowSize || 256, shadowSize || 256);
      l.shadow.camera.near = 0.5 + BACK; l.shadow.camera.far = 130; l.shadow.bias = -0.0008; l.shadow.normalBias = 0.03; l.shadow.radius = 2.5;
      l.position.set(x, 0.64, 2.16); l.target.position.set(x, 0.64, 12); this.x = x;
      scene.add(l, l.target); return l;
    });
    HEAD.uCookie.value = this.maps[0]; if (PHONE) this.lamps[1].castShadow = false;
  }
  attach(group) { for (const l of this.lamps) group.add(l, l.target); }
  // air — скло фари в моделі [x, y, z]. Вершина променя на RECESS глибше, усередині кузова: зі скла він виходить уже завширшки з фару
  place([x, y, z], air) { this.pos = [x, y, z]; this.air = air ?? this.pos; this.lamps.forEach((l, i) => { const s = PHONE ? 0 : i ? -x : x; l.position.set(s, y, z - BACK); l.target.position.set(s, y, z + 10); }); }
  pickMap() { const m = this.maps[(this.isHigh ? 1 : 0) + (this.fog ? 2 : 0)]; for (const l of this.lamps) l.map = m; HEAD.uCookie.value = m; }
  toggleHigh() { this.isHigh = !this.isHigh; this.pickMap(); }
  toggleFog() { this.fog = !this.fog; this.pickMap(); }
  setLevel(n) { this.level = Math.max(LEVELS[0], Math.min(LEVELS[1], n)); return this.level; }
  update(t, dt = 1 / 60) {
    this.tilt += (this.level * STEP - this.tilt) * Math.min(1, dt * 5); if (this.pos) for (const l of this.lamps) l.target.position.y = this.pos[1] + this.tilt; // моторчики коректора
    for (const l of this.lamps) l.target.updateMatrixWorld();
    const I = this.on ? 15000 * this.power * (1 + 0.012 * Math.sin(t * 31)) : 0;
    const l = this.lamps[0], m = this.lamps[1];
    for (const k of this.lamps) k.intensity = PHONE ? 2 * I : I;
    const p = HEAD.uHeadP.value.setFromMatrixPosition(l.matrixWorld).add(new THREE.Vector3().setFromMatrixPosition(m.matrixWorld)).multiplyScalar(0.5);
    HEAD.uHeadS.value.setFromMatrixPosition(l.matrixWorld).sub(p);
    const [ax, ay, az] = this.air ?? [0.56, 0.64, 2.16]; [HEAD.uAirR, HEAD.uAirL].forEach((u, i) => u.value.set(i ? -ax : ax, ay, az - RECESS).applyMatrix4(l.parent.matrixWorld).sub(p));
    const tg = new THREE.Vector3().setFromMatrixPosition(l.target.matrixWorld).add(new THREE.Vector3().setFromMatrixPosition(m.target.matrixWorld)).multiplyScalar(0.5);
    const cam = this.cam ??= new THREE.PerspectiveCamera(CONE * 2 * 57.29578, 1, 0.5, 130);
    cam.position.copy(p); cam.lookAt(tg); cam.updateMatrixWorld();
    HEAD.uHeadM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    HEAD.uHeadC.value.set(1.0, 0.57, 0.19).multiplyScalar(I * 2);
  }
}

// Фари: галогенові, жовті, з чіткою світлотіньовою межею ближнього світла.
// Той самий візерунок бачать дорога, сніжинки, туман і світловідбивачі.
import * as THREE from 'three';
import { smooth } from './noise.js';

// Кожна лампа коштує часу на кожному пікселі, тож рахуємо лише ті, що справді дістають:
// салон не бачить власних фар (перші дві), а світ не бачить лампочок у салоні (після четвертої)
{
  const k = 'lights_fragment_begin', C = THREE.ShaderChunk, wrap = (src, light, cond) => src.replace(new RegExp(`(for \\( int i = 0; i < ${light}; i \\+\\+ \\) \\{)([\\s\\S]+?)(\\n\\t\\}\\s+#pragma unroll_loop_end)`), `$1\n#if ${cond}$2\n#endif$3`);
  C[k] = wrap(wrap(C[k], 'NUM_POINT_LIGHTS', '! defined( CAR ) && UNROLLED_LOOP_INDEX < 4 || defined( CAR )'), 'NUM_SPOT_LIGHTS', '! defined( CAR ) || UNROLLED_LOOP_INDEX > 1');
}
export const CONE = 0.66;
const N = 256;
function beam(high, fog) {
  const d = new Uint16Array(N * N * 4), T = Math.tan(CONE), H = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = Math.atan(((i + 0.5) / N * 2 - 1) * T) * 57.3, y = Math.atan(((j + 0.5) / N * 2 - 1) * T) * 57.3; // градуси: вправо, вгору
    const cut = -0.75 + (x > 0 ? Math.min(x * 0.27, 1.7) : 0); // права обочина освітлена далі
    const below = 1 - smooth(cut - 0.35, cut + 0.45, y);
    const down = cut - y;
    const spread = Math.exp(-Math.pow(Math.abs(x) / 25, 2.4));
    let v = below * (0.62 * Math.exp(-((x - 2) ** 2) / 130) * Math.exp(-down / 2.1) + 0.26 * spread * Math.exp(-down / 3.4) + 0.02 * spread * Math.exp(-down / 10));
    v += 0.015 * Math.exp(-(x * x) / 700) * Math.exp(-Math.max(0, y) / 13); // розсіяне світло над межею
    if (high) v = v * 0.75 + 0.8 * Math.exp(-(x * x) / 40 - (y - 0.3) ** 2 / 10) + 0.12 * Math.exp(-(x * x) / 260 - (y * y) / 60);
    // протитуманні: низько, широко, під завісою снігу
    if (fog) v += 0.3 * Math.exp(-Math.pow(Math.abs(x) / 33, 4)) * (1 - smooth(-2.6, -1.7, y)) * Math.exp(-(-2 - y) / 6.5);
    // скло фари дає вертикальні смуги
    v *= 1 + 0.09 * Math.sin(x * 2.3) + 0.06 * Math.sin(x * 5.1 + 1);
    v *= 1 - smooth(0.5, 0.98, Math.hypot(i / N * 2 - 1, j / N * 2 - 1));
    const k = (j * N + i) * 4; d[k] = d[k + 1] = d[k + 2] = H(Math.max(0, v)); d[k + 3] = H(1);
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
export const HEAD = { // спільні uniform-и
  uHeadM: { value: new THREE.Matrix4() }, uHeadP: { value: new THREE.Vector3() }, uHeadC: { value: new THREE.Vector3() }, uCookie: { value: null },
};
export const HEAD_GLSL = /* glsl */`
uniform mat4 uHeadM; uniform vec3 uHeadP; uniform vec3 uHeadC; uniform sampler2D uCookie;
vec3 headlight(vec3 p){
  vec4 q = uHeadM * vec4(p, 1.0); if (q.w < 0.05) return vec3(0.0);
  vec2 uv = q.xy / q.w; if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(0.0);
  vec3 d = p - uHeadP; return uHeadC * textureLod(uCookie, uv, 0.0).r / max(dot(d, d), 0.6);
}
// Світло, розсіяне снігом і повітрям навколо пучка: підсвічує сніжинки над межею фар
float halo(vec3 p){ vec4 q = uHeadM * vec4(p, 1.0); if (q.w < 0.05) return 0.0; vec2 a = q.xy / q.w * 2.0 - 1.0; a.y -= 0.1; return exp(-a.x * a.x * 2.6 - a.y * a.y * 3.6); }`;
const STEP = 0.066, LEVELS = [-4, 5]; // один крок коректора ≈ 0.38°
export class Headlights {
  constructor(scene, shadowSize) {
    this.maps = [beam(false, false), beam(true, false), beam(false, true), beam(true, true)]; this.isHigh = false; this.fog = false; this.on = true; this.level = 0; this.tilt = 0; this.power = 1;
    this.lamps = [0.56, -0.56].map((x) => {
      const l = new THREE.SpotLight(new THREE.Color(1.0, 0.57, 0.19), 0, 170, CONE, 0.0, 2);
      l.map = this.maps[0]; l.castShadow = shadowSize > 0; l.shadow.mapSize.set(shadowSize || 256, shadowSize || 256);
      l.shadow.camera.near = 0.5; l.shadow.camera.far = 130; l.shadow.bias = -0.0008; l.shadow.normalBias = 0.03; l.shadow.radius = 2.5;
      l.position.set(x, 0.64, 2.16); l.target.position.set(x, 0.64, 12); this.x = x;
      scene.add(l, l.target); return l;
    });
    HEAD.uCookie.value = this.maps[0];
  }
  attach(group) { for (const l of this.lamps) group.add(l, l.target); }
  place([x, y, z]) { this.pos = [x, y, z]; this.lamps.forEach((l, i) => { const s = i ? -x : x; l.position.set(s, y, z); l.target.position.set(s, y, z + 10); }); }
  pickMap() { const m = this.maps[(this.isHigh ? 1 : 0) + (this.fog ? 2 : 0)]; for (const l of this.lamps) l.map = m; HEAD.uCookie.value = m; }
  toggleHigh() { this.isHigh = !this.isHigh; this.pickMap(); }
  toggleFog() { this.fog = !this.fog; this.pickMap(); }
  setLevel(n) { this.level = Math.max(LEVELS[0], Math.min(LEVELS[1], n)); return this.level; }
  update(t, dt = 1 / 60) {
    this.tilt += (this.level * STEP - this.tilt) * Math.min(1, dt * 5); if (this.pos) for (const l of this.lamps) l.target.position.y = this.pos[1] + this.tilt; // моторчики коректора
    for (const l of this.lamps) l.target.updateMatrixWorld();
    const I = this.on ? 9000 * (1 + 0.012 * Math.sin(t * 31)) : 0;
    const l = this.lamps[0], m = this.lamps[1];
    for (const k of this.lamps) k.intensity = I;
    const p = HEAD.uHeadP.value.setFromMatrixPosition(l.matrixWorld).add(new THREE.Vector3().setFromMatrixPosition(m.matrixWorld)).multiplyScalar(0.5);
    const tg = new THREE.Vector3().setFromMatrixPosition(l.target.matrixWorld).add(new THREE.Vector3().setFromMatrixPosition(m.target.matrixWorld)).multiplyScalar(0.5);
    const cam = this.cam ??= new THREE.PerspectiveCamera(CONE * 2 * 57.29578, 1, 0.5, 130);
    cam.position.copy(p); cam.lookAt(tg); cam.updateMatrixWorld();
    HEAD.uHeadM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    HEAD.uHeadC.value.set(1.0, 0.57, 0.19).multiplyScalar(I * 2);
  }
}

// Постобробка: світло фар у сніговому повітрі, сяйво, плівкова крива, зерно.
import * as THREE from 'three';
import { HEAD, HEAD_GLSL } from './light.js';
import { hash2 } from './noise.js';
import { PHONE } from './phone.js';
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// Один зіпсований піксель (NaN) сяйво розмазало б на весь екран, і кадр став би чорним. Перевіряємо біти: порівняння з собою Metal викидає
const SAFE = 'vec3 safe(vec3 c){ return (floatBitsToUint(c.r + c.g + c.b) & 0x7fffffffu) > 0x7f800000u ? vec3(0.0) : min(c, vec3(4e3)); }';
const noise3 = () => { const n = 32, d = new Uint8Array(n ** 3); for (let i = 0; i < d.length; i++) d[i] = hash2(i, 7) * 255; const t = new THREE.Data3DTexture(d, n, n, n); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
export const FLARES = 10, HALOS = 6; // скільки найближчих ліхтарів світять у сніговому повітрі
export class Post {
  constructor(renderer, q) {
    this.r = renderer; this.q = q; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.mesh = new THREE.Mesh(g); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh);
    const mat = (fs, u, vs = VS) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
    this.vol = mat(`varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uInv; uniform vec3 uCam, uFwd; uniform float uT, uNear, uFar, uDens, uAir; uniform vec4 uLampP[HALOS]; uniform vec3 uLampC[HALOS]; ${HEAD_GLSL} ${SAFE}
      float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      uniform highp sampler3D tN; float ns(vec3 x){ vec3 i = floor(x), f = fract(x); return texture(tN, (i + f*f*(3.0-2.0*f) + 0.5) / 32.0).r; }
      void main(){
        float d = texture2D(tDepth, vUv).r; vec4 w = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 rd = normalize(w.xyz / w.w - uCam);
        float zv = uNear * uFar / (uFar - d * (uFar - uNear)); float far = zv / max(dot(rd, uFwd), 0.05), L = min(far, 55.0);
        float j = ign(gl_FragCoord.xy + fract(uT) * 64.0); vec3 s = vec3(0.0);
        // Кроки рівні за кутом, під яким їх видно від фари: де світла більше, там і кроків більше. Тому без зерна, що лягало на сніг дрібною сіткою
        vec3 hr = uHeadP + 0.5 * (uAirR + uAirL) - uCam; float ha = dot(hr, rd), hh = sqrt(max(dot(hr, hr) - ha * ha, 0.0) + 6.0), a0 = atan(-ha / hh), da = (atan((L - ha) / hh) - a0) / float(STEPS);
        for (int i = 0; i < STEPS; i++) { float x = hh * tan(a0 + (float(i) + j) * da); vec3 p = uCam + rd * (ha + x);
          float den = 0.45 + 1.1 * ns(p * vec3(0.35, 0.6, 0.35) + vec3(uT * 0.7, uT * 0.5, 0.0));
          s += headAir(p) * den * (hh + x * x / hh); }
        s *= uDens * da * 1.1;
        // Куля світла навколо ліхтаря: розсіяне вздовж променя, поки його не перекрила стіна чи дерево
        for (int i = 0; i < HALOS; i++) { vec4 q = uLampP[i]; if (q.w <= 0.0) continue; vec3 rel = q.xyz - uCam; float al = dot(rel, rd); vec3 h = rel - rd * al; float h2 = dot(h, h); if (h2 > 324.0) continue;
          float b = sqrt(h2 + 0.12), sp = sqrt(324.0 - h2), lo = max(-al, -sp), hi = min(far - al, sp); if (lo >= hi) continue; vec3 c = q.xyz - h; float den = 1.0 + 0.55 * (ns(c * 0.32 + vec3(uT * 0.45, uT * 0.3, 0.0)) - 0.5), down = 0.55 + 0.75 * smoothstep(-0.5, 0.9, h.y / b);
          s += uLampC[i] * (q.w * den * down * uAir * (atan(hi / b) - atan(lo / b)) / b * (1.0 - smoothstep(60.0, 324.0, h2)) * exp(-length(rel) * 0.016)); }
        gl_FragColor = vec4(safe(s), 1.0); }`.replace(/STEPS/g, q.vol).replace(/HALOS/g, HALOS), { tDepth: { value: null }, uInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3() }, uT: { value: 0 }, uNear: { value: 0.05 }, uFar: { value: 600 }, uDens: { value: 0.0016 }, uAir: { value: 0.02 }, uLampP: { value: Array.from({ length: HALOS }, () => new THREE.Vector4()) }, uLampC: { value: Array.from({ length: HALOS }, () => new THREE.Vector3()) }, tN: { value: noise3() }, ...HEAD });
    this.down = mat(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float uFirst; ${SAFE} void main(){ vec3 c = vec3(0.0); 
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 s = min(safe(texture2D(t, vUv + vec2(x, y) * px * 1.33).rgb), vec3(40.0)); if (uFirst > 0.5) s /= 1.0 + 0.04 * max(s.r, max(s.g, s.b)); c += s * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0); } gl_FragColor = vec4(c / 16.0, 1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    // Телефон: ті самі 3×3 точки чотирма зчитуваннями замість дев'яти, решту додає сам фільтр текстури
    if (PHONE) this.down = mat(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float uFirst; ${SAFE} void main(){ vec3 c = vec3(0.0);
      for (int k = 0; k < 4; k++) { vec3 s = min(safe(texture2D(t, vUv + (vec2(float(k & 1), float(k >> 1)) - 0.5) * px * 1.8).rgb), vec3(40.0)); if (uFirst > 0.5) s /= 1.0 + 0.04 * max(s.r, max(s.g, s.b)); c += s; } gl_FragColor = vec4(c * 0.25, 1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.up = mat(`varying vec2 vUv; uniform sampler2D t, tB; uniform vec2 px; void main(){ vec3 c = vec3(0.0);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture2D(t, vUv + vec2(x, y) * px).rgb * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0); gl_FragColor = vec4(mix(texture2D(tB, vUv).rgb, c / 16.0, 0.62), 1.0); }`, { t: { value: null }, tB: { value: null }, px: { value: new THREE.Vector2() } });
    this.fin = mat(`varying vec2 vUv; uniform sampler2D t, tV, tB, tD; uniform float uT, uExp, uShut; uniform vec2 uRes; uniform mat4 uInv, uPrev, uCar, uSee; uniform vec4 uLay; uniform float uLow; uniform vec3 uHalf, uFlC[FLARES]; uniform vec2 uAsp; varying vec4 vF[FLARES]; ${SAFE}
      // Ліхтар і зустрічні фари на об'єктиві: довга тонка смужка, промінці й м'який ореол. Видно лише те, чого не затулили
      vec3 flares(vec2 uv){ vec3 s = vec3(0.0); for (int i = 0; i < FLARES; i++) { vec4 f = vF[i]; if (f.w <= 0.0) continue; vec2 d = (uv - f.xy) * uAsp; float r = length(d)${PHONE ? '; if (abs(d.y) > 0.012 && r > 0.30) continue; if (r > 0.30) { s += uFlC[i] * f.w * exp(-abs(d.y) * 420.0) * exp(-abs(d.x) * 5.5) * 0.55 * vec3(0.95, 0.97, 1.0); continue; } float a' : ', a'} = atan(d.y, d.x);
          float line = exp(-abs(d.y) * 420.0) * exp(-abs(d.x) * 5.5) * 0.55, star = (pow(abs(cos(a * 3.0 + 0.52)), 60.0) + 0.6 * pow(abs(cos(a * 4.0)), 90.0)) * exp(-r * 30.0 / f.z) * 0.5, core = 0.5 * exp(-r * r * 9000.0 / (f.z * f.z)) + 0.05 * exp(-r * 13.0);
          s += uFlC[i] * f.w * (line * vec3(0.95, 0.97, 1.0) + star + core); } return s; }
      vec3 aces(vec3 v){ v = mat3(0.59719,0.076,0.0284,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777) * v; vec3 a = v*(v+0.0245786)-0.000090537, b = v*(0.983729*v+0.432951)+0.238081; return clamp(mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602) * (a/b), 0.0, 1.0); }
      // Чи це сама машина: усередині її коробки й вище землі під колесами. Дорога під днищем і поруч — уже не машина
      bool own(vec3 p){ return all(lessThan(abs(p), uHalf)) && dot(p, uLay.xyz) > uLay.w + uLow; }
      float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void main(){ vec2 c = vUv - 0.5; float r2 = dot(c, c); vec2 o = c * r2 * 0.006;
        float raw = texture2D(tD, vUv).r, dz = 0.05 * 600.0 / (600.0 - raw * 599.95); // туман рахується в половинній роздільності: не даємо йому лізти на деталі салону
        vec3 col = safe(vec3(texture2D(t, vUv + o).r, texture2D(t, vUv).g, texture2D(t, vUv - o).b));
${PHONE ? `
        // Легке різкішання: повертає чіткість, коли картинка менша за екран. Не виходить за межі сусідніх кольорів, тож ореолів немає
        { vec2 e = 1.0 / vec2(textureSize(t, 0)); vec3 n = texture2D(t, vUv + vec2(0.0, e.y)).rgb, s = texture2D(t, vUv - vec2(0.0, e.y)).rgb, a = texture2D(t, vUv - vec2(e.x, 0.0)).rgb, b = texture2D(t, vUv + vec2(e.x, 0.0)).rgb, lo = min(col, min(min(n, s), min(a, b))), hi = max(col, max(max(n, s), max(a, b))); col = clamp(col + (4.0 * col - n - s - a - b) * 0.16, lo, hi); }
` : ''}        vec4 w = uInv * vec4(vec3(vUv, raw) * 2.0 - 1.0, 1.0); w /= w.w; vec3 lq = (uCar * w).xyz;
        #if BLUR > 0
        // Змаз від руху: дерева й сніг біля вікон пливуть, а салон і сама машина лишаються чіткими
        if (uShut > 0.0 && !own(lq)) { vec4 q = uPrev * w; vec2 mv = (vUv - (q.xy / q.w * 0.5 + 0.5)) * uShut; float len = length(mv); mv *= min(1.0, 0.045 / max(len, 1e-5));
          if (len > 0.0012 && q.w > 0.0) { float j = h(gl_FragCoord.xy + fract(uT * 3.0) * 97.0), n = 1.0; for (int i = 0; i < BLUR; i++) { vec2 u = vUv + mv * ((float(i) + j) / float(BLUR) - 0.5); float z = texture2D(tD, u).r, d = 0.05 * 600.0 / (600.0 - z * 599.95), k = step(min(dz * 0.4, 2.2), d); vec4 e = uSee * vec4(vec3(u, z) * 2.0 - 1.0, 1.0); if (own(e.xyz / e.w)) k = 0.0; col += safe(texture2D(t, u).rgb) * k; n += k; } col /= n; } }
        #endif
        // М'яка тінь під днищем: машина стоїть на дорозі, а не висить над нею
        { float hg = dot(lq, uLay.xyz) - uLay.w, up = smoothstep(0.20, 0.05, hg) * smoothstep(-0.5, -0.2, hg); if (up > 0.0) { float b = length(max(abs(lq.xz) - vec2(0.72, uHalf.z - 0.75), 0.0)); col *= 1.0 - 0.78 * up * exp(-b * b * 11.0); } }
        vec2 vs = vec2(textureSize(tV, 0)), vq = vUv * vs - 0.5, vf = fract(vq), va = floor(vq) - 0.5 + 1.0 / (2.0 - vf), vb = floor(vq) + 1.5 + vf / (1.0 + vf); va /= vs; vb /= vs;
        vec3 vol = ((texture2D(tV, va).rgb * (2.0 - vf.x) + texture2D(tV, vec2(vb.x, va.y)).rgb * (1.0 + vf.x)) * (2.0 - vf.y) + (texture2D(tV, vec2(va.x, vb.y)).rgb * (2.0 - vf.x) + texture2D(tV, vb).rgb * (1.0 + vf.x)) * (1.0 + vf.y)) / 9.0; // середнє рівно по 3×3 точках: саме на стільки розрахований розкид кроків
        col = col + vol * smoothstep(1.2, 4.0, dz); col = mix(col, texture2D(tB, vUv).rgb, 0.13); col += flares(vUv);
        col *= uExp * (1.0 - r2 * 0.95);
        col = aces(col); { float l = dot(col, vec3(0.3, 0.6, 0.1)); col = mix(col, col * vec3(0.86, 0.97, 1.16), 1.0 - smoothstep(0.0, 0.16, l)); col = max(vec3(0.0), col - 0.0012 * (1.0 - smoothstep(0.0, 0.05, l))); } // тіні холодніші й глибші, світло тепле
        col = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
        float g = h(gl_FragCoord.xy + fract(uT * 7.0) * 311.0) + h(gl_FragCoord.xy + 17.0 + fract(uT * 5.0) * 173.0) - 1.0;
        col += g * 0.017 * (1.0 - col.g * 0.6); gl_FragColor = vec4(col, 1.0); }`.replace(/BLUR/g, q.blur).replace(/FLARES/g, FLARES), { uFl: { value: Array.from({ length: FLARES }, () => new THREE.Vector4()) }, uFlC: { value: Array.from({ length: FLARES }, () => new THREE.Vector3()) }, uVP: { value: new THREE.Matrix4() }, uAsp: { value: new THREE.Vector2(1.78, 1) }, uShut: { value: 0 }, uInv: { value: new THREE.Matrix4() }, uPrev: { value: new THREE.Matrix4() }, uCar: { value: new THREE.Matrix4() }, uHalf: { value: new THREE.Vector3(1.05, 1.0, 2.6) }, uSee: { value: new THREE.Matrix4() }, uLay: { value: new THREE.Vector4(0, 1, 0, 0) }, uLow: { value: 0.05 }, t: { value: null }, tV: { value: null }, tD: { value: null }, tB: { value: null }, uT: { value: 0 }, uExp: { value: 1 }, uRes: { value: new THREE.Vector2() } }, `varying vec2 vUv; varying vec4 vF[FLARES]; uniform vec4 uFl[FLARES]; uniform mat4 uVP; uniform vec2 uAsp; uniform sampler2D tD;
      void main(){ vUv = uv; for (int i = 0; i < FLARES; i++) { vec4 q = uVP * vec4(uFl[i].xyz, 1.0); vF[i] = vec4(0.0); if (uFl[i].w <= 0.0 || q.w < 1.5) continue; vec2 c = q.xy / q.w * 0.5 + 0.5; if (abs(c.x - 0.5) > 0.6 || abs(c.y - 0.5) > 0.6) continue; float see = 0.0, px = 0.12 / q.w;
          for (int k = 0; k < 9; k++) { vec2 o = vec2(float(k % 3) - 1.0, float(k / 3) - 1.0) * px / uAsp; float d = 0.05 * 600.0 / (600.0 - textureLod(tD, c + o, 0.0).r * 599.95); see += step(q.w - 0.9, d) / 9.0; }
          vF[i] = vec4(c, clamp(26.0 / q.w, 0.35, 2.2), see * uFl[i].w * exp(-q.w * 0.011)); } gl_Position = vec4(position.xy, 0.0, 1.0); }`.replace(/FLARES/g, FLARES));
  }
  size(w, h) {
    [this.main, this.volRT, ...(this.mips ?? []), ...(this.ups ?? [])].forEach((t) => t?.dispose()); const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.q.msaa }); this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.volRT = new THREE.WebGLRenderTarget(w >> 1, h >> 1, o); this.mips = []; let a = w, b = h; for (let i = 0; i < 6 && Math.min(a, b) > 8; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(new THREE.WebGLRenderTarget(a, b, o)); }
    this.ups = this.mips.map((m) => new THREE.WebGLRenderTarget(m.width, m.height, o));
  }
  pass(m, rt) { this.mesh.material = m; this.r.setRenderTarget(rt); this.r.render(this.scene, this.cam); }
  render(scene, cam, t, dt = 1 / 60) {
    const r = this.r; r.setRenderTarget(this.main); r.clear(); r.render(scene, cam);
    const v = this.vol.uniforms; v.tDepth.value = this.main.depthTexture; v.uInv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); v.uCam.value.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(v.uFwd.value); v.uT.value = t % 1000; v.uNear.value = cam.near; v.uFar.value = cam.far;
    this.pass(this.vol, this.volRT);
    let src = this.main; this.mips.forEach((m, i) => { const u = this.down.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.uFirst.value = i ? 0 : 1; this.pass(this.down, m); src = m; });
    for (let i = this.mips.length - 2; i >= 0; i--) { const u = this.up.uniforms; u.t.value = src.texture; u.tB.value = this.mips[i].texture; u.px.value.set(1 / src.width, 1 / src.height); this.pass(this.up, this.ups[i]); src = this.ups[i]; }
    const f = this.fin.uniforms; f.uInv.value.copy(v.uInv.value); f.uSee.value.multiplyMatrices(f.uCar.value, f.uInv.value); this.vp ??= new THREE.Matrix4(); f.uPrev.value.copy(this.vp); this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); f.uVP.value.copy(this.vp); f.uAsp.value.set(cam.aspect, 1); const cut = this.last && this.last.distanceTo(v.uCam.value) > 6; (this.last ??= new THREE.Vector3()).copy(v.uCam.value); f.uShut.value = cut || dt <= 0 ? 0 : Math.min(1, 0.011 / dt); // витримка однакова за будь-якої частоти кадрів
    f.t.value = this.main.texture; f.tV.value = this.volRT.texture; f.tD.value = this.main.depthTexture; f.tB.value = src.texture; f.uT.value = t % 100; this.pass(this.fin, null);
  }
}

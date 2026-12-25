// Постобробка: світло фар у сніговому повітрі, сяйво, плівкова крива, зерно.
import * as THREE from 'three';
import { HEAD, HEAD_GLSL } from './light.js';
import { hash2 } from './noise.js';
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const noise3 = () => { const n = 32, d = new Uint8Array(n ** 3); for (let i = 0; i < d.length; i++) d[i] = hash2(i, 7) * 255; const t = new THREE.Data3DTexture(d, n, n, n); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
export class Post {
  constructor(renderer, q) {
    this.r = renderer; this.q = q; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.mesh = new THREE.Mesh(g); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh);
    const mat = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
    this.vol = mat(`varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uInv; uniform vec3 uCam, uFwd; uniform float uT, uNear, uFar, uDens; ${HEAD_GLSL}
      float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      uniform highp sampler3D tN; float ns(vec3 x){ vec3 i = floor(x), f = fract(x); return texture(tN, (i + f*f*(3.0-2.0*f) + 0.5) / 32.0).r; }
      void main(){
        float d = texture2D(tDepth, vUv).r; vec4 w = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 rd = normalize(w.xyz / w.w - uCam);
        float zv = uNear * uFar / (uFar - d * (uFar - uNear)); float L = min(zv / max(dot(rd, uFwd), 0.05), 55.0);
        float j = ign(gl_FragCoord.xy + fract(uT) * 64.0); vec3 s = vec3(0.0); float pt = 0.0;
        for (int i = 0; i < STEPS; i++) { float k = (float(i) + j) / float(STEPS); float t = L * k * k; vec3 p = uCam + rd * t;
          float den = 0.45 + 1.1 * ns(p * vec3(0.35, 0.6, 0.35) + vec3(uT * 0.7, uT * 0.5, 0.0));
          s += headlight(p) * den * (t - pt); pt = t; }
        gl_FragColor = vec4(s * uDens, 1.0); }`.replace(/STEPS/g, q.vol), { tDepth: { value: null }, uInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3() }, uT: { value: 0 }, uNear: { value: 0.05 }, uFar: { value: 600 }, uDens: { value: 0.0016 }, tN: { value: noise3() }, ...HEAD });
    this.down = mat(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float uFirst; void main(){ vec3 c = vec3(0.0); 
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 s = min(texture2D(t, vUv + vec2(x, y) * px * 1.33).rgb, vec3(40.0)); if (uFirst > 0.5) s /= 1.0 + 0.04 * max(s.r, max(s.g, s.b)); c += s * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0); } gl_FragColor = vec4(c / 16.0, 1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.up = mat(`varying vec2 vUv; uniform sampler2D t, tB; uniform vec2 px; void main(){ vec3 c = vec3(0.0);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture2D(t, vUv + vec2(x, y) * px).rgb * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0); gl_FragColor = vec4(mix(texture2D(tB, vUv).rgb, c / 16.0, 0.62), 1.0); }`, { t: { value: null }, tB: { value: null }, px: { value: new THREE.Vector2() } });
    this.fin = mat(`varying vec2 vUv; uniform sampler2D t, tV, tB, tD; uniform float uT, uExp; uniform vec2 uRes;
      vec3 aces(vec3 v){ v = mat3(0.59719,0.076,0.0284,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777) * v; vec3 a = v*(v+0.0245786)-0.000090537, b = v*(0.983729*v+0.432951)+0.238081; return clamp(mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602) * (a/b), 0.0, 1.0); }
      float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void main(){ vec2 c = vUv - 0.5; float r2 = dot(c, c); vec2 o = c * r2 * 0.006;
        vec3 col = vec3(texture2D(t, vUv + o).r, texture2D(t, vUv).g, texture2D(t, vUv - o).b);
        float dz = 0.05 * 600.0 / (600.0 - texture2D(tD, vUv).r * 599.95); // туман рахується в половинній роздільності: не даємо йому лізти на деталі салону
        vec2 vp = 1.0 / vec2(textureSize(tV, 0)); vec3 vol = 0.25 * (texture2D(tV, vUv + vp * vec2(-1.5, -0.5)).rgb + texture2D(tV, vUv + vp * vec2(0.5, -1.5)).rgb + texture2D(tV, vUv + vp * vec2(1.5, 0.5)).rgb + texture2D(tV, vUv + vp * vec2(-0.5, 1.5)).rgb); // розмиває зернистість кроків
        col = col + vol * smoothstep(1.2, 4.0, dz); col = mix(col, texture2D(tB, vUv).rgb, 0.13);
        col *= uExp * (1.0 - r2 * 0.75);
        col = aces(col); col = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
        float g = h(gl_FragCoord.xy + fract(uT * 7.0) * 311.0) + h(gl_FragCoord.xy + 17.0 + fract(uT * 5.0) * 173.0) - 1.0;
        col += g * 0.017 * (1.0 - col.g * 0.6); gl_FragColor = vec4(col, 1.0); }`, { t: { value: null }, tV: { value: null }, tD: { value: null }, tB: { value: null }, uT: { value: 0 }, uExp: { value: 1 }, uRes: { value: new THREE.Vector2() } });
  }
  size(w, h) {
    [this.main, this.volRT, ...(this.mips ?? [])].forEach((t) => t?.dispose()); const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.q.msaa }); this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.volRT = new THREE.WebGLRenderTarget(w >> 1, h >> 1, o); this.mips = []; let a = w, b = h; for (let i = 0; i < 6 && Math.min(a, b) > 8; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(new THREE.WebGLRenderTarget(a, b, o)); }
    this.ups = this.mips.map((m) => new THREE.WebGLRenderTarget(m.width, m.height, o));
  }
  pass(m, rt) { this.mesh.material = m; this.r.setRenderTarget(rt); this.r.render(this.scene, this.cam); }
  render(scene, cam, t) {
    const r = this.r; r.setRenderTarget(this.main); r.clear(); r.render(scene, cam);
    const v = this.vol.uniforms; v.tDepth.value = this.main.depthTexture; v.uInv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); v.uCam.value.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(v.uFwd.value); v.uT.value = t % 1000; v.uNear.value = cam.near; v.uFar.value = cam.far;
    this.pass(this.vol, this.volRT);
    let src = this.main; this.mips.forEach((m, i) => { const u = this.down.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.uFirst.value = i ? 0 : 1; this.pass(this.down, m); src = m; });
    for (let i = this.mips.length - 2; i >= 0; i--) { const u = this.up.uniforms; u.t.value = src.texture; u.tB.value = this.mips[i].texture; u.px.value.set(1 / src.width, 1 / src.height); this.pass(this.up, this.ups[i]); src = this.ups[i]; }
    const f = this.fin.uniforms; f.t.value = this.main.texture; f.tV.value = this.volRT.texture; f.tD.value = this.main.depthTexture; f.tB.value = src.texture; f.uT.value = t % 100; this.pass(this.fin, null);
  }
}

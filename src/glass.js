// Лобове скло: сніг справді лежить на ньому, а не малюється за формулою. Картинка пам'ятає кожну сніжинку: куди впала, як підтанула краплею,
// де її зняла щітка, які смужки води лишила й де накопичився валик. Щітки зібрано з деталей і вигнуто за склом.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise } from './walls.js';

const X0 = -0.84, W = 1.68, Y0 = -0.04; // межі картинки на склі, метри: вправо і вгору
export const DROP = 0.11; // осі щіток стоять нижче скла, під краєм капота
export const A0 = 0.05, A1 = 1.6, INNER = 0.31; // кути ходу щіток і де на важелі починається гума (частка довжини)
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const HASH = 'vec4 h4(vec2 p){ vec4 q = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }';
// r: сніг, g: вода краплями, b: мокра плівка після щітки, a: лід по краях
const STEP = /* glsl */`varying vec2 vUv; uniform sampler2D tP, tN; uniform vec4 uBox, uW, uG; uniform vec2 uA, uSplash; uniform float uDt, uT, uSnow, uSp, uLen, uLoad; ${HASH}
  // щітка пройшла тут за цей кадр: 1 — зняла, а поруч із крайнім положенням лишає валик
  vec2 wiped(vec2 g, vec2 piv, float len, out float r){ vec2 d = g - piv; r = length(d) / len; float a = atan(d.y, d.x), lo = min(uA.x, uA.y) - 0.012, hi = max(uA.x, uA.y) + 0.012;
    float in1 = step(${INNER.toFixed(2)}, r) * step(r, 1.0), go = step(1e-5, abs(uA.x - uA.y)); vec2 o = vec2(in1 * go * step(lo, a) * step(a, hi), 0.0);
    float e = max(uA.x, uA.y) > ${(A1 - 0.03).toFixed(3)} ? smoothstep(0.045, 0.0, abs(a - ${(A1 + 0.03).toFixed(3)})) * step(${A1.toFixed(2)}, a) : min(uA.x, uA.y) < ${(A0 + 0.02).toFixed(3)} ? smoothstep(0.05, 0.0, abs(a - ${(A0 - 0.03).toFixed(3)})) * step(a, ${A0.toFixed(2)}) : 0.0;
    o.y = go * max(e * smoothstep(${(INNER - 0.04).toFixed(2)}, 0.5, r) * step(r, 1.01), smoothstep(0.022, 0.0, abs(r - 1.012)) * step(1.0, r) * step(lo - 0.02, a) * step(a, hi + 0.02) * 0.5); return o; }
  void main(){
    vec2 g = uBox.xy + vUv * uBox.zw; float wind = clamp(uSp / 28.0, 0.0, 1.0); vec4 nz = texture2D(tN, g * 3.1), fz = texture2D(tN, g * 13.0 + 0.4);
    // Зустрічний потік жене краплі вгору скла, рвано, кожну зі своєю швидкістю
    vec2 flow = vec2((nz.r - 0.5) * 0.05 + g.x * 0.05, 0.12 * wind * wind * (0.3 + nz.g) - 0.012 * (1.0 - wind)) * smoothstep(0.35, 0.65, nz.b + 0.15);
    vec4 s = texture2D(tP, vUv), up = texture2D(tP, vUv - flow * uDt / uBox.zw); s.g = mix(s.g, up.g, 0.75);
    float edge = min(min(g.y - 0.045, uLen - g.y), mix(uG.x, uG.y, g.y / uLen) - abs(g.x)), in2 = step(-0.12, edge); // сніг лягає аж під рамку, обрізає його саме скло
    // Сніжинки падають по одній: у клітинці настав час, і вона лягла
    for (int k = 0; k < 4; k++) { float sc = k == 0 ? 34.0 : k == 1 ? 58.0 : k == 2 ? 92.0 : 150.0; vec2 p = g * sc + float(k) * 17.3 + 50.0, id = floor(p); vec4 r = h4(id + float(k) * 31.0); float P = 2.2 + r.x * 3.0, a = uT / P + r.y; if (floor(a) == floor(a - uDt / P)) continue;
      vec4 q = h4(id + floor(a) * 7.0); if (q.w > uSnow * (0.20 + 0.18 * wind)) continue; vec2 c = fract(p) - 0.5 - (q.xy - 0.5) * 0.55; float an = atan(c.y, c.x), R = (0.15 + 0.24 * q.z) * (0.78 + 0.22 * cos(an * 6.0 + q.x * 6.0)); s.r += (0.40 + 0.3 * q.x) * (1.0 - smoothstep(R * 0.35, R, length(c))); }
    // Із замету на скло прилітає хіба кілька дрібних грудок: дорогу видно завжди
    if (uSplash.x > 0.0) { vec4 a = texture2D(tN, g * vec2(2.3, 1.7) + uSplash.y), b = texture2D(tN, g * 9.0 + uSplash.y * 3.0); float v = a.r * 0.55 + b.g * 0.3 + a.b * 0.15 + 0.16 * (1.0 - g.y / uLen); s.r += smoothstep(0.80 - 0.08 * uSplash.x, 0.90 - 0.08 * uSplash.x, v) * 0.4; }
    // Пічка знизу топить тонке, сніг стає краплями; краї мерзнуть і тримають шапку
    float warm = smoothstep(0.02, 0.13, edge) * (0.65 + 0.7 * (1.0 - g.y / uLen)), melt = min(s.r, uDt * (0.06 + 0.12 * smoothstep(0.55, 0.0, s.r)) * warm); s.r -= melt; s.g += melt * 0.7; s.g *= 1.0 - uDt * (0.22 + 0.6 * wind); s.b *= exp(-uDt * 1.7); s.r *= 1.0 - uDt * 0.05 * wind * (1.0 - smoothstep(0.5, 0.9, s.r));
    float rime = (1.0 - smoothstep(0.0, 0.075, edge + (nz.r - 0.5) * 0.05)); s.a += (rime - s.a) * min(1.0, uDt * 0.4); s.r = max(s.r, rime * 0.5 * smoothstep(0.35, 0.6, fz.g + 0.25 * rime));
    float r1, r2; vec2 w1 = wiped(g, vec2(uW.x, -${DROP}), uW.y, r1), w2 = wiped(g, vec2(uW.z, -${DROP}), uW.w, r2); float rr = w1.x > 0.0 ? r1 * uW.y : r2 * uW.w;
    if (w1.x + w2.x > 0.0) { float st = texture2D(tN, vec2(rr * 2.9, 0.13)).r * 0.6 + texture2D(tN, vec2(rr * 11.0, 0.71)).g * 0.4, line = smoothstep(0.62, 0.74, st); s.r = 0.0; s.g = s.g * 0.05 + 0.05 * line; s.b = 0.45 + 0.55 * st; }
    s.r += max(w1.y, w2.y) * uLoad * (0.25 + 0.75 * fz.r) * uDt * 5.0;
    s.r = min(s.r, 1.2) * in2; s.g = clamp(s.g, 0.0, 1.4) * in2; gl_FragColor = s; }`;
const SHOW = /* glsl */`varying vec2 g; uniform sampler2D tS, tN; uniform vec4 uBox, uW; uniform vec2 uPx, uA, uB; uniform vec3 uLit, uRoad; uniform float uLoad, uGo; ${HASH}
  float cells(vec2 p, out vec2 d, out float id){ vec2 i = floor(p), f = fract(p); float m = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)); vec4 r = h4(i + o); vec2 q = o + 0.2 + 0.6 * r.xy - f; float l = dot(q, q) / (0.25 + r.z); if (l < m) { m = l; d = -q; id = r.w; } } return m; }
  float front(vec2 piv, float len){ vec2 d = g - piv; float r = length(d) / len, a = atan(d.y, d.x), k = (a - uA.y) * sign(uGo) * r * len; return step(0.31, r) * step(r, 1.0) * step(0.0, k) * smoothstep(0.004 + 0.022 * uLoad * (0.4 + texture2D(tN, vec2(r * 3.0, uA.y * 0.15)).r), 0.0, k); }
  void main(){ vec2 u = (g - uBox.xy) / uBox.zw; vec4 s = texture2D(tS, u); // Зерно снігу: повернуті й викривлені зразки, щоб на склі не проступала сітка повторів
    vec2 wp = (texture2D(tN, g * 0.9).rg - 0.5) * 0.5; float a1 = texture2D(tN, g * 2.7 + wp * 0.6).r, a2 = texture2D(tN, mat2(0.80, 0.60, -0.60, 0.80) * g * 5.3 + wp).g, a3 = texture2D(tN, mat2(0.28, 0.96, -0.96, 0.28) * g * 8.9 - wp * 1.7).b, a4 = texture2D(tN, mat2(0.55, 0.835, -0.835, 0.55) * g * 27.0 + wp * 1.1).a;
    float hx = texture2D(tS, u + vec2(uPx.x, 0.0)).r - texture2D(tS, u - vec2(uPx.x, 0.0)).r, hy = texture2D(tS, u + vec2(0.0, uPx.y)).r - texture2D(tS, u - vec2(0.0, uPx.y)).r;
    // Сніг перед щіткою згортається у валик
    if (uGo != 0.0 && uLoad > 0.02) s.r = max(s.r, (front(vec2(uW.x, -${DROP}), uW.y) + front(vec2(uW.z, -${DROP}), uW.w)) * (0.5 + 0.7 * uLoad));
    float gr = a2 * 0.3 + a3 * 0.3 + a4 * 0.4, body = s.r * (0.72 + 0.56 * gr), snow = smoothstep(0.16, 0.62, body - 0.10 * (1.0 - a1)), thick = smoothstep(0.35, 1.2, s.r);
    // Сніг білий, а не жовтий від фар: інакше він здається брудом
    float lit = 0.45 + 0.85 * gr * (0.6 + 0.8 * a1) - 0.75 * hy + 0.2 * hx + 0.25 * (1.0 - thick) + 0.45 * smoothstep(0.62, 0.9, a4 * (0.55 + 0.6 * a3)); vec3 col = mix(uLit, vec3(dot(uLit, vec3(0.3, 0.6, 0.1))) * vec3(0.95, 1.0, 1.10), 0.7) * max(0.4, lit) * mix(1.5, 1.2, thick);
    // Краплі: крізь них видно перевернуту картинку — світла дорога згори, темне небо знизу
    vec2 d; float id, wet = s.g * (0.7 + 0.6 * a1), m = cells(g * 95.0, d, id), R = 0.05 + 0.34 * min(1.0, wet), dr = (1.0 - smoothstep(R * 0.72, R, m)) * step(id, wet * 2.2) * smoothstep(0.04, 0.12, wet); vec2 d2; float id2, m2 = cells(g * 210.0 + 7.0, d2, id2), sm = (1.0 - smoothstep(0.10, 0.17, m2)) * step(id2, wet * 1.6) * step(0.03, wet); if (sm > dr) { dr = sm; d = d2; R = 0.17; }
    float rim = smoothstep(0.25, 1.0, dot(d, d) / max(R, 0.02)); vec3 dc = uRoad * (0.7 + 2.4 * smoothstep(-0.10, 0.35, d.y)) + uLit * 0.8 * smoothstep(0.15, 0.32, -d.x + d.y);
    float film = s.b * 0.025 * (0.4 + 0.6 * a1) + s.a * 0.10 * (0.5 + gr); // мокрий слід щітки й паморозь по краю ледь каламутять скло
    // Крізь тонкий сніг світиться дорога
    float al = max(snow * mix(0.42, 0.72, thick), dr * (0.12 + 0.24 * rim)); vec3 c = mix(mix(uLit * 0.8, dc, step(0.01, dr)), col, step(dr * 0.8, snow)); al = clamp(max(al, film), 0.0, 0.985);
    // Чорна емаль уздовж низу скла, угорі розсипається на цятки: за нею сховані осі щіток, як у справжніх машинах
    float e = g.y - uB.x + uB.y * g.x * g.x, k = clamp((e - 0.050) / 0.018, 0.0, 1.0); vec2 dt = fract(vec2(g.x, e) * 260.0 + vec2(0.5 * mod(floor(e * 260.0), 2.0), 0.0)) - 0.5; float enamel = e < 0.050 ? 1.0 : (1.0 - smoothstep(0.42 * (1.0 - k), 0.42 * (1.0 - k) + 0.12, length(dt))) * step(k, 0.999);
    gl_FragColor = vec4(mix(c, uLit * 0.05, enamel), max(al, enamel)); }`;

export class Glass {
  constructor(renderer, w = 1024) {
    this.r = renderer; const h = w >> 1, o = { type: THREE.HalfFloatType, depthBuffer: false }; this.rt = [0, 1].map(() => new THREE.WebGLRenderTarget(w, h, o)); this.box = new THREE.Vector4(X0, Y0, W, 0.7); this.load = 0; this.wait = 0; this.t = 0; this.from = A0; this.fresh = true;
    const both = { uBox: { value: this.box }, uW: { value: new THREE.Vector4() }, uA: { value: new THREE.Vector2(A0, A0) }, uLoad: { value: 0 }, tN: { value: noise() } };
    this.step = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: STEP, depthTest: false, depthWrite: false, uniforms: { ...both, tP: { value: null }, uG: { value: new THREE.Vector4() }, uSplash: { value: new THREE.Vector2() }, uDt: { value: 0 }, uT: { value: 0 }, uSnow: { value: 0.7 }, uSp: { value: 0 }, uLen: { value: 0.5 } } });
    this.show = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 g; void main(){ g = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: SHOW, transparent: true, depthWrite: false, side: THREE.BackSide, uniforms: { ...both, uA: { value: new THREE.Vector2() }, tS: { value: null }, uPx: { value: new THREE.Vector2(1.5 / w, 1.5 / h) }, uLit: { value: new THREE.Color() }, uRoad: { value: new THREE.Color() }, uGo: { value: 0 }, uB: { value: new THREE.Vector2() } } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)); this.quad = new THREE.Mesh(g, this.step); this.quad.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.quad); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  // shape: контур самого скла { w0, w1 — півширина внизу й угорі, len — довжина вгору, low — нижній край low[0] − low[1]·x² }; blades: [вправо, довжина] щіток
  fit({ w0, w1, len, low }, blades) { this.box.w = len + 0.09; const s = this.step.uniforms; s.uLen.value = len; s.uG.value.set(w0, w1, 0, 0); this.show.uniforms.uB.value.set(...low); s.uW.value.set(...blades[0], ...blades[1]); this.clear(); }
  clear() { const r = this.r, was = r.getRenderTarget(); for (const t of this.rt) { r.setRenderTarget(t); r.clear(); } r.setRenderTarget(was); this.load = 0; }
  // angle — де щітки зараз; hit — скільки снігу кинуло на скло цього кадру
  update(dt, { angle, snowing, speed, hit = 0, lit, road }) {
    this.t += dt; this.wait += dt; this.splash = Math.max(this.splash ?? 0, hit); const move = Math.abs(angle - this.last || 0); this.go = angle - (this.last ?? angle); this.last = angle;
    this.load = Math.min(1, this.load + dt * snowing * 0.045 * (1 + speed * 0.04) + hit * 0.1); if (angle > A1 - 0.04 && this.go >= 0) this.dump = true; if (this.dump && angle < A1 - 0.3) { this.dump = false; this.load *= 0.25; }
    const S = this.show.uniforms; S.uLit.value.copy(lit); S.uRoad.value.copy(road); S.uA.value.set(this.from, angle); S.uGo.value = Math.abs(this.go) > 1e-5 ? this.go : 0; S.uLoad.value = this.load;
    if (this.wait < 1 / 70 && !move) return; const s = this.step.uniforms; s.uA.value.set(this.from, angle); this.from = angle; s.uDt.value = Math.min(0.1, this.wait); this.wait = 0; s.uT.value = this.t % 2000; s.uSnow.value = snowing; s.uSp.value = Math.min(40, Math.abs(speed)); s.uSplash.value.set(this.splash, Math.random()); this.splash = 0;
    const r = this.r, was = r.getRenderTarget(), auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; s.tP.value = this.rt[0].texture; r.setRenderTarget(this.rt[1]); r.render(this.scene, this.cam); r.setRenderTarget(was); r.shadowMap.autoUpdate = auto; this.rt.reverse(); S.tS.value = this.rt[0].texture;
  }
}

// Щітка: r — уздовж важеля від осі, x — упоперек, h — над склом (метри)
function bar(r0, r1, w0, w1, h0, h1, H0, H1, seg = 6, tone = 0.05) { // брусок зі звуженням: h0..h1 на початку, H0..H1 у кінці
  const g = new THREE.BoxGeometry(1, 1, 1, 1, 1, seg), p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const k = p.getZ(i) + 0.5, w = w0 + (w1 - w0) * k, a = h0 + (H0 - h0) * k, b = h1 + (H1 - h1) * k; p.setXYZ(i, p.getX(i) * w, a + (p.getY(i) + 0.5) * (b - a), r0 + (r1 - r0) * k); c.fill(tone, i * 3, i * 3 + 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); g.computeVertexNormals(); return g.toNonIndexed();
}
const arch = (rc, half, w, lo, hi, seg = 10, tone) => { const g = bar(rc - half, rc + half, w, w, 0, 0.0035, 0, 0.0035, seg, tone), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = (p.getZ(i) - rc) / half; p.setY(i, p.getY(i) + lo + (hi - lo) * (1 - k * k)); p.setX(i, p.getX(i) * (1.25 - 0.55 * Math.abs(k))); } g.computeVertexNormals(); return g; };
export function wiper(len) {
  const L = len, mid = L * (1 + INNER) / 2, half = L * (1 - INNER) / 2;
  const g = mergeGeometries([
    bar(-0.14, L * 0.3, 0.017, 0.0125, 0.017, 0.034, 0.018, 0.030, 5), bar(L * 0.05, L * 0.27, 0.0035, 0.003, 0.034, 0.0365, 0.030, 0.0325, 4, 0.10), // важіль із ребром і пружиною
    bar(L * 0.29, mid + 0.012, 0.0085, 0.0068, 0.0225, 0.0275, 0.0235, 0.0268, 6, 0.06), bar(mid - 0.017, mid + 0.017, 0.0135, 0.0135, 0.0125, 0.0285, 0.0125, 0.0285, 2, 0.045), // плоска штанга й защіпка
    arch(mid, half * 0.56, 0.0092, 0.0095, 0.0155, 12, 0.055), ...[-1, 1].map((s) => arch(mid + s * half * 0.56, half * 0.40, 0.0074, 0.0062, 0.0092, 8, 0.05)), ...[-0.96, -0.16, 0.16, 0.96].map((s) => bar(mid + s * half - 0.005, mid + s * half + 0.005, 0.0088, 0.0088, 0.0035, 0.0085, 0.0035, 0.0085, 1, 0.045)), // коромисла з лапками
    bar(L * INNER, L * 0.995, 0.0062, 0.0062, 0.0045, 0.0070, 0.0045, 0.0070, 14, 0.028), bar(L * INNER, L * 0.995, 0.0022, 0.0022, 0.0004, 0.0048, 0.0004, 0.0048, 14, 0.012), // гума зі спинкою
  ]); g.scale(1, 0.6, 1); return g; // низький профіль: щітка лежить на похилому склі, а не висить над ним
}

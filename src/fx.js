import * as THREE from 'three';
import { HEAD, HEAD_GLSL } from './light.js';
import { noise } from './walls.js';
import { lerp, smooth } from './noise.js';

// Салон машини: туди не залітає ні сніжинка, ні курява з-під коліс. uRoom — скло внизу (z), його нахил, низ скла і дах; uSide — півширина, задня стінка й запас
const ROOM = `uniform mat4 uCar; uniform vec4 uRoom; uniform vec3 uSide; bool room(vec3 l, float pad){ return abs(l.x) < uSide.x + pad * 0.6 && l.z > uSide.y && l.y < uRoom.w + pad * 0.5 && l.z < uRoom.x + uRoom.y * max(0.0, l.y - uRoom.z) + pad; }`;
const AXES = 'vec3 right(){ return vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); } vec3 upper(){ return vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); }'; // куди на екрані праворуч і вгору, у координатах світу
const SHARED = { uCar: { value: new THREE.Matrix4() }, uRoom: { value: new THREE.Vector4(1.06, -1.45, 0.78, 1.3) }, uSide: { value: new THREE.Vector3(0.85, -2, 0) } };
// inside — камера в салоні: тоді й біля самого скла повітря чисте, інакше сніжинка перед очима здається такою, що влетіла
export function shelter(inv, { zb = 1.06, slope = -1.45, y0 = 0.78, top = 1.3, wide = 0.85, back = -2 } = {}, inside) { SHARED.uCar.value.copy(inv); SHARED.uRoom.value.set(zb, slope, y0, top); SHARED.uSide.value.set(wide, back, inside ? 0.4 : 0.03); }

// Снігопад: сніжинки зациклені в коробці навколо камери, розтягуються від швидкості
export class Snowfall {
  constructor(scene, n) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    this.box = new THREE.Vector3(38, 15, 38); this.off = new THREE.Vector3(); this.wind = new THREE.Vector3(0.9, -1.35, -0.5);
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uBox: { value: this.box }, uOff: { value: new THREE.Vector3() }, uC: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uRel: { value: new THREE.Vector3() }, ...SHARED, uAmb: { value: new THREE.Color(0.2, 0.25, 0.34) }, uPx: { value: 0.001 }, uT: { value: 0 }, uBig: { value: 1 }, uLampP: { value: Array.from({ length: 3 }, () => new THREE.Vector3()) }, uLampC: { value: Array.from({ length: 3 }, () => new THREE.Color(0, 0, 0)) }, ...HEAD },
      vertexShader: `attribute vec4 aR; uniform float uBig; uniform vec3 uLampP[3], uLampC[3]; uniform vec3 uBox, uOff, uC, uCam, uRel, uAmb; uniform float uPx, uT; varying vec2 vQ; varying vec3 vC, vL; ${ROOM} ${AXES} ${HEAD_GLSL}
        void main(){ vQ = position.xy;
          vec3 rel = mod(aR.xyz * uBox + uOff, uBox) - 0.5 * uBox; vec3 p = uC + rel;
          p.xz += vec2(sin(uT * (0.8 + aR.w) + aR.x * 40.0), cos(uT * (0.6 + aR.y) + aR.z * 40.0)) * 0.13;
          float cut = room((uCar * vec4(p, 1.0)).xyz, uSide.z) ? 1.0 : 0.0;
          vec4 mv = viewMatrix * vec4(p, 1.0); float d = -mv.z; float s = (0.0045 + 0.0085 * aR.w * aR.w) * uBig;
          float w = max(s, d * uPx * 0.95); vec3 vr = (viewMatrix * vec4(uRel, 0.0)).xyz * 0.011;
          vec2 scr = vr.xy - mv.xy / mv.z * vr.z; float L = length(scr); vec2 dir = L > 1e-5 ? scr / L : vec2(0.0, 1.0); L = min(L * 0.5, 0.35);
          vec2 to = dir * position.y * (w + L) + vec2(-dir.y, dir.x) * position.x * w; mv.xy += to; vL = (uCar * vec4(p + to.x * right() + to.y * upper(), 1.0)).xyz;
          float cover = (s / w) * (s / w) * (s / (s + L * 0.55));
          vec3 e = headAir(p) * 1.5 + uHeadC * halo(p) * 0.03 / (12.0 + dot(p - uHeadP, p - uHeadP)); e = e / (1.0 + e * 0.12);
          for (int i = 0; i < 3; i++) { vec3 q = p - uLampP[i]; e += uLampC[i] / (3.0 + dot(q, q)); } // біля ліхтаря сніг спалахує
          vC = (e + uAmb) * cover * smoothstep(0.25, 1.1, d) * (1.0 - smoothstep(0.42, 0.5, length(rel.xz) / uBox.x)) * (1.0 - cut);
          gl_Position = projectionMatrix * mv; if (cut > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: `varying vec2 vQ; varying vec3 vC, vL; ${ROOM} void main(){ if (room(vL, 0.03)) discard; float a = 1.0 - smoothstep(0.25, 1.0, length(vQ)); gl_FragColor = vec4(vC * a, 1.0); }` });
    this.mesh = new THREE.Mesh(g, this.m); this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
  lamps(pool) { const u = this.m.uniforms; pool.forEach((l, i) => { u.uLampP.value[i].copy(l.position); u.uLampC.value[i].copy(l.color).multiplyScalar(l.intensity * 0.32); }); }
  update(dt, t, cam, fwd, vel, h) {
    const u = this.m.uniforms, g = 1 + 0.35 * Math.sin(t * 0.31) + 0.2 * Math.sin(t * 0.83), W = this.wind;
    const wx = W.x * g, wz = W.z * g; this.off.x += wx * dt; this.off.y += W.y * dt; this.off.z += wz * dt;
    const c = u.uC.value.copy(cam).addScaledVector(fwd, 14); c.y = cam.y + 3;
    const m = (a, b) => ((a % b) + b) % b; u.uOff.value.set(m(this.off.x - c.x, this.box.x), m(this.off.y - c.y, this.box.y), m(this.off.z - c.z, this.box.z));
    u.uCam.value.copy(cam); u.uRel.value.set(wx - vel[0], W.y - vel[1], wz - vel[2]); u.uPx.value = 1 / h; u.uT.value = t % 1000;
  }
}
// З-під коліс: снігова курява, грудки снігу і дим від гуми, коли машину веде боком по асфальту.
// Клуби рвані (шум роз'їдає їм краї), грудки витягуються вздовж польоту, легке гальмується повітрям швидше за важке
const LAMPS = 3, MAXN = 3400; // найближчі ліхтарі підсвічують куряву й дим
export class Spray {
  constructor(scene, n = 900) {
    n = Math.min(MAXN, n); this.n = n; this.pipes = [[-0.5, -0.27]]; this.i = 0; this.more = Math.min(1, n / 1800); this.p = new Float32Array(n * 4); this.v = new Float32Array(n * 4); this.a = new Float32Array(n * 4); // p: місце й вид (3…3,9 вогник від зрізу труби до кінчика, 2 вихлоп, 1 дим, 0 курява, −1 грудка); v: швидкість і розмір; a: непрозорість, частка життя, зерно, земля
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n;
    for (const [k, a] of [['aP', this.p], ['aV', this.v], ['aA', this.a]]) { const b = new THREE.InstancedBufferAttribute(a, 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); }
    this.lampP = Array.from({ length: LAMPS }, () => new THREE.Vector3()); this.lampC = Array.from({ length: LAMPS }, () => new THREE.Color(0, 0, 0));
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uL: { value: 1 }, uPx: { value: 0.001 }, uMud: { value: 0 }, uT: { value: 0 }, uTail: { value: new THREE.Vector3() }, uTailR: { value: new THREE.Vector3() }, uTailC: { value: new THREE.Color() }, uLampP: { value: this.lampP }, uLampC: { value: this.lampC }, uMove: { value: new THREE.Vector3() }, uClear: { value: new THREE.Vector3(0.35, 1.5, 1) }, uChip: { value: new THREE.Vector2(0.35, 1) }, tN: { value: noise() }, ...SHARED, ...HEAD },
      vertexShader: `attribute vec4 aP, aV, aA; uniform float uL, uMud, uPx; uniform vec2 uChip; uniform vec3 uClear; uniform vec3 uTail, uTailR, uTailC, uMove, uLampP[${LAMPS}], uLampC[${LAMPS}]; varying vec4 vC; varying vec4 vQ; varying vec3 vL; ${ROOM} ${AXES} ${HEAD_GLSL}
        void main(){ vQ = vec4(position.xy, aA.z, aP.w); if (aA.x <= 0.001) { gl_Position = vec4(3.0, 3.0, 1.0, 1.0); vC = vec4(0.0); return; }
        bool chip = aP.w < -0.5, fire = aP.w > 2.5; vec4 mv = viewMatrix * vec4(aP.xyz, 1.0); vec3 dr = mat3(viewMatrix) * (aV.xyz - uMove); vec2 path = dr.xy - mv.xy * dr.z / min(-0.6, mv.z); float rate = length(path), R = aV.w, thin = 1.0; if (chip) { float px = -mv.z * uPx * 1.15; thin = min(1.0, 0.25 + R / px); R = max(R, px); } float len = chip ? min(0.05, rate * 0.0045) : fire ? min(1.6 * R, rate * 0.03) : min(0.35 * R, rate * 0.02);
        vec2 dir = rate > 0.01 ? path / rate : vec2(1.0, 0.0); if (!chip && !fire) { float t = aA.z * 6.283 + aA.y * (aA.z - 0.5) * 2.0; dir = normalize(mix(vec2(cos(t), sin(t)), dir, 0.35)); }
        vec2 to = dir * position.x * (R + len) + vec2(-dir.y, dir.x) * position.y * R; mv.xy += to; vL = (uCar * vec4(aP.xyz + to.x * right() + to.y * upper(), 1.0)).xyz; gl_Position = projectionMatrix * mv;
        vec3 d = aP.xyz - uTail; d -= uTailR * clamp(dot(d, uTailR) / (dot(uTailR, uTailR) + 1e-4), -1.0, 1.0); vec3 l = vec3(0.060, 0.072, 0.098) * uL + min(headlight(aP.xyz) * 0.075, vec3(2.4)); if (aP.w > 1.5) l += vec3(0.105, 0.113, 0.133) * uL; for (int i = 0; i < ${LAMPS}; i++) { vec3 q = aP.xyz - uLampP[i]; l += uLampC[i] / (6.0 + dot(q, q)); }
        float snow = step(aP.w, 0.5), muddy = uMud * snow; l *= mix(vec3(1.0), vec3(0.42, 0.27, 0.15), muddy) * (0.82 + 0.36 * aA.z) * (chip ? 1.5 : 1.0);
        vC = vec4(l + uTailC / (0.5 + dot(d, d)), aA.x * (1.0 + 0.5 * muddy) * (chip ? smoothstep(uChip.x, uChip.y, -mv.z) : aP.w > 1.5 ? smoothstep(0.6, 2.0, -mv.z) * uClear.z : smoothstep(uClear.x, uClear.y, -mv.z) * uClear.z) * (chip ? clamp(R / (R + len) * 2.0, 0.35, 1.0) : smoothstep(-0.02, 0.22, aP.y - aA.w + R * 0.25)));
        if (chip) { vC.rgb = vC.rgb * (1.8 + 1.8 * aA.z) + 0.03 * uL; vC.a *= thin * (0.6 + 0.4 * aA.z); } // дрібне зернятко снігу ловить світло, але не закриває собою дорогу
        if (fire) { float f = clamp(aP.w - 3.0 + aA.y * 0.7, 0.0, 1.0); vC = vec4(mix(vec3(0.5, 0.9, 3.4), vec3(5.0, 1.55, 0.2), smoothstep(0.08, 0.5, f)) * (1.0 - 0.55 * aA.y), aA.x); } }`, // сам світиться: біля труби синій, далі оранжевий
      fragmentShader: `varying vec4 vC, vQ; varying vec3 vL; uniform sampler2D tN; uniform float uT; ${ROOM} void main(){ float r = dot(vQ.xy, vQ.xy); if (r > 1.0 || room(vL, 0.05)) discard; float a;
        if (vQ.w < -0.5) a = 1.0 - smoothstep(0.25, 1.0, r + 0.22 * sin(vQ.x * 7.0 + vQ.z * 31.0) * cos(vQ.y * 6.0 + vQ.z * 18.0));
        else { vec2 q = vQ.xy * 0.13 + vec2(vQ.z, vQ.z * 0.41) + uT * 0.02; float g = texture2D(tN, q).r * 0.5 + texture2D(tN, q * 2.7 + 0.3).g * 0.32 + texture2D(tN, q * 7.0).b * 0.18; a = pow(1.0 - r, 1.5) * (vQ.w > 2.5 ? 0.7 + 0.7 * g : vQ.w > 0.5 ? 0.55 + 0.45 * g : smoothstep(0.22, 0.78, g) * 1.45 + 0.9 * smoothstep(0.60, 0.80, texture2D(tN, vQ.xy * 0.9 + vec2(vQ.z * 3.7, vQ.z * 1.9)).b) * (1.0 - r)); }
        gl_FragColor = vec4(vC.rgb * (vQ.w > 2.5 ? 0.7 + 1.6 * (1.0 - r) * (1.0 - r) : 1.0), min(1.0, vC.a * a)); }` });
    this.mesh = new THREE.Mesh(g, this.m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; scene.add(this.mesh); this.life = new Float32Array(n); this.g = new Float32Array(n); this.grow = new Float32Array(n); this.drag = new Float32Array(n); this.top = new Float32Array(n); this.gust = [0, 0, 0, 0];
  }
  // T — скільки секунд живе, grow — як швидко розпливається (м/с), drag — як гальмує повітря
  emit(x, y, z, vx, vy, vz, size, a, g = 3.2, T = 1.15, grow = 0.9, kind = 0, drag = 1.5, ground = -1e3) { const i = this.i = (this.i + 1) % this.n, j = i * 4; this.p.set([x, y, z, kind], j); this.v.set([vx, vy, vz, size], j); this.a.set([0.001 + a * 0.3, 0, Math.random(), ground], j); this.top[i] = a; this.life[i] = 1 / T; this.g[i] = g; this.grow[i] = grow; this.drag[i] = drag; }
  // Сніг обсипається з кузова, коли машину очищають
  shed(veh, much) { const l = veh.spec.half?.[1] ?? 2.2; for (let k = 0; k < 40 + 160 * much; k++) { const a = Math.random() * 2 - 1, p = veh.toWorld(a * 0.85, 0.1 + Math.random() * 0.7, (Math.random() * 2 - 1) * l), o = 0.6 + Math.random() * 1.4, chip = k % 3 === 0; this.emit(p[0], p[1], p[2], veh.v[0] * 0.8 + veh.R[0] * a * o, 0.3 + Math.random() * 0.9, veh.v[2] * 0.8 + veh.R[2] * a * o, chip ? 0.012 + Math.random() * 0.02 : 0.1 + Math.random() * 0.2, chip ? 0.9 : 0.35, chip ? 9.8 : 4.5, 1.1, chip ? 0 : 0.8, chip ? -1 : 0); } }
  // Кінець труби в кузові: [вліво, висота, вздовж]
  mouth(veh, [x, y, z = -(veh.spec.half?.[1] ?? 2.2) - 0.03]) { return veh.toWorld(x, y, z); }
  // Вогник: короткий язик полум'я з кожної труби й цівка диму за ним
  flame(veh, k) {
    const { v, F, R } = veh, rnd = Math.random; for (const e of this.pipes) { const p = this.mouth(veh, e), w = k * (0.85 + 0.3 * rnd()); for (let i = 0; i < 7; i++) { const f = i / 6, d = f * 0.24 * w, go = (1.5 + 3 * f) * w, a = (rnd() - 0.5) * 0.7; this.emit(p[0] - F[0] * d, p[1] + (rnd() - 0.5) * 0.02, p[2] - F[2] * d, v[0] - F[0] * go + R[0] * a, 0.15 + 0.5 * f * rnd(), v[2] - F[2] * go + R[2] * a, (0.05 - 0.022 * f) * w + 0.008, 1, -1, 0.075 + 0.06 * rnd(), 0.42, 3 + 0.9 * f, 3); }
      for (let i = 0; i < 2; i++) this.emit(p[0] - F[0] * 0.2, p[1], p[2] - F[2] * 0.2, v[0] * 0.7 - F[0] * 1.6, 0.25 + rnd() * 0.2, v[2] * 0.7 - F[2] * 1.6, 0.06, 0.09, -0.3, 0.5 + rnd() * 0.3, 0.6, 2); }
  }
  // Клуб диму, коли мотор схопив або чхнув
  puff(veh, k) { const { v, F } = veh, rnd = Math.random, r = () => rnd() - 0.5; for (const e of this.pipes) for (let i = 0; i < 5 * k / Math.sqrt(this.pipes.length); i++) { const p = this.mouth(veh, e), go = 0.7 + 1.5 * rnd(); this.emit(p[0], p[1], p[2], v[0] * 0.7 - F[0] * go + r() * 0.4, 0.1 + rnd() * 0.25, v[2] * 0.7 - F[2] * go + r() * 0.4, 0.06, 0.17, -0.2, 0.8 + rnd() * 0.5, 0.6, 2); } }
  update(dt, veh, lamps = [], t = 0) {
    for (let i = 0; i < LAMPS; i++) { const l = lamps[i]; if (l) { this.lampP[i].copy(l.position); this.lampC[i].copy(l.color).multiplyScalar(l.intensity * 0.14); } }
    const U = this.m.uniforms; U.uT.value = t % 1000; U.uMove.value.fromArray(veh.v);
    const F = veh.F, R = veh.R, rnd = Math.random, r = () => rnd() - 0.5, at = (x, y, z) => veh.toWorld(x, y, z), times = (rate, max) => Math.min(max, rate * this.more * dt) + rnd(); // скільки частинок за кадр: ціла частина з випадковим округленням
    // Бампер у заметі: сніг летить хмарою вперед, угору й на капот, разом із важкими грудками
    const pl = Math.min(3, veh.plow); if (pl > 0.03) { const s = Math.sign(veh.speed) || 1, n = Math.min(10, pl * 7 * dt * 60); for (let k = rnd(); k < n; k++) { const x = r() * 1.9, p = at(x, -0.1 + rnd() * 0.25, (veh.spec.half?.[1] ?? 2.2) * s), up = 1.4 + rnd() * 2.6 * (0.6 + pl), chip = k % 3 < 1, w = 1.5 + rnd() * 3; this.emit(p[0], p[1], p[2], veh.v[0] * 0.8 + R[0] * x * w + F[0] * r() * 2, up, veh.v[2] * 0.8 + R[2] * x * w + F[2] * r() * 2, chip ? 0.003 + rnd() * 0.006 : 0.14 + rnd() * 0.3, chip ? 1 : Math.min(0.62, 0.24 + pl * 0.16), chip ? 9.8 : 5, chip ? 0.9 : 1.2, chip ? 0 : 1.5, chip ? -1 : 0, chip ? 1 : 2.6); } }
    // Пара з вихлопу на морозі: ледь помітна цівка з кожної труби, що одразу розсіюється
    if (veh.run) for (const e of this.pipes) if (rnd() < dt * (12 + veh.throttle * 10) / Math.sqrt(this.pipes.length) * (Math.abs(veh.speed) < 14 ? 1 : 0.4)) { const p = this.mouth(veh, e), rev = veh.free * smooth(2000, 6000, veh.rpm), go = 0.4 + veh.throttle * 0.9 + 2.4 * rev, a = (0.17 + veh.throttle * 0.05) * (1 - 0.35 * rev) / Math.sqrt(this.pipes.length); this.emit(p[0], p[1], p[2], veh.v[0] * 0.6 - F[0] * go + r() * 0.12, 0.10 + rnd() * 0.14, veh.v[2] * 0.6 - F[2] * go + r() * 0.12, 0.04, a, -0.22, 0.7 + rnd() * 0.35, 0.42, 2); }
    let md = 0; for (const w of veh.wheels) md += (w.mud ?? 0) / 4; U.uMud.value += (md - U.uMud.value) * Math.min(1, dt * 4); // із-під коліс летить те, по чому їдеш
    const wh = veh.whirl, few = 1 - 0.75 * veh.grind; // старт із відсічки й бернаут риють сніг щосили, а застрягла машина ледь-ледь його підкидає
    veh.wheels.forEach((w, wi) => {
      if (!w.contact) return; const spin = w.w * veh.spec.r - w.vlong, slip = Math.hypot(spin, w.vlat), v = Math.abs(w.vlong), out = Math.sign(w.x), bare = w.bare ?? 0, dry = w.dry ?? 0, snow = 1 - bare * 0.88 - dry * 0.12, gy = w.cy; // snow: 1 — сніг, 0.1 — мокрий асфальт із кашею, 0 — сухий
      const G = this.gust[wi] += (rnd() * 1.7 - this.gust[wi]) * Math.min(1, dt * 9), jet = 0.35 + G; // сніг летить поривами, а не рівною стіною
      // Курява летить за колесом завжди, на мокрому асфальті лише бризки каші
      for (let q = times(Math.max(0, v - 2) * lerp(1.0, 5.5, snow) * (1 - 0.9 * dry), 4); q >= 1; q--) this.emit(w.cx - F[0] * 0.3 + r() * 0.25, w.cy + 0.05, w.cz - F[2] * 0.3 + r() * 0.25, veh.v[0] * 0.55 + R[0] * (r() * 1.4 + out * 0.8), 0.6 + rnd() * 1.1 + v * 0.045, veh.v[2] * 0.55 + R[2] * (r() * 1.4 + out * 0.8), 0.12 + rnd() * 0.22, lerp(0.07, 0.24, snow) + Math.min(0.2, v * 0.007), 2.4, 1.2, 1.3, 0, 2.4, gy);
      if (slip < 0.6) return; const b = -Math.sign(spin) * Math.min(9, Math.abs(spin)) * 0.55, kx = F[0] * b - R[0] * w.vlat * 0.3, kz = F[2] * b - R[2] * w.vlat * 0.3;
      // Боком: колесо згрібає сніг і віялом кидає його вбік і вгору, туди, куди машину несе
      const side = Math.max(0, Math.abs(w.vlat) - 1.2), sg = Math.sign(w.vlat), hard = Math.min(1, side / 6) * snow; for (let q = times(side * 24 * jet * snow, 10); q >= 1; q--) {
        const chip = rnd() < 0.6, th = 1.4 + 4.2 * rnd() + 1.6 * hard, fw = 0.7 + 0.25 * rnd(); this.emit(w.cx + R[0] * sg * 0.12 + F[0] * r() * 0.35, w.cy + 0.08, w.cz + R[2] * sg * 0.12 + F[2] * r() * 0.35, veh.v[0] * fw + R[0] * sg * th, (chip ? 2.2 : 2.7) + 3.4 * rnd() * (0.5 + hard) + hard, veh.v[2] * fw + R[2] * sg * th, chip ? 0.003 + 0.005 * rnd() + 0.006 * rnd() ** 6 : 0.12 + 0.18 * rnd(), chip ? 0.95 : 0.07 + 0.06 * hard, chip ? 8.5 : 5, chip ? 0.75 + 0.4 * rnd() : 1 + 0.7 * rnd(), chip ? 0 : 1.6 + 1.2 * rnd(), chip ? -1 : 0, chip ? 1.5 : 3.6 + rnd(), gy); }
      // Колесо буксує: снігова імла стелиться назад із-під гуми, а в ній рої дрібних сніжинок
      for (let q = times(Math.abs(spin) * 10 * snow * jet * few * (1 + 0.3 * wh), 1.7 + 0.5 * wh); q >= 1; q--) this.emit(w.cx + r() * 0.25, w.cy + 0.06, w.cz + r() * 0.25, veh.v[0] * 0.4 + kx + r() * 1.8, (0.9 + rnd() * 1.6 + Math.min(1.6, slip * 0.16)) * (0.4 + 0.6 * few) + wh * rnd() * 1.6, veh.v[2] * 0.4 + kz + r() * 1.8, 0.14 + rnd() * 0.26, Math.min(0.11, 0.05 + slip * 0.007), 1.3, 1.1 + rnd() * 0.5, 0.95, 0, 2.2, gy);
      for (let q = times(Math.abs(spin) * 44 * Math.max(0, snow * 1.4 - 0.4) * few * (1 + 0.8 * wh), 8 + 5 * wh); q >= 1; q--) this.emit(w.cx + r() * 0.2, w.cy + 0.08, w.cz + r() * 0.2, veh.v[0] * 0.45 + kx * 1.3 + r() * 2.4, (1.4 + rnd() * 2.6) * (0.5 + 0.5 * few) + wh * rnd() * 1.4, veh.v[2] * 0.45 + kz * 1.3 + r() * 2.4, 0.0035 + rnd() * 0.006 + 0.006 * rnd() ** 6, 1, 7, 0.6 + 0.3 * rnd(), 0, -1, 1.6);
      // На асфальті сніжити нічому: гума димить, легко й недовго
      const burn = Math.max(0, Math.hypot(spin * 0.7, w.vlat) - 2.2) * bare * (0.75 + 0.25 * dry); for (let q = times(burn * 10, 3); q >= 1; q--) this.emit(w.cx + r() * 0.3, w.cy + 0.08, w.cz + r() * 0.3, veh.v[0] * 0.22 + kx * 0.25 + r() * 0.7, 0.35 + rnd() * 0.5, veh.v[2] * 0.22 + kz * 0.25 + r() * 0.7, 0.2 + rnd() * 0.2, Math.min(0.15, 0.07 + burn * 0.01), -0.12, 1.0 + rnd() * 0.6, 1.3, 1, 1.5, gy);
    });
    const { p, v, a } = this; for (let i = 0; i < this.n; i++) { const j = i * 4; if (a[j] <= 0) continue; const f = a[j + 1] += dt * this.life[i]; if (f >= 1) { a[j] = 0; continue; } v[j + 1] -= this.g[i] * dt; const d = Math.max(0, 1 - this.drag[i] * dt); for (let k = 0; k < 3; k++) { v[j + k] *= d; p[j + k] += v[j + k] * dt; } const e = (f - 0.3) / 0.7; a[j] = Math.max(0.0011, this.top[i] * Math.min(1, 0.3 + f * 14) * (e > 0 ? 1 - e * e * (3 - 2 * e) : 1)); v[j + 3] += dt * this.grow[i]; if (p[j + 1] < a[j + 3] && this.g[i] > 0) { p[j + 1] = a[j + 3]; v[j + 1] = 0; } }
    for (const k of ['aP', 'aV', 'aA']) this.mesh.geometry.attributes[k].needsUpdate = true;
  }
}
export function makeSky(scene) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uL: { value: 1 }, uT: { value: 0 }, uTown: { value: 0 } }, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); }',
    fragmentShader: `varying vec3 vD; uniform float uL, uT, uTown; float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.0); vec2 p = d.xz / (y + 0.22) + uT * 0.004; float c = n(p * 1.3) * 0.5 + n(p * 3.1) * 0.3 + n(p * 7.0) * 0.2;
        vec3 col = mix(vec3(0.021, 0.027, 0.040), vec3(0.0065, 0.0095, 0.0175), smoothstep(0.0, 0.5, y)) * (0.6 + 0.8 * c);
        float mo = max(dot(d, normalize(vec3(-0.55, 0.5, 0.62))), 0.0); col += vec3(0.05, 0.06, 0.075) * (pow(mo, 14.0) * 0.35 + pow(mo, 160.0) * 0.8) * (0.35 + c);
        col = mix(col, vec3(0.046, 0.036, 0.029) * (0.55 + 0.6 * c), uTown * (1.0 - 0.45 * smoothstep(0.0, 0.7, y))); // заграва міста на низьких хмарах
        gl_FragColor = vec4(col * uL, 1.0); }` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 20), m); s.frustumCulled = false; s.renderOrder = -10; m.depthTest = false; scene.add(s); return m;
}

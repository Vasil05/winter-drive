// Живі відблиски: лак, хром і скло показують справжню вулицю довкола — ліхтарі, вікна, сніг, дорогу під фарами.
// Навколо машини знімаємо маленьку панораму, по одній грані за кадр, а між знімками зсуваємо її в шейдері, тож відблиски пливуть кузовом без ривків.
import * as THREE from 'three';
import { dusky } from './phone.js';

const ORDER = [0, 5, 1, 4, 2, 0, 5, 1, 4, 3]; // боки часто, небо й землю зрідка
export const LIVE = { tLive: { value: null }, uCap: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) }, uLive: { value: 0 }, uGnd: { value: 0 } };
export class Live {
  constructor(renderer, size) {
    this.r = renderer; this.i = 0; this.size = size; const o = { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter };
    this.none = new THREE.WebGLCubeRenderTarget(4, { type: THREE.HalfFloatType }); LIVE.tLive.value = this.none.texture; if (!size) return;
    this.rt = new THREE.WebGLCubeRenderTarget(size, o); this.cube = new THREE.CubeCamera(0.4, 150, this.rt); this.cube.coordinateSystem = renderer.coordinateSystem; this.cube.updateCoordinateSystem(); this.at = new THREE.Vector3(1e9, 0, 0);
  }
  off() { LIVE.uLive.value = 0; this.at.set(1e9, 0, 0); }
  // p — середина машини, gnd — висота землі під нею, wrap(fn) готує сцену: ховає сніжинки, спрощує далечінь
  update(scene, p, gnd, wrap) {
    if (!this.size) return; const r = this.r, all = p.distanceTo(this.at) > 25, was = r.getRenderTarget(), auto = r.shadowMap.autoUpdate; this.at.copy(p); this.cube.position.copy(p); this.cube.updateMatrixWorld(true); LIVE.tLive.value = this.none.texture; r.shadowMap.autoUpdate = false;
    wrap(() => { for (const f of all ? [0, 1, 2, 3, 4, 5] : [ORDER[this.i++ % ORDER.length]]) { this.rt.texture.generateMipmaps = !all || f === 5; LIVE.uCap.value[f].copy(p); r.setRenderTarget(this.rt, f); r.clear(); r.render(scene, this.cube.children[f]); } });
    r.setRenderTarget(was); r.shadowMap.autoUpdate = auto; LIVE.tLive.value = this.rt.texture; LIVE.uLive.value = 1; LIVE.uGnd.value = gnd;
  }
}
// w — точка у світі, d — куди пішов відбитий промінь, lod — розмитість
export const LIVE_GLSL = /* glsl */`
uniform samplerCube tLive; uniform vec3 uCap[6]; uniform float uLive, uGnd;
vec3 live(vec3 w, vec3 d, float lod){ vec3 a = abs(d); int f = a.x >= a.y && a.x >= a.z ? (d.x > 0.0 ? 0 : 1) : a.y >= a.z ? (d.y > 0.0 ? 2 : 3) : (d.z > 0.0 ? 4 : 5);
  float t = d.y < -0.02 ? min(9.0, max(0.06, w.y - uGnd) / -d.y) : 9.0; vec3 c = textureLod(tLive, d * t + w - uCap[f], lod).rgb; c += vec3(0.026, 0.034, 0.050) * (0.35 + smoothstep(-0.1, 0.45, d.y)); return min(c, vec3(12.0))${dusky(' * uTod[6].w')}; } // доданок — слабке світло неба й снігу, щоб силует читався й у темному лісі
vec3 toWorld(vec3 v, mat4 view){ return (vec4(v, 0.0) * view).xyz; }`;
// kind: paint — лак поверх фарби, chrome — дзеркальний метал, rim — матовіший метал, glass — шибки й скло ліхтарів, trim — пластик
const KIND = { paint: [0.075, 0.92, 0.0, 2.1], chrome: [0.62, 0.38, 0.4, 1.7], rim: [0.36, 0.45, 2.2, 1.8], glass: [0.09, 0.9, 0.0, 1.9], trim: [0.04, 0.38, 3.0, 1.6] };
// dirt — вираз GLSL: скільки тут бруду чи снігу, під ними не блищить
export function gloss(s, kind, dirt = '0.0') {
  const [f0, f1, lod, k] = KIND[kind].map((v) => v.toFixed(3)), n = kind === 'paint' || kind === 'glass' ? 'nonPerturbedNormal' : 'normal'; Object.assign(s.uniforms, LIVE);
  if (!s.fragmentShader.includes('samplerCube tLive')) s.fragmentShader = s.fragmentShader.replace('void main() {', LIVE_GLSL + '\nvoid main() {');
  const cap = kind === 'chrome' ? 'outgoingLight /= 1.0 + 3.0 * max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); ' : ''; // ліхтар поруч не заливає хромовану планку білим
  s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `${cap}if (uLive > 0.5) { vec3 lv = normalize(vViewPosition), ln = ${n}; float dk = clamp(${dirt}, 0.0, 1.0), fr = pow(1.0 - saturate(dot(ln, lv)), 5.0), F = (${f0} + ${f1} * fr) * (1.0 - dk);
    vec3 wp = cameraPosition - toWorld(vViewPosition, viewMatrix), rd = toWorld(reflect(-lv, ln), viewMatrix), rc = live(wp, rd, ${lod} + 4.0 * dk) * ${k}${kind === 'chrome' || kind === 'rim' ? ' * mix(diffuseColor.rgb + 0.25, vec3(1.0), 0.4)' : ''};
    ${kind === 'glass' ? 'float al = max(diffuseColor.a, F); outgoingLight = (outgoingLight * diffuseColor.a + rc * F) / max(al, 0.01); diffuseColor.a = al;' : `outgoingLight = outgoingLight * (1.0 - F * ${kind === 'paint' ? '0.8' : '0.6'}) + rc * F;`} }
  #include <opaque_fragment>`);
}
// Металеві лусочки у фарбі: дрібно мерехтять зблизька, здалеку зливаються
export const FLAKES = `{ vec2 fu = vec2(vMp.z + vMp.x * 0.7, vMp.y + vMp.x * 0.45) * 31.0; float ff = 1.0 - smoothstep(0.15, 0.9, length(fwidth(fu)) * 6.0); normal = normalize(normal + (texture2D(tSoil, fu).rgb - 0.5) * 0.30 * ff); }`;

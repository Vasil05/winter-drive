// Стоси картинок для шейдерів: кожен шар — свій матеріал (textures/*.webp роблять tools/bake-*.py з фотосканів Poly Haven, CC0).
import * as THREE from 'three';
import { ASSETS } from './assets.js';

// Рельєф із карти: t — нахил у метрах поверхні uv, осі рахуємо з похідних, тож дотичних у геометрії не треба
export const BUMP = /* glsl */`
vec3 bumped(vec3 n, vec2 t, vec2 uv){ vec3 p = -vViewPosition, q0 = dFdx(p), q1 = dFdy(p); vec2 s0 = dFdx(uv), s1 = dFdy(uv); vec3 a = cross(q1, n), b = cross(n, q0); vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max(dot(T, T), dot(B, B)); float k = d == 0.0 ? 0.0 : inversesqrt(d); return normalize(T * (t.x * k) + B * (t.y * k) + n * sqrt(max(0.05, 1.0 - dot(t, t)))); }`;

export const array = (data, n, layers, srgb) => { const t = new THREE.DataArrayTexture(data, n, n, layers); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
export const flat = (a, layers) => { const d = new Uint8Array(4 * layers); for (let i = 0; i < layers; i++) d.set(a(i), i * 4); return array(d, 1, layers, false); };
// Версія сайту з адреси самого модуля (?v=…, див. index.html): моделі, картинки й звуки беремо тієї самої
export const VER = new URL(import.meta.url).search;
// Важкий файл: адреса з відбитком умісту, тож після оновлення сайту наново вантажиться лише змінене. Поки progress.on, прийняті байти рухають відсотки заставки
export const progress = { on: true, small: false, all: 0, got: 0, tell() {} };
export async function get(url) {
  if (progress.small) { const m = url.replace('textures/', 'textures/m/'); if (m !== url && ASSETS[m]) url = m; }
  const A = ASSETS[url], seen = progress.on && A; let left = seen ? A[0] : 0; progress.all += left;
  const take = (n) => { n = Math.min(n, left); left -= n; progress.got += n; if (n) progress.tell(); };
  const pull = async (cache) => { const r = await fetch(url + (A ? '?h=' + A[1] : VER), { cache }); if (!r.ok) throw new Error(url + ' ' + r.status); if (!seen || !r.body) return r.blob(); const rd = r.body.getReader(), parts = []; for (;;) { const { done, value } = await rd.read(); if (done) return new Blob(parts); parts.push(value); take(value.length); } };
  try { const b = await pull(A ? 'force-cache' : 'default'); return A && b.size !== A[0] ? await pull('reload') : b; } finally { take(left); } // інший розмір: у кеші лежить не той файл
}
const bitmap = async (url, o) => createImageBitmap(await get(url), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY', ...o });

// Пара стосів (колір і рельєф). Якщо якась картинка не прийшла, шар лишається рівним, а гра працює далі
export async function loadLayers(name, count, n, aniso, def = [160, 154, 144, 255]) {
  const A = new Uint8Array(n * n * 4 * count), B = new Uint8Array(n * n * 4 * count), c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true });
  const one = async (url, out, k, d) => {
    try { const im = await bitmap(url); g.clearRect(0, 0, n, n); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, n, n); out.set(g.getImageData(0, 0, n, n).data, k * n * n * 4); im.close(); }
    catch (e) { console.warn(e); for (let i = k * n * n * 4; i < (k + 1) * n * n * 4; i += 4) out.set(d, i); }
  };
  await Promise.all(Array.from({ length: count }, (_, k) => [one(`textures/${name}-${k}.webp`, A, k, def), one(`textures/${name}-${k}-n.webp`, B, k, [128, 128, 128, 255])]).flat());
  const a = array(A, n, count, true), b = array(B, n, count, false); a.anisotropy = aniso; b.anisotropy = Math.min(aniso, 4); return [a, b];
}
// Одна картинка; size зменшує її для простої графіки
export async function loadImage(url, { size, srgb = false, normal = false, aniso = 8, def = [128, 128, 128, 255], clamp = false } = {}) {
  let t; try { const im = await bitmap(url, size ? { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' } : {}); if (normal) { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const d = new Uint8Array(g.getImageData(0, 0, c.width, c.height).data.buffer); for (let i = 0; i < d.length; i += 4) { const x = d[i] / 127.5 - 1, y = d[i + 1] / 127.5 - 1; d[i + 2] = 127.5 + 127.5 * Math.sqrt(Math.max(0.02, 1 - x * x - y * y)); } t = new THREE.DataTexture(d, c.width, c.height); } // у файлі в B лежить висота, а three чекає там z
    else { t = new THREE.Texture(im); t.flipY = false; } }
  catch (e) { console.warn(e); t = new THREE.DataTexture(new Uint8Array(def), 1, 1); }
  t.wrapS = t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}

// Вирізана гілка: колір із прозорістю в одній картинці, нормаль у другій (у файлах прозорість лежить у B карти нормалей)
export async function loadCut(name, w, h, aniso = 8) {
  const px = async (url) => { const im = await bitmap(url), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, h); im.close(); return new Uint8Array(g.getImageData(0, 0, w, h).data.buffer); };
  let A, B; try { [A, B] = await Promise.all([px(`textures/${name}.webp`), px(`textures/${name}-n.webp`)]); for (let i = 0; i < A.length; i += 4) { A[i + 3] = B[i + 2]; B[i + 2] = 255; } } catch (e) { console.warn(e); w = h = 1; A = new Uint8Array([40, 52, 40, 255]); B = new Uint8Array([128, 128, 255, 255]); }
  return [A, B].map((d, i) => { const t = new THREE.DataTexture(d, w, h); if (!i) t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = i ? 2 : aniso; t.needsUpdate = true; return t; });
}

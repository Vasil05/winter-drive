// Стискає GLB для вебу, не чіпаючи імен деталей: node pack-car.mjs вхід.glb вихід.glb [e39|e36]
// RENAME=1 — для моделей із назвами на батьківських вузлах (Audi RS2). MESHOPT=1 — ще й щільно пакує сітку (удвічі легше, розпаковує сам завантажувач three.js)
// Потрібно: npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp
import { NodeIO, PropertyType as T } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, quantize, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { dial, patch, cut } from './dials.mjs';
await MeshoptEncoder.ready;
const [, , src, dst, fix] = process.argv, io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }), doc = await io.read(src);
// Модель, де справжні назви лежать на батьківському вузлі, а в матеріалів є хвіст .001: зводимо до назв, які розуміє src/car.js
if (process.env.RENAME) {
  for (const n of doc.getRoot().listNodes()) { if (!n.getMesh()) continue; const p = n.getParentNode()?.getName() ?? ''; if (/_(mid|max)_/.test(p)) { n.setMesh(null); continue; } n.setName(/TYRE/.test(p) ? 'wheel_wheel_tire' : /wheel_inner_rim/.test(p) ? 'wheel_rim_' + n.getMesh().listPrimitives()[0].getMaterial().getName() : p.replace(/ #.*/, '')); }
  for (const m of doc.getRoot().listMaterials()) { const k = /mm_tyre/.test(m.getName()) ? 'tire' : m.getName().replace(/\.\d+$/, ''); m.setName(k); }
}
// Спідометр американської версії показує милі: малюємо європейський, у км/год
const DIALS = {
  e39: { size: 1024, put: (up) => [[dial({ r: 188, a0: 49.5, k: 0.868, max: 300, big: 20, small: 10, face: '#242a31', tick: 0.11, tr: 0.95, lr: 0.70, font: 0.145, w: 0.04, half: 0.5, squeeze: 0.88, text: [['km/h', 0, 0.72, 0.1]] }), 576 - 188, 202 - 188], cut(up, 542, 276, 72, 34).then((b) => [b, 542, 276])] },
}[fix];
// Ліхтарі рестайлінгового E39: у червоному склі світяться довгі смужки. Прозорі вікна поворотів і заднього ходу не мають червоніти разом із ними
if (fix === 'e39') {
  const M = doc.getRoot().listMaterials(), red = M.find((m) => m.getName() === 'detail_glass_red').getBaseColorTexture(); for (const m of M) if (m.getName() === 'lights_glass') m.setName('detail_glass_clear');
  const bars = [512, 533, 554].map((y) => `<rect x="150" y="${y}" width="${560 - (y - 512) * 0.4}" height="11" rx="5" fill="#ff2a14"/>`).join(''), svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><filter id="b"><feGaussianBlur stdDeviation="5"/></filter><g filter="url(#b)" opacity="0.8">${bars}</g>${bars}</svg>`);
  const im = await patch(red.getImage(), 1024, () => [[svg, 0, 0]]); for (const t of new Set(M.map((m) => m.getBaseColorTexture()))) if (t && t.getImage() && Buffer.compare(Buffer.from(t.getImage()), Buffer.from(red.getImage())) === 0 && t !== red) t.setImage(im).setMimeType('image/png'); red.setImage(im).setMimeType('image/png');
}
// Значок E36: чорна підкладка й кольоровий кружок лежать в одній площині одним прозорим шматком, і підкладка його закривала. Робимо її суцільною, а кружок піднімаємо на 1,5 мм
if (fix === 'e36') {
  const black = doc.getRoot().listMaterials().find((m) => m.getName() === 'black');
  for (const n of doc.getRoot().listNodes()) for (const p of n.getMesh()?.listPrimitives() ?? []) {
    if (p.getMaterial().getName() !== 'emblem') continue; const uv = p.getAttribute('TEXCOORD_0'), P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), I = [...(p.getIndices()?.getArray() ?? Array(P.getCount()).keys())], t = [], q = [], w = [], up = 0.0015 / n.getWorldScale()[0];
    const base = (i) => { uv.getElement(i, t); return t[0] < 0.03 && t[1] > 0.98; }, keep = [], cut = []; for (let i = 0; i < I.length; i += 3) (base(I[i]) ? cut : keep).push(I[i], I[i + 1], I[i + 2]); if (!cut.length) continue;
    for (let i = 0; i < P.getCount(); i++) { uv.getElement(i, t); if (t[0] > 0.89 && t[0] < 0.96 && t[1] > 0.51 && t[1] < 0.58) { P.getElement(i, q); N.getElement(i, w); P.setElement(i, q.map((v, k) => v + w[k] * up)); } }
    const idx = (a) => doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(a)).setBuffer(doc.getRoot().listBuffers()[0]); p.setIndices(idx(keep)); n.getMesh().addPrimitive(p.clone().setIndices(idx(cut)).setMaterial(black));
  }
}
await doc.transform(dedup({ propertyTypes: [T.ACCESSOR, T.TEXTURE] }));
if (DIALS) { const t = doc.getRoot().listMaterials().find((m) => m.getName() === 'gauge_emissive').getBaseColorTexture(); t.setImage(await patch(t.getImage(), DIALS.size, DIALS.put)).setMimeType('image/png'); }
await doc.transform(weld(), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 86 }), prune({ keepAttributes: true }), process.env.MESHOPT ? meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeTexcoord: 14, quantizeNormal: 10 }) : quantize({ quantizePosition: 14, quantizeTexcoord: 14 }));
await io.write(dst, doc);

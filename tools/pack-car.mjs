// Стискає GLB для вебу, не чіпаючи імен деталей: node pack-car.mjs вхід.glb вихід.glb
// RENAME=1 — для моделей із назвами на батьківських вузлах (Audi RS2)
// Потрібно: npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions sharp
import { NodeIO, PropertyType as T } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, quantize, textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';
const [, , src, dst] = process.argv, io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(src);
// Модель, де справжні назви лежать на батьківському вузлі, а в матеріалів є хвіст .001: зводимо до назв, які розуміє src/car.js
if (process.env.RENAME) {
  for (const n of doc.getRoot().listNodes()) { if (!n.getMesh()) continue; const p = n.getParentNode()?.getName() ?? ''; if (/_(mid|max)_/.test(p)) { n.setMesh(null); continue; } n.setName(/TYRE/.test(p) ? 'wheel_wheel_tire' : /wheel_inner_rim/.test(p) ? 'wheel_rim_' + n.getMesh().listPrimitives()[0].getMaterial().getName() : p.replace(/ #.*/, '')); }
  for (const m of doc.getRoot().listMaterials()) { const k = /mm_tyre/.test(m.getName()) ? 'tire' : m.getName().replace(/\.\d+$/, ''); m.setName(k); }
}
await doc.transform(dedup({ propertyTypes: [T.ACCESSOR, T.TEXTURE] }), weld(), quantize({ quantizePosition: 14, quantizeTexcoord: 14 }), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 86 }), prune({ keepAttributes: true }));
await io.write(dst, doc);

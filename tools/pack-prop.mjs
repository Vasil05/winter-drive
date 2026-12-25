// Готує нерухомий предмет для узбіччя: лишає тільки колір, стискає текстури, геометрію й розгортку.
// node pack-prop.mjs вхід.glb вихід.glb [розмір текстур]; залежності ті самі, що й у pack-car.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, flatten, join, quantize, textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';
const [, , src, dst, size = 1024] = process.argv, io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(src);
for (const m of doc.getRoot().listMaterials()) m.setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null).setEmissiveTexture(null).setMetallicFactor(0).setRoughnessFactor(1);
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) p.setAttribute('TANGENT', null);
await doc.transform(prune(), dedup(), flatten(), join(), weld(), quantize({ quantizePosition: 14, quantizeTexcoord: 14 }), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 82, resize: [+size, +size] }), prune());
await io.write(dst, doc);

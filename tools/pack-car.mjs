// Стискає GLB для вебу, не чіпаючи імен деталей: node pack-car.mjs вхід.glb вихід.glb
// Потрібно: npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions sharp
import { NodeIO, PropertyType as T } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, quantize, textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';
const [, , src, dst] = process.argv, io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(src);
await doc.transform(dedup({ propertyTypes: [T.ACCESSOR, T.TEXTURE] }), weld(), quantize({ quantizePosition: 14, quantizeTexcoord: 14 }), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 86 }), prune({ keepAttributes: true }));
await io.write(dst, doc);

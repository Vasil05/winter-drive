// Audi S4 у моделі американська, зі шкалою в милях: малюємо замість неї кілометрову. node tools/dial-s4.mjs cars/audi-s4-b5.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { dial, patch, cut } from './dials.mjs';
const f = process.argv[2]; await MeshoptDecoder.ready; await MeshoptEncoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder }), d = await io.read(f);
const x = 840.6, y = 352.2, r = 184, t = d.getRoot().listMaterials().find((m) => m.getName() === 'gauge_emissive').getBaseColorTexture();
const svg = dial({ r, a0: 47.8, k: 270 / 280, max: 280, big: 20, small: 10, face: '#050506', ink: '#f2f2ee', font: 0.16, tick: 0.075, tr: 0.965, lr: 0.755, w: 0.03, half: 1, squeeze: 0.86, weight: 700, text: [['km/h', 0.44, 0.31, 0.105]] });
const logo = [808, 398, 78, 50]; // значок S4 лишається той самий
t.setImage(await sharp(await patch(t.getImage(), 1024, (up) => [[svg, x - r, y - r], [cut(up, ...logo), logo[0], logo[1]]])).webp({ quality: 90 }).toBuffer()).setMimeType('image/webp'); await io.write(f, d);

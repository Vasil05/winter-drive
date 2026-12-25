// Робить із моделі гравця дві полегшені: для машин у потоці й припаркованих. node pack-traffic.mjs вхід.glb вихід.glb
// Потрібно: npm i @gltf-transform/core @gltf-transform/extensions meshoptimizer sharp
// Колір кожної вершини береться з текстури, вид поверхні лягає в атрибут _KIND: 0 матове, 1 фарба, 2 скло, 3 хром, 4 фара, 5 задній ліхтар; +10 — деталь колеса, вона крутиться.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier as S } from 'meshoptimizer';
import sharp from 'sharp';
const [, , src, dst] = process.argv, ERR = +(process.env.ERR ?? 0.0015), FAR = +(process.env.FAR ?? 5.7), PAINT = +(process.env.PAINT ?? 0.13), NW = +(process.env.NW ?? 0.02), // похибка у частках довжини машини
  io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(src); await S.ready;
const EXT = /lod0|cockpit_(hood|mirror|glass)|wheel_/i, SKIP = /undercarriage|_misc|rotor|caliper|frame|interior|defrost|steering|exhaust|emblem|badge|stitching|trunk_(black|chrome)/i, tex = new Map(), groups = {};
const kindOf = (n) => (/window|mirror/.test(n) ? 2 : /head_light/.test(n) ? 4 : /tail_light|glass_red|lights_glass/.test(n) ? 5 : /^body/.test(n) ? 1 : /chrome|reflector|(^|_)rim|^material|trim_steel/.test(n) ? 3 : 0);
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue; const nm = node.getName() + ' ' + (node.getParentNode()?.getName() ?? ''); if (!EXT.test(nm) || SKIP.test(nm)) continue; const M = node.getWorldMatrix();
  for (const p of mesh.listPrimitives()) {
    const m = p.getMaterial(), n = m?.getName() ?? '', k = kindOf(n); if (/^glass$|glass_clear|glass_amber|bottom/.test(n)) continue;
    const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), I = p.getIndices(), f = m?.getBaseColorFactor() ?? [1, 1, 1, 1], t = m?.getBaseColorTexture(); let img = null;
    if (t) { if (!tex.has(t)) tex.set(t, await sharp(Buffer.from(t.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true })); img = tex.get(t); }
    const g = groups[k + (/wheel_/i.test(nm) ? 10 : 0)] ??= { pos: [], nor: [], col: [], idx: [] }, base = g.pos.length / 3, v = [0, 0, 0], q = [0, 0, 0], u = [0, 0];
    for (let i = 0; i < P.getCount(); i++) {
      P.getElement(i, v); N.getElement(i, q); g.pos.push(M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]);
      const w = [M[0] * q[0] + M[4] * q[1] + M[8] * q[2], M[1] * q[0] + M[5] * q[1] + M[9] * q[2], M[2] * q[0] + M[6] * q[1] + M[10] * q[2]], l = 1 / (Math.hypot(...w) || 1); g.nor.push(...w.map((x) => x * l));
      let c = f.slice(0, 3); if (img && U) { U.getElement(i, u); const { width: W, height: H, channels: C } = img.info, x = Math.min(W - 1, Math.floor((u[0] - Math.floor(u[0])) * W)), y = Math.min(H - 1, Math.floor((u[1] - Math.floor(u[1])) * H)), o = (y * W + x) * C; c = c.map((a, j) => a * Math.pow(img.data[o + Math.min(j, C - 1)] / 255, 2.2)); }
      if (n === 'tire' && !/bokaroo/.test(src)) c = [0.018, 0.018, 0.02]; if (k === 1) c = [1, 1, 1]; if (k === 2) c = [0.01, 0.013, 0.017]; if (k === 3) c = [0.42, 0.43, 0.45]; g.col.push(...c);
    }
    for (let i = 0, c = I ? I.getCount() : P.getCount(); i < c; i++) g.idx.push(base + (I ? I.getScalar(i) : i));
  }
}
// колеса на землю, середина між осями в нуль
let y0 = 1e9, zf = -1e9, zr = 1e9; for (const node of doc.getRoot().listNodes()) if (/tire/.test(node.getName()) && node.getMesh()) for (const p of node.getMesh().listPrimitives()) if (p.getMaterial()?.getName() === 'tire') { const M = node.getWorldMatrix(), P = p.getAttribute('POSITION'), v = [0, 0, 0]; for (let i = 0; i < P.getCount(); i++) { P.getElement(i, v); const y = M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], z = M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]; y0 = Math.min(y0, y); zf = Math.max(zf, z); zr = Math.min(zr, z); } }
const out = new Document(), buf = out.createBuffer(), scene = out.createScene();
for (const name of ['near', 'far']) {
  const A = { p: [], n: [], c: [], k: [], i: [] };
  for (const [k, g] of Object.entries(groups)) {
    const pos = new Float32Array(g.pos), idx = new Uint32Array(g.idx), remap = new Map(); let W = new Uint32Array(idx.length); // зварюємо за положенням, щоб поверхня спрощувалась як суцільна
    idx.forEach((v, j) => { const key = [0, 1, 2].map((q) => pos[v * 3 + q].toFixed(4)).join() + (name === 'near' ? '|' + [0, 1, 2].map((q) => g.nor[v * 3 + q].toFixed(1)) : ''); if (!remap.has(key)) remap.set(key, v); W[j] = remap.get(key); });
    { // двобічні стінки й зайві вироджені трикутники заважають спрощенню: лишаємо одну сторону, ту, що назовні
      const seen = new Map(), P3 = (v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]; for (let t = 0; t < W.length; t += 3) { const [a, b, c] = [W[t], W[t + 1], W[t + 2]]; if (a === b || b === c || a === c) continue; const [A1, B1, C1] = [P3(a), P3(b), P3(c)], e = B1.map((x, i) => x - A1[i]), f = C1.map((x, i) => x - A1[i]), nx = e[1] * f[2] - e[2] * f[1], ny = e[2] * f[0] - e[0] * f[2], nz = e[0] * f[1] - e[1] * f[0], out = nx * A1[0] + ny * (A1[1] - 0.6) + nz * A1[2] * 0.4, key = [a, b, c].sort((x, y) => x - y).join(), o = seen.get(key); if (!o || o.out < out) seen.set(key, { out, v: [a, b, c] }); }
      W = new Uint32Array([...seen.values()].flatMap((x) => x.v)); if (process.env.LOG) console.log(name, k, idx.length / 3, '→', W.length / 3); }
    const goal = Math.min(60, W.length), soft = name === 'near' && (k === '1' || k === '2') ? ['Prune'] : ['Prune', 'Permissive']; // скільки лишиться, вирішує дозволена похибка
    // зблизька бережемо й нормалі, бо за ними лягає сніг: інакше край багажника стає зубчастим
    const [r] = name === 'near' ? S.simplifyWithAttributes(W, pos, 3, new Float32Array(g.nor), 3, [NW, NW, NW], null, goal, k === '1' ? ERR * PAINT : ERR, soft) : S.simplify(W, pos, 3, goal, ERR * FAR, soft);
    // нормалі: власні, але розбиті там, де злам понад 40°
    for (let t = 0; t < r.length; t += 3) { const v = [r[t], r[t + 1], r[t + 2]], e = (a, b) => [0, 1, 2].map((q) => pos[b * 3 + q] - pos[a * 3 + q]), a = e(v[0], v[1]), b = e(v[0], v[2]), f = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...f); if (l < 1e-9) continue;
      for (const x of v) { let n = g.nor.slice(x * 3, x * 3 + 3); if ((n[0] * f[0] + n[1] * f[1] + n[2] * f[2]) / l < 0.72) n = f.map((q) => q / l); const key = [x, k, ...n.map((q) => q.toFixed(1))].join(); A.map ??= new Map(); let id = A.map.get(key); if (id === undefined) { id = A.p.length / 3; A.map.set(key, id); A.p.push(pos[x * 3], pos[x * 3 + 1] - y0, pos[x * 3 + 2] - (zf + zr) / 2); A.n.push(...n); A.c.push(...g.col.slice(x * 3, x * 3 + 3)); A.k.push(+k); } A.i.push(id); } }
  }
  const acc = (type, arr, norm = false) => out.createAccessor().setType(type).setArray(arr).setNormalized(norm).setBuffer(buf);
  const prim = out.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array(A.p))).setAttribute('NORMAL', acc('VEC3', new Int8Array(A.n.map((x) => Math.round(x * 127))), true)).setAttribute('COLOR_0', acc('VEC3', new Uint8Array(A.c.map((x) => Math.round(Math.min(1, x) * 255))), true)).setAttribute('_KIND', acc('SCALAR', new Uint8Array(A.k))).setIndices(acc('SCALAR', new Uint16Array(A.i)));
  if (A.p.length / 3 > 65535) throw new Error('забагато вершин'); scene.addChild(out.createNode(name).setMesh(out.createMesh(name).addPrimitive(prim))); console.log(dst, name, A.i.length / 3, 'трикутників', A.p.length / 3, 'вершин');
}
await io.write(dst, out);

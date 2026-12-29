// Дрібна сітка снігу навколо машини: вали, колії й розриті замети тут м'які, без граней. Далі лишається звичайна сітка (world.js).
// Звичайна сітка поділена на блоки приблизно 3×4 м. Блок поруч із машиною отримує свою густу копію, а в самій сітці ці клітинки гаснуть.
// Кожна вершина копії знає і висоту звичайної сітки, і справжню (aD); шейдер плавно переходить від однієї до другої за відстанню до машини,
// тому на межі копія лежить точно на звичайних трикутниках: ні щілин, ні стрибків.
// Блоки лежать по PAGE штук в окремих невеликих буферах: колеса щокадру міняють сніг, а браузер (надто Safari) заради кількох чисел може копіювати весь буфер.
// Тому один великий спільний буфер гальмував. До того ж сторінку, якої не видно, відеокарта не малює зовсім.
import * as THREE from 'three';
import { untouched, softTrace, isFresh } from './road.js';
import { clamp } from './noise.js';
import { PHONE } from './phone.js';

const STEP = PHONE ? 0.24 : 0.16, VMAX = 1024, IMAX = 6 * 31 * 31, FADE = 3, PAGE = 4; // VMAX, IMAX — найбільше вершин та індексів у блоці
const FS = 9, FD = 14; // чисел на вершину: незмінні (aP, aM, aL) і ті, що міняються від коліс (місце, aD, нормаль, aS)
export class Patch {
  constructor(scene, material, reach) {
    this.reach = reach; this.on = new Map(); this.r = 0; this.job = null; this.spent = 0; this.U = material.userData.uNear.value; if (!reach) return;
    const side = 2 * reach + 5, n = this.slots = Math.ceil(side * side / (PHONE ? 9 : 8) / PAGE) * PAGE; this.o = new THREE.Vector3();
    this.pages = Array.from({ length: n / PAGE }, () => {
      const buf = (k) => new THREE.InterleavedBuffer(new Float32Array(PAGE * VMAX * k), k).setUsage(THREE.DynamicDrawUsage), S = buf(FS), D = buf(FD), geo = new THREE.BufferGeometry(), at = (name, b, size, off) => geo.setAttribute(name, new THREE.InterleavedBufferAttribute(b, size, off));
      at('position', D, 3, 0); at('aD', D, 4, 3); at('normal', D, 3, 7); at('aS', D, 4, 10); at('aP', S, 4, 0); at('aM', S, 4, 4); at('aL', S, 1, 8);
      const I = new THREE.BufferAttribute(new Uint32Array(PAGE * IMAX), 1).setUsage(THREE.DynamicDrawUsage); geo.setIndex(I); geo.setDrawRange(0, 0); geo.boundingSphere = new THREE.Sphere();
      const mesh = new THREE.Mesh(geo, material); mesh.receiveShadow = true; mesh.visible = false; scene.add(mesh); return { S, D, I, geo, mesh, free: Array.from({ length: PAGE }, (_, i) => PAGE - 1 - i), on: new Set() };
    });
  }
  // Блоки відрізка: які ряди й стовпчики сітки, де середина й наскільки великий
  blocks(c) {
    const T = c.ter; if (T.blk) return T.blk; if (c.p && [0, 0.5, 1].some((f) => c.p.tun[Math.min(c.p.n - 1, Math.round((c.i + f) * c.p.cl / c.p.ds))])) return T.blk = []; const { X, Y, Z, D, rows, nu, st, step, k0, k1 } = T, L = T.blk = [], wide = 4.2, off = step > 1, lim = c.p ? 46.01 : off ? 127.01 : 82.01, U = T.U;
    const nr = Math.max(1, Math.round(3 / st / step)) * step; let k = 0; while (k < nu - 1) {
      let e = k, cols = 0; do { cols += Math.max(1, Math.ceil((U[e + 1] - U[e]) / STEP - 0.05)); e++; } while (e < nu - 1 && !(off && (e === k0 || e === k1)) && U[e] - U[k] < wide && cols + Math.ceil((U[e + 1] - U[e]) / STEP) < 30);
      const inner = !off || k >= k0 && e <= k1; if (Math.abs(U[k]) < lim && Math.abs(U[e]) < lim) for (let j = 0; j < rows - 1; j += nr) {
        const j1 = Math.min(rows - 1, j + nr), a = (j + 1) * nu + k, b = (j1 + 1) * nu + e, a1 = (j + 1) * nu + e, b1 = (j1 + 1) * nu + k; let seen = false; for (let q = a; q <= b1 && !seen; q += nu) for (let i = 0; i <= e - k; i++) if (D[q + i] < 0.4) { seen = true; break; } if (!seen) continue; // тут видно лише чужу сітку
        const x = (X[a] + X[b] + X[a1] + X[b1]) / 4, z = (Z[a] + Z[b] + Z[a1] + Z[b1]) / 4; L.push({ c, T, j0: j, j1, k0: k, k1: e, js: inner ? 1 : step, x, z, r: Math.max(Math.hypot(X[a] - x, Z[a] - z), Math.hypot(X[b] - x, Z[b] - z), Math.hypot(X[a1] - x, Z[a1] - z), Math.hypot(X[b1] - x, Z[b1] - z)), slot: -1 });
      } k = e;
    } return L;
  }
  // Щокадру: добудувати найближчі блоки (не довше ms), прибрати далекі, пересунути межу переходу
  // На 30 км/год густа сітка повна, до 60 її немає: на ходу граней не видно, а час потрібен дорозі попереду
  update(chunks, x, z, vx, vz, dt, ms, force) {
    if (!this.reach) return; const sp = Math.hypot(vx, vz), R = this.reach * clamp((17 - sp) / 8, 0, 1), t0 = performance.now(), fx = x + vx * 0.3, fz = z + vz * 0.3;
    if (this.on.size && Math.hypot(x - this.o.x, z - this.o.z) > 400) this.shift(x, z);
    for (const b of this.on.values()) if (b.dead || b.T !== b.c.ter || Math.hypot(b.x - x, b.z - z) - b.r > R + 2.5) this.drop(b);
    if (this.job && (this.job.b.dead || this.job.b.T !== this.job.b.c.ter)) { this.job.b.pg.free.push(this.job.b.slot); this.job = null; }
    if (R > 2) for (;;) {
      if (!this.job) { let best, bd = 1e9; for (const c of this.near(chunks, x, z)) for (const b of this.blocks(c)) { if (b.slot >= 0 || Math.hypot(b.x - x, b.z - z) - b.r > R) continue; const f = Math.hypot(b.x - fx, b.z - fz) - b.r; if (f < bd) { bd = f; best = b; } }
        const pg = best && this.page(best); if (!pg) break; if (!this.on.size) this.shift(x, z); best.pg = pg; best.slot = pg.free.pop(); this.job = { b: best, it: this.build(best) }; }
      let s; do s = this.job.it.next(); while (!s.done && (force || performance.now() - t0 < ms)); if (!s.done) break;
      const b = this.job.b; this.job = null; this.on.set(b, b); b.pg.on.add(b); this.bound(b.pg); this.hide(b, true); if (!force && performance.now() - t0 >= ms) break;
    }
    this.spent = force ? 0 : performance.now() - t0; let to = R; for (const c of this.near(chunks, x, z)) for (const b of this.blocks(c)) if (!this.on.has(b)) to = Math.min(to, Math.max(0, Math.hypot(b.x - x, b.z - z) - b.r)); // далі за перший незбудований блок копії не видно
    this.r = force ? to : Math.min(to, this.r + dt * 9); this.U.set(x, z, Math.max(0, this.r - FADE), Math.max(0.01, this.r));
  }
  *near(chunks, x, z) { for (const c of chunks.values()) if (c.ter && Math.abs(c.cz - z) < 75 && (!c.p || c.fine && Math.abs(c.cx - x) < 75)) yield c; }
  // Числа в буфері рахуємо від місця сітки, щоб не втрачати точності далеко від нуля
  shift(x, z) {
    const o = this.o, dx = Math.round(x) - o.x, dz = Math.round(z) - o.z; if (!dx && !dz) return; o.x += dx; o.z += dz;
    for (const g of this.pages) { const A = g.D.array; for (let i = 0; i < A.length; i += FD) { A[i] -= dx; A[i + 2] -= dz; } g.D.addUpdateRange(0, A.length); g.D.needsUpdate = true; g.mesh.position.copy(o); g.mesh.updateMatrix(); g.mesh.updateMatrixWorld(true); this.bound(g); }
  }
  // Сторінка для нового блока: та, де вже лежать його сусіди, щоб разом і зникали з очей
  page(b) { let best = null, bd = 1e9; for (const g of this.pages) { if (!g.free.length) continue; let d = 7; if (g.on.size) { d = 0; for (const q of g.on) d = Math.max(d, Math.hypot(q.x - b.x, q.z - b.z)); } if (d < bd) { bd = d; best = g; } } return best; }
  // Куля навколо блоків сторінки: за нею three вирішує, чи її видно
  bound(g) {
    g.mesh.visible = g.on.size > 0; if (!g.on.size) return; let x = 0, z = 0, lo = 1e9, hi = -1e9, r = 0; for (const b of g.on) { x += b.x / g.on.size; z += b.z / g.on.size; lo = Math.min(lo, b.lo); hi = Math.max(hi, b.hi); } for (const b of g.on) r = Math.max(r, Math.hypot(b.x - x, b.z - z) + b.r);
    g.geo.boundingSphere.set(new THREE.Vector3(x - this.o.x, (lo + hi) / 2, z - this.o.z), Math.hypot(r, (hi - lo) / 2) + 1);
  }
  touch(A, a, n) { A.addUpdateRange(a, n); A.needsUpdate = true; }
  // Погасити клітинки звичайної сітки під блоком або повернути їх
  hide(b, on) {
    const { T, c } = b, { nu, rows, k0, k1, step } = T, full = T.full, off = step > 1; let I = T.own; if (!I) { if (!on) return; I = T.own = new THREE.BufferAttribute(full.array.slice(), 1).setUsage(THREE.DynamicDrawUsage); T.geo.setIndex(I); }
    const A = I.array, F = full.array, inner = b.js === 1, w = off ? inner ? k1 - k0 : nu - 1 - (k1 - k0) : nu - 1, at0 = inner ? 0 : (rows - 1) * (k1 - k0), col = off ? inner ? b.k0 - k0 : b.k0 < k0 ? b.k0 : b.k0 - (k1 - k0) : b.k0, n = (b.k1 - b.k0) * 6;
    for (let j = b.j0; j < b.j1; j += b.js) { const q = (at0 + j / b.js * w + col) * 6; if (on) A.fill(0, q, q + n); else for (let i = q; i < q + n; i++) A[i] = F[i]; this.touch(I, q, n); }
  }
  drop(b) { this.on.delete(b); const g = b.pg, s = b.slot * IMAX, I = g.I; g.on.delete(b); this.bound(g); I.array.fill(0, s, s + b.ni); this.touch(I, s, b.ni); g.free.push(b.slot); b.slot = -1; b.G = null; if (!b.dead && b.T === b.c.ter) this.hide(b, false); }
  // Відрізок зникає або змінює сітку: його блоки більше не потрібні
  forget(T) { if (T.blk) for (const b of T.blk) { b.dead = true; if (this.on.has(b)) this.drop(b); } if (T.own) { T.own = null; } }
  *build(b) {
    const { T, j0, j1, k0, k1, js } = b, { X, Y, Z, D, nu, st, U } = T, c = b.c, ga = T.geo.attributes, P = ga.aP.array, M = ga.aM.array, L = ga.aL.array, fr = Math.max(1, Math.ceil(st * js / STEP - 0.05));
    // Рядки й стовпчики копії: [клітинка сітки, частка в ній]; по одному зайвому з кожного боку, для нормалей
    const J = [], K = []; for (let j = j0; j < j1; j += js) for (let i = 0; i < fr; i++) J.push(j, i / fr); J.push(j1 - js, 1); J.unshift(j0 - js < -1 ? j0 : j0 - js, j0 - js < -1 ? -1 / fr : 1 - 1 / fr); J.push(j1 + js > T.rows ? j1 - js : j1, j1 + js > T.rows ? 1 + 1 / fr : 1 / fr);
    for (let k = k0; k < k1; k++) { const f = Math.max(1, Math.ceil((U[k + 1] - U[k]) / STEP - 0.05)); for (let i = 0; i < f; i++) K.push(k, i / f); } K.push(k1 - 1, 1); const e = 0.6 * STEP; K.unshift(k0 ? k0 - 1 : 0, k0 ? 1 - Math.min(1, e / (U[k0] - U[k0 - 1])) : -0.1); K.push(k1 < nu - 1 ? k1 : k1 - 1, k1 < nu - 1 ? Math.min(1, e / (U[k1 + 1] - U[k1])) : 1.1);
    const nj = J.length / 2, nk = K.length / 2, rj = nj - 2, rk = nk - 2, n = nj * nk, G = b.G = { nj, nk, x: new Float32Array(n), z: new Float32Array(n), h: new Float32Array(n), y: new Float32Array(n), cell: new Int32Array(n), f: new Float32Array(n), g: new Float32Array(n) }, o = {}, A = b.pg.S.array, s0 = b.slot * VMAX;
    b.nv = rj * rk; for (let q = 0, m = 0; q < nj; q++) { const j = J[2 * q], t = J[2 * q + 1]; if (q % 2) yield;
      for (let p = 0; p < nk; p++, m++) { const k = K[2 * p], s = K[2 * p + 1], a = (j + 1) * nu + k, i1 = a + js * nu, i2 = a + 1, i3 = i1 + 1, up = t + s <= 1, wa = up ? 1 - t - s : 0, w1 = up ? t : 1 - s, w2 = up ? s : 1 - t, w3 = up ? 0 : t + s - 1; // трикутники ті самі, що малює звичайна сітка
        const x = X[a] * wa + X[i1] * w1 + X[i2] * w2 + X[i3] * w3, z = Z[a] * wa + Z[i1] * w1 + Z[i2] * w2 + Z[i3] * w3; G.x[m] = x; G.z[m] = z; G.cell[m] = a; G.f[m] = t; G.g[m] = s; G.h[m] = untouched(x, z, o).h;
        if (q && p && q <= rj && p <= rk) { const v = (s0 + (q - 1) * rk + p - 1) * FS, d = nu, c0 = a - d, c1 = i1 - d, c2 = i2 - d, c3 = i3 - d, mix = (B, w, at) => { for (let i = 0; i < w; i++) A[at + i] = B[c0 * w + i] * wa + B[c1 * w + i] * w1 + B[c2 * w + i] * w2 + B[c3 * w + i] * w3; }; mix(P, 4, v); mix(M, 4, v + 4); A[v + 8] = L[c0] * wa + L[c1] * w1 + L[c2] * w2 + L[c3] * w3; } } }
    yield; b.lo = 1e9; b.hi = -1e9; for (const h of G.h) { if (h < b.lo) b.lo = h; if (h > b.hi) b.hi = h; } this.pour(b, 0, nj - 1, 0, nk - 1); yield; const I = b.pg.I, geo = b.pg.geo, i0 = b.slot * IMAX; b.ni = (rj - 1) * (rk - 1) * 6; let i = i0; for (let q = 0; q < rj - 1; q++) for (let p = 0; p < rk - 1; p++) { const a = s0 + q * rk + p, d = a + rk; I.array[i++] = a; I.array[i++] = d; I.array[i++] = a + 1; I.array[i++] = a + 1; I.array[i++] = d; I.array[i++] = d + 1; }
    this.touch(I, i0, b.ni); this.touch(b.pg.S, s0 * FS, b.nv * FS); geo.setDrawRange(0, Math.max(geo.drawRange.count, i0 + b.ni));
  }
  // Висоти з теперішніми слідами в рядках q0..q1 і стовпчиках p0..p1
  pour(b, q0, q1, p0, p1) {
    const { T, G, js } = b, { Y, D, nu } = T, A = b.pg.D.array, { nj, nk } = G, rk = nk - 2, s0 = b.slot * VMAX, ox = this.o.x, oz = this.o.z, S = T.geo.attributes.aS.array, N = T.geo.attributes.normal.array;
    for (let q = q0; q <= q1; q++) for (let p = p0, m = q * nk + p0; p <= p1; p++, m++) { const c = softTrace(G.x[m], G.z[m]); G.y[m] = G.h[m] - c.cut; if (q && p && q <= nj - 2 && p <= rk) A[(s0 + (q - 1) * rk + p - 1) * FD + 6] = -1 - Math.min(1, Math.max(c.pack, c.cut * 1.6, 0)); }
    const r0 = Math.max(1, q0 - 1), r1 = Math.min(nj - 2, q1 + 1); for (let q = r0; q <= r1; q++) for (let p = Math.max(1, p0 - 1); p <= Math.min(rk, p1 + 1); p++) {
      const m = q * nk + p, v0 = s0 + (q - 1) * rk + p - 1, v = v0 * FD, a = G.cell[m], t = G.f[m], s = G.g[m], i1 = a + js * nu, up = t + s <= 1, wa = up ? 1 - t - s : 0, w1 = up ? t : 1 - s, w2 = up ? s : 1 - t, w3 = up ? 0 : t + s - 1, y = Y[a] * wa + Y[i1] * w1 + Y[a + 1] * w2 + Y[i1 + 1] * w3, d = D[a] * wa + D[i1] * w1 + D[a + 1] * w2 + D[i1 + 1] * w3;
      const ux = G.x[m + 1] - G.x[m - 1], uy = G.y[m + 1] - G.y[m - 1], uz = G.z[m + 1] - G.z[m - 1], vx = G.x[m + nk] - G.x[m - nk], vy = G.y[m + nk] - G.y[m - nk], vz = G.z[m + nk] - G.z[m - nk]; let nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux; const l = (ny < 0 ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1);
      let px = G.x[m], pz = G.z[m]; const lip = (i) => { const ex = G.x[m] - G.x[i], ez = G.z[m] - G.z[i], e = 0.008 / (Math.hypot(ex, ez) + 1e-4); px += ex * e; pz += ez * e; }; if (q === 1) lip(m + nk); else if (q === nj - 2) lip(m - nk); if (p === 1) lip(m + 1); else if (p === rk) lip(m - 1); // край заходить на сусідню сітку на 8 мм: без цього на стику проблискують поодинокі пікселі
      A[v] = px - ox; A[v + 1] = y; A[v + 2] = pz - oz; A[v + 3] = clamp(G.y[m] - y - d, -0.7, 0.7); A[v + 4] = nx * l; A[v + 5] = nz * l;
      const c0 = a - nu, c1 = i1 - nu; for (let i = 0; i < 3; i++) A[v + 7 + i] = N[c0 * 3 + i] * wa + N[c1 * 3 + i] * w1 + N[c0 * 3 + 3 + i] * w2 + N[c1 * 3 + 3 + i] * w3; for (let i = 0; i < 4; i++) A[v + 10 + i] = S[c0 * 4 + i] * wa + S[c1 * 4 + i] * w1 + S[c0 * 4 + 4 + i] * w2 + S[c1 * 4 + 4 + i] * w3;
    }
    this.touch(b.pg.D, (s0 + (r0 - 1) * rk) * FD, (r1 - r0 + 1) * rk * FD);
  }
  // Сніг щойно прим'яли навколо точки
  imprint(x, z, reach) {
    for (const b of this.on.values()) { if (Math.hypot(b.x - x, b.z - z) - b.r > reach) continue; const { G } = b, { nj, nk } = G, r2 = reach * reach; let q0 = 1e9, q1 = -1, p0 = 1e9, p1 = -1;
      for (let q = 0, m = 0; q < nj; q++) for (let p = 0; p < nk; p++, m++) { const dx = G.x[m] - x, dz = G.z[m] - z; if (dx * dx + dz * dz > r2 || !isFresh(G.x[m], G.z[m])) continue; if (q < q0) q0 = q; if (q > q1) q1 = q; if (p < p0) p0 = p; if (p > p1) p1 = p; }
      if (q1 >= 0) this.pour(b, q0, q1, p0, p1); }
  }
}

// Картинки машин для меню: menu/<машина>-<колір>.webp, зняті в самій грі. Потрібен playwright.
// Без TINTS знімає всі кольори (довго без відеокарти). TINTS=0,1,4 знімає заводський, білий і чорний, решту з них складає tools/tint-cars.py.
// Запуск: python3 -m http.server 8000, потім node tools/photo-cars.mjs [машина …]
import { createRequire } from 'node:module'; import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright'), root = new URL('../menu/', import.meta.url); mkdirSync(root, { recursive: true });
const CARS = ['bmw', 'e34', 'audi', 'rs2', 's1', 'a8', 'e39', 'r34', 's22b', 'mark2', 'e36'], COLORS = 16, pick = process.argv.slice(2), only = process.env.TINTS?.split(',').map(Number) ?? [...Array(COLORS).keys()];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); p.setDefaultTimeout(0);
await p.addInitScript(() => { localStorage.setItem('peremety.q', 'high'); window.__still = 1; }); await p.goto(process.env.URL_ ?? 'http://localhost:8000/'); await p.waitForFunction(() => window.__game?.S.late, null, { timeout: 300000 });
for (const k of pick.length ? pick : CARS) {
  await p.evaluate(async (k) => { const g = __game; await g.setCar(k); g.S.sky = 0; g.S.skyAuto = false; g.car.clean(); for (let i = 0; i < 12; i++) g.tick(0.03); g.S.spin = 0; g.car.clean(); }, k);
  for (const [q, i] of only.entries()) { const u = await p.evaluate(([i, N]) => { const g = __game; g.setTint(i); g.S.spin = 0; for (let n = 0; n < N; n++) { g.tick(0.001); g.scene.traverse((o) => { if (o.material?.uniforms?.uBig) o.visible = false; }); g.draw(); } return g.renderer.domElement.toDataURL('image/webp', 0.9); }, [i, q ? 1 : 4]); writeFileSync(new URL(`${k}-${i}.webp`, root), Buffer.from(u.split(',')[1], 'base64')); }
  console.log(k);
}
await b.close();

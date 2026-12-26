// Список важких файлів із розміром і відбитком: за ним заставка рахує відсотки, а браузер бере незмінені файли зі свого кешу навіть після оновлення сайту.
// Після зміни будь-якої картинки чи моделі запусти: node tools/list-assets.mjs (tools/test-files.mjs нагадає)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
export const list = () => Object.fromEntries(['cars', 'menu', 'textures', 'textures/m'].flatMap((d) => readdirSync(new URL(d + '/', root)).filter((f) => /\.(glb|webp)$/.test(f) && !f.startsWith('splash')).sort().map((f) => { const b = readFileSync(new URL(`${d}/${f}`, root)); return [`${d}/${f}`, [b.length, createHash('sha1').update(b).digest('hex').slice(0, 8)]]; })));
if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(new URL('src/assets.js', root), '// Складає tools/list-assets.mjs, руками не правити: [байти, відбиток]\nexport const ASSETS = {\n' + Object.entries(list()).map(([k, v]) => `  '${k}': [${v[0]}, '${v[1]}'],`).join('\n') + '\n};\n');

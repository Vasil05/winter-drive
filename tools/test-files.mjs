// Список модулів у index.html має збігатися з папкою: модуль поза списком браузер міг би взяти зі старого кешу
import { readFileSync, readdirSync, existsSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), list = (n) => html.match(new RegExp(`const ${n} = '([^']+)'`))[1].split(' ');
const have = readdirSync(new URL('../src/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)), src = list('SRC'), bad = [];
for (const f of have) if (!src.includes(f)) bad.push(`src/${f}.js немає у списку SRC в index.html`);
for (const f of src) if (!have.includes(f)) bad.push(`src/${f}.js є у списку SRC, а файла немає`);
for (const f of list('LIB')) if (!existsSync(new URL(`../vendor/addons/${f}.js`, import.meta.url))) bad.push(`vendor/addons/${f}.js є у списку LIB, а файла немає`);
for (const f of have) for (const m of readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8').matchAll(/from 'three\/addons\/([^']+)\.js'/g)) if (!list('LIB').includes(m[1])) bad.push(`${m[1]} (src/${f}.js) немає у списку LIB в index.html`);
{ const { list: assets } = await import('./list-assets.mjs'), { ASSETS } = await import('../src/assets.js'); if (JSON.stringify(assets()) !== JSON.stringify(ASSETS)) bad.push('src/assets.js застарів, запусти node tools/list-assets.mjs'); }
console.log(bad.length ? 'FAIL ' + bad.join('\nFAIL ') : `ok   усі ${have.length} модулів у списку index.html`); process.exitCode = bad.length ? 1 : 0;

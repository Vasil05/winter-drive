// Циферблати, намальовані кодом: на шкалі немає намальованої стрілки чи миль, а справжня стрілка стоїть окремою деталлю.
// Кут рахуємо від низу за годинниковою, як його бачить водій. a0 — де нуль, k — градусів на одиницю; at — коли шкала нерівна
import sharp from 'sharp';
export function dial({ r, a0, k, max, big, small, face = '#0a0b0d', ink = '#f4f4f0', font = 0.15, label = (v) => v, from = 0, text = [], red, tick = 0.12, tr = 0.93, lr = 0.7, w = 0.03, extra = '', squeeze = 0.84, half = 0.6, weight = 700, at: turn = (v) => (v - from) * k }) {
  const spot = (v, q) => { const a = (a0 + turn(v)) * Math.PI / 180; return [r - Math.sin(a) * r * q, r + Math.cos(a) * r * q]; }, f = (x) => x.toFixed(2);
  let s = face ? `<circle cx="${r}" cy="${r}" r="${r}" fill="${face}"/>` : '';
  if (red) { const [a, b, c = '#d61f16'] = red, [x0, y0] = spot(a, tr - tick * 0.3), [x1, y1] = spot(b, tr - tick * 0.3), R = r * (tr - tick * 0.3); s += `<path d="M${f(x0)} ${f(y0)}A${f(R)} ${f(R)} 0 0 1 ${f(x1)} ${f(y1)}" fill="none" stroke="${c}" stroke-width="${f(r * tick * 0.6)}"/>`; }
  for (let i = 0; i <= Math.round((max - from) / small); i++) { const v = from + i * small, m = Math.abs(v / big - Math.round(v / big)) < 1e-6, [x0, y0] = spot(v, tr), [x1, y1] = spot(v, tr - tick * (m ? 1 : half)); s += `<path d="M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}" stroke="${ink}" stroke-width="${f(r * w * (m ? 1 : 0.6))}"/>`; if (m) { const [x, y] = spot(v, lr), t = label(v); if (t !== '') s += `<text transform="translate(${f(x)} ${f(y + r * font * 0.36)}) scale(${squeeze} 1)" text-anchor="middle" font-family="Liberation Sans, Arial" font-weight="${weight}" font-size="${f(r * font)}" fill="${ink}">${t}</text>`; } }
  for (const [t, x, y, q, c = ink] of text) s += `<text transform="translate(${f(r + x * r)} ${f(r + y * r)}) scale(${squeeze} 1)" text-anchor="middle" font-family="Liberation Sans, Arial" font-weight="${weight}" font-size="${f(r * q)}" fill="${c}">${t}</text>`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${2 * r}" height="${2 * r}">${s}${extra}</svg>`);
}
// Кладе малюнки на текстуру моделі. put: [svg чи файл, x, y лівого верхнього кута]; flip — коли в моделі текстура лежить догори дриґом
export async function patch(image, size, put, flip = true) {
  const base = await sharp(Buffer.from(image)).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer(), up = flip ? await sharp(base).flip().png().toBuffer() : base;
  const done = await sharp(up).composite(await Promise.all(put(up).map(async (p) => { const [input, left, top] = await p; return { input: await input, left: Math.round(left), top: Math.round(top) }; }))).png().toBuffer(); return flip ? sharp(done).flip().png().toBuffer() : done;
}
export const cut = (img, left, top, width, height) => sharp(img).extract({ left, top, width, height }).png().toBuffer();

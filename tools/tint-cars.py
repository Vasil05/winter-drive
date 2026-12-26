# Решта кольорів для картинок меню: колір фарби входить у світло лінійно, тож між знятими білою й чорною машиною його можна порахувати.
# Запуск: TINTS=0,1,4 node tools/photo-cars.mjs, потім python3 tools/tint-cars.py [машина …], потім node tools/list-assets.mjs
import re, sys, pathlib
import numpy as np
from PIL import Image
R = pathlib.Path(__file__).parent.parent; M = R / 'menu'
HEX = [int(h, 16) if h != 'null' else None for h in re.findall(r"\['[^']+', (null|0x[0-9a-f]+)\]", re.search(r'COLORS = (.*?);\n', (R / 'src/car.js').read_text()).group(1))]
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - 0.055)
rgb = lambda h: lin(np.array([h >> 16, h >> 8 & 255, h & 255], np.float32) / 255)
read = lambda p: lin(np.asarray(Image.open(p).convert('RGB'), np.float32) / 255)
for car in sys.argv[1:] or sorted({p.name.split('-')[0] for p in M.glob('*-1.webp')}):
    W, B, w, b = read(M / f'{car}-1.webp'), read(M / f'{car}-4.webp'), rgb(HEX[1]), rgb(HEX[4])
    for i, h in enumerate(HEX):
        if i in (0, 1, 4): continue
        k = (rgb(h) - b) / (w - b); im = B + (W - B) * k
        Image.fromarray((srgb(np.clip(im, 0, 1)) * 255 + 0.5).astype(np.uint8)).save(M / f'{car}-{i}.webp', quality=78, method=4)
    print(car)

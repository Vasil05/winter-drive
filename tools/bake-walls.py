#!/usr/bin/env python3
"""Стіни й дрібні речі з фотосканів Poly Haven (CC0).
Запуск: python3 tools/bake-walls.py [wall|prop|cabin] [номери]
textures/wall-N(.webp, -n.webp): цегла, тиньк, плитка, крихта, бетон, метал, шифер (src/walls.js, розміри плиток у TILE)
textures/cabin-1.webp: зерно тканини в салоні, RG нахил, B яскравість (src/car.js); шкіру й пластик рахує bake-cabin.py
textures/prop-N(.webp, -n.webp): сніг, дошки, дерево, бетон, метал для парканів, дач, стовпів і відбійників (src/props.js)
Середній колір кожного шару сталий (MEAN у src/walls.js і src/props.js): фарбу з гри ділимо на нього."""
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from photo import N, OUT, blur, fbm, from_height, level, lum, save, scan, slopes, unit


def even(c, size, m=0.3, k=0.8):
    """Прибирає великі плями: на довгій стіні вони повторювалися б шпалерами"""
    b = blur(c, m / size * c.shape[0])
    return c * (b.reshape(-1, 3).mean(0) / np.maximum(b, 1e-3)) ** k


def gray(c, k):
    return c + (lum(c)[..., None] - c) * k


def mix(a, b, t):
    return a + (b - a) * t[..., None]


def photo(name, size, mean, sat=1.0, keep=1.0, flat=0.7, n=1.0, depth=None, shift=0.0):
    """Один скан: колір, зведений до mean, рельєф і висота. shift — зсув угору, щоб ряди сусідніх мурів збіглися"""
    c = gray(even(scan(name, 'Diffuse'), size, k=flat), 1 - sat)
    c = level(c, np.array(mean) / 255, keep)
    h = unit(scan(name, 'Displacement'))
    s = slopes(name, n)
    if depth:  # рельєф зі знімка плаский, додаємо з висоти
        s = s + from_height(blur(h, 1) * depth, size)
    if shift:
        d = round(shift * N)
        c, s, h = (np.roll(a, d, 0) for a in (c, s, h))
    return c, s, h


def rows_even(name, mean):
    """Дрібна плитка: у скані ряди білі й коричневі, робимо всі одного тону"""
    c = scan(name, 'Diffuse')
    row = nd.gaussian_filter1d(np.median(c, 1), 1.0, 0, mode='wrap')
    c = gray(c / np.maximum(row[:, None], 0.05), 0.4)
    return level(np.clip(c, 0, 1.6), np.array(mean) / 255, 1.2), slopes(name), unit(scan(name, 'Displacement'))


def metal(mean, size=2.0, much=0.22):
    """Фарбований метал: подряпана фарба (green_metal_rust), місцями облізла до іржі (rusty_metal_04)"""
    p = scan('green_metal_rust', 'Diffuse')
    p = np.clip(gray(p / np.median(p.reshape(-1, 3), 0), 0.35), 0, 1.5) * 0.74
    r = scan('rusty_metal_04', 'Diffuse')
    sat = r.max(-1) - r.min(-1)
    rust = np.clip((sat - 0.10) / 0.10, 0, 1)
    f = fbm(N, 7, 61, 6)
    f = f + 0.25 * fbm(N, 24, 62, 4, ny=N, cy=3) + 0.12 * (blur(rust, 6) - 0.5)
    lo = np.quantile(f, 1 - much)
    w = np.clip((f - lo) / 0.03, 0, 1) * np.clip(blur(rust, 0.6) * 1.6, 0, 1)
    halo = np.clip((blur(f, 3) - lo + 0.10) / 0.10, 0, 1) * (1 - w)
    c = p * (1 - 0.30 * halo[..., None] * np.array([0.3, 0.8, 1.0], np.float32))
    c = mix(c, np.clip(r * np.array([1.5, 1.35, 1.2], np.float32), 0, 1), w)
    h = 0.62 - 0.35 * w + 0.12 * w * unit(scan('rusty_metal_04', 'Displacement'))
    s = slopes('green_metal_rust', 0.8) * (1 - w[..., None]) + slopes('rusty_metal_04', 1.2) * w[..., None] + from_height(blur(h, 1.2) * 0.0016, size)
    return level(c, np.array(mean) / 255), s, h


def snow(mean):
    """Сніг на дахах, парканах і стовпах: той самий, що на землі (спершу bake-ground.py 0)"""
    f = lambda q: np.asarray(Image.open(f'{OUT}/ground-0{q}.webp').convert('RGB').resize((N, N))).astype(np.float32) / 255
    a = f('-n')
    s = a[..., :2] * 2 - 1
    return level(f(''), np.array(mean) / 255), s / np.sqrt(np.maximum(1 - (s ** 2).sum(-1, keepdims=True), 0.05)), a[..., 2]


def planks(name, size, mean, sat, flat=0.5, n=1.0, rot=False, keep=1.0):
    """Дошки. rot кладе їх сторч"""
    c, s, h = photo(name, size, mean, sat, keep, flat, n)
    if rot:
        c, h = np.rot90(c), np.rot90(h)
        s = np.rot90(s)
        s = np.stack([-s[..., 1], s[..., 0]], -1)
    return c.copy(), s.copy(), h.copy()


WALL = [
    lambda: photo('whitewashed_brick', 2.0, (161, 157, 148), 0.55, 1.15),
    lambda: photo('factory_brick', 1.5, (125, 76, 60), 1.1, 1.1),
    lambda: photo('broken_brick_wall', 1.8, (101, 67, 54), 0.62, 1.15, 0.6, 1.2),
    lambda: photo('concrete_wall_007', 2.2, (198, 193, 184), 0.45, 0.8, 0.85),
    lambda: rows_even('square_tiled_wall', (168, 166, 158)),
    lambda: photo('pebble_embedded_pavement', 1.8, (120, 114, 106), 0.5, 0.9, 0.9, 1.1),
    lambda: photo('concrete_wall_006', 2.0, (135, 131, 123), 0.35, 1.1, 0.6, 1.2),
    lambda: metal((186, 177, 169)),
    lambda: photo('asbestos_sheet_02', 1.8, (122, 122, 117), 0.4, 1.1, 0.5),
    lambda: photo('worn_brick_wall', 1.3, (127, 119, 107), 0.8, 0.9, 0.6),
]
PROP = [
    lambda: snow((214, 220, 228)),
    lambda: planks('blue_painted_planks', 1.0, (150, 150, 146), 0.35, 0.6),
    lambda: planks('old_planks_02', 2.0, (118, 104, 90), 0.8, 0.5),
    lambda: planks('rough_wood', 0.5, (124, 114, 104), 0.9, 0.4),
    lambda: photo('concrete_wall_006', 2.0, (135, 131, 123), 0.35, 1.1, 0.6, 1.2),
    lambda: metal((176, 170, 163), 1.0, 0.12),
    lambda: photo('blue_metal_plate', 2.5, (158, 160, 162), 0.12, 1.0, 0.6),
    lambda: rows_even('square_tiled_wall', (168, 166, 158)),
    lambda: photo('factory_brick', 1.5, (125, 76, 60), 1.1, 1.1),
]


CABIN = [None, ('rough_linen', 1.0)]


def run(a):
    kind, i = a
    if kind == 'cabin':
        if not CABIN[i]:
            return
        name, k = CABIN[i]
        l = lum(even(scan(name, 'Diffuse', '1k'), 1, 0.05, 0.9))
        s = slopes(name, k, res='1k')
        s = s / np.sqrt(1 + (s ** 2).sum(-1, keepdims=True))
        c = np.concatenate([s * 0.5 + 0.5, np.clip(l / l.mean() * 0.5, 0, 1)[..., None]], -1).reshape(N // 2, 2, N // 2, 2, 3).mean((1, 3))
        Image.fromarray((np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/cabin-{i}.webp', quality=88, method=6)
        return
    c, s, h = (WALL if kind == 'wall' else PROP)[i]()
    if kind == 'prop':  # цей набір удвічі дрібніший: речі малі
        f = lambda x: x.reshape(N // 2, 2, N // 2, 2, *x.shape[2:]).mean((1, 3))
        c, s, h = f(c), f(s), f(h)
    save(f'{kind}-{i}', c, s, h, q=84, qn=86)
    print(kind, i, (c.reshape(-1, 3).mean(0) * 255).round(), 'нахил', np.abs(s).mean().round(3), flush=True)


SETS = {'wall': WALL, 'prop': PROP, 'cabin': CABIN}
if __name__ == '__main__':
    A = sys.argv[1:]
    kinds = [a for a in A if a in SETS] or list(SETS)
    nums = [int(a) for a in A if a.isdigit()]
    with ProcessPoolExecutor(3) as ex:
        list(ex.map(run, [(k, i) for k in kinds for i in (nums or range(len(SETS[k])))]))

"""Земля гри: textures/ground-N.webp (колір) і ground-N-n.webp (нахил + висота), textures/track*.webp (колія на снігу).
Запуск: python3 tools/bake-ground.py [номери шарів або track]. Потрібні numpy, scipy, pillow і доступ до Poly Haven."""
import sys
import numpy as np
from scipy import ndimage as nd
from photo import *

# Скільки метрів займає плитка кожного шару, див. TL у src/ground.js
SIZE = [2.5, 2.0, 2.0, 40 / 13, 4.0, 1.6]


def heal(a, bad):
    """Закриває помітні плями (bad: 0..1) шматками тієї ж картинки, щоб повтор не впадав в око"""
    best = min(((np.roll(bad, (dy, dx), (0, 1)) * bad).sum(), dy, dx) for dy in range(96, N, 104) for dx in range(96, N, 104))
    w = bad if a.ndim == 2 else bad[..., None]
    return a * (1 - w) + np.roll(a, best[1:], (0, 1)) * w


def snow():
    """Незайманий сніг: фотоскан без тріщин"""
    c, s = lum(scan('snow_02', 'Diffuse')), slopes('snow_02')
    bad = np.clip(blur((c < blur(c, 40) - 0.055).astype(np.float32), 9) * 9, 0, 1)
    c, s = heal(c, bad), heal(s, bad)
    fine = c - blur(c, 6)
    h = unit(fbm(N, 5, 3, 6) * 0.5 + blur(fine, 1) * 2.2)
    s = s - blur(s, 60) + from_height(fbm(N, 6, 8, 5, 0.5) * 0.02, SIZE[0]) + from_height(blur(np.random.default_rng(2).random((N, N)).astype(np.float32), 1.3) * 0.006, SIZE[0])
    g = np.clip(0.93 + fine * 1.4 + (h - 0.5) * 0.05, 0, 1)
    save('ground-0', np.stack([g * 0.975, g * 0.99, g], -1), s, h, 1.0)


def clods():
    """Сніг, вивернутий грейдером і колесами: брили від сантиметра до двох долонь, припорошені зверху"""
    R, L = np.random.default_rng(11), SIZE[1]
    H = np.zeros((N, N), np.float32) - 1
    px = N / L
    for r0, r1, cnt in ((0.10, 0.17, 46), (0.05, 0.10, 210), (0.022, 0.05, 1100), (0.010, 0.022, 4600)):
        for _ in range(cnt):
            r = r0 + (r1 - r0) * R.random() ** 1.6
            a, b, t = r * px, r * px * R.uniform(0.6, 1.0), R.random() * 6.3
            m = int(a * 1.25) + 2
            y, x = np.mgrid[-m:m + 1, -m:m + 1].astype(np.float32)
            u, v = (x * np.cos(t) + y * np.sin(t)) / a, (-x * np.sin(t) + y * np.cos(t)) / b
            # брила: кругляк, стесаний кількома площинами
            d = 1 - (np.abs(u) ** 2.6 + np.abs(v) ** 2.6)
            h = np.sign(d) * np.abs(d) ** 0.55 * R.uniform(0.75, 1.0)
            for _ in range(4):
                q, e = R.random() * 6.3, R.uniform(0.25, 0.8)
                h = np.minimum(h, e + R.uniform(0.35, 0.8) - (u * np.cos(q) + v * np.sin(q)) * R.uniform(0.5, 1.5))
            h = h * r * 0.9 - r * 0.25 + R.uniform(-0.012, 0.02)
            cy, cx = R.integers(N), R.integers(N)
            iy, ix = np.arange(cy - m, cy + m + 1) % N, np.arange(cx - m, cx + m + 1) % N
            H[np.ix_(iy, ix)] = np.maximum(H[np.ix_(iy, ix)], h)
    H = np.maximum(H, -0.06)
    # шершавість самих брил і пухкий сніг, що засипав щілини
    H = H + (fbm(N, 40, 5, 4) - 0.5) * 0.010
    powder = -0.012 + 0.05 * fbm(N, 5, 9, 4)
    k = 0.012
    d = np.clip(0.5 + (H - powder) / (2 * k), 0, 1)
    H = powder * (1 - d) + H * d + k * d * (1 - d)
    H = blur(H, 1.1)
    s = from_height(H, L) + slopes('snow_03') * 0.25 * d[..., None]
    o = ao(H, L, 0.5)
    g = 0.60 + 0.38 * o
    grit = (R.random((N, N)) > 0.9985).astype(np.float32)
    grit = np.clip(blur(grit, 1.2) * 7, 0, 1) * 0.4
    c = np.stack([g * (0.955 + 0.02 * o), g * (0.98 + 0.01 * o), g], -1) * (1 - grit[..., None] * np.array([0.6, 0.68, 0.76]))
    save('ground-1', c, s, unit(H), 0.75)


def trodden():
    """Стоптаний тротуар: справжні сліди черевиків"""
    c, h = scan('snow_01', 'Diffuse'), scan('snow_01', 'Displacement')
    c = level(c, (0.70, 0.70, 0.70), 1.5) * (0.6 + 0.4 * scan('snow_01', 'AO'))[..., None]
    save('ground-2', c, slopes('snow_01', 1.0), unit(h))


def asphalt():
    c = scan('asphalt_02', 'Diffuse')
    c = c * (0.55 + 0.45 * scan('asphalt_02', 'AO'))[..., None]
    h = unit(scan('asphalt_02', 'Displacement') - blur(scan('asphalt_02', 'Displacement'), 30))
    save('ground-3', level(c, (0.40, 0.40, 0.405), 1.15), slopes('asphalt_02', 1.3), h)


def patched():
    """Латаний і вибитий асфальт: ями й латки з одного скану, колір з іншого"""
    a, r = scan('asphalt_04', 'Diffuse'), scan('road_damaged', 'Diffuse')
    l = lum(r)
    c = level(a, (0.43, 0.425, 0.42), 1.35) * (0.42 + 0.58 * np.clip(l / np.percentile(l, 80), 0, 1.25))[..., None] * (0.6 + 0.4 * scan('road_damaged', 'AO'))[..., None]
    c = level(c, (0.38, 0.375, 0.37), 1.0)
    h = scan('road_damaged', 'Displacement')
    save('ground-4', c, slopes('road_damaged', 1.3) + slopes('asphalt_04', 1.0), unit(h, 0.1, 99.9))


def mud():
    c = scan('brown_mud_03', 'Diffuse') * (0.45 + 0.55 * scan('brown_mud_03', 'AO'))[..., None]
    c = level(c, (0.34, 0.265, 0.20), 1.2)
    save('ground-5', c, slopes('brown_mud_03', 0.9), unit(scan('brown_mud_03', 'Displacement')))


def track(W=2048, V=2048):
    """Укочена снігова дорога 8 × 10 м. track.webp: R яскравість снігу, G накат (0 пухко, 1 втерто до блиску), B пісок і бруд"""
    R = np.random.default_rng(77)
    y, x = np.mgrid[0:V, 0:W].astype(np.float32)
    u, v = (x / W - 0.5) * 8, y / V * 10
    grain = fbm(W, 64, 31, 5, 0.7, V, 80)
    lumps = fbm(W, 16, 32, 5, 0.55, V, 20)
    long = fbm(W, 48, 33, 4, 0.6, V, 3)  # смуги вздовж руху
    H = 0.020 * lumps + 0.007 * grain
    worn = np.zeros((V, W), np.float32)
    w0 = 2 * np.pi / 10
    for c0 in (-2.42, -0.94, 0.94, 2.42):
        core = np.exp(-(np.abs(u - c0) / 0.27) ** 3)
        worn = np.maximum(worn, core * (0.62 + 0.5 * long))
        flat = 0.006 + 0.0015 * grain
        H = H * (1 - 0.85 * core) + flat * 0.85 * core
        for j in range(7):  # окремі проїзди
            a, p, q = R.normal(0, 0.15), R.random() * 6.3, R.random() * 6.3
            off = c0 + a + 0.09 * np.sin(v * w0 + p) + 0.035 * np.sin(v * w0 * 3 + q)
            hw = R.uniform(0.082, 0.108)
            t = (u - off) / hw
            m = np.clip((1.08 - np.abs(t)) / 0.12, 0, 1)
            seen = np.clip((fbm(512, 6, 200 + j + int(c0 * 9), 3, 0.5, 512, 8) - 0.42) * 5, 0, 1)
            seen = nd.zoom(seen, (V / 512, W / 512), order=1) * m
            style = j % 3
            f = (0.030, 0.036, 0.026)[style]  # крок шашок у метрах, вміщується в 10 м ціле число разів
            f = 10 / round(10 / f)
            if style == 0:
                blk = np.sin((v / f + np.abs(t) * 0.55) * 2 * np.pi) + 0.25
            elif style == 1:
                blk = np.sin((v / f + 0.35 * np.sign(t) * np.sin(np.abs(t) * 3)) * 2 * np.pi) + 0.1
            else:
                blk = np.sin((v / f - t * 0.7) * 2 * np.pi) + 0.2
            rib = np.clip((0.07 - np.abs(np.abs(t) - 0.42)) / 0.03, 0, 1) + np.clip((0.05 - np.abs(t)) / 0.03, 0, 1)
            z = np.clip(blk * 2.5, 0, 1) * (1 - rib.clip(0, 1))
            H = H * (1 - seen * 0.8) + seen * 0.8 * (0.0015 + 0.0042 * (1 - z))
            edge = np.exp(-((np.abs(t) - 1.12) / 0.10) ** 2) * m.max() * seen.max() * 0.003  # валик по краю сліду
            H = H + edge * (0.4 + lumps)
            worn = np.maximum(worn, seen * 0.45)
    # грудки, що вилітають з-під коліс
    crumbs = np.zeros((V, W), np.float32)
    for _ in range(6500):
        r = 0.004 + 0.022 * R.random() ** 7
        a = r / 8 * W
        m = int(a) + 2
        yy, xx = np.mgrid[-m:m + 1, -m:m + 1].astype(np.float32)
        d = np.clip(1 - (xx / a) ** 2 - (yy / (a * 0.8 * R.uniform(0.7, 1.1))) ** 2, 0, None) ** 0.5 * r * 0.7
        cy, cx = R.integers(V), R.integers(W)
        if worn[cy, cx] > 0.35 and R.random() < 0.8:
            continue
        i, k = np.arange(cy - m, cy + m + 1) % V, np.arange(cx - m, cx + m + 1) % W
        crumbs[np.ix_(i, k)] = np.maximum(crumbs[np.ix_(i, k)], d)
    H = blur(np.maximum(H, H + crumbs - 0.001 * (crumbs > 0)), 0.9)
    s = from_height(H, (8.0, 10.0))
    o = ao(H, 8.0, 0.9)
    worn = np.clip(worn, 0, 1)
    dirt = np.clip(fbm(W, 10, 41, 5, 0.6, V, 6) * 0.9 + 0.25 * long + 0.35 * worn - 0.55, 0, 1) * (0.5 + 0.5 * grain)
    sand = np.clip(blur((R.random((V, W)) > 0.9965).astype(np.float32), 0.8) * 5, 0, 1)
    dirt = np.clip(dirt + sand * 0.55, 0, 1)
    bright = np.clip((0.55 + 0.45 * o) * (0.88 + 0.16 * lumps) * (0.96 + 0.08 * grain), 0, 1)
    save('track', np.stack([bright, worn, dirt], -1), s, unit(H, 0.2, 99.8), 0.9, 88, 88)


JOBS = [snow, clods, trodden, asphalt, patched, mud]
if __name__ == '__main__':
    for a in sys.argv[1:] or [*map(str, range(len(JOBS))), 'track']:
        (track if a == 'track' else JOBS[int(a)])()
        print(a, 'готово')

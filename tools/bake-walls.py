#!/usr/bin/env python3
"""Стіни міста: цегла, тиньк, плитка, крихта, бетон, метал, шифер. Усе пораховано тут, сторонніх фото немає.
Запуск: python3 tools/bake-walls.py [номери шарів]   ->  textures/wall-N.webp (колір) і textures/wall-N-n.webp (нормаль RG + висота B)
Кожна плитка безшовна: 2,6 м завширшки й 2,4 м заввишки (масштаб окремих шарів — у SCALE в src/walls.js)."""
import os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from concurrent.futures import ProcessPoolExecutor

N = 1024; S = 2; M = N * S; W, H = 2.6, 2.4  # рахуємо вдвічі дрібніше, потім зменшуємо
PX, PY = W / M, H / M
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures')
Y, X = np.mgrid[0:M, 0:M].astype(np.float32); X = (X + .5) * PX; Y = (Y + .5) * PY  # метри, Y униз

def blur(a, m): return gaussian_filter(a, (m / PY, m / PX), mode='wrap')
def norm(a): return (a - a.min()) / (a.max() - a.min() + 1e-9)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def fbm(rs, size, oct=5, gain=.5):
    """Безшовний шум: size — розмір найбільшої плями, м. Повертає ~N(0,1)"""
    f = np.fft.rfft2(rs.standard_normal((M, M)).astype(np.float32)); ky = np.fft.fftfreq(M, PY)[:, None]; kx = np.fft.rfftfreq(M, PX)[None]
    k = np.hypot(kx, ky); out = 0
    for o in range(oct): c = 2 ** o / size; out = out + gain ** o * np.exp(-((k - c) / (c * .55)) ** 2) / c
    a = np.fft.irfft2(f * out, s=(M, M)); return ((a - a.mean()) / a.std()).astype(np.float32)
def warp(a, dx, dy): return map_coordinates(a, [(Y + dy) / PY - .5, (X + dx) / PX - .5], order=1, mode='grid-wrap')
def cells(rs, d, jitter=1.0):
    """Комірки Вороного: відстань до краю та номер комірки"""
    nx, ny = round(W / d), round(H / d); gx, gy = np.meshgrid(np.arange(nx), np.arange(ny))
    p = np.stack([(gx + .5 + (rs.random((ny, nx)) - .5) * jitter) * W / nx, (gy + .5 + (rs.random((ny, nx)) - .5) * jitter) * H / ny], -1).reshape(-1, 2)
    t = cKDTree(np.concatenate([p + [i * W, j * H] for i in (-1, 0, 1) for j in (-1, 0, 1)])); dd, ii = t.query(np.stack([X, Y], -1).reshape(-1, 2), k=2, workers=1)
    return ((dd[:, 1] - dd[:, 0]) / 2).reshape(M, M).astype(np.float32), dd[:, 0].reshape(M, M).astype(np.float32), (ii[:, 0] % len(p)).reshape(M, M), len(p)
def cracks(rs, d, amp=.03, width=.0012):
    e, _, _, _ = cells(rs, d); e = warp(e, fbm(rs, d * .5, 5) * amp * .5, fbm(rs, d * .5, 5) * amp * .5); gate = ss(-.1, .9, fbm(rs, d * 1.6, 3))
    return (1 - ss(width * .4, width * 1.6, e)) * gate, (1 - ss(0, width * 14, e)) * gate
def lerp(a, b, t): return a + (b - a) * (t[..., None] if np.ndim(t) == 2 and np.ndim(b) != 2 else t)
def rgb(*c): return np.array(c, np.float32) / 255

def save(n, col, h, depth):
    """h у метрах -> нормаль; h ще й кладемо в синій канал, нормований на depth"""
    ao = np.clip(1 - np.maximum(0, blur(h, .012) - h) / .009, .35, 1) * np.clip(1 - np.maximum(0, blur(h, .003) - h) / .004, .55, 1)
    col = np.clip(col, 0, 1) ** 2.2 * ao[..., None]
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * PX); dy = -(np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * PY)
    box = lambda a: a.reshape(N, S, N, S, *a.shape[2:]).mean((1, 3))
    nx, ny = box(-dx), box(-dy); k = 1 / np.sqrt(nx * nx + ny * ny + 1); hh = np.clip(box(h) / depth, 0, 1)
    c = (np.clip(box(col), 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8); nn = (np.stack([nx * k * .5 + .5, ny * k * .5 + .5, hh], -1) * 255 + .5).astype(np.uint8)
    os.makedirs(OUT, exist_ok=True); Image.fromarray(c).save(f'{OUT}/wall-{n}.webp', quality=82, method=6); Image.fromarray(nn).save(f'{OUT}/wall-{n}-n.webp', quality=86, method=6)
    print(n, 'mean', c.reshape(-1, 3).mean(0).round(), flush=True)

def brick(seed, bw, bh, joint, pal, mortar, wear, rough=1.0, header=6):
    """Мур: ложкові ряди з перев'язкою, кожен header-й ряд тичковий. wear 0..1 — вивітрення"""
    rs = np.random.default_rng(seed); nr = round(H / bh); ch = H / nr; big = fbm(rs, .7, 4); mid = fbm(rs, .09, 5); fine = fbm(rs, .012, 4); grain = fbm(rs, .004, 2)
    wx = fbm(rs, .05, 4) * (.0009 + .0022 * wear); wy = fbm(rs, .05, 4) * (.0009 + .0022 * wear); x, y = X + wx, Y + wy
    row = np.floor(y / ch).astype(int) % nr; fy = (y / ch) % 1; hd = (row % header == 0); nb = round(W / bw)
    n = np.where(hd, nb * 2, nb); off = np.where(hd, .25, np.where(row % 2, .5, 0)) + (rs.random(nr)[row] - .5) * .05; u = (x / W * n + off); col = np.floor(u).astype(int) % n; fx = u % 1; cw = W / n
    i = row * nb * 2 + col; K = nr * nb * 2; r = lambda: rs.random(K).astype(np.float32)[i]
    # прямокутник зі скругленими кутами, кожна цеглина трохи інша
    j = joint / 2; hw, hh = cw / 2 - j - (r() - .3) * .0016, ch / 2 - j - (r() - .3) * .0013; rot = (r() - .5) * .012
    px, py = (fx - .5) * cw + (r() - .5) * .002, (fy - .5) * ch + (r() - .5) * .0014; px, py = px - py * rot, py + px * rot
    rad = .003 + .005 * wear * r(); qx, qy = np.abs(px) - hw + rad, np.abs(py) - hh + rad
    sd = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - rad  # <0 усередині
    chip = ss(1.1 - .5 * wear, 2.0, fbm(rs, .045, 4) + .25 * mid) * (.003 + .012 * wear); sd = sd + chip
    face = 1 - ss(-.0022, .0006, sd); tilt = ((r() - .5) * px / cw + (r() - .5) * py / ch) * .003
    er = r(); spall = ss(1 - .42 * wear, 1.02 - .3 * wear, er + .10 * big + .06 * mid) * wear  # лице цеглини відпало
    pit = ss(1.7, 2.6, fbm(rs, .008, 3))
    hb = .010 + tilt + (r() - .5) * .0016 + (.00022 * fine + .00013 * grain) * rough - pit * .0012 * rough + mid * .00025 - spall * (.0045 + .0016 * mid + .0006 * fine)
    gone = ss(.35, 1.3, big * .7 + fbm(rs, .16, 4) * .8) * wear  # розчин вивітрився
    hm = .0045 + .0011 * mid + .0006 * fine + .0005 * grain - gone * .0065 + (1 - gone) * ss(1.2, 2.2, fbm(rs, .07, 4)) * .0045
    h = hm + (np.maximum(hb, 0) - hm) * face
    P = np.array(pal, np.float32) / 255; k = r() * (len(P) - 1); a = k.astype(int); base = P[a] + (P[np.minimum(a + 1, len(P) - 1)] - P[a]) * (k - a)[..., None]
    base = base * (1 + (r() - .5) * .16)[..., None] * (1 + .035 * mid + .05 * fine * rough + .045 * grain * rough)[..., None]
    base = lerp(base, base * rgb(140, 128, 122), pit * .6); base = lerp(base, base * np.array([1.12, 1.0, .92], np.float32) * (.9 + .1 * np.clip(mid, -1, 1))[..., None], spall)
    m = rgb(*mortar) * (1 + .05 * mid + .06 * fine + .05 * grain)[..., None]; m = lerp(m, m * .42, gone); c = lerp(m, base, face)
    film = ss(.6, 2.2, fbm(rs, .5, 5) + .5 * fbm(rs, .06, 4)) * (.10 + .30 * wear); c = lerp(c, rgb(206, 200, 190), film)  # висоли
    dirt = ss(-.4, 1.8, big + .35 * mid) * (.10 + .32 * wear); c = c * (1 - dirt)[..., None]
    return c, h, .016

def silicate(): return brick(11, .26, .1, .010, [(176, 172, 163), (190, 186, 176), (182, 175, 163), (170, 168, 162)], (150, 147, 140), .16, .8, 5)
def red(): return brick(12, .26, .075, .011, [(134, 66, 46), (150, 78, 54), (118, 54, 40), (158, 88, 60), (126, 62, 50)], (146, 138, 126), .20, 1.0, 6)
def redold(): return brick(13, .26, .075, .013, [(122, 62, 44), (146, 80, 56), (92, 46, 36), (156, 96, 68), (110, 58, 46), (70, 42, 36)], (126, 116, 102), .95, 1.35, 4)
def silold(): return brick(14, .26, .1, .012, [(158, 152, 140), (172, 166, 152), (140, 134, 124), (164, 152, 134)], (118, 112, 102), .85, 1.2, 5)
def plaster():
    rs = np.random.default_rng(21); big = fbm(rs, .8, 4); mid = fbm(rs, .14, 5); grain = fbm(rs, .0045, 2); f = fbm(rs, .02, 4); trowel = map_coordinates(fbm(rs, .05, 4), [(Y * .5 % H) / PY, (X * 3 % W) / PX], order=1, mode='grid-wrap')
    c1, s1 = cracks(rs, .62, .10, .0011); c2, s2 = cracks(rs, .17, .03, .0006); c = np.maximum(c1, c2 * .5 * ss(.3, 1.4, big)); flake = ss(2.6, 2.8, fbm(rs, .16, 5) + .5 * big + s1 * .9)
    h = .009 + .0009 * mid + .0002 * f + .00028 * grain + .00025 * trowel - c * .004 - flake * .0016
    col = rgb(214, 209, 199) * (1 + .03 * mid + .022 * f + .03 * grain + .012 * trowel)[..., None]; col = lerp(col, rgb(192, 186, 174) * (1 + .06 * grain + .04 * f)[..., None], flake); col = col * (1 - .09 * ss(-.2, 2, big) - .14 * s1 * ss(0, 1, f) - .55 * c)[..., None]
    return col, h, .014
def tile():
    rs = np.random.default_rng(31); nx, ny = 52, 48; wx, wy = fbm(rs, .4, 3) * .0008, fbm(rs, .4, 3) * .0008; u, v = (X + wx) / W * nx, (Y + wy) / H * ny; cx, cy = np.floor(u).astype(int) % nx, np.floor(v).astype(int) % ny; i = cy * nx + cx; r = lambda: rs.random(nx * ny).astype(np.float32)[i]
    px, py = (u % 1 - .5) * W / nx + (r() - .5) * .0012, (v % 1 - .5) * H / ny + (r() - .5) * .0012; hw, rad = .0222, .0018; q = np.maximum(np.abs(px), np.abs(py)) - hw; sd = np.hypot(np.maximum(np.abs(px) - hw + rad, 0), np.maximum(np.abs(py) - hw + rad, 0)) - rad + np.minimum(q + rad, 0)
    big = fbm(rs, .6, 4); mid = fbm(rs, .1, 4); fine = fbm(rs, .01, 4); lost = (rs.random(nx * ny) + .30 * rs.random((ny // 4, nx // 4)).repeat(4, 0).repeat(4, 1).ravel() > 1.17).astype(np.float32)[i]; corner = ss(1.5, 2.1, fbm(rs, .03, 4)) * .006; face = (1 - ss(-.0016, .0004, sd + corner)) * (1 - lost)
    h = .0035 + .0005 * mid + .0004 * fine - lost * .0012 + face * (.0045 + ((r() - .5) * px + (r() - .5) * py) * .05 + (r() - .5) * .0008 + .00003 * fine)
    k = r(); base = rgb(202, 200, 190) * (1 + (k - .5) * .13 + .01 * fine)[..., None]; base = lerp(base, rgb(182, 184, 178), (r() > .86) * .8); g = rgb(140, 135, 126) * (1 + .07 * mid + .07 * fine)[..., None]
    col = lerp(g, base, face) * (1 - .20 * ss(-.3, 2, big) - .08 * ss(0, 2, mid))[..., None]; return col, h, .010
def aggregate():
    rs = np.random.default_rng(41); e, d, i, n = cells(rs, .022, .95); P = np.array([(150, 146, 138), (120, 116, 110), (172, 164, 150), (134, 112, 94), (98, 96, 95), (186, 182, 174), (146, 128, 108)], np.float32) / 255; c = P[rs.integers(0, len(P), n)][i] * (.85 + .3 * rs.random(n))[i][..., None]; big = fbm(rs, .5, 4); fine = fbm(rs, .006, 3); keep = (rs.random(n) + .12 * big.ravel()[rs.integers(0, M * M, n)] > .14)[i]
    face = ss(.0004, .0026, e) * keep; dome = np.sqrt(np.clip(e / .008, 0, 1)); h = .003 + .0004 * fine + face * (dome * .006 * (.6 + .6 * rs.random(n)[i]) + .0002 * fine); m = rgb(128, 124, 116) * (1 + .09 * fine)[..., None]
    return lerp(m, c * (1 + .05 * fine)[..., None], face) * (1 - .22 * ss(-.4, 2, big))[..., None], h, .012
def concrete():
    rs = np.random.default_rng(51); big = fbm(rs, .7, 5); mid = fbm(rs, .1, 5); fine = fbm(rs, .012, 4); grain = fbm(rs, .004, 2); e, d, i, n = cells(rs, .05, 1); rad = (.0012 + .004 * rs.random(n) ** 4)[i]; hole = (1 - ss(rad * .6, rad, d)) * (rs.random(n) < .55)[i]; c, s = cracks(rs, .9, .14, .0014); worn = ss(.9, 1.7, fbm(rs, .22, 5) + .3 * mid); board = np.abs((Y / .15) % 1 - .5) > .485
    h = .008 + .0010 * mid + .00025 * fine + .0002 * grain - hole * rad * .8 - c * .004 - worn * (.0014 + .0008 * fine) + board * .0007
    col = rgb(150, 146, 138) * (1 + .055 * mid + .035 * fine + .04 * grain)[..., None]; col = lerp(col, rgb(122, 114, 103) * (1 + .09 * fine)[..., None], worn * .3); return col * (1 - .15 * ss(-.4, 2, big) - .5 * hole - .5 * c - .1 * board)[..., None], h, .014
def metal():
    rs = np.random.default_rng(61); big = fbm(rs, .5, 5); mid = fbm(rs, .07, 5); fine = fbm(rs, .008, 4); runs = map_coordinates(fbm(rs, .05, 4), [(Y * .125 % H) / PY, X / PX], order=1, mode='grid-wrap'); a = fbm(rs, .09, 6, .62) + .55 * big; rust = ss(1.15, 1.45, a); halo = ss(.4, 1.3, a); streak = ss(.5, 2, runs + .5 * big)
    h = .004 + .0008 * fbm(rs, .5, 2) + .00005 * fine - rust * (.0005 - .00022 * fine) + ss(.95, 1.15, a) * (1 - rust) * .0005
    col = rgb(200, 200, 198) * (1 + .02 * mid + .012 * fine)[..., None]; col = lerp(col, rgb(150, 112, 84), halo * .35 + streak * .28); rc = lerp(np.broadcast_to(rgb(104, 54, 28), (M, M, 3)), rgb(150, 84, 42), np.clip(.5 + .3 * fine + .2 * mid, 0, 1)); return lerp(col, rc, rust), h, .008
def slate():
    rs = np.random.default_rng(71); big = fbm(rs, .6, 4); mid = fbm(rs, .08, 5); fine = fbm(rs, .007, 4); w = .5 + .5 * np.cos(X / .13 * 2 * np.pi); chip, _ = cracks(rs, .8, .08, .0016); moss = ss(1.0, 1.8, fbm(rs, .16, 5) + .4 * (1 - w))
    col = rgb(158, 157, 152) * (1 + .05 * mid + .05 * fine)[..., None]; col = lerp(col, rgb(84, 88, 70), moss * .55) * (1 - .22 * (1 - w) - .2 * ss(-.4, 2, big) - .5 * chip)[..., None]; return col, .002 + w * .034 + .0002 * fine - chip * .004, .038

LAYERS = [silicate, red, redold, plaster, tile, aggregate, concrete, metal, slate, silold]
def run(n): save(n, *LAYERS[n]())
if __name__ == '__main__':
    with ProcessPoolExecutor(int(os.environ.get('J', 3))) as ex: list(ex.map(run, [int(a) for a in sys.argv[1:]] or range(len(LAYERS))))

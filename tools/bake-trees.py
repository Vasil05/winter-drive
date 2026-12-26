"""Ліс: textures/bough*.webp (лапа ялинки зі снігом), birch*.webp, bush.webp, grass.webp, bark-*.webp.
Гілочки — фотоскани Poly Haven (fir_tree_01, grass_medium_02), лапу з них складено тут. Запуск: python3 tools/bake-trees.py [bough birch bush grass bark]"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
import photo
from photo import *

MODEL = os.environ.get('MODEL_CACHE', '/tmp/ph/m')


def part(model, kind, res='1k'):
    f = f'{MODEL}/{model}_{kind}_{res}'
    if not os.path.exists(f):
        os.makedirs(MODEL, exist_ok=True)
        e = json.loads(photo._curl(f'https://api.polyhaven.com/files/{model}'))[kind][res]
        photo._curl(e['png' if 'png' in e else 'jpg']['url'], f)
    return Image.open(f)


def sprites(model, boxes, kinds=('twig_diff', 'twig_nor_gl', 'twig_alpha'), res='2k'):
    """Вирізає гілочки з атласу. boxes: x0, y0, x1, y1, корінь x, y у частках"""
    c, n, a = (np.asarray(part(model, k, res).convert('RGB' if i < 2 else 'L')).astype(np.float32) / 255 for i, k in enumerate(kinds))
    S, out = c.shape[0], []
    for x0, y0, x1, y1, rx, ry in boxes:
        s = np.s_[int(y0 * S):int(y1 * S), int(x0 * S):int(x1 * S)]
        out.append((c[s], n[s] * 2 - 1, a[s], ((rx - x0) * S, (ry - y0) * S)))
    return out


class Sheet:
    def __init__(self, w, h):
        self.c, self.n, self.a, self.z = np.zeros((h, w, 3), np.float32), np.zeros((h, w, 3), np.float32), np.zeros((h, w), np.float32), np.zeros((h, w), np.float32)
        self.n[..., 2] = 1

    def put(self, sp, x, y, ang, scale, z, shade=1.0, flip=False):
        """Кладе гілочку коренем у (x, y); ang — куди росте, 0 праворуч, проти годинника"""
        c, n, a, (rx, ry) = sp
        h, w = a.shape
        R = int(np.hypot(w, h) * scale) + 2
        X0, Y0 = int(x) - R, int(y) - R
        x0, y0, x1, y1 = max(0, X0), max(0, Y0), min(self.a.shape[1], X0 + 2 * R), min(self.a.shape[0], Y0 + 2 * R)
        if x1 <= x0 or y1 <= y0:
            return
        gy, gx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        dx, dy = (gx - x) / scale, (y - gy) / scale  # y вгору
        t = ang - np.pi / 2  # у атласі гілочки ростуть угору
        u, v = dx * np.cos(t) + dy * np.sin(t), -dx * np.sin(t) + dy * np.cos(t)
        if flip:
            u = -u
        P = [ry - v, rx + u]
        m = nd.map_coordinates(a, P, order=1, cval=0)
        if m.max() < 0.1:
            return
        C = np.stack([nd.map_coordinates(c[..., k], P, order=1, mode='nearest') for k in range(3)], -1)
        M = np.stack([nd.map_coordinates(n[..., k], P, order=1, mode='nearest') for k in range(3)], -1)
        if flip:
            M[..., 0] *= -1
        M = np.stack([M[..., 0] * np.cos(t) - M[..., 1] * np.sin(t), M[..., 0] * np.sin(t) + M[..., 1] * np.cos(t), M[..., 2]], -1)
        s = np.s_[y0:y1, x0:x1]
        k = m[..., None]
        self.c[s] = self.c[s] * (1 - k) + C * shade * k
        self.n[s] = self.n[s] * (1 - k) + M * k
        self.z[s] = np.where(m > 0.4, np.maximum(self.z[s], z), self.z[s])
        self.a[s] = np.maximum(self.a[s], m)

    def stick(self, pts, w0, w1, col, z):
        """Гола гілка: ламана з товщиною"""
        g = np.random.default_rng(3)
        for (xa, ya), (xb, yb), f in zip(pts, pts[1:], np.linspace(0, 1, len(pts))):
            r = max(0.7, w0 + (w1 - w0) * f)
            m = int(r) + 2
            x0, x1, y0, y1 = int(max(0, min(xa, xb) - m)), int(min(self.a.shape[1], max(xa, xb) + m + 1)), int(max(0, min(ya, yb) - m)), int(min(self.a.shape[0], max(ya, yb) + m + 1))
            if x1 <= x0 or y1 <= y0:
                continue
            gy, gx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
            L = np.hypot(xb - xa, yb - ya) + 1e-6
            tx, ty = (xb - xa) / L, (yb - ya) / L
            t = np.clip((gx - xa) * tx + (gy - ya) * ty, 0, L)
            d = (gx - xa - tx * t) * -ty + (gy - ya - ty * t) * tx
            e = np.hypot(gx - xa - tx * t, gy - ya - ty * t)
            k = np.clip(r + 0.5 - e, 0, 1)
            q = np.clip(d / r, -1, 1)
            nx, ny, nz = -ty * q, -(tx * q), np.sqrt(np.maximum(0.05, 1 - q * q))
            s = np.s_[y0:y1, x0:x1]
            K = k[..., None]
            tex = (0.75 + 0.5 * g.random(k.shape))[..., None]
            self.c[s] = self.c[s] * (1 - K) + np.array(col, np.float32) * tex * K
            self.n[s] = self.n[s] * (1 - K) + np.stack([nx, ny, nz], -1) * K
            self.z[s] = np.where(k > 0.4, np.maximum(self.z[s], z), self.z[s])
            self.a[s] = np.maximum(self.a[s], k)


def bleed(c, a, n=24):
    """Розтягує колір за край, щоб на мип-рівнях не було темної облямівки"""
    m = (a > 0.5)
    i = nd.distance_transform_edt(~m, return_distances=False, return_indices=True)
    return c[i[0], i[1]]


def write(name, S, size=None, q=88):
    c, n = bleed(S.c, S.a), bleed(S.n, S.a)
    n = n / np.linalg.norm(n, axis=-1, keepdims=True).clip(1e-3)
    w, h = size or (S.a.shape[1], S.a.shape[0])
    f = lambda x: Image.fromarray((np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((w, h), Image.LANCZOS)
    f(c).save(f'{OUT}/{name}.webp', quality=q, method=6)
    # R, G нормаль; B прозорість: так картинка не псується множенням на альфу
    f(np.concatenate([n[..., :2] * 0.5 + 0.5, S.a[..., None]], -1)).save(f'{OUT}/{name}-n.webp', quality=92, method=6)


def snowfall(S, amount, seed, lump=9, thick=1.0, bias=None):
    """Сніг лягає туди, де хвоя густа й лежить вище, купками, і звисає з країв"""
    h, w = S.a.shape
    R = np.random.default_rng(seed)
    big = nd.gaussian_filter(R.random((h, w)).astype(np.float32), 26)
    mid = nd.gaussian_filter(R.random((h, w)).astype(np.float32), 9)
    small = nd.gaussian_filter(R.random((h, w)).astype(np.float32), 2.2)
    nrm = lambda x: (x - x.mean()) / x.std()
    dense = nd.gaussian_filter(S.a, lump)
    zz = nd.gaussian_filter(S.z * S.a, 5) / nd.gaussian_filter(S.a, 5).clip(0.05)
    v = dense * 1.6 + 0.40 * zz + 0.13 * nrm(big) + 0.055 * nrm(mid) + (0 if bias is None else bias)
    v = nd.gaussian_filter(v, lump * 0.45)
    cut = np.quantile(v[S.a > 0.5], 1 - amount)
    d = np.clip((v - cut) / 0.42, 0, None)
    m = np.clip(d * 14 + 0.35 * nrm(small) * (d < 0.1), 0, 1) * (nd.gaussian_filter(S.a, 2.5) > 0.16)
    m = nd.gaussian_filter(m.astype(np.float32), 0.8)
    H = np.sqrt(np.clip(d, 0, 1)) * 20 * thick + nrm(mid) * 0.9 + nrm(small) * 0.22
    H = nd.gaussian_filter(H * (m > 0.3), 1.6)
    gx, gy = np.gradient(H, axis=1), np.gradient(H, axis=0)
    N = np.stack([-gx, gy, np.ones_like(H)], -1)
    N /= np.linalg.norm(N, axis=-1, keepdims=True)
    occ = np.clip(1 - (nd.gaussian_filter(H, 10) - H).clip(0, None) * 0.05, 0.6, 1)
    C = np.stack([0.885 * occ, 0.915 * occ, 0.955 * occ], -1) * (0.97 + 0.02 * nrm(small)[..., None])
    # іній на хвої поруч зі снігом
    rime = np.clip(nd.gaussian_filter(m, 7) * 1.3, 0, 1)[..., None] * 0.22
    S.c = S.c * (1 - rime) + np.array([0.72, 0.77, 0.82], np.float32) * rime
    # тінь під купкою
    under = np.clip(nd.gaussian_filter(np.roll(m, 4, 0), 4) - m, 0, 1)[..., None]
    S.c = S.c * (1 - 0.45 * under)
    k = m[..., None]
    S.c, S.n = S.c * (1 - k) + C * k, S.n * (1 - k) + N * k
    S.a = np.maximum(S.a, m)
    return S


TWIGS = [(0.19, 0.03, 0.43, 0.32, 0.302, 0.310), (0.54, 0.09, 0.62, 0.24, 0.560, 0.228), (0.65, 0.03, 0.94, 0.38, 0.808, 0.368),
         (0.49, 0.25, 0.63, 0.41, 0.543, 0.397), (0.30, 0.39, 0.65, 0.78, 0.480, 0.773), (0.63, 0.45, 0.96, 0.84, 0.788, 0.829)]


def bough():
    """Лапа: основа ліворуч, росте праворуч. Другорядні гілки йдуть ялинкою, гілочки накладаються ярусами"""
    W, H = 2048, 1024
    S, R = Sheet(W, H), np.random.default_rng(5)
    tw = sprites('fir_tree_01', TWIGS)
    mainp = [(6 + t * (W * 0.93), H / 2 + 10 * np.sin(t * 5)) for t in np.linspace(0, 1, 24)]
    jobs = []
    for i in range(34):
        t = (i + 0.4) / 34
        s = 1 if i % 2 else -1
        x, y = 6 + t * W * 0.93, H / 2 + 10 * np.sin(t * 5)
        L = (0.47 * H) * (1 - t) ** 0.72 * R.uniform(0.86, 1.08) + 26
        a = s * R.uniform(0.80, 1.02)
        jobs.append((x, y, a, L, t))
    layer = []
    for x, y, a, L, t in jobs:
        n = max(2, int(L / 38))
        pts = [(x + np.cos(a) * L * q - 0.0, y - np.sin(a) * L * q) for q in np.linspace(0, 1, 7)]
        S.stick(pts, 5.5 * (1 - t) + 2, 1.5, (0.20, 0.15, 0.11), 0.1)
        for j in range(n):
            q = (j + 0.6) / n
            for side in (-1, 1):
                layer.append((R.random() * 0.7 + 0.3 * q, x + np.cos(a) * L * q, y - np.sin(a) * L * q, a + side * R.uniform(0.35, 0.85), R.choice([0, 2, 3, 5, 0, 2]), R.uniform(0.17, 0.27) * (1.05 - 0.35 * q)))
        layer.append((0.9 * R.random() + 0.1, x + np.cos(a) * L * 0.8, y - np.sin(a) * L * 0.8, a + R.uniform(-0.15, 0.15), R.choice([4, 5, 2]), R.uniform(0.20, 0.27)))
    for j in range(15):
        t = (j + 0.8) / 15
        layer.append((0.75 + 0.25 * R.random(), 6 + t * W * 0.90, H / 2, R.uniform(-0.35, 0.35), R.choice([4, 2, 5]), R.uniform(0.18, 0.26)))
    layer.append((1.0, W * 0.895, H / 2, 0.0, 4, 0.26))
    S.stick(mainp, 8, 2.5, (0.20, 0.15, 0.11), 0.2)
    for z, x, y, a, k, sc in sorted(layer):
        S.put(tw[k], x, y, a, sc, z, shade=0.42 + 0.58 * z ** 1.2, flip=R.random() < 0.5)
    S.c = np.clip(S.c * np.array([0.72, 0.86, 0.74], np.float32), 0, 1)  # узимку хвоя темніша й синіша
    bare = Sheet(W, H * 2)  # угорі лапа зі снігом, унизу гола: для звислого гілля й споду
    for k in 'cna':
        getattr(bare, k)[H:] = getattr(S, k)
    snowfall(S, 0.56, 9, 13)
    for k in 'cna':
        getattr(bare, k)[:H] = getattr(S, k)
    write('bough', bare)


def tree_lines(S, R, x, y, a, L, w, d, col, wob=0.26, up=0.0, kids=(5, 0.45, 0.65), keep=None, droop=0.0):
    pts, n, base = [(x, y)], max(4, int(L / 14)), a
    for i in range(n):
        a += (R.random() - 0.5) * wob + up * (np.pi / 2 - a) * 0.05 - droop * (1 if np.cos(a) > 0 else -1) * 0.06
        x, y = x + np.cos(a) * L / n, y - np.sin(a) * L / n
        pts.append((x, y))
    if d:
        for i in range(kids[0]):
            q = 0.22 + 0.74 * (i + R.random() * 0.8) / kids[0]
            p = pts[min(len(pts) - 1, int(q * (len(pts) - 1)))]
            s = 1 if (i + int(R.random() * 1.4)) % 2 else -1
            tree_lines(S, R, *p, a * 0.3 + base * 0.7 + s * R.uniform(kids[1], kids[1] + 0.45), L * kids[2] * R.uniform(0.65, 1.0) * (1.15 - 0.55 * q), w * 0.55, d - 1, col, wob, up, kids, keep, droop)
    S.stick(pts, w, w * 0.45, col, 0.3 + 0.2 * R.random())
    if keep is not None:
        keep.append(pts)


def rimed(S, R, lines, k, col=(0.86, 0.90, 0.95)):
    """Сніг, що лежить зверху на гілочках"""
    for p in lines:
        for i in range(len(p) - 1):
            dx, dy = p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]
            flat = abs(dx) / (np.hypot(dx, dy) + 1e-6)
            if R.random() < k * flat:
                w = R.uniform(0.9, 2.6) * (0.6 + 0.6 * flat)
                S.stick([(p[i][0], p[i][1] - w * 0.9), (p[i + 1][0], p[i + 1][1] - w * 0.9)], w, w * 0.8, col, 0.9)


def birch():
    """Гілля берези: тонкі пагони, що звисають"""
    S, R, keep = Sheet(1536, 1536), np.random.default_rng(14), []
    for q, L in ((0.0, 1380), (0.34, 1150), (-0.36, 1180)):
        tree_lines(S, R, 768, 1532, np.pi / 2 + q, L, 8, 3, (0.17, 0.12, 0.10), 0.13, 0.12, (11, 0.34, 0.46), keep, 0.05)
    rimed(S, R, keep, 0.5)
    write('birch', S, (1024, 1024))


def bush():
    S, R, keep = Sheet(1536, 1536), np.random.default_rng(23), []
    for i in range(13):
        tree_lines(S, R, 768 + (i - 6) * 26, 1532, np.pi / 2 - (i - 6) * 0.115 + R.uniform(-0.08, 0.08), R.uniform(700, 1050), 6, 2, (0.24, 0.17, 0.13), 0.25, 0.3, (7, 0.35, 0.42), keep)
    rimed(S, R, keep, 0.75)
    write('bush', S, (1024, 1024))


def grass():
    """Суха трава, що стирчить зі снігу: стебла зі скану"""
    S, R = Sheet(1024, 1024), np.random.default_rng(31)
    c = np.asarray(part('grass_medium_02', 'dry_diff', '2k').convert('RGB')).astype(np.float32) / 255
    a = np.asarray(part('grass_medium_02', 'Alpha', '2k').convert('L')).astype(np.float32) / 255
    lab, n = nd.label(nd.binary_dilation(a > 0.3, iterations=2))
    sp = []
    for sl in nd.find_objects(lab):
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        if h > 260 and w < 420:
            q = a[sl] * 1.0
            foot = q[-max(6, h // 30):].sum(0)
            rx = float((foot * np.arange(w)).sum() / max(foot.sum(), 1e-3)) if foot.sum() > 0 else w / 2
            nn = np.zeros(q.shape + (3,), np.float32)
            nn[..., 2] = 1
            pad = w  # стебло вужче за скан: стискаємо його по ширині
            c1, q1 = (np.asarray(Image.fromarray((x * 255).astype(np.uint8)).resize((max(6, int(w * 0.36)), h), Image.LANCZOS)).astype(np.float32) / 255 for x in (c[sl], q))
            sp.append((c1, nn[:, :c1.shape[1]], q1, (rx * 0.36, h - 1.0)))
    print('стебел', len(sp))
    for i in range(210):
        k = sp[R.integers(len(sp))]
        t = (R.random() - 0.5)
        S.put(k, 512 + t * 460, 1022, np.pi / 2 - t * 1.0 + R.normal(0, 0.12), R.uniform(300, 880) / k[2].shape[0], R.random(), shade=0.55 + 0.45 * R.random(), flip=R.random() < 0.5)
    g = lum(S.c)[..., None]
    S.c = np.clip((S.c * 0.6 + g * np.array([1.25, 1.05, 0.72], np.float32) * 0.5), 0, 1)
    snowfall(S, 0.10, 4, 4, 0.5)
    y, x = np.mgrid[0:1024, 0:1024].astype(np.float32)  # кущ росте з одного місця: унизу звужуємо
    t = np.clip((1023 - y) / 640, 0, 1)
    x = 512 + (x - 512) / (0.24 + 0.76 * t * t * (3 - 2 * t))
    for k, v in vars(S).items():
        if isinstance(v, np.ndarray) and v.shape[:2] == (1024, 1024):
            f = lambda q: nd.map_coordinates(q, [y, x], order=1, mode='constant', cval=0)
            setattr(S, k, f(v) if v.ndim == 2 else np.stack([f(v[..., i]) for i in range(v.shape[2])], -1))
    write('grass', S, (512, 512))


def bark():
    """Кора: ялина зі скану стовбура, береза — рахована (вільного скану берези немає)"""
    c = scan('pine_bark', 'Diffuse') * (0.45 + 0.55 * scan('pine_bark', 'AO'))[..., None]
    c = level(c * 0.55 + lum(c)[..., None] * 0.45, (0.33, 0.27, 0.235), 1.15)
    save('bark-0', c, slopes('pine_bark', 1.0), unit(scan('pine_bark', 'Displacement')), 1.0)
    R = np.random.default_rng(6)
    n = N
    base = 0.80 + 0.10 * (fbm(n, 6, 3, 5, 0.6, n, 14) - 0.5) + 0.05 * (fbm(n, 3, 5, 3, 0.6, n, 90) - 0.5)
    C = np.stack([base, base * 0.965, base * 0.90], -1)
    h = 0.5 + 0.10 * fbm(n, 8, 9, 5)
    dark = np.zeros((n, n), np.float32)
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    for i in range(520):  # сочевички: темні риски впоперек
        cx, cy, a, b = R.random() * n, R.random() * n, 5 + 70 * R.random() ** 2.6, 1.0 + 2.6 * R.random()
        dx, dy = (x[0] - cx + n / 2) % n - n / 2, (y[:, 0] - cy + n / 2) % n - n / 2
        ix, iy = np.abs(dx) < a * 1.3, np.abs(dy) < b * 4
        g = np.clip(1.6 - ((dx[ix][None] / a) ** 2 + (dy[iy][:, None] / b) ** 2) * 1.6, 0, 1)
        dark[np.ix_(iy, ix)] = np.maximum(dark[np.ix_(iy, ix)], g * R.uniform(0.45, 1))
    rough = fbm(n, 14, 21, 5, 0.65)
    for i in range(6):  # тріщини й чорні «очі» під гілками
        cx, cy, a, b = R.random() * n, R.random() * n, R.uniform(40, 130), R.uniform(14, 40)
        dx, dy = (x - cx + n / 2) % n - n / 2, (y - cy + n / 2) % n - n / 2
        r = (dx / a) ** 2 + ((dy - np.abs(dx) * 0.18) / b) ** 2 + (rough - 0.5) * 2.6
        g = np.clip((1 - r) * 3.5, 0, 1)
        dark = np.maximum(dark, g)
        h -= g * 0.25 * rough
    dark = np.clip(dark * (0.65 + 0.6 * rough), 0, 1)
    C = C * (1 - dark[..., None]) + np.array([0.115, 0.10, 0.095], np.float32) * (0.7 + 0.6 * rough[..., None]) * dark[..., None]
    h = h - dark * 0.10 + 0.05 * rough * dark
    save('bark-1', C, from_height(blur(h, 0.8) * 0.05, 1.0), unit(h), 1.0)


if __name__ == '__main__':
    for a in sys.argv[1:] or ['bough', 'birch', 'bush', 'grass', 'bark']:
        globals()[a]()
        print(a, 'готово')

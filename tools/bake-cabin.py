"""Рельєф салону, порахований кодом: textures/cabin-0.webp шкіра (зерно й м'які складки), cabin-2.webp пластик панелі (дрібна «апельсинова шкірка»).
RG — нахил, B — заглибини. Без чужих фотографій. cabin-1.webp (тканина) робить bake-walls.py. Запуск: python3 tools/bake-cabin.py"""
import numpy as np
from PIL import Image
N = 1024


def cells(n, seed, jitter=0.85):
    """Клітинки Вороного без шва: відстань до найближчої точки й різниця з другою, плюс випадкове число клітинки"""
    r = np.random.default_rng(seed); px, py, idv = r.random((3, n, n)); g = np.arange(N) * n / N; x, y = np.meshgrid(g, g); ix, iy = x.astype(int), y.astype(int)
    a = np.full((N, N), 9.0); b = a.copy(); who = np.zeros((N, N))
    for j in range(-2, 3):
        for i in range(-2, 3):
            cx, cy = (ix + i) % n, (iy + j) % n; d = np.hypot(ix + i + 0.5 + (px[cy, cx] - 0.5) * jitter - x, iy + j + 0.5 + (py[cy, cx] - 0.5) * jitter - y)
            near = d < a; b = np.where(near, a, np.minimum(b, d)); who = np.where(near, idv[cy, cx], who); a = np.where(near, d, a)
    return a, b - a, who


def noise(n, seed):
    r = np.random.default_rng(seed); f = np.fft.fft2(r.standard_normal((N, N))); k = np.hypot(*np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N)); q = np.fft.ifft2(f * np.exp(-(k / n) ** 2)).real; return q / q.std()


smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def save(i, h, k, dark):
    sx, sy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k, (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * k; l = np.sqrt(1 + sx ** 2 + sy ** 2)
    c = np.stack([0.5 - 0.5 * sx / l, 0.5 - 0.5 * sy / l, np.clip(0.5 * dark / dark.mean(), 0, 1)], -1).reshape(N // 2, 2, N // 2, 2, 3).mean((1, 3))
    Image.fromarray((c * 255 + 0.5).astype(np.uint8)).save(f'textures/cabin-{i}.webp', quality=90, method=6); print(i, np.abs(np.stack([sx, sy])).mean().round(3))


# Шкіра: горбки двох розмірів, між ними жолобки, поверх рідкі довгі складки
_, e1, w1 = cells(46, 1); _, e2, _ = cells(97, 2); fold = 1 - smooth(0.0, 0.16, np.abs(noise(5, 3) + 0.25 * noise(16, 4))); fold *= smooth(0.2, 1.1, noise(3, 5))
h = smooth(0.0, 0.42, e1) * (0.75 + 0.25 * w1) + 0.32 * smooth(0.0, 0.5, e2) - 0.9 * fold; save(0, h, 1.5, 0.62 + 0.38 * smooth(0, 0.3, e1) - 0.25 * fold)
# Пластик: дрібніші й нижчі зерна різного розміру
d, e, w = cells(74, 7); h = smooth(0.0, 0.5, e) * (0.35 + 0.65 * w) + 0.06 * noise(120, 8); save(2, h, 0.95, 0.74 + 0.26 * smooth(0, 0.35, e))

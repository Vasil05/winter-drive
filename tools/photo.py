"""Спільне для bake-*.py: фотоскани Poly Haven (CC0, https://polyhaven.com) і робота з рельєфом."""
import json, os, subprocess
import numpy as np
from PIL import Image
from scipy import ndimage as nd

CACHE = os.environ.get('PHOTO_CACHE', '/tmp/ph/t')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures')
N = 1024


def _curl(url, out=None):
    r = subprocess.run(['curl', '-sf', '-m', '200', '-A', 'texture-fetch/1.0', url] + (['-o', out] if out else []), capture_output=True, check=True)
    return r.stdout


def scan(name, kind, res='2k', n=N):
    """Карта фотоскану як float 0..1. kind: Diffuse, nor_gl, Displacement, AO, Rough"""
    d = f'{CACHE}/{name}'
    os.makedirs(d, exist_ok=True)
    have = [f for f in os.listdir(d) if f.startswith(f'{kind}_{res}.')]
    if not have:
        files = json.loads(_curl(f'https://api.polyhaven.com/files/{name}'))
        e = files[kind][res]
        x = 'jpg' if 'jpg' in e else 'png'
        _curl(e[x]['url'], f'{d}/{kind}_{res}.{x}')
        have = [f'{kind}_{res}.{x}']
    im = Image.open(f'{d}/{have[0]}')
    if kind in ('Displacement', 'AO', 'Rough'):
        a = np.asarray(im).astype(np.float32)
        if a.ndim == 3:
            a = a[..., 0]
        a /= 65535 if a.max() > 255 else 255
        im = Image.fromarray(a)
        return np.asarray(im.resize((n, n), Image.LANCZOS) if im.size != (n, n) else im)
    im = im.convert('RGB')
    if im.size != (n, n):
        im = im.resize((n, n), Image.LANCZOS)
    return np.asarray(im).astype(np.float32) / 255


def slopes(name, k=1.0, **kw):
    """Нахили поверхні з карти нормалей: (dx, dy), y вгору по картинці"""
    a = scan(name, 'nor_gl', **kw) * 2 - 1
    z = np.maximum(a[..., 2], 0.2)
    return np.stack([a[..., 0] / z, a[..., 1] / z], -1) * k


def blur(a, s):
    return nd.gaussian_filter(a, (s, s) + (0,) * (a.ndim - 2), mode='wrap')


def from_height(h, size):
    """Нахили з висоти в метрах; size — сторона плитки в метрах (або пара x, y)"""
    sx, sy = size if isinstance(size, tuple) else (size, size)
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * sx / h.shape[1])
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * sy / h.shape[0])
    return np.stack([-gx, gy], -1)


def noise(n, cells, seed, ny=None, cy=None):
    """Безшовний плавний шум 0..1"""
    ny = ny or n
    cy = cy or cells
    g = np.random.default_rng(seed).random((cy, cells)).astype(np.float32)
    y, x = np.mgrid[0:ny, 0:n]
    return nd.map_coordinates(g, [y * cy / ny, x * cells / n], order=3, mode='grid-wrap').clip(0, 1)


def fbm(n, cells, seed, oct=5, gain=0.55, ny=None, cy=None):
    v = s = 0
    a = 1.0
    for o in range(oct):
        c, d = cells << o, (cy or cells) << o
        if c > n // 2:
            break
        v = v + a * noise(n, c, seed * 17 + o, ny, d)
        s += a
        a *= gain
    v = v / s
    return (v - v.min()) / (v.max() - v.min())


def ao(h, size, k=1.0):
    """Затінення в щілинах: наскільки точка нижча за околицю"""
    px = h.shape[1] / size
    v = 0
    for r in (0.008, 0.02, 0.05):
        v = v + np.clip((blur(h, max(1, r * px)) - h) / r, 0, None)
    return np.exp(-k * v)


def lum(c):
    return c @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def level(c, target, keep=1.0):
    """Зсуває середній колір до target, контраст множить на keep"""
    m = c.reshape(-1, 3).mean(0)
    return np.clip(np.maximum(c / m, 0) ** keep * np.array(target, np.float32), 0, 1)


def save(name, rgb=None, slope=None, height=None, k=1.0, q=86, qn=88):
    """textures/<name>.webp колір; textures/<name>-n.webp: R, G нахил, B висота"""
    if rgb is not None:
        Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=q, method=6)
    if slope is not None:
        s = slope * k
        s = s / np.sqrt(1 + (s ** 2).sum(-1, keepdims=True))
        h = height if height is not None else np.full(s.shape[:2], 0.5, np.float32)
        a = np.concatenate([s * 0.5 + 0.5, h[..., None]], -1)
        Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/{name}-n.webp', quality=qn, method=6)


def unit(h, lo=0.5, hi=99.5):
    a, b = np.percentile(h, (lo, hi))
    return np.clip((h - a) / (b - a), 0, 1).astype(np.float32)

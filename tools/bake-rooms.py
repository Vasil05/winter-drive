#!/usr/bin/env python3
# Луна справжніх місць для src/place.js: з прев'ю Freesound робить sounds/room-*.mp3. Потрібні numpy, ffmpeg і доступ до cdn.freesound.org.
# Прибирає прямий звук (його гра має свій), вирівнює тембр мікрофона, а шум під кінець запису замінює рівним згасанням.
import subprocess, sys, os, tempfile, urllib.request
import numpy as np
FS, OUT = 48000, os.path.join(os.path.dirname(__file__), '..', 'sounds')
P = 'https://cdn.freesound.org/previews/'
# назва: [(запис, канал) ліворуч, (запис, канал) праворуч], з якої секунди після удару брати, довжина, тембр: наскільки луна тихіша за сам звук на 63…8000 Гц, дБ
ROOMS = {
  'tunnel': ([(P + '537/537673_4838691-hq.mp3', 0), (P + '537/537673_4838691-hq.mp3', 1)], 0.004, 2.8, [-9, -3, 0, 0, 0, -2, -7, -15]),
  'forest': ([(P + '463/463610_3323118-hq.mp3', 0), (P + '463/463609_3323118-hq.mp3', 1)], 0.016, 1.5, [-14, -7, -2, 0, 1, 0, -4, -11]),
  'street': ([(P + '537/537643_4838691-hq.mp3', 0), (P + '537/537643_4838691-hq.mp3', 1)], 0.014, 1.1, [-12, -5, -1, 0, 0, -1, -4, -10]),
}
BANDS = [63, 125, 250, 500, 1000, 2000, 4000, 8000]
def load(url, tmp={}):
  if url not in tmp:
    f = tempfile.NamedTemporaryFile(suffix='.mp3', delete=False); f.write(urllib.request.urlopen(url).read()); f.close()
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f.name, '-ar', str(FS), '-ac', '2', '-f', 'f32le', '-'], capture_output=True, check=True).stdout; os.unlink(f.name); tmp[url] = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(float)
  return tmp[url]
def shape(x, start, sec, want):
  k = int(np.abs(x).argmax()); x = x[k + int(start * FS):][:int((sec + 0.6) * FS)]; n = len(x); X = np.fft.rfft(x); f = np.maximum(np.fft.rfftfreq(n, 1 / FS), 1); out = np.zeros(n); t = np.arange(n) / FS
  for i, c in enumerate(BANDS): # октава: рівний горб у логарифмічній шкалі, разом дають одиницю
    q = np.log2(f / c); w = np.clip(1 - np.abs(q), 0, 1)
    if i == 0: w = np.where(q < 0, np.clip(1 + q * 1.5, 0, 1), w)
    if i == len(BANDS) - 1: w = np.where(q > 0, np.clip(1 - q, 0, 1), w)
    y = np.fft.irfft(X * w, n); m = int(0.03 * FS); e = np.sqrt(np.convolve(y * y, np.ones(m) / m, 'same')) + 1e-9; d = 20 * np.log10(e / e[:int(0.12 * FS)].max())
    a = int(np.argmax(d < -4)); b = int(np.argmax(d < -19)) or n - 1; b = max(b, a + int(0.05 * FS)); p = np.polyfit(t[a:b], d[a:b], 1); p[0] = min(p[0], -60 / 4.5); fit = np.polyval(p, t) # пряма згасання
    y *= np.where(t > t[b], np.minimum(1, 10 ** ((fit - d) / 20)), 1); out += y / np.sqrt((y * y).sum()) * 10 ** ((want[i] + 3 * (i - 4)) / 20)
  out = out[:int(sec * FS)]; n = len(out); r = int(0.003 * FS); out[:r] *= np.linspace(0, 1, r); q = int(0.3 * sec * FS); out[-q:] *= np.cos(np.linspace(0, np.pi / 2, q)) ** 2; return out
for name in sys.argv[1:] or ROOMS:
  src, start, sec, want = ROOMS[name]; y = np.stack([shape(load(u)[:, c], start, sec, want) for u, c in src], 1); y /= np.sqrt((y * y).sum(0)); y *= 0.9 / np.abs(y).max()
  f = os.path.join(OUT, f'room-{name}.mp3'); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(FS), '-ac', '2', '-i', '-', '-b:a', '112k', '-joint_stereo', '0', '-map_metadata', '-1', f], input=y.astype(np.float32).tobytes(), check=True)
  e = (y * y).sum(1); s = np.cumsum(e[::-1])[::-1]; d = 10 * np.log10(s / s[0] + 1e-12); print(name, os.path.getsize(f), 'байт; тихішає на 20 дБ за %.2f с, на 40 дБ за %.2f с; схожість боків %.2f' % (np.argmax(d < -20) / FS, np.argmax(d < -40) / FS, np.corrcoef(y.T)[0, 1]))

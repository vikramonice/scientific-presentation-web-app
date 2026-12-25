"""Full-size stand-in figures for the speed test: radargram-like PNGs, 6000 pixels wide."""
import sys, numpy as np
from multiprocessing import Pool
from PIL import Image, ImageDraw
def one(i):
    r = np.random.default_rng(i); W, H = 6000, 3000 + 150 * (i % 5)
    a = r.normal(150, 26, (H // 2, W // 2)).repeat(2, 0).repeat(2, 1)
    y = np.arange(H)[:, None]; x = np.arange(W)[None, :]
    for k in range(9): a -= 90 * np.exp(-((y - (300 + k * 260 + 120 * np.sin(x / 700 + k + i))) / 9) ** 2)
    im = Image.fromarray(np.clip(a, 0, 255).astype('uint8')).convert('RGB'); d = ImageDraw.Draw(im); d.rectangle([0, 0, W - 1, H - 1], outline=(0, 0, 0), width=12)
    im.save(f'{sys.argv[1]}/Fig{i}.png', compress_level=3)
if __name__ == '__main__':
    with Pool(4) as p: p.map(one, range(1, int(sys.argv[2]) + 1))

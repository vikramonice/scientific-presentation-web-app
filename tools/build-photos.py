"""Invented polar scenes, drawn from noise: stand-ins for field photos in the example."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, gaussian_filter1d
out = "public/sample/figures"
def lerp(a, b, k): return np.asarray(a, float)*(1-k)+np.asarray(b, float)*k
def ridge(rng, w, rough, amp):
    x = np.zeros(w)
    for o in range(9): 
        n = 2**o+2; x += np.interp(np.linspace(0, n-1, w), np.arange(n), rng.normal(size=n))*rough**o
    x -= x.mean(); return x/np.abs(x).max()*amp
def base(rng, w, h, sky, horizon):
    y = np.linspace(0, 1, h)[:, None, None]; img = lerp(sky[0], sky[1], np.clip(y/horizon, 0, 1)**1.3)*np.ones((h, w, 1))
    n = sum(gaussian_filter(rng.normal(size=(h, w)), (s/4, s*1.6), mode='wrap')*s for s in (30, 80, 170)); n = (n-n.mean())/n.std()
    return img + np.clip(n, 0, 3)[..., None]*np.array([9, 9, 9])*(1-y*.6)
def mountains(img, rng, line, col, snow, light, rough=.56, amp=.12):
    h, w, _ = img.shape; r = (line*h - (ridge(rng, w, rough, amp*h)+amp*h*.5)).astype(float); yy = np.arange(h)[:, None]
    tex = gaussian_filter(rng.normal(size=(h, w)), (7, 2.5)); tex /= tex.std(); slope = gaussian_filter1d(np.gradient(r), 5); slope /= np.abs(slope).max()
    depth = np.clip((yy-r)/(amp*h*1.6), 0, 1); k = np.clip(.5+light*slope*1.6+tex*.33-depth*.15, 0, 1)
    m = (yy > r)[..., None]; body = np.asarray(col)*(1-k[..., None])+np.asarray(snow)*k[..., None]
    a = gaussian_filter(m[..., 0].astype(float), .8)[..., None]; img[:] = img*(1-a)+body*a
def ground(img, rng, line, near, far, ripple=1.):
    h, w, _ = img.shape; y0 = int(line*h); H = h-y0; k = np.linspace(0, 1, H)[:, None]
    g = np.zeros((H, w))
    n = gaussian_filter(rng.normal(size=(H*2, w)), (3, 30))+.7*gaussian_filter(rng.normal(size=(H*2, w)), (9, 90))*3; n /= n.std()
    rows = (np.linspace(0, 1, H)**.55*(H*2-1)).astype(int); g = n[rows]*(.25+.9*k)
    img[y0:] = lerp(far, near, k[..., None])+g[..., None]*np.array([13, 11, 8])*ripple
def finish(img, rng, name, size=None):
    im = img+rng.normal(size=img.shape[:2])[..., None]*2.2; im = Image.fromarray(np.clip(im, 0, 255).astype('uint8'))
    return im
def tent(d, x, y, s, c, dark):
    d.polygon([(x-s, y), (x-s*.12, y-s*.95), (x+s*.25, y)], fill=c); d.polygon([(x+s*.25, y), (x-s*.12, y-s*.95), (x+s*1.05, y-s*.1)], fill=dark)
    d.polygon([(x-s*.35, y), (x-s*.12, y-s*.6), (x+s*.02, y)], fill=tuple(int(v*.45) for v in c)); d.polygon([(x-s, y), (x+s*.25, y), (x+s*1.05, y-s*.1), (x+s*1.7, y+s*.12), (x, y+s*.16)], fill=(120, 146, 176))
def person(d, x, y, s, c):
    d.rounded_rectangle([x-s*.16, y-s*.72, x+s*.16, y-s*.3], s*.1, fill=c); d.rectangle([x-s*.13, y-s*.34, x-s*.02, y], fill=(28, 32, 44)); d.rectangle([x+s*.02, y-s*.34, x+s*.13, y], fill=(28, 32, 44)); d.ellipse([x-s*.11, y-s*.95, x+s*.11, y-s*.72], fill=(60, 44, 40))
def save(im, f, q=80): im.filter(ImageFilter.GaussianBlur(.6)).save(f'{out}/{f}', quality=q, optimize=True, progressive=False)

r = np.random.default_rng(8); w, h = 1800, 1200 # camp, low sun
img = base(r, w, h, ((88, 130, 178), (246, 214, 186)), .52); mountains(img, r, .55, (92, 104, 132), (238, 222, 214), -1, amp=.14); mountains(img, r, .585, (70, 84, 114), (226, 222, 228), -1, amp=.05)
ground(img, r, .575, (196, 211, 230), (240, 230, 226)); im = finish(img, r, 'camp'); d = ImageDraw.Draw(im)
for x, y, s, c, k in ((620, 760, 62, (226, 120, 34), (178, 84, 22)), (830, 790, 74, (232, 132, 40), (184, 90, 24)), (1080, 830, 92, (204, 52, 40), (150, 34, 30))): tent(d, x, y, s, c, k)
person(d, 1290, 870, 92, (30, 90, 170)); person(d, 1345, 880, 96, (200, 40, 50)); save(im, 'Camp.jpg')
r = np.random.default_rng(21); w, h = 1200, 1500 # drilling, upright
img = base(r, w, h, ((58, 108, 168), (190, 214, 232)), .6); mountains(img, r, .62, (84, 100, 128), (236, 240, 246), 1, amp=.05); ground(img, r, .62, (206, 220, 236), (236, 242, 248)); im = finish(img, r, 'd'); d = ImageDraw.Draw(im)
d.polygon([(600, 330), (612, 330), (800, 1120), (780, 1120)], fill=(50, 56, 66)); d.polygon([(600, 330), (588, 330), (400, 1120), (420, 1120)], fill=(66, 72, 84)); d.rectangle([594, 330, 606, 1120], fill=(190, 60, 40)); d.rectangle([560, 780, 640, 900], fill=(226, 160, 40)); d.ellipse([540, 1090, 660, 1130], fill=(90, 120, 160))
person(d, 330, 1180, 330, (214, 70, 36)); person(d, 905, 1160, 320, (34, 92, 170)); save(im, 'Drill.jpg')
r = np.random.default_rng(5); w, h = 1800, 1100 # ice edge, from the air
yy, xx = np.mgrid[0:h, 0:w]; n = sum(gaussian_filter(r.normal(size=(h, w)), s)*s for s in (6, 16, 44, 110)); n /= n.std(); edge = h*.46+np.array(ridge(r, w, .6, 90))
sea = np.stack([18+n*5, 52+n*8, 82+n*9], -1); ice = np.stack([226+n*9, 236+n*7, 244+n*5], -1); k = 1/(1+np.exp((yy-edge)/1.6)); img = ice*k[..., None]+sea*(1-k[..., None])
wall = np.exp(-((yy-edge-16)/11)**2)[..., None]; img = img*(1-wall*.85)+np.array([120, 178, 206])*wall*.85
fl = gaussian_filter(r.normal(size=(h, w)), 11); fl /= fl.std(); m = gaussian_filter(((fl > 1.15) & (yy > edge+46)).astype(float), 1.2)[..., None]; img = img*(1-m)+np.array([222, 234, 242])*m; im = finish(img, r, 'e'); save(im, 'Ice edge.jpg')
r = np.random.default_rng(33); w, h = 1600, 1067 # night, aurora
img = base(r, w, h, ((8, 14, 34), (24, 44, 72)), .7); yy, xx = np.mgrid[0:h, 0:w]
for c0, a, col in ((.38, 70, (70, 240, 160)), (.27, 90, (60, 200, 190))):
    c = c0*h+ridge(r, w, .38, a)+np.linspace(60, -70, w); ray = .55+.45*np.clip(gaussian_filter1d(r.normal(size=w), 7)*4, -1, 1); g = np.where(yy < c, np.exp(-(c-yy)/170), np.exp(-(yy-c)/26))*ray; img += g[..., None]*np.array(col)*.72
st = r.random((h, w)) > .9993; img[st & (yy < .66*h)] += 150; mountains(img, r, .72, (12, 18, 32), (54, 78, 100), 1, amp=.07); ground(img, r, .715, (44, 78, 92), (58, 104, 110), .7); im = finish(img, r, 'n'); d = ImageDraw.Draw(im); tent(d, 1130, 880, 66, (240, 170, 70), (190, 110, 40)); save(im, 'Aurora.jpg')

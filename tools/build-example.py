"""Draws the figures of the built-in example. Every number in them is invented."""
import numpy as np, matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.gridspec import GridSpec
out = 'public/sample/figures/'
plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 13, 'axes.spines.top': False, 'axes.spines.right': False})
rng = np.random.default_rng(4)
blue, orange, ink = '#1f5fbf', '#c8641b', '#17191e'

def smooth(a, s):
    from scipy.ndimage import gaussian_filter; return gaussian_filter(a, s, mode='reflect')

# radargram: a long, wide profile
nx, nz = 1400, 420
x = np.linspace(0, 60, nx); z = np.linspace(0, 1400, nz)
bed = 820 + 260*np.exp(-((x-38)/7)**2) - 180*np.exp(-((x-14)/6)**2) + 40*np.sin(x/3)
img = smooth(rng.normal(size=(nz, nx)), (1, 2.2))*.55
for k in range(1, 15):
    d = bed*k/16.5 + 6*np.sin(x/5+k)
    img += (1.5*np.exp(-k/11))*np.exp(-((z[:, None]-d)/7)**2)
img += 3.2*np.exp(-((z[:, None]-bed)/11)**2) - .5*(z[:, None] > bed+14)
fig, ax = plt.subplots(figsize=(14, 5), dpi=170, layout='constrained')
ax.imshow(img, extent=[0, 60, 1400, 0], aspect='auto', cmap='gray_r', vmin=-1.2, vmax=2.6)
ax.set(xlabel='Distance (km)', ylabel='Depth (m)'); fig.savefig(out+'Radargram.png'); plt.close()

# three panels: a map, a profile, a histogram
fig = plt.figure(figsize=(14, 6.4), dpi=170, layout='constrained'); gs = GridSpec(2, 2, figure=fig, width_ratios=[1.1, 1])
f = smooth(rng.normal(size=(300, 330)), 26); f = (f-f.min())/np.ptp(f)*-900+150
a = fig.add_subplot(gs[:, 0]); m = a.imshow(f, extent=[0, 110, 0, 100], cmap='Blues_r', aspect='auto')
a.plot([12, 96], [22, 78], color=orange, lw=3); a.set(xlabel='East (km)', ylabel='North (km)'); fig.colorbar(m, ax=a, label='Bed elevation (m)', shrink=.8)
b = fig.add_subplot(gs[0, 1]); s = np.linspace(0, 100, 300)
obs = -420-210*np.exp(-((s-64)/13)**2)+18*np.sin(s/4); mod = -400-60*np.exp(-((s-58)/26)**2)
b.plot(s, mod, color=orange, lw=2.5, label='Gravity model'); b.plot(s[::8], obs[::8], 'o', color=blue, ms=5, label='Seismic'); b.set(xlabel='Distance (km)', ylabel='Seafloor (m)'); b.legend(frameon=False)
c = fig.add_subplot(gs[1, 1]); c.hist(obs-mod, 24, color=blue, rwidth=.9); c.axvline(0, color=ink, lw=1); c.set(xlabel='Seismic minus model (m)', ylabel='Picks')
fig.canvas.draw()
for ax_, t in ((a, 'a'), (b, 'b'), (c, 'c')): ax_.set_title(f'({t})', loc='left', fontweight='bold')
fig.savefig(out+'Seafloor.png')
r = fig.canvas.get_renderer(); W, H = fig.bbox.width, fig.bbox.height
for ax_, t in ((a, 'a'), (b, 'b'), (c, 'c')):
    q = ax_.get_tightbbox(r); print(t, f'{q.x0/W*100:.1f},{(1-q.y1/H)*100:.1f} {q.width/W*100:.1f}x{q.height/H*100:.1f}')

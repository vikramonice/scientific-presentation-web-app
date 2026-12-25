"""Build the static, subset fonts in public/fonts from Google Fonts sources.

Typst wants static fonts, and Google Fonts ships variable ones, so each weight
is cut out here once. Usage: python3 tools/build-fonts.py <download-cache-dir>
Needs: pip install fonttools
"""
import json, os, sys, urllib.parse, urllib.request
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

G = "https://raw.githubusercontent.com/google/fonts/main/ofl/"
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "fonts")
CACHE = sys.argv[1] if len(sys.argv) > 1 else ".font-cache"
os.makedirs(CACHE, exist_ok=True)
os.makedirs(OUT, exist_ok=True)

# family, output stem, source file, axes, weight, italic
JOBS = []
def add(family, stem, src, axes, weight, italic=False):
    JOBS.append((family, stem, src, axes, weight, italic))

for w in (400, 600):
    add("IBM Plex Sans", f"PlexSans-{w}", "ibmplexsans/IBMPlexSans[wdth,wght].ttf", dict(wdth=100, wght=w), w)
    add("Source Serif 4", f"SourceSerif4-{w}", "sourceserif4/SourceSerif4[opsz,wght].ttf", dict(opsz=32, wght=w), w)
    add("Inter", f"Inter-{w}", "inter/Inter[opsz,wght].ttf", dict(opsz=24, wght=w), w)
    add("Fraunces", f"Fraunces-{w}", "fraunces/Fraunces[SOFT,WONK,opsz,wght].ttf", dict(SOFT=0, WONK=0, opsz=72, wght=w), w)
for w in (400, 700):
    add("Space Grotesk", f"SpaceGrotesk-{w}", "spacegrotesk/SpaceGrotesk[wght].ttf", dict(wght=w), w)
add("Fraunces", "Fraunces-800", "fraunces/Fraunces[SOFT,WONK,opsz,wght].ttf", dict(SOFT=0, WONK=0, opsz=144, wght=800), 800)
add("IBM Plex Sans", "PlexSans-400i", "ibmplexsans/IBMPlexSans-Italic[wdth,wght].ttf", dict(wdth=100, wght=400), 400, True)
add("Source Serif 4", "SourceSerif4-400i", "sourceserif4/SourceSerif4-Italic[opsz,wght].ttf", dict(opsz=32, wght=400), 400, True)
add("Inter", "Inter-400i", "inter/Inter-Italic[opsz,wght].ttf", dict(opsz=24, wght=400), 400, True)
add("Fraunces", "Fraunces-400i", "fraunces/Fraunces-Italic[SOFT,WONK,opsz,wght].ttf", dict(SOFT=0, WONK=0, opsz=72, wght=400), 400, True)
add("IBM Plex Mono", "PlexMono-400", "ibmplexmono/IBMPlexMono-Regular.ttf", None, 400)
add("IBM Plex Mono", "PlexMono-600", "ibmplexmono/IBMPlexMono-SemiBold.ttf", None, 600)
add("Atkinson Hyperlegible", "Atkinson-400", "atkinsonhyperlegible/AtkinsonHyperlegible-Regular.ttf", None, 400)
add("Atkinson Hyperlegible", "Atkinson-700", "atkinsonhyperlegible/AtkinsonHyperlegible-Bold.ttf", None, 700)
add("Atkinson Hyperlegible", "Atkinson-400i", "atkinsonhyperlegible/AtkinsonHyperlegible-Italic.ttf", None, 400, True)

# Latin, Latin Extended, Greek, Cyrillic, punctuation, sub/superscripts, arrows, maths, shapes
RANGES = [(0x20, 0x24F), (0x2B0, 0x36F), (0x370, 0x3FF), (0x400, 0x45F), (0x1E00, 0x1EFF),
          (0x2000, 0x20BF), (0x2100, 0x22FF), (0x25A0, 0x25FF), (0x2713, 0x2717)]

def fetch(src):
    path = os.path.join(CACHE, src.replace("/", "_"))
    if not os.path.exists(path):
        urllib.request.urlretrieve(G + urllib.parse.quote(src), path)
    return path

def rename(font, family, weight, italic):
    style = {400: "Regular", 600: "SemiBold", 700: "Bold", 800: "ExtraBold"}[weight]
    if italic:
        style = "Italic" if weight == 400 else style + " Italic"
    n = font["name"]
    n.names = [r for r in n.names if r.nameID in (0, 13, 14)]
    ps = f"{family.replace(' ', '')}-{style.replace(' ', '')}"
    for nid, val in {1: family, 2: "Italic" if italic else ("Bold" if weight == 700 else "Regular"),
                     3: ps, 4: f"{family} {style}", 6: ps, 16: family, 17: style}.items():
        n.setName(val, nid, 3, 1, 0x409)
    font["OS/2"].usWeightClass = weight

for family, stem, src, axes, weight, italic in JOBS:
    font = TTFont(fetch(src))
    if axes:
        font = instancer.instantiateVariableFont(font, axes)
    opt = subset.Options(layout_features=["*"], name_IDs=["*"], notdef_outline=True, hinting=False)
    s = subset.Subsetter(opt)
    s.populate(unicodes=[c for a, b in RANGES for c in range(a, b + 1)])
    s.subset(font)
    rename(font, family, weight, italic)
    font.save(os.path.join(OUT, stem + ".ttf"))

math = os.path.join(OUT, "NewCMMath-Regular.otf")
if not os.path.exists(math):
    urllib.request.urlretrieve("https://raw.githubusercontent.com/typst/typst-assets/main/files/fonts/NewCMMath-Regular.otf", math)
names = sorted(f for f in os.listdir(OUT) if f.endswith((".ttf", ".otf")))
json.dump(names, open(os.path.join(OUT, "fonts.json"), "w"), indent=0)
print(len(names), "fonts,", sum(os.path.getsize(os.path.join(OUT, f)) for f in names) // 1024, "KB")

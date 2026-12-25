# Sastrugi

Write a scientific talk as plain Markdown. The slides follow as you type, and the result is a PDF.

![The editor with the built-in example](docs/screenshot.png)

- Plain paragraphs are your speaker notes. Only marked lines show on the slide.
- It runs in the browser: nothing is uploaded, and it works offline after the first visit.
- On a computer (Chrome or Edge) it edits files in a folder you pick, for example inside OneDrive. On a phone it reads and edits the same files through OneDrive.
- [Typst](https://typst.app) sets the slides, compiled to WebAssembly and running in a background worker.

## Start

```sh
npm install
npm run dev        # open the address it prints
npm run build      # the finished app, in dist/
```

`dist/` is a plain static site. The workflow in `.github/workflows/pages.yml` puts it on GitHub Pages when you start it from the Actions tab, once Pages is set to "GitHub Actions" in the repository settings. On a free GitHub plan, Pages needs a public repository. In Chrome or Edge, choose "Install" to get it as an app.

## Writing

```markdown
---
title: A deep trough
template: quiet        # quiet, editorial, field, plain, poster
palette: verdigris     # optional, one of the template's six
mode: light            # light or dark
numbers: total         # total (7 / 24), plain (7) or off
progress: true
minutes: 12
bibliography: refs.bib
---
/title

Good morning. This is a note, it never shows.

---
## Line T crosses a trough
/fig Fig2 panel a

--- build
/circle a:92,75 4 "614 m"

Same slide, one change, same number.
```

| Write | Get |
|---|---|
| `# ` or `## ` heading, `> ` line, or a line indented with Tab | Shows on the slide. Lists too: `> - point` |
| `---` | New slide |
| `--- build` | The slide before, plus the change below it. The number stays |
| `--- again` or `--- again name` | The same slide once more |
| `--- backup` | Backup slides from here, without numbers |
| `$$ … $$`, `$v_i$` | Equations in LaTeX (`math: typst` for Typst's own) |
| `[@key]`, `@key` | Citation from the `.bib` file, with a short cite at the foot |
| `// text` | A comment |

Type `/` at the start of a line for the commands:

| Command | What it does |
|---|---|
| `/fig Fig2` | Place and fit a figure. The name can be the start of the file name |
| `/fig Fig2 reveal a b c` | Panels one after another, from one image file |
| `/fig Fig2 step a b c` | One panel at a time, each filling the slide |
| `/fig Fig2 panel b` | Crop to one panel |
| `/fig Fig2 zoom 60,50 30x30` | Enlarge a part: centre, then size |
| `/fig Fig2 inset 60,50 30x30` | The whole figure with an enlarged part beside it |
| `/photos camp "Our camp"` | A photo over the whole slide, with its caption |
| `/photos camp drill ship "All"` | A collage, arranged so that little is trimmed. `camp "A" drill "B"` gives each its own caption |
| `/photos camp right` | Photo to the edge on one half, text on the other. Also `left`, `whole` (untrimmed), `top` (caption above), and `camp 30,60` to keep a spot in view |
| `/background ice` | Background of this slide: `ice`, `moss`, `sand`, `clay`, `plum`, `slate`, each also as `dark ice` or `light ice`; `dark`, `light`, `accent`, `#0a2540`, or the name of a photo |
| `/background ice from here` | The same for all slides from here on, until `/background normal from here`. For the whole talk, write `background: ice` at the top |
| `/text dark`, `/captions light` | A background behind the words, or behind the captions: `dark`, `light`, `none`, `normal`. For the whole talk, write `text: dark` or `captions: light` at the top |
| `/photos camp crop 10,20 60x50` | Only this part of the photo: corner, then size. Also for `/background` and `/fig` |
| `/circle 62,70 6 "text"`, `/arrow 40,30 > 62,70`, `/box`, `/label` | Marks on the figure |
| `/dim except b` | Fade the rest |
| `/big 614 m \| deepest point` | Big number |
| `/left`, `/right` | Side by side |
| `/source`, `/credit Fig2 Name (2026)` | Source for this slide, or credit wherever the figure is used |
| `/title`, `/section`, `/outline`, `/references`, `/qr` | Slides that fill themselves |
| `/include Other talk#slide` | A slide from another talk, still linked to it |
| `/tags long` | Leave this slide out of the other versions |

Positions are percent of the whole figure, from the top left. `b:50,50` means the middle of panel b. You can also draw all of this with the mouse: open a figure in the Figures tab.

Each template sets photo captions in its own way: Quiet in white on a soft shadow, Editorial in italics below a framed picture, Field as a small label, Plain talk large in a band below, Poster-style on a block of colour. `captions: shade`, `plate`, `label`, `band` or `block` at the top of a talk chooses another one. On a tinted background, text and accent colours adjust until they can be read.

Each template has six palettes besides its own colours, in light and dark. Pick one under **Style**, or write `palette: name` at the top. A palette sets the accent, a second colour, the highlighter and the paper. They start from published colours:

| Template | Palettes | After |
| --- | --- | --- |
| Quiet | china, verdigris, arterial, sap, imperial, orpiment | [Werner's Nomenclature of Colours](https://www.c82.net/werner) by Patrick Syme, the naturalist's colour book that Darwin used on the Beagle |
| Editorial | cambrian, ordovician, devonian, triassic, jurassic, proterozoic | The colours of the [geological time chart](https://stratigraphy.org/chart), set by the Commission for the Geological Map of the World |
| Field | batlow, lajolla, hawaii, imola, acton, oslo | [Scientific colour maps](https://www.fabiocrameri.ch/colourmaps/) by Fabio Crameri |
| Plain talk | indigo, teal, wine, green, orange, purple | [Colour schemes](https://personal.sron.nl/~pault/) by Paul Tol, made with colour-blind readers in mind |
| Poster-style | lyons, pansy, benzol, dusky, violet, russet | [Colour combinations](https://en.wikipedia.org/wiki/Sanzo_Wada) by Sanzo Wada, 1933 and 1934 |

Colours are made darker or lighter where words need it; the hue stays. `node tools/build-palettes.mjs` makes them. An `accent: "#1c4286"` at the top of a talk goes before the palette, and the palette goes before the institute's colour.

The slide you are on has small buttons below it: **A** for the words and **A** for the captions (each tap takes the next background), **Crop** when there is a picture, and **Background**. They only write the lines above into your text. A crop never touches the photo file, and what you crop away is left out of the PDF.

## Laptop and phone

A talk is made for one shape, chosen when you create it: laptop (default) or phone (`format: phone` at the top). The two icons above the slides show the other one, arranged from the same text: what stands side by side goes below each other, and a wide photo is shown whole. Looking at it, or exporting it, changes nothing in the talk.

The PDF button makes slides in either shape, an A4 handout, and **Notes on your phone**: one tall page per click with the slide on top and what you say below in large type, on a dark page. Long notes go on to a second page with the slide repeated.

The writing guide beside the slides lists all of this. A click puts a line in, and the button "Guide" hides it.

Two files are shared by every talk in a folder:

```yaml
# figures.yml
Fig2:
  file: Fig2_trough.png
  credit: Author et al. (2026)
  panels: { a: "0,0 100x48", b: "0,50 41x50" }
```

```yaml
# institutes.yml, used with "institute: mine" at the top of a talk
mine:
  name: My institute
  accent: "#1f5fbf"
  accent-dark: "#7fb0ff"
  logo: logos/mine.svg
  logo-dark: logos/mine-white.svg
```

## OneDrive on a phone

Microsoft wants every app that opens OneDrive to be registered. This is free and done once:

1. Open entra.microsoft.com, then App registrations, New registration.
2. Allow accounts in any organisation and personal Microsoft accounts.
3. Add a redirect address of the type "Single-page application": the exact address where you host this app, ending in `/`.
4. In the app choose "Connect to OneDrive" and paste the Application (client) ID.

A work or school account may need its administrator to approve the app. If a talk changed on two devices, both versions are kept: the other one keeps the name, yours is saved next to it as "my copy".

## Good to know

- Cropping, zooming and hiding panels do not remove anything from the image inside the PDF. Do not hide unpublished results that way in a file you share: crop the image itself.
- Photos in a PDF are freed of the camera's notes: place, time and device. The originals in your folder are not touched.
- The checker measures text that the app sets. It cannot read the size of text inside an image.
- Figures can be PNG, JPEG, WebP, GIF and SVG. Export PDF figures as SVG or PNG first.

## Speed

`npm run speed` types into a 40-slide talk with twelve 6000 pixel wide figures (108 MB) and measures from key press to painted slide. The target is 200 ms. It needs Python with NumPy and Pillow to draw the figures once.

How it stays fast: each slide is its own small document, so an edit compiles one slide. The compiler never opens a figure for the preview, it lays out an empty stand-in and the page puts a light copy there. Only slides near the visible ones are in the page. Full-size figures are read only for the PDF.

## Code

| Folder | Contents |
|---|---|
| `src/core` | Markdown to slides to Typst, the checker, and `lib.typ` with the layouts and templates |
| `src/worker` | The compiler, and the light copies of figures |
| `src/store` | Local folder, OneDrive, browser storage |
| `src/ui` | Editor, preview, panels |
| `public/sample` | The built-in example. Its data are invented |

`npm test` runs everything. `node test/pdf.mjs folder talk.md out.pdf` makes a PDF without a browser.

Fonts are under the SIL Open Font License, texts in `public/fonts/licenses`. The compiler is [typst.ts](https://github.com/Myriad-Dreamin/typst.ts) (Apache 2.0).

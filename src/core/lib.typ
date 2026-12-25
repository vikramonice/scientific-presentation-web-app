// Slide drawing. Receives ready-made parts from emit.js and arranges them.
// Lengths are points on a 960 x 540 slide.

#let hl(body) = context { let c = state("hl", rgb("#fff0a8")).get(); box(fill: c, outset: (y: 0.18em, x: 0.06em), radius: 2pt, body) }
#let miss(k) = text(fill: rgb("#d11a2a"), weight: "bold", "[" + k + "?]")
#let note-meta(d) = place(top + left, [#metadata(d)<m>])

#let base-style(t, body) = {
  set text(font: (t.body, "Inter", "New Computer Modern Math"), size: t.bodySize * 1pt, fill: t.ink, lang: t.lang, number-type: "lining")
  set par(leading: 0.62em, spacing: 0.9em)
  set list(marker: (text(fill: t.accent, sym.bullet), text(fill: t.muted, sym.dash.en)), indent: 0pt, body-indent: 0.55em, spacing: 0.95em)
  set enum(numbering: n => text(fill: t.accent, weight: t.boldWeight, str(n) + "."), body-indent: 0.55em, spacing: 0.95em)
  set super(size: 0.62em, baseline: -0.42em)
  set sub(size: 0.66em)
  show strong: set text(weight: t.boldWeight)
  show raw: set text(font: (t.mono, "Inter"), size: 0.92em / 0.8)
  show link: set text(fill: t.accent)
  show math.equation: set text(font: "New Computer Modern Math")
  show math.equation: set block(spacing: 0.9em)
  state("hl", t.hl).update(t.hl)
  body
}
#let setup(t, body) = {
  set page(width: t.w * 1pt, height: t.h * 1pt, margin: 0pt, fill: t.bg)
  base-style(t, body)
}

// A table: figures-of-merit style, rules only
#let tbl(n, align, head, cells) = context {
  let line-c = text.fill.transparentize(65%)
  block(width: 100%, table(
    columns: (..range(n).map(i => if i == 0 { auto } else { 1fr }),),
    align: align, stroke: none, inset: (x: 0.45em, y: 0.42em),
    table.hline(stroke: 1.4pt + text.fill),
    ..if head.len() > 0 { (table.header(..head.map(strong)), table.hline(stroke: 0.8pt + text.fill)) },
    ..cells,
    table.hline(stroke: 1.4pt + text.fill),
  ))
}

// ---- fitting text ----------------------------------------------------------

// Shrinks a block until it fits, and reports the size it ended up with.
#let fit(t, w, h, size, body, al: top, note: true) = context {
  let steps = (1.0, 0.94, 0.88, 0.82, 0.76, 0.7, 0.64, 0.58, 0.52)
  let made(s) = block(width: w, { set text(size: size * s); body })
  let pick = steps.last()
  let over = true
  for s in steps { if measure(made(s)).height <= h { pick = s; over = false; break } }
  block(width: w, height: h, clip: false, {
    if note { note-meta((k: "text", size: calc.round((size * pick) / 1pt, digits: 1), over: over)) }
    align(al, made(pick))
  })
}
#let height-of(w, size, body) = measure(block(width: w, { set text(size: size); body })).height

// Narrows a heading while it keeps its number of lines, so no word is left alone
#let balance(w, body) = context {
  let h0 = measure(block(width: w, body)).height
  let pick = w
  for k in range(1, 12) { let x = w * (1 - k * 0.04); if measure(block(width: x, body)).height > h0 { break }; pick = x }
  block(width: if h0 > 1.6em.to-absolute() { calc.min(w, pick * 1.01) } else { w }, body)
}

// ---- figures ---------------------------------------------------------------

#let mark-colour(t, c) = {
  let named = (red: rgb("#d11a2a"), orange: rgb("#d9660a"), yellow: rgb("#ffd400"), green: rgb("#0b8a4b"), blue: rgb("#1267d6"), purple: rgb("#7a3db8"), white: white, black: black)
  if c == none { t.mark } else if type(c) == color { c } else { named.at(c) }
}
#let tag(t, col, body, size) = box(fill: if col == white { rgb(0, 0, 0, 160) } else { rgb(255, 255, 255, 235) }, inset: (x: 5pt, y: 3.5pt), radius: 3pt,
  text(fill: col, size: size, weight: t.boldWeight, font: (t.body, "Inter"), top-edge: "cap-height", bottom-edge: "baseline", body))

// `v` is the visible part, in percent of the whole figure; the frame is W x H
#let picture(t, f, v, W, H, marks: true, size: 17pt) = {
  let (vx, vy, vw, vh) = v
  let full-w = W * 100 / vw
  let full-h = H * 100 / vh
  let X(x) = (x - vx) / vw * W
  let Y(y) = (y - vy) / vh * H
  let rect-at(r, ..a) = place(top + left, dx: X(r.at(0)), dy: Y(r.at(1)), rect(width: r.at(2) / vw * W, height: r.at(3) / vh * H, ..a))
  box(width: W, height: H, {
    place(top + left, box(width: W, height: H, clip: true, {
      place(top + left, dx: -vx / 100 * full-w, dy: -vy / 100 * full-h, image(f.src, width: full-w, height: full-h, fit: "stretch"))
      for r in f.fade { rect-at(r, fill: t.card.transparentize(22%), stroke: none) }
      if f.keep.len() > 0 {
        place(top + left, curve(fill: t.card.transparentize(22%), fill-rule: "even-odd", stroke: none,
          curve.move((0pt, 0pt)), curve.line((W, 0pt)), curve.line((W, H)), curve.line((0pt, H)), curve.close(),
          ..for r in f.keep {
            let (a, b, c, d) = (X(r.at(0)), Y(r.at(1)), X(r.at(0) + r.at(2)), Y(r.at(1) + r.at(3)))
            (curve.move((a, b)), curve.line((c, b)), curve.line((c, d)), curve.line((a, d)), curve.close())
          }))
      }
    }))
    for r in f.hide { rect-at(r, fill: t.card, stroke: 2pt + t.card) } // slightly over the edge, so no hairline is left
    if marks { box(width: W, height: H, clip: true, {
      for m in f.marks {
        let col = mark-colour(t, m.at("c", default: none))
        let st = 3pt + col
        let P = m.p.map(q => (X(q.at(0)), Y(q.at(1))))
        let (px, py) = P.at(0)
        // keeps a label inside the picture
        let put(x, y, body) = context {
          let b = tag(t, col, body, size)
          let s = measure(b)
          place(top + left, dx: calc.max(2pt, calc.min(W - s.width - 2pt, x - s.width / 2)), dy: calc.max(2pt, calc.min(H - s.height - 2pt, y - s.height / 2)), b)
        }
        if m.m == "circle" {
          let r = (if m.r == none { 5 } else { m.r }) / 100 * W
          place(top + left, dx: px - r, dy: py - r, circle(radius: r, stroke: st))
          if m.text != none { put(px, if py + r + 34pt < H { py + r + 16pt } else { py - r - 16pt }, m.text) }
        } else if m.m == "box" {
          let (bw, bh) = (m.w / 100 * full-w, m.h / 100 * full-h)
          place(top + left, dx: px - bw / 2, dy: py - bh / 2, rect(width: bw, height: bh, stroke: st, radius: 3pt))
          if m.text != none { put(px, if py + bh / 2 + 34pt < H { py + bh / 2 + 16pt } else { py - bh / 2 - 16pt }, m.text) }
        } else if m.m == "label" { put(px, py, m.text) } else if m.m == "arrow" {
          // one point: the tail comes from the roomier side
          let (tip, tail) = if P.len() > 1 { (P.at(1), P.at(0)) } else {
            ((px, py), (px + if px > W / 2 { -95pt } else { 95pt }, py + if py > H / 2 { -70pt } else { 70pt }))
          }
          let (dx, dy) = (tip.at(0) - tail.at(0), tip.at(1) - tail.at(1))
          let len = calc.max(1, calc.sqrt(calc.pow(dx / 1pt, 2) + calc.pow(dy / 1pt, 2)))
          let (ux, uy) = (dx / 1pt / len, dy / 1pt / len)
          let hd = calc.min(17, len * 0.5)
          let at(along, side) = (tip.at(0) - (ux * along - uy * side) * 1pt, tip.at(1) - (uy * along + ux * side) * 1pt)
          for (c, extra) in ((if col == white { rgb(0, 0, 0, 120) } else { rgb(255, 255, 255, 210) }, 3.5pt), (col, 0pt)) {
            place(top + left, line(start: tail, end: at(hd * 0.8, 0), stroke: (paint: c, thickness: 3.5pt + extra, cap: "round")))
            place(top + left, polygon(fill: c, stroke: if extra > 0pt { extra + c } else { none }, tip, at(hd, hd * 0.5), at(hd, -hd * 0.5)))
          }
          if m.text != none { put(tail.at(0) - ux * 14pt, tail.at(1) - uy * 14pt, m.text) }
        }
      }
    }) }
  })
}

#let aspect(f) = {
  let a(v) = (v.at(2) * f.iw) / (v.at(3) * f.ih)
  if f.inset != none { a(f.v) + a(f.inset) * 0.9 } else { a(f.v) }
}

// Places a figure as large as the frame allows. White figures get a card on any other background.
#let figure-box(t, f, w, h, al: center + horizon) = context {
  let carded = t.bg != t.card
  let pad = if carded { 10pt } else { 0pt }
  let cap-size = 15pt
  let cap-h = if f.cap != none { calc.min(h * 0.3, height-of(w, cap-size, f.cap) + 10pt) } else { 0pt }
  let (aw, ah) = (w - 2 * pad, h - 2 * pad - cap-h)
  if f.width != none { aw = calc.min(aw, f.width / 100 * (t.w - 2 * t.pad) * 1pt) }
  let a = aspect(f)
  let W = calc.min(aw, ah * a)
  let H = W / a
  let card(b) = if carded { box(fill: t.card, inset: pad, radius: 6pt, b) } else { b }
  let pic = if f.inset != none {
    let r = f.inset
    let gap = 22pt
    let av = (f.v.at(2) * f.iw) / (f.v.at(3) * f.ih)
    let ai = (r.at(2) * f.iw) / (r.at(3) * f.ih)
    let IH = calc.min(ah, (aw - gap) / (av + ai * 0.9))
    let (W1, H1) = (IH * av, IH)
    let (W2, H2) = (IH * 0.9 * ai, IH * 0.9)
    let small = f + (marks: f.marks + ((m: "box", p: ((r.at(0) + r.at(2) / 2, r.at(1) + r.at(3) / 2),), w: r.at(2), h: r.at(3), text: none),))
    grid(columns: 2, column-gutter: gap, align: horizon, picture(t, small, f.v, W1, H1), box(stroke: 3pt + t.mark, picture(t, f, r, W2, H2)))
    note-meta((k: "fig", id: f.id, w: calc.round(W2 / 1pt), v: r))
  } else { picture(t, f, f.v, W, H) + note-meta((k: "fig", id: f.id, w: calc.round(W / 1pt), v: f.v)) }
  block(width: w, height: h, align(al, {
    card(pic)
    if f.cap != none { v(10pt, weak: true); block(width: calc.min(w, calc.max(W + 2 * pad, 300pt)), text(size: cap-size, fill: t.muted, f.cap)) }
  }))
}

// ---- other parts -----------------------------------------------------------

#let big-part(t, p, w, many: 1, col: none) = {
  let c = if col == none { t.accent } else { col }
  let size = if many == 1 { 132pt } else if many == 2 { 84pt } else { 58pt }
  context {
    let s = size
    let made(s) = text(font: (t.head, "Inter"), weight: t.headWeight, size: s, fill: c, tracking: if t.head == "Space Grotesk" { 0.035em } else { 0em }, top-edge: "cap-height", bottom-edge: "baseline", p.body)
    let natural = measure(made(s)).width
    if natural > w { s = s * (w / natural) }
    block(width: w, { block(spacing: 0pt, made(s)); if p.label != none { v(if many == 1 { 26pt } else { 18pt }); block(spacing: 0pt, text(size: if many == 1 { 28pt } else { 20pt }, fill: if col == none { t.ink } else { col }, p.label)) } })
  }
}
#let qr-part(t, p, side) = {
  let n = p.rows.len()
  let q = side / (n + 4)
  align(center, block({
    box(width: side, height: side, fill: white, radius: 4pt, {
      for (y, row) in p.rows.enumerate() {
        let x = 0
        while x < n {
          if row.at(x) == "1" { let s = x; while x < n and row.at(x) == "1" { x += 1 }; place(top + left, dx: (s + 2) * q, dy: (y + 2) * q, rect(width: (x - s) * q, height: q * 1.02, fill: black, stroke: none)) } else { x += 1 }
        }
      }
    })
    v(8pt, weak: true)
    block(width: calc.max(side * 1.25, 200pt), link(p.url, text(size: 15pt, p.label)))
  }))
}
#let flow(t, parts, w, h) = {
  let bigs = parts.filter(p => p.k == "big")
  let eq-only = parts.all(p => p.k == "eq")
  for p in parts {
    if p.k == "text" { p.body } else if p.k == "eq" { set text(size: if eq-only { 1.5em } else { 1.15em }); p.body } else if p.k == "code" { block(width: 100%, fill: t.ink.transparentize(94%), inset: 14pt, radius: 6pt, { set text(size: 0.72em); p.body }) } else if p.k == "big" { if bigs.len() == 1 { big-part(t, p, w * 0.98, many: 2) } } else if p.k == "qr" { qr-part(t, p, calc.min(h * 0.62, w * 0.8, 280pt)) } else if p.k == "missing" { block(width: 100%, height: calc.min(h * 0.6, 220pt), stroke: (paint: rgb("#d11a2a"), dash: "dashed", thickness: 2pt), radius: 6pt, align(center + horizon, text(size: 18pt, fill: rgb("#d11a2a"), "Figure not found: " + p.name))) }
  }
  if bigs.len() > 1 {
    v(0.4em)
    grid(columns: (1fr,) * calc.min(3, bigs.len()), column-gutter: 28pt, row-gutter: 34pt, ..bigs.map(p => big-part(t, p, (w - 28pt * (calc.min(3, bigs.len()) - 1)) / calc.min(3, bigs.len()), many: bigs.len())))
  }
}

// The automatic layout: figures, text, or both in the arrangement that shows the figure largest
#let area(t, parts, w, h, size: none) = {
  let size = if size == none { t.bodySize * 1pt } else { size }
  let figs = parts.filter(p => p.k == "fig")
  let rest = parts.filter(p => p.k != "fig")
  let codes = rest.filter(p => p.k == "qr")
  if figs.len() == 0 and codes.len() == 1 and rest.len() > 1 { // a code to scan sits beside the words
    let side = calc.min(h * 0.72, w * 0.36)
    grid(columns: (w - side * 1.25 - 40pt, side * 1.25), column-gutter: 40pt,
      fit(t, w - side * 1.25 - 40pt, h, size, flow(t, rest.filter(p => p.k != "qr"), w - side * 1.25 - 40pt, h), al: horizon),
      block(height: h, align(center + horizon, qr-part(t, codes.at(0), side))))
  } else if figs.len() == 0 {
    let calm = rest.all(p => p.k in ("eq", "big", "qr"))
    fit(t, w, h, size, flow(t, rest, w, h), al: if calm { horizon } else { top })
  } else if rest.len() == 0 {
    let n = figs.len()
    let gap = 18pt
    if n == 1 { figure-box(t, figs.at(0), w, h) } else {
      let area-of(cols) = { let rows = calc.ceil(n / cols); let (cw, ch) = ((w - gap * (cols - 1)) / cols, (h - gap * (rows - 1)) / rows); figs.map(f => { let W = calc.min(cw / 1pt, ch / 1pt * aspect(f)); W * W / aspect(f) }).sum() }
      let cols = range(1, n + 1).sorted(key: c => -area-of(c)).first()
      let rows = calc.ceil(n / cols)
      grid(columns: cols, gutter: gap, ..figs.map(f => figure-box(t, f, (w - gap * (cols - 1)) / cols, (h - gap * (rows - 1)) / rows)))
    }
  } else { context {
    let gap = 30pt
    let f = figs.at(0)
    let small = size * 0.88
    let body = flow(t, rest, w * 0.34, h)
    let fig-area(fw, fh) = { let a = aspect(f); let W = calc.min(fw / 1pt, fh / 1pt * a); W * W / a }
    // beside the figure
    let options = (0.7, 0.62, 0.54, 0.46).map(s => { let tw = (w - gap) * (1 - s); (s: s, tw: tw, ok: height-of(tw, small, flow(t, rest, tw, h)) <= h, a: fig-area((w - gap) * s, h)) })
    let good = options.filter(o => o.ok)
    let beside = if good.len() > 0 { good.sorted(key: o => -o.a).first() } else { options.last() }
    // give the text what the figure cannot use
    let used = calc.min((w - gap) * beside.s, h * aspect(f) + 20pt)
    // above or below it
    let th = height-of(w, small, flow(t, rest, w, h))
    let under = fig-area(w, h - th - gap * 0.7)
    let where = f.side
    if where == none { where = if th < h * 0.42 and under > beside.a * 1.12 { "top" } else { "left" } }
    let F(fw, fh, al) = if figs.len() == 1 { figure-box(t, f, fw, fh, al: al) } else { area(t, figs, fw, fh) }
    if where in ("top", "bottom") {
      let th = calc.min(th, h * 0.5)
      let parts = (F(w, h - th - gap * 0.7, if where == "top" { center + top } else { center + bottom }), fit(t, w, th, small, flow(t, rest, w, h)))
      stack(spacing: gap * 0.7, ..if where == "top" { parts } else { parts.rev() })
    } else {
      let fw = if figs.len() == 1 { used } else { (w - gap) * beside.s }
      let tw = w - gap - fw
      let T = fit(t, tw, h, small, flow(t, rest, tw, h), al: horizon)
      let P = F(fw, h, horizon + if where == "left" { left } else { right })
      grid(columns: if where == "left" { (fw, tw) } else { (tw, fw) }, column-gutter: gap, ..if where == "left" { (P, T) } else { (T, P) })
    }
  } }
}

// ---- the slide -------------------------------------------------------------

#let heading-text(t, size, body, fill: none) = text(font: (t.head, "Inter"), weight: t.headWeight, size: size, tracking: t.tracking * 1em, fill: if fill == none { t.ink } else { fill }, { set par(leading: 0.42em); body })
#let logo-row(t, h, solid: false) = if t.logos.len() > 0 {
  let row = stack(dir: ltr, spacing: 18pt, ..t.logos.map(l => image(l.src, height: h, width: h * l.iw / l.ih)))
  if solid { box(fill: white, inset: 8pt, radius: 5pt, row) } else { row }
}

// ---- photos to the edge, and their captions ---------------------------------

// The part of `f` that fills a frame of this shape, kept around its focus
#let cover(f, ratio) = {
  let (x, y, w, h) = f.v
  let a = (w * f.iw) / (h * f.ih)
  let (fx, fy) = if f.focus != none { f.focus } else { (x + w / 2, y + h / 2) }
  if a > ratio { let nw = w * ratio / a; (calc.clamp(fx - nw / 2, x, x + w - nw), y, nw, h) } else { let nh = h * a / ratio; (x, calc.clamp(fy - nh / 2, y, y + h - nh), w, nh) }
}
#let shot(t, f, w, h, whole: false) = {
  let r = w / h
  let v = if whole { f.v } else { cover(f, r) }
  let a = (v.at(2) * f.iw) / (v.at(3) * f.ih)
  let W = if whole { calc.min(w, h * a) } else { w }
  let H = if whole { W / a } else { h }
  block(width: w, height: h, align(center + horizon, picture(t, f, v, W, H) + note-meta((k: "fig", id: f.id, w: calc.round(W / 1pt), v: v))))
}

// Puts words on or beside a picture, each template in its own way. `words(fill, soft)` makes them, `body(w, h)` draws the picture.
#let framed(t, style, W, H, words, body, at: "bottom", s: 1, n: none, heading: false) = context {
  let low = at == "bottom"
  let edge = if low { bottom } else { top }
  let up = if low { -1 } else { 1 }
  let pad = if s == 1 { t.pad * 1pt } else { 12pt }
  let small(fill) = text(font: (t.small, "Inter"), size: t.footSize * 1pt, fill: fill, n)
  let chip = if n != none { place(bottom + right, dx: -14pt, dy: -12pt, box(fill: t.bg.transparentize(18%), inset: (x: 7pt, y: 5pt), radius: 3pt, small(t.ink))) }
  let area(w, b) = { let m = block(width: w, b); let z = measure(m); (m, z.width, z.height) }
  box(width: W, height: H, clip: true, {
    if style == "plate" {
      let m = if s == 1 { 26pt } else { 0pt }
      let (made, _, th) = if words == none { (none, 0pt, 0pt) } else { area(calc.min(W - 2 * m, 760pt), align(center, words(t.ink, t.muted))) }
      let strip = if words == none { m } else { calc.max(m, th + if heading { 34pt } else if s == 1 { 32pt } else { 12pt }) }
      place(top + left, rect(width: W, height: H, fill: t.bg, stroke: none))
      place(top + left, dx: m, dy: if low { m } else { strip }, body(W - 2 * m, H - m - strip))
      if words != none { place(edge + center, block(height: strip, align(horizon, made))) }
      if n != none { place(bottom + right, dx: -m, dy: -8pt, small(t.muted)) }
    } else if style == "band" and words != none {
      let gap = if s == 1 { 17pt } else { 6pt }
      let (made, _, th) = area(W - 2 * pad - if n != none { 60pt } else { 0pt }, words(t.ink, t.muted))
      let strip = th + 2 * gap
      place(top + left, dy: if low { 0pt } else { strip }, body(W, H - strip))
      place(edge + left, block(width: W, height: strip, fill: t.bg, inset: (x: pad), align(horizon + left, made)))
      if n != none { if low { place(bottom + right, dx: -pad, dy: -gap, small(t.muted)) } else { chip } }
    } else {
      place(top + left, body(W, H))
      if words != none {
        if style == "label" {
          let (made, w, h) = area(auto, block(width: calc.min(W * if s == 1 { 0.62 } else { 0.86 }, measure(words(t.ink, t.muted)).width), words(t.ink, t.muted)))
          let off = if s == 1 { 20pt } else { 7pt }
          place(edge + left, dx: off, dy: up * off, block(fill: t.bg, stroke: (left: (if s == 1 { 4pt } else { 2.5pt }) + t.accent), inset: if s == 1 { (left: 16pt, right: 16pt, y: 12pt) } else { (x: 7pt, y: 5pt) }, made))
        } else if style == "block" {
          let most = W * if s == 1 { 0.64 } else { 0.9 }
          let (px, py) = if s == 1 { (28pt, 20pt) } else { (9pt, 7pt) }
          let c = words(t.onAccent, t.onAccent.transparentize(12%))
          if measure(c).width > most - pad - px { c = balance(most - pad - px, c) }
          place(edge + left, block(fill: t.accent, inset: (left: if s == 1 { pad } else { px }, right: px, y: py), block(width: calc.min(most - pad - px, measure(c).width), c)))
        } else {
          let w = calc.min(W - 2 * pad, if s == 1 { calc.max(W * 0.74, 380pt) } else { W })
          let (made, _, th) = area(w, words(white, rgb(255, 255, 255, 215)))
          let (below, above) = if s == 1 { (22pt, 58pt) } else { (9pt, 24pt) }
          let hb = th + below + above
          // dark enough behind the words for white on snow, gone above them
          let stops = ((rgb(0, 0, 0, 0), 0%), (rgb(0, 0, 0, 72), above / hb * 45%), (rgb(0, 0, 0, 158), above / hb * 100%), (rgb(0, 0, 0, 200), 100%))
          place(edge + left, rect(width: W, height: hb, stroke: none, fill: gradient.linear(..if low { stops } else { stops.rev().map(((c, o)) => (c, 100% - o)) }, angle: 90deg)))
          place(edge + left, dx: pad, dy: up * below, made)
        }
      }
      if n != none and style == "shade" and words != none and low { place(bottom + right, dx: -pad, dy: -22pt, small(rgb(255, 255, 255, 225))) } else { chip }
    }
  })
}
#let caption-words(t, cap, foot, size) = if cap == none and foot.len() == 0 { none } else {
  (fill, soft) => {
    set par(leading: 0.5em, spacing: 0.55em)
    let face = if t.captions == "plate" { (font: (t.head, "Inter"), style: "italic", weight: 400) } else if t.captions == "block" { (font: (t.head, "Inter"), weight: 600) } else { (:) }
    if cap != none { block(spacing: 0pt, text(size: size, fill: fill, ..face, cap)) }
    if foot.len() > 0 { if cap != none { v(0.5em, weak: true) }; block(spacing: 0pt, text(size: calc.min(size, t.footSize * 1pt), fill: soft, foot.join([ #h(0.8em) ]))) }
  }
}
#let plate-box(t, p, W, H, head: none, foot: (), n: none) = {
  // a caption may lie on a photo, never on the axes of a figure
  let style = if (p.whole or not p.photo) and t.captions != "plate" { "band" } else { t.captions }
  let size = t.capSize * 1pt
  let photos(w, h) = {
    let g = t.gap * 1pt
    block(width: w, height: h, fill: t.bg, for (f, c) in p.figs.zip(p.cells) {
      let (cw, ch) = (c.at(2) * (w + g) - g, c.at(3) * (h + g) - g)
      place(top + left, dx: c.at(0) * (w + g), dy: c.at(1) * (h + g), if f.cap == none { shot(t, f, cw, ch, whole: p.whole) } else {
        framed(t, style, cw, ch, caption-words(t, f.cap, (), calc.max(12pt, size * 0.68)), (a, b) => shot(t, f, a, b, whole: p.whole), s: 0.6)
      })
    })
  }
  let words = caption-words(t, p.cap, foot, size)
  // captions on the photos themselves need the space at their lower edge
  let style = if style not in ("plate", "band") and words != none and p.figs.any(f => f.cap != none) { "band" } else { style }
  let titled(w, h) = framed(t, style, w, h, (fill, soft) => heading-text(t, t.headSize * if style == "shade" { 1pt } else { 0.86pt }, head, fill: fill), photos, at: "top", s: if style == "plate" { 0.6 } else { 1 }, heading: true)
  framed(t, style, W, H, words, if head != none { titled } else { photos }, at: if p.top and head == none { "top" } else { "bottom" }, n: n)
}

#let slide-body(
  t, kind: "content", head: none, sub: none, level: 2, parts: (), left: none, right: none, foot: (), n: none,
  who: none, inst: none, event: none, date: none, all: (), no: 0, plate: none, bare: false,
) = {
  let (W, H, pad) = (t.w * 1pt, t.h * 1pt, t.pad * 1pt)
  let solid = kind in t.solid
  let fg = if solid { t.onAccent } else { t.ink }
  let soft = if solid { t.onAccent.transparentize(15%) } else { t.muted }
  let hot = if solid { t.onAccent } else { t.accent }
  let foot-y = 40pt
  let w = W - 2 * pad
  let hsize = t.headSize * 1pt
  set text(fill: fg)
  block(width: W, height: H, fill: if bare { none } else if solid { t.accent } else { t.bg }, clip: true, breakable: false, {
    let at(x, y, b) = place(top + std.left, dx: x, dy: y, b)
    if kind == "title" {
      let al = if t.titleAt == "center" { center } else { std.left }
      let lines = {
        set align(al)
        fit(t, w, 250pt, hsize * 1.55, al: (if t.titleAt == "center" { horizon } else { bottom }) + al, balance(w, heading-text(t, 1em, head, fill: fg)) + if sub != none { v(0.55em, weak: true); text(size: 0.46em, fill: soft, sub) })
      }
      let who-block = {
        set text(size: 19pt); set par(leading: 0.55em); set align(al)
        if who != none { text(weight: t.boldWeight, who); linebreak() }
        if inst != none { inst; linebreak() }
        let l = (event, date).filter(x => x != none)
        if l.len() > 0 { text(fill: soft, l.join([ #sym.dot.c ])) }
      }
      at(pad, if t.titleAt == "middle" { 70pt } else { 84pt }, lines)
      if t.titleAt == "center" { at(W / 2 - 24pt, 352pt, line(length: 48pt, stroke: 2pt + hot)) }
      at(pad, 374pt, block(width: w, who-block))
      place(bottom + if t.titleAt == "center" { center } else { std.right }, dx: if t.titleAt == "center" { 0pt } else { -pad }, dy: -26pt, logo-row(t, 44pt, solid: solid or t.mode == "dark"))
      if parts.len() > 0 { at(W * 0.62, pad, area(t, parts, W * 0.38 - pad, 230pt)) }
    } else if kind == "section" {
      at(pad, 0pt, block(width: w, height: H * 0.62, align(bottom + std.left, {
        text(font: (t.head, "Inter"), weight: t.headWeight, size: 26pt, fill: hot, str(no))
        v(22pt, weak: true)
        fit(t, w, 170pt, hsize * 1.6, balance(w, heading-text(t, 1em, head, fill: fg)), al: top)
      })))
      if all.len() > 1 {
        at(pad, H - 74pt, block(width: w, grid(columns: (1fr,) * all.len(), column-gutter: 10pt, ..all.enumerate().map(((i, s)) => {
          let on = i + 1 == no
          block(width: 100%, inset: (top: 9pt), stroke: (top: (if on { 3pt } else { 1pt }) + if on { hot } else { soft }), text(size: 13pt, fill: if on { fg } else { soft }, weight: if on { t.boldWeight } else { "regular" }, s))
        }))))
      }
    } else if kind == "statement" {
      let big = if level == 1 { 1.75 } else { 1.35 }
      let sw = w * if t.statement == "center" { 1 } else { 0.92 }
      let body = balance(sw, heading-text(t, 1em, head, fill: fg)) + if sub != none { v(0.6em, weak: true); text(size: 0.52em, fill: soft, sub) }
      let al = (center: center + horizon, left: std.left + horizon, bottom: std.left + bottom).at(t.statement)
      at(pad, pad, { set align(al.x); fit(t, sw, H - pad - 78pt, hsize * big, body, al: al) })
    } else if kind == "full" {
      at(0pt, 0pt, plate-box(t, plate, W, H, head: head, foot: foot, n: n))
    } else if kind == "outline" {
      at(pad, pad * 0.85, heading-text(t, hsize, head))
      at(pad, pad + 74pt, fit(t, w, H - pad - 150pt, t.bodySize * 1.12pt, grid(columns: (1.6em, 1fr, auto), row-gutter: 0.85em, ..all.enumerate().map(((i, s)) => {
        let off = no > 0 and i + 1 != no
        let c = if off { t.muted } else { t.ink }
        (text(fill: if off { t.muted } else { t.accent }, weight: t.boldWeight, str(i + 1)), text(fill: c, weight: if no > 0 and not off { t.boldWeight } else { "regular" }, s.md), text(size: 0.7em, fill: t.muted, font: (t.small, "Inter"), if s.n != none { str(s.n) }))
      }).flatten())))
    } else if kind == "references" {
      at(pad, pad * 0.85, heading-text(t, hsize, head))
      at(pad, pad + 66pt, fit(t, w, H - pad - 124pt, 17pt, { set par(leading: 0.5em, spacing: 0.85em); for r in all { par(hanging-indent: 1.2em, r) } }))
    } else {
      // heading on top, everything else below it
      let top-y = pad * 0.85
      context {
        let hh = 0pt
        if head != none {
          let made = block(width: w, heading-text(t, hsize, head, fill: fg) + if sub != none { v(0.45em, weak: true); text(size: 19pt, fill: soft, sub) })
          let tall = measure(made).height
          let made = if tall > 96pt { block(width: w, heading-text(t, hsize * 0.82, head, fill: fg) + if sub != none { v(0.45em, weak: true); text(size: 18pt, fill: soft, sub) }) } else { made }
          hh = measure(made).height + 28pt
          at(pad, top-y, made)
          note-meta((k: "text", size: if tall > 96pt { t.headSize * 0.82 } else { t.headSize }, over: hh > 170pt))
        }
        let y = top-y + hh
        let foot-h = if foot.len() > 0 { foot-y + calc.max(0pt, height-of(w - 120pt, t.footSize * 1pt, foot.join([ #h(0.8em) ])) - 14pt) } else if n != none { foot-y } else { 24pt }
        let h = H - y - foot-h - 6pt
        if kind == "big" {
          at(pad, y, block(width: w, height: h, align(horizon, if parts.len() == 1 { big-part(t, parts.at(0), w, col: if solid { t.onAccent } else { none }) } else {
            grid(columns: (1fr,) * calc.min(3, parts.len()), column-gutter: 32pt, row-gutter: 40pt, ..parts.map(p => big-part(t, p, (w - 32pt * (calc.min(3, parts.len()) - 1)) / calc.min(3, parts.len()), many: parts.len(), col: if solid { t.onAccent } else { none })))
          })))
        } else if kind == "compare" {
          let gap = 36pt
          let cw = (w - gap) / 2
          let extra = if parts.len() > 0 { calc.min(h * 0.4, height-of(w, t.bodySize * 0.9pt, flow(t, parts, w, h)) + 4pt) } else { 0pt }
          let ch = h - extra - if extra > 0pt { 16pt } else { 0pt }
          let has-head = left.head != none or right.head != none
          for (i, c) in (left, right).enumerate() {
            let x = pad + i * (cw + gap)
            if has-head { at(x, y, block(width: cw, inset: (top: 13pt), stroke: (top: 3pt + if i == 0 { t.muted } else { t.accent }), text(size: 22pt, weight: t.boldWeight, fill: if i == 0 { t.ink } else { t.accent }, c.head))) }
            let dy = if has-head { 56pt } else { 0pt }
            if c.parts.len() > 0 { at(x, y + dy, area(t, c.parts, cw, ch - dy, size: t.bodySize * 0.92pt)) }
          }
          if extra > 0pt { at(pad, y + ch + 16pt, fit(t, w, extra, t.bodySize * 0.9pt, flow(t, parts, w, h))) }
        } else { at(pad, y, area(t, parts, w, h)) }
      }
    }
    // footer
    if foot.len() > 0 and kind != "full" { place(bottom + std.left, dx: pad, dy: -18pt, block(width: w - 120pt, text(size: t.footSize * 1pt, fill: soft, { set par(leading: 0.45em); set super(size: 0.8em, baseline: -0.3em); foot.join([ #h(0.8em) ]) }))) }
    if n != none and kind not in ("title", "full") { place(bottom + std.right, dx: -pad, dy: -18pt, text(font: (t.small, "Inter"), size: t.footSize * 1pt, fill: soft, n)) }
    if t.logo-every and kind not in ("title", "section", "full") { place(top + std.right, dx: -pad * 0.6, dy: 14pt, logo-row(t, 24pt, solid: t.mode == "dark")) }
  })
}
// `look` changes the theme for this slide, `back` is a photo behind it, `plate` holds photos that run to the edge
#let slide(t, look: none, back: none, plate: none, progress: none, kind: "content", ..a) = {
  let t = if look != none { t + look } else { t }
  let (W, H) = (t.w * 1pt, t.h * 1pt)
  let half = plate != none and plate.side != none
  let hot = if kind in t.solid and not half { t.onAccent } else { t.accent }
  show: base-style.with(t)
  block(width: W, height: H, fill: t.bg, clip: true, breakable: false, {
    if back != none {
      place(top + left, shot(t, back.fig, W, H))
      place(top + left, rect(width: W, height: H, stroke: none, fill: t.bg.transparentize((1 - back.veil) * 100%)))
    }
    if half {
      let on-left = plate.side == "left"
      place(top + left, dx: if on-left { W / 2 } else { 0pt }, slide-body(t + (w: t.w / 2, pad: t.pad * 0.8, headSize: t.headSize * 0.92, logo-every: false), kind: kind, bare: back != none, ..a))
      place(top + left, dx: if on-left { 0pt } else { W / 2 }, plate-box(t + (pad: t.pad * 0.6), plate, W / 2, H))
    } else { place(top + left, slide-body(t, kind: kind, plate: plate, bare: back != none, ..a)) }
    if progress != none { place(bottom + left, rect(width: W * progress, height: 4pt, fill: hot, stroke: none)) }
  })
}
#let slide-page(t, look: none, ..a) = page(fill: if look != none { look.bg } else { t.bg }, slide(t, look: look, ..a))

// ---- handout: A4, slide on the left, notes on the right ---------------------

#let handout-setup(t, title: "", who: "", body) = {
  set page(paper: "a4", margin: (x: 16mm, top: 18mm, bottom: 16mm), fill: white,
    header: text(size: 8.5pt, fill: rgb("#666"), font: ("Inter",), title + h(1fr) + who),
    footer: context text(size: 8.5pt, fill: rgb("#666"), font: ("Inter",), h(1fr) + counter(page).display("1 / 1", both: true)))
  base-style(t, body)
}
#let handout-item(t, a, notes) = {
  let s = 92mm / (t.w * 1pt)
  block(width: 100%, breakable: true, below: 7mm, grid(columns: (92mm, 1fr), column-gutter: 7mm,
    box(stroke: 0.5pt + rgb("#bbb"), width: 92mm, height: t.h * 1pt * s, clip: true, place(top + left, scale(s * 100%, origin: top + left, reflow: true, slide(t, ..a)))),
    { set text(size: 9.5pt, fill: rgb("#111"), font: (t.body, "Inter")); set par(leading: 0.6em, spacing: 0.8em); notes }))
}

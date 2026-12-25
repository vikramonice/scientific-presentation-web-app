---
title: Testing every *block*
subtitle: One of each
author: A. Writer
institute: Some Institute
date: December 2026
template: quiet
progress: true
minutes: 12
---
/title

Welcome everyone.

---
/outline

---
/section First things

---
## A heading with ==marks== and CO~2~

These are notes, not shown.

> - First point with $\alpha = \frac{1}{2}$ [@smith2020]
> - Second, see @jones2021
>   - nested -99 m
> - Third [@jones2021; @smith2020]

--- build
> - Fourth point

--- again

---
# One clear sentence stands alone

---
## Wide figure
/fig Wide
/arrow 30,20 > 50,60 "a wiggle"
/source Own survey, 2024

---
## Panels in turn
/name panels
/fig Panels reveal a b c d

--- build
/dim except b

--- build
/fig Panels zoom b:50,50 20x20
/circle b:50,50 6 "here" red

---
## Figure and text
/fig Panels panel a "A caption"
> - Beside the figure
> - Two points

---
/big 614 m | deepest point
---
/big 1 | one
/big 22% | two
/big 333 | three
---
## Compare
/left Old
> - slow
> - dear
/right New
/fig Wide
---
## Equation
$$
\frac{\partial H}{\partial t} = \dot a - \nabla \cdot (H \bar{u})
$$
---
## Table
| Line | Depth (m) |
|---|---:|
| T | 614 |
| S | 728 |
---
/section Second things
---
## Read more
/qr 10.5194/tc-14-1-2020
---
## Inset
/fig Panels inset 20,20 15x15
---
/references
--- backup
## Backup
> Extra

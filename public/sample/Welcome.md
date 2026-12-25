---
title: Under the ice
subtitle: An example talk, with invented data
author: Your Name
event: Try changing anything
template: field
mode: dark
numbers: total
progress: true
minutes: 5
bibliography: refs.bib
---
/title
/background Aurora

This is a talk. Plain paragraphs like this one are what you say. They never show on a slide.

Lines with a mark at the start show on the slide: a heading, a quote mark, or a line that starts with a slash.

---
# One idea per slide

A slide with only a heading becomes a statement. You did not choose a layout, the content did.

---
/photos Camp "Main camp, three days after the storm"

A photo fills the slide. Its caption follows the template. The button A under the slide puts it on a dark or light background, and Crop trims the photo. These pictures are drawn, not real.

---
/photos Camp Drill "Ice edge" "Four weeks between the camp and the ice edge"

Several photos become a collage. You only name them. The two small icons above the slides show the same talk made for a phone.

---
/section A figure first

---
## A bright line that drops away
/fig Radargram

One line places a figure and fits it. The credit below comes from the file figures.yml, so you write it once.

--- build
/circle 66.8,67 5 "the deepest point"

This is the same slide with one change. Only the new line had to be written.

--- build
/drop marks
/fig Radargram zoom 66,60 34x50

And now we go closer, into the same picture.

---
## Three panels, one file
/fig Seafloor reveal a b c

One image file, three steps. Panel a first, then b, then c.

---
/big 210 m | deeper than the model, in this invented valley
/background dark ice

Big numbers get their own slide.

---
## Two ways to see the seafloor
/left From gravity
> - Covers everything
> - Smooth, misses narrow valleys
/right From sound
> - Exact, but only on the line
> - Slow and cold work

Say left and right, and you have a comparison.

---
## Equations and sources
$$
d = v t / 2
$$
> Depth is half the travel time, times the speed of sound [@dorschel2022]

Equations are written as in LaTeX. Sources come from a BibTeX file, for example one that Zotero keeps up to date.

---
## Read more
/qr 10.1038/s41597-022-01366-7
> Seafloor map of the Southern Ocean

A DOI becomes a code that the audience can scan.

--- backup
/references

Slides after "backup" have no number.

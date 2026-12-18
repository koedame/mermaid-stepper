---
description: Animating Mermaid treemaps with mermaid-stepper - sections and leaves lit, shown and hidden by name, to walk through what a whole is made of.
---

# Treemap

`treemap` and `treemap-beta` diagrams can be animated. Nothing moves in a treemap: a step lights, shows or hides sections and leaves, and can put a note by one.

```mermaid
<!--@include: ../../examples/treemap.mmd-->
```

## Parts

- **Sections** and **leaves** are the parts. A section with nothing in it is drawn as a leaf.
- Sections and leaves have no IDs. Name one by the name written in the source, in quotes (`"Scripts"`): Mermaid cuts a long section name to fit (`A section with a v...`), and the whole name still names it.
- Sections and leaves are not numbered.
- A leaf or a section in a section is drawn only while that section is.
- Mermaid draws the parts sorted by value, not as written; the source is read to match them, and a treemap whose parts do not match its source stays static.
- Items, `@cap` and `busy` cannot be used (`unsupported-event`). `focus`, `show`, `hide`, `note`, `flag` and `value` can.
- `value "App code" 260` gives a leaf a new value (a leaf written without a number cannot be given one, a section has none, and the number must not be negative). Mermaid draws the leaves by value, so a value that changes their order switches the whole picture halfway through the step.

## Examples

In the gallery: [what makes the page heavy](/examples/treemap), [reading a cloud bill](/examples/treemap-cloud-bill) and [what fills the server disk](/examples/treemap-disk). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

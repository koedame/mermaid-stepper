---
description: Animating Mermaid pie charts with mermaid-stepper - slices lit, shown and hidden by their label or number, to walk through the shares that matter.
---

# Pie chart

`pie` charts can be animated. A step lights, shows or hides slices, puts a note by one, and can give a slice a new value with `value`: the slices grow and shrink to it.

```mermaid
<!--@include: ../../examples/pie.mmd-->
```

## Parts

- **Slices** are the parts. A slice is lit with its row in the legend. A section too small for Mermaid to draw a slice (under 1% of the whole) is its row in the legend only.
- Slices have no IDs. Name one by its label in quotes (`"Login page"`, without the value `showData` adds) or by a number.
- `#n` counts the slices in the order written. When the same label is written twice, Mermaid keeps the first, and so does the count.
- A lit slice is outlined in the item's colour around its own wedge, so its colour stays as it is.
- Hiding a slice takes away its wedge, its percentage and its row in the legend. The other slices keep their angles: a gap shows where it was.
- Items, `@cap` and `busy` cannot be used (`unsupported-event`). `focus`, `show`, `hide`, `note` and `flag` can.
- `value "Chat" 140` (or `value #2 140`) gives a slice a new value, from that step on. Mermaid draws the chart again from the source with the new values, and the picture moves from one drawing to the next: the angles of the slices, and the width of the chart when `showData` adds digits. A value cannot be negative, and at most 50 steps can give values. A slice that falls under 1% appears or goes at the middle of the step.
- `spacing wide` does not change a pie chart.

## Examples

In the gallery: [where support tickets start](/examples/pie), [where the month's money goes](/examples/pie-budget) and [which device people read on](/examples/pie-devices) (and, with new values, [where support tickets come from](/examples/pie-value)). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

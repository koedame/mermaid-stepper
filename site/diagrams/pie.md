---
description: Animating Mermaid pie charts with mermaid-stepper - slices lit, shown and hidden by their label or number, to walk through the shares that matter.
---

# Pie chart

`pie` charts can be animated. Nothing moves in a pie chart: a step lights, shows or hides slices, and can put a note by one.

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
- `spacing wide` does not change a pie chart.

## Examples

In the gallery: [where support tickets start](/examples/pie), [where the month's money goes](/examples/pie-budget) and [which device people read on](/examples/pie-devices). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

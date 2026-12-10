---
description: Animating Mermaid radar charts with mermaid-stepper - curves and axes lit, shown and hidden by their IDs, to compare a few options one axis at a time.
---

# Radar chart

`radar-beta` charts can be animated (Mermaid may still change how they are written). Nothing moves in a radar chart: a step lights, shows or hides curves and axes.

```mermaid
<!--@include: ../../examples/radar.mmd-->
```

## Parts

- **Curves** (with their rows in the legend) and **axes** are the parts.
- Name a curve or an axis by the ID written in the source (`pg` in `curve pg["Postgres"]{…}`, `scale` in `axis scale["Scale"]`), by its text in quotes or, a curve, by a number. An axis and a curve that show the same text are told apart by their IDs. Two curves given one ID cannot be named by it (`ambiguous-id`): name them by number.
- `#n` counts the curves in the order written. Axes are not counted.
- A lit curve is outlined around its own shape, so its fill stays as it is. A curve of zeros, drawn as a point, is lit by its row in the legend.
- A curve whose values do not match the axes is drawn as its row in the legend only. With `showLegend false` no text is drawn for a curve, so it is named by its ID or its number; a chart with a curve that is then drawn nowhere stays static (`unreadable-diagram`, which names the curve). So does a chart with no legend whose values are all 0 and that sets no `max`: Mermaid then draws every curve with NaN for coordinates, and `unreadable-diagram` says so; write `max 1` (any value above 0) and the curves are drawn, at the middle, and are read.
- Items, `@cap` and `busy` cannot be used (`unsupported-event`). `focus`, `show`, `hide`, `note`, `flag` and `value` can.
- `value pg 5 axis scale` gives the curve `pg` the number 5 on the axis `scale`. The chart must give a `max` (and a `min`, if it is not 0), as without them the scale follows the values and every value would change the whole picture, and the number must be inside that range.

## Examples

In the gallery: [which database fits a new service](/examples/radar), [choosing a laptop for the road](/examples/radar-laptops) and [does the candidate fit the role](/examples/radar-skills). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

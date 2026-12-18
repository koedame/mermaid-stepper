---
description: Animating Mermaid XY charts with mermaid-stepper - the bars of each category lit, shown and hidden by number or label, to show where a trend breaks.
---

# XY chart

`xychart` and `xychart-beta` charts can be animated. A step lights, shows or hides its columns, the bars and the category at one place on the x-axis, and can give a column a new value with `value`: the bars and lines move to it.

```mermaid
<!--@include: ../../examples/xychart.mmd-->
```

## Parts

- **Columns** are the parts: one for each category on the x-axis (or each value, on a numeric x-axis), with the bars of every series there and the texts over them.
- Columns have no IDs. Name one by its category as drawn, in quotes (`"Mar"`), or by a number. A category written without quotes is drawn without its spaces (`[A long name]` is drawn `Alongname`); quote it in the chart to keep them.
- `#n` counts the columns from the first category. Ranges are handy here: `@hide #4..` and then `show #4..` brings in the second half of a year.
- A lit column is outlined around its bars, so their colours stay as they are. A column of a line only is outlined by a box around its category and its points.
- A line is one path in Mermaid's drawing: hiding a column takes away its bars and its category, but not its point on a line.
- Items, `@cap` and `busy` cannot be used (`unsupported-event`). `focus`, `show`, `hide`, `note` and `flag` can.
- `value "feb" 95` gives a column a new value, from that step on; `value "feb" 95 series 2` names the second bar or line statement (series count in the order written, bars and lines together). The chart must give a range on its y-axis (`y-axis "n" 0 --> 100`), and a value outside it is a mistake. Mermaid draws the chart again with the new values, and the bars and lines move from one drawing to the next.
- A horizontal chart (`xychart horizontal`) works the same way.

## Examples

In the gallery: [one month broke the trend](/examples/xychart), [most bugs are caught early](/examples/xychart-bugs) and [sales caught up with the target](/examples/xychart-sales). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

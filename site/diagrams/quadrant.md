---
description: Animating Mermaid quadrant charts with mermaid-stepper - points and quadrants as places, so a point can be shown moving from one quadrant to another.
---

# Quadrant chart

`quadrantChart` charts can be animated. Points and quadrants are the places. Items go in straight lines, and a step can light points and quadrants, and show or hide points.

```mermaid
<!--@include: ../../examples/quadrant.mmd-->
```

## Parts

- **Points** and **quadrants** are the places. Items wait by a quadrant's name, inside it: under the name where Mermaid writes it at the top of the quadrant (a chart with points).
- Points and quadrants have no IDs. Name one by its text in quotes (`"Dark mode"`, `"Do now"`), or a point by a number.
- `#n` counts the points in the order written. Mermaid draws them the other way round; the source is read to number them as written. When its points are not drawn where its source puts them, `#n` cannot be used (`number-unavailable`), and points are named by their texts.
- A lit point is outlined around its circle, a lit quadrant around its square.
- The quadrants are the background of the chart: `show`, `hide` and `@hide` cannot name them (`unsupported-event`).
- A point Mermaid drew cannot move. To show a point moving, hide it and move an item with its name, as the example does.
- `spacing wide` does not change a quadrant chart.

## Examples

In the gallery: [research moved one feature up the list](/examples/quadrant), [choosing where the marketing money goes](/examples/quadrant-channels) and [working through the bug list](/examples/quadrant-triage). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

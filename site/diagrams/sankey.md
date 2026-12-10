---
description: Animating Mermaid Sankey diagrams with mermaid-stepper - nodes as places and flows as the paths items follow, to show where an amount goes.
---

# Sankey diagram

`sankey` and `sankey-beta` diagrams can be animated. Nodes are the places, and items follow the flows between them. A step can light, show or hide nodes and flows.

```mermaid
<!--@include: ../../examples/sankey.mmd-->
```

## Parts

- **Nodes** are the places. **Flows** are parts too, and the paths items follow.
- Nodes and flows have no IDs. Name a node by its name in quotes (`"Budget"`, without the value drawn under it) and a flow by its number.
- `#n` counts the flows, in the order of the rows. Nodes are not counted.
- A flow is drawn only while both its nodes are: hiding a node hides its flows.
- `value #3 1800` gives a flow a new value (the row's number must be plain, as written in a row of its own, and not negative). A node has no value of its own: Mermaid adds up its flows. The sizes and paths move; the number in a node's text switches halfway through the step.
- A lit node is outlined around its bar, and a lit flow along its two edges, so their colours stay as they are.
- Mermaid's Sankey diagram takes only plain ASCII names.

## Examples

In the gallery: [where a month's income goes](/examples/sankey), [supply and use on an electricity grid](/examples/sankey-grid) and [from a visit to a sign-up](/examples/sankey-visitors). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

---
description: Animating Mermaid swimlane diagrams with mermaid-stepper - nodes in lanes as places, arrows as paths, for who does what in turn.
---

# Swimlane

`swimlane-beta` diagrams can be animated (Mermaid marks the syntax as beta). Nodes are the places; lanes show who does each step, and an item moving along the arrows passes from lane to lane.

```mermaid
<!--@include: ../../examples/swimlane.mmd-->
```

## Places and paths

- Every node can be a place. Name it by its ID (`pay` in `pay[Take payment]`). Lanes cannot be places.
- Items follow the arrow between two nodes, in either direction. Without an arrow, they go in a straight line.
- Write the direction after the first word (`swimlane-beta LR`); without it, the diagram is drawn top to bottom. A `direction` line at the top is ignored, as in a flowchart.
- `@option spacing wide` keeps the lanes and widens the gaps.

## Examples

In the gallery: [who handles an order](/examples/swimlane), [three lanes get ready for one first day](/examples/swimlane-onboarding) and [a fault report finds its way to the right lane](/examples/swimlane-support). The script syntax is the same for every diagram type: see [the syntax](/syntax/).

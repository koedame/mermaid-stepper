---
description: Animating Mermaid kanban boards with mermaid-stepper - columns and cards as places, so a card can cross the board from one column to the next.
---

# Kanban

`kanban` boards can be animated. Columns and cards are the places. Items go in straight lines, and a step can light, show or hide columns and cards.

```mermaid
<!--@include: ../../examples/kanban.mmd-->
```

## Parts

- **Columns** and **cards** are the places.
- Name a column or a card by its ID (`doing`, `t2`). A card written without an ID takes its text as its ID. You can also name one by its text in quotes. Two cards of one ID cannot be named by it (`ambiguous-id`); name them by number.
- `#n` counts the cards over the whole board, in the order written. Columns are not counted.
- A card is drawn only while its column is.
- Items wait to the right of a part, or on another side where they would cover something.
- `spacing wide` does not change a kanban board.

## Examples

In the gallery: [a card crosses the board](/examples/kanban), [where support tickets get stuck](/examples/kanban-support) and [a limit on work in progress](/examples/kanban-wip). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

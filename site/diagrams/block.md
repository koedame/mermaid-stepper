---
description: Animating Mermaid block diagrams with mermaid-stepper - blocks as places and arrows as paths, for a request through the parts of a system.
---

# Block diagram

`block-beta` and `block` diagrams can be animated. Blocks are the places; an item moving along an arrow is a request or a piece of work passed between the parts of a system.

```mermaid
<!--@include: ../../examples/block.mmd-->
```

## Places and paths

- Every block can be a place. Name it by its ID (`app` in `app["App server"]`).
- A block that holds other blocks (`block:group … end`) cannot be a place, and an arrow to it is not followed; the blocks inside it can be places.
- Items follow the arrow between two blocks. Blocks touch, so an arrow is short and an item hardly moves along it between blocks that are side by side.
- A block diagram has no direction: its blocks fill rows from left to right, and items wait above a block where there is room.
- `@option spacing wide` keeps the grid and widens the gaps between blocks.

## Examples

In the gallery: [a request through the parts](/examples/block), [a change goes through the pipeline](/examples/block-pipeline) and [a slow job leaves the request early](/examples/block-tiers). The script syntax is the same for every diagram type: see [the syntax](/syntax/).

---
description: Animating Mermaid entity relationship diagrams with mermaid-stepper - entities as places, relationships as paths, for following joins.
---

# ER diagram

`erDiagram` diagrams can be animated. Entities are the places; an item moving along a relationship is a row followed through a join. `copy` shows a row that leads to several rows on the other side.

```mermaid
<!--@include: ../../examples/er.mmd-->
```

## Places and paths

- Every entity can be a place. Name it by its name (`CUSTOMER` in `CUSTOMER["Customer"]`). A quoted name with a space in it is named by its text in quotes in a script (`"DELIVERY ADDRESS"`).
- Items follow the relationship between two entities, in either direction. Without one, they go in a straight line.
- A lit relationship keeps its own cardinality marks in the item's colour. The rows of an entity's attributes stay as they are when the entity is lit; its heading takes the colour.
- Write `direction LR` for a row of entities. The last `direction` line counts; without one, the diagram is drawn top to bottom.
- With Mermaid 11, a relationship from an entity to itself cannot be followed.

## Examples

In the gallery: [following the joins](/examples/er), [a foreign key refuses a row with no parent](/examples/er-integrity) and [a many-to-many link needs a table of its own](/examples/er-library). The script syntax is the same for every diagram type: see [the syntax](/syntax/).

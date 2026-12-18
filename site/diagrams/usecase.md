---
description: Animating Mermaid use case diagrams with mermaid-stepper (Mermaid 12) - actors and use cases as places, associations as paths.
---

# Use case diagram

`usecase-beta` diagrams can be animated with Mermaid 12 (Mermaid marks the syntax as beta; Mermaid 11 does not have it, and lists the diagram as `unsupported-diagram`). Actors and use cases are the places; an item moving along an association is what an actor does with the system.

```mermaid
<!--@include: ../../examples/usecase.mmd-->
```

## Places and paths

- Every actor and use case can be a place. Name it by its ID (`checkout` in `checkout("Check out")`). A system boundary cannot be a place.
- Items follow the association between two places. A lit actor is outlined in the item's colour.
- Without a `direction` line, a use case diagram is drawn left to right; the last `direction` line counts.

## Examples

In the gallery: [a visit to the shop](/examples/usecase), [a cash withdrawal the bank refuses](/examples/usecase-atm) and [borrowing and returning at a library](/examples/usecase-library). The script syntax is the same for every diagram type: see [the syntax](/syntax/).

---
description: Animating Mermaid requirement diagrams with mermaid-stepper - requirements and elements as places, relationships such as satisfies and verifies as paths.
---

# Requirement diagram

`requirementDiagram` diagrams can be animated. Requirements and elements are the places; an item moving along a relationship (`satisfies`, `verifies`, `traces`…) follows a requirement to what meets it and what proves it.

```mermaid
<!--@include: ../../examples/requirement.mmd-->
```

## Places and paths

- Every requirement and element can be a place. Name it by its name (`fast_load` in `requirement fast_load { … }`). A quoted name with a space in it (`"Archive store"`) is named by its text in quotes in a script. Mermaid reads only `requirementDiagram` as the first word, not `requirement`.
- Items follow the relationship between two places, in either direction: from a requirement back to the element that satisfies it, say.
- A lit relationship keeps its own end marks in the item's colour.
- Write `direction LR` for a row. The last `direction` line counts; without one, the diagram is drawn top to bottom.
- With Mermaid 11, a relationship from a place to itself cannot be followed.

## Examples

In the gallery: [from a requirement to its proof](/examples/requirement), [which parts of a requirement are proven](/examples/requirement-coverage) and [how a rule is turned into design](/examples/requirement-derive). The script syntax is the same for every diagram type: see [the syntax](/syntax/).

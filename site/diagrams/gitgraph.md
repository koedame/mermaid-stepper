---
description: Animating Mermaid git graphs with mermaid-stepper - commits as places and arrows from parent to child as paths, to show how a branch and a merge unfold.
---

# Git graph

`gitGraph` diagrams can be animated. Commits are the places; an item moving along an arrow goes from a parent commit to its child. A step can also show and hide commits and branches.

```mermaid
<!--@include: ../../examples/gitgraph.mmd-->
```

## Parts

- **Commits** are the places. **Branches** are parts too, but not places.
- Name a commit by its `id:` (`commit id: "api"`, so `api`), by its text in quotes or by a number. Name a branch by its name in quotes (`"feature"`).
- `#n` counts the commits in the order written. A commit written without `id:` can be named by its number only.
- Items follow the arrows from parent to child.
- A commit is drawn only while its branch is. The tags of a commit are hidden with it, and are not parts.
- Write the direction after the first word (`gitGraph TB:`, `gitGraph BT:`). Without one, the graph runs from left to right.
- `spacing wide` does not change a git graph.
- A lit commit is outlined in the item's colour, so the fill that shows its type stays as it is.

## Examples

In the gallery: [from a branch to a merge](/examples/gitgraph), [a hotfix on a release](/examples/gitgraph-hotfix) and [one fix, not the whole branch](/examples/gitgraph-release). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

---
description: Animating Mermaid Venn diagrams with mermaid-stepper - sets and their overlaps as places, so an item can be shown moving into what two sets share.
---

# Venn diagram

`venn-beta` diagrams can be animated (Mermaid may still change how they are written). Sets and the overlaps written with `union` are the places. Items go in straight lines, and a step can light, show or hide sets and overlaps.

```mermaid
<!--@include: ../../examples/venn.mmd-->
```

## Parts

- **Sets** and **overlaps** written with `union` are the places. Items wait by a set's or an overlap's name.
- Name a set by its ID (`D` in `set D["Desirable"]`) or by its text in quotes; name an overlap by the text given to it (`union D,F["Buildable"]`). An overlap with no text cannot be named. Two sets given one ID cannot be named by it (`ambiguous-id`).
- Sets and overlaps are not numbered: `#3` is an ID.
- An overlap is drawn only while all its sets are: hiding a set hides the overlaps it is in, and the `text` items in them.
- The overlaps Mermaid adds itself (a pair of sets in a `union` of three or more that the source does not write) are not parts; each is drawn while both its sets are.
- A lit set is outlined around its circle, a lit overlap around its lens, so their fills stay as they are.
- A set of size 0 is not drawn and cannot be named. With the hand-drawn look, Mermaid draws the circles as sketches: such a diagram stays static (`unreadable-diagram`).

## Examples

In the gallery: [an idea worth building needs all three](/examples/venn) and [three questions about one holiday](/examples/venn-holiday). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

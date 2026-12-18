---
description: Animating Mermaid mindmaps with mermaid-stepper - nodes as places and branches as paths, so a map can open one branch at a time.
---

# Mindmap

`mindmap` diagrams can be animated. Nodes are the places, and items follow the branches between them. A step can light, show or hide nodes, and a hidden node takes every node under it away with it.

```mermaid
<!--@include: ../../examples/mindmap.mmd-->
```

## Parts

- **Nodes** are the places, the root too.
- Name a node by the ID written before its shape (`eq[Equipment]`, so `eq`), by its text in quotes or by a number. A node written without an ID (its text alone, or a shape with nothing before it) is named by its text or its number. Two nodes given one ID cannot be named by it (`ambiguous-id`).
- `#n` counts the nodes in the order written; the root is `#1`. `@hide #2..` leaves only the root.
- A node is drawn only while the node it branches from is. Showing a node brings back the nodes under it that are not hidden on their own.
- Items follow the branches.
- `spacing wide` does not change a mindmap.
- The drawing of a mindmap does not keep the IDs of its nodes, so mermaid-stepper reads them from the source. If the source and the drawing do not match, the diagram stays static and the mistake `unreadable-diagram` is listed, with the node that branches from another node than the source says. The first node may be written on the first line (`mindmap root((Root))`), and a text in quotes, opened right after the mark of a shape (`a["…`), may run over several lines; any other quote mark is text (`a[5" tall]`).

## Examples

In the gallery: [what launching a podcast takes](/examples/mindmap), [choosing what to cook](/examples/mindmap-dinner) and [what to look at in a code review](/examples/mindmap-review). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

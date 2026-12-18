---
description: Animating Mermaid class diagrams with mermaid-stepper - classes as places, relations as paths, for a call that goes through the layers of a program.
---

# Class diagram

`classDiagram` and `classDiagram-v2` diagrams can be animated. Classes are the places; an item moving along a relation is a call, a message or a piece of data passed from one class to the next.

```mermaid
<!--@include: ../../examples/class.mmd-->
```

## Places and paths

- Every class can be a place. Name it by its class name (`OrderService`). A generic class such as `List~T~` is named `List`. A class name written in backquotes with a space in it is named by its text in quotes in a script.
- Items follow the relation between two classes, in either direction. Without a relation, they go in a straight line.
- A lit relation keeps its own end marks (an inheritance triangle, a composition diamond) in the item's colour; the item's movement shows which way it goes.
- Write `direction LR` for a row of classes: items wait above a class in a left-to-right diagram. The last `direction` line outside the classes counts. Without one, the diagram is drawn top to bottom.
- Multiplicities and the labels of relations are kept clear of waiting items.
- With Mermaid 11, a relation from a class to itself cannot be followed.

## Examples

In the gallery: [a call through the layers](/examples/class), [one event, many listeners](/examples/class-events) and [one call, two implementations](/examples/class-payment). The script syntax is the same for every diagram type: see [the syntax](/syntax/).

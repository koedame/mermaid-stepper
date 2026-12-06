---
description: Animating Mermaid Wardley maps with mermaid-stepper - anchors and components as places and links as paths, to follow a need down the value chain.
---

# Wardley map

`wardley-beta` diagrams can be animated. Anchors and components are the places, and items follow the links between them. A step can light, show or hide anchors and components.

```mermaid
<!--@include: ../../examples/wardley.mmd-->
```

## Parts

- **Anchors** and **components** are the places.
- They have no IDs: name them by their names in quotes (`"Cup of Tea"`, and `"Kettle"` too) or a component by its number.
- `#n` counts the components in the order written, those in pipelines too. Anchors are not counted. Mermaid draws the anchors first and the components of pipelines last; the numbers follow the source.
- The components of a pipeline are drawn only while the component that holds the pipeline is, and a link only while both its ends are. An `evolve` arrow and a pipeline's box are hidden with their component, and a link's label with the link.
- Items follow the links. A link from a component to itself has no line to follow.
- Mermaid draws the components in another order than the source writes them, so mermaid-stepper reads them from the source. If the source and the drawing do not match, only `#n` cannot be used (the mistake `number-unavailable` says why); name the components by their text.
- `spacing wide` does not change a Wardley map.
- Mermaid may change how it writes or draws a Wardley map (it is a beta); if a later Mermaid draws it in a way that cannot be read, it stays static, with the mistake `unreadable-diagram`.

## Examples

In the gallery: [what to build and what to buy in a tea shop](/examples/wardley), [which parts of a newsletter to run yourself](/examples/wardley-newsletter) and [two needs in one print shop](/examples/wardley-print-shop). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

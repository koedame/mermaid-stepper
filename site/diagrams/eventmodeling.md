---
description: Animating Mermaid event models with mermaid-stepper - frames as places and relations as paths, to follow one action from the screen to the event and back.
---

# Event modeling

`eventmodeling` diagrams can be animated. Frames are the places, and items follow the relations between them. A step can light, show or hide frames and lanes.

```mermaid
<!--@include: ../../examples/eventmodeling.mmd-->
```

## Parts

- **Frames** (`tf` and `rf`) are the places. **Lanes** are parts too, but not places.
- They have no IDs: name them by their text in quotes or by a number. The text of a frame is the name it shows, without its namespace (`Cart.AddItem` shows `AddItem`).
- `#n` counts the frames in the order written.
- A frame is drawn only while its lane is, and a relation only while both its ends are.
- Items follow the relations.
- Write the script outside every `data … { … }` block: Mermaid 12 draws every line in such a block as text, comments too, so a script line there is the mistake `script-in-data`.
- `spacing wide` does not change an event model.

## Examples

In the gallery: [one click on Add to cart](/examples/eventmodeling), [drawing an event model in the usual order](/examples/eventmodeling-lanes) and [holding and releasing a seat](/examples/eventmodeling-seats). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

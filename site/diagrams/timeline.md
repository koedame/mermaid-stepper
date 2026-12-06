---
description: Animating Mermaid timelines with mermaid-stepper - time points as places, with their events and sections, so a history builds up period by period.
---

# Timeline

`timeline` diagrams can be animated. Time points are the places. Items go in straight lines between time points, and a step can light, show or hide time points, their events and sections.

```mermaid
<!--@include: ../../examples/timeline.mmd-->
```

## Parts

- **Time points** are the places. Their **events** and the **sections** are parts too, but not places.
- Time points have no IDs. Name one by its text in quotes (`"2023"`) or by a number. A time point named by a word without quotes is an `unsupported-name`.
- `#n` counts the time points in the order written. Events and sections are not counted.
- An event is drawn only while its time point is, and a time point only while its section is.
- Time points written before the first section are not drawn by Mermaid, so `#n` cannot be used in such a timeline (`number-unavailable`). Name the parts by their text instead.
- Items wait above a time point, or on another side where they would cover something.
- `spacing wide` does not change a timeline.

## Examples

In the gallery: [four years of a small company](/examples/timeline), [seven years to a metro line](/examples/timeline-metro) and [how a recall unfolds](/examples/timeline-recall). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

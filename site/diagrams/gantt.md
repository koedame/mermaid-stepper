---
description: Animating Mermaid Gantt charts with mermaid-stepper - tasks and milestones as places, so a slip can be shown moving every later date.
---

# Gantt chart

`gantt` charts can be animated. Tasks (milestones too) are the places. Items go in straight lines between tasks, and a step can light, show or hide tasks and sections.

```mermaid
<!--@include: ../../examples/gantt.mmd-->
```

## Parts

- **Tasks** are the places, and so are milestones. **Sections** are parts too, but not places.
- Name a task by the ID written after the colon (`t1` in `Design :t1, 2026-03-02, 3d`), by its text in quotes or by a number.
- `#n` counts the tasks in the order written, from the top down. Sections are not counted.
- A task in a section is drawn only while its section is.
- Items wait to the right of a task, or on another side where they would cover something. They move in straight lines.
- The vertical markers (`vert`), the axis and the today line are not parts.
- With `displayMode: compact`, tasks share rows and the drawing does not keep the order written, so `#n` cannot be used (`number-unavailable`). The same goes for a chart with a section that has no task, which Mermaid does not draw. Name tasks by ID or by text instead. `#n` and the section of each task are found by the IDs Mermaid gives the tasks (`task1`, `task2`… for those written without one); when the tasks drawn are not those the source writes, `#n` cannot be used either, and tasks are still named by ID and text.
- `spacing wide` does not change a Gantt chart.
- A lit task is outlined in the item's colour, so the fill that shows its bar stays as it is.

## Example

In the gallery: [what a two-day slip does to the release](/examples/gantt). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

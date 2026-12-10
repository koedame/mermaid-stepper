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
- `#n` and the section of each task are found by the IDs Mermaid gives the tasks (`task1`, `task2`… for those written without one), and checked against the drawing: each task has a row of its own in the order Mermaid read them (in a compact chart, the row Mermaid gives it by its start), under the section it is written in. A section with no task, which Mermaid does not draw, changes nothing.
- When tasks share rows (`displayMode: compact`), or the drawing does not match the source as it is read, `#n` cannot be used (`number-unavailable`). Name tasks by ID or by text instead; sections are then those the drawing shows.
- Two tasks given one ID cannot be named by it (`ambiguous-id`): name them by number or text.
- `spacing wide` does not change a Gantt chart.
- `value` cannot be used (`unsupported-event`): the length of a task moves the dates drawn on the time axis, so the drawings before and after are made of different parts and no step between them can be drawn.
- A lit task is outlined in the item's colour, so the fill that shows its bar stays as it is.

## Examples

In the gallery: [what a two-day slip does to the release](/examples/gantt), [where a bug found in testing sends the work](/examples/gantt-bugfix) and [the path that decides the launch date](/examples/gantt-launch). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

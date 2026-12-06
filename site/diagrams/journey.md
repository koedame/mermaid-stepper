---
description: Animating Mermaid user journeys with mermaid-stepper - tasks as places, named by their text or number, to walk through where an experience gets better or worse.
---

# User journey

`journey` diagrams can be animated. Tasks are the places. Items go in straight lines between tasks, and a step can light, show or hide tasks and sections.

```mermaid
<!--@include: ../../examples/journey.mmd-->
```

## Parts

- **Tasks** are the places. **Sections** are parts, but not places.
- Tasks have no IDs. Name one by its text in quotes (`"Fill in the form"`) or by a number. A task named by a word without quotes is an `unsupported-name`.
- `#n` counts the tasks in the order written, from left to right. Sections are not counted.
- A task in a section is drawn only while its section is.
- Items wait above a task, or on another side where they would cover something.
- `spacing wide` does not change a user journey.
- A lit task is outlined in the item's colour, drawn over its own shape.

## Examples

In the gallery: [where buying a sofa feels worst](/examples/journey), [a new hire's first week](/examples/journey-onboarding) and [returning a parcel, step by step](/examples/journey-returns). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

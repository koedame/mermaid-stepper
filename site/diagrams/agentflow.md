---
description: Animating Mermaid agentflows with mermaid-stepper (Mermaid 12) - steps of agents as places, arrows as paths, for a task that goes back when a check fails.
---

# Agentflow

`agentflow-beta` diagrams can be animated with Mermaid 12, and `agentflow` with Mermaid 12.4 or later; an older Mermaid lists such a diagram as `unsupported-diagram`. Steps are the places; an item moving along the arrows is the task, which goes back when a check fails.

```mermaid
<!--@include: ../../examples/agentflow.mmd-->
```

## Places and paths

- Every node can be a place. Name it by its ID (`check` in `check["Accurate?"]`). A flow (`flow … end`) cannot be a place.
- Items follow the arrow between two nodes, in either direction; `not` leaves the path not taken on the diagram.
- Write the direction after the first word (`agentflow-beta TB`); without it, the diagram is drawn top to bottom.

## Examples

In the gallery: [a writer agent checks its own draft](/examples/agentflow), [a person approves what could do damage](/examples/agentflow-approval) and [an agent keeps searching until it has enough](/examples/agentflow-research). The script syntax is the same for every diagram type: see [the syntax](/syntax/).

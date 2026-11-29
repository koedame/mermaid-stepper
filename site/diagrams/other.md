---
description: Which Mermaid diagram types mermaid-stepper animates, what their places and paths are, and what happens to the others - Mermaid draws them as it always does.
---

# Diagram types

mermaid-stepper animates these types of diagram, each with its own page:

- [Flowcharts](/diagrams/flowchart) and [state diagrams](/diagrams/state)
- [Class diagrams](/diagrams/class), [ER diagrams](/diagrams/er) and [requirement diagrams](/diagrams/requirement)
- [Block diagrams](/diagrams/block) and [swimlanes](/diagrams/swimlane)
- With Mermaid 12: [use case diagrams](/diagrams/usecase) and [agentflows](/diagrams/agentflow)

The script is the same for all of them. The table lists every type of Mermaid diagram:

<!--@include: ../../docs/syntax.md#diagram-types-->

## Other diagram types

The other Mermaid diagrams (sequence, Gantt, pie and the rest) cannot be animated yet. Mermaid draws them exactly as it always does, on the same page, with mermaid-stepper loaded:

```mermaid
sequenceDiagram
  Browser->>Server: GET /
  Server-->>Browser: 200 OK
```

## With a script

When such a diagram has a script, the diagram is still drawn exactly as Mermaid draws it, and the mistake `unsupported-diagram` is listed under it:

<!-- invalid-example -->
```mermaid live
sequenceDiagram
  Browser->>Server: GET /
  Server-->>Browser: 200 OK

  %% @step Ask
  %% @do A Browser -> Server
```

Mermaid skips the script lines, so the diagram looks the same in every other Mermaid tool.

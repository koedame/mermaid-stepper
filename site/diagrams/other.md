---
description: Which Mermaid diagram types mermaid-stepper animates, and what happens to the others - Mermaid draws them as it always does.
---

# Other diagram types

mermaid-stepper animates two kinds of diagram:

- [Flowcharts](/diagrams/flowchart): `flowchart` and `graph`
- [State diagrams](/diagrams/state): `stateDiagram-v2` and `stateDiagram`

Every other Mermaid diagram (sequence, class, entity relationship, Gantt, pie and the rest) cannot be animated yet. Mermaid draws them exactly as it always does, on the same page, with mermaid-stepper loaded:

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

When a diagram type becomes supported, it gets its own page in this section.

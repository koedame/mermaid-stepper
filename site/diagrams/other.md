---
description: Which Mermaid diagram types mermaid-stepper animates, what their places and paths are, and what happens to the others - Mermaid draws them as it always does.
---

# Diagram types

mermaid-stepper animates 31 types of diagram, every type Mermaid draws but info, ZenUML and railroad diagrams, each with its own page:

- [Flowcharts](/diagrams/flowchart) and [state diagrams](/diagrams/state)
- [Class diagrams](/diagrams/class), [ER diagrams](/diagrams/er) and [requirement diagrams](/diagrams/requirement)
- [Block diagrams](/diagrams/block) and [swimlanes](/diagrams/swimlane)
- [Sequence diagrams](/diagrams/sequence), [Gantt charts](/diagrams/gantt), [user journeys](/diagrams/journey), [timelines](/diagrams/timeline), [git graphs](/diagrams/gitgraph) and [kanban boards](/diagrams/kanban)
- [Mindmaps](/diagrams/mindmap), [tree views](/diagrams/treeview) and [Ishikawa diagrams](/diagrams/ishikawa)
- [Architecture diagrams](/diagrams/architecture), [C4 diagrams](/diagrams/c4), [event models](/diagrams/eventmodeling) and [Wardley maps](/diagrams/wardley)
- [Pie charts](/diagrams/pie), [XY charts](/diagrams/xychart), [quadrant charts](/diagrams/quadrant), [radar charts](/diagrams/radar), [packet diagrams](/diagrams/packet), [Venn diagrams](/diagrams/venn), [Cynefin diagrams](/diagrams/cynefin), [Sankey diagrams](/diagrams/sankey) and [treemaps](/diagrams/treemap)
- With Mermaid 12: [use case diagrams](/diagrams/usecase) and [agentflows](/diagrams/agentflow)

The script is the same for all of them. The table lists every type of Mermaid diagram:

<!--@include: ../../docs/syntax.md#diagram-types-->

## Other diagram types

The Mermaid diagrams marked "No" in the table cannot be animated. Mermaid draws them exactly as it always does, on the same page, with mermaid-stepper loaded:

```mermaid
info
```

## With a script

When such a diagram has a script, the diagram is still drawn exactly as Mermaid draws it, and the mistake `unsupported-diagram` is listed under it:

<!-- invalid-example -->
```mermaid live
info

  %% @step Ask
  %% @do A here -> there
```

Mermaid skips the script lines, so the diagram looks the same in every other Mermaid tool.

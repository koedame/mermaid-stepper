---
description: How a mermaid-stepper script is written - comment lines that start with %% @, inside an ordinary Mermaid diagram of any type that can be animated.
---

# Script lines

A script is a set of Mermaid comment lines that start with `%% @`, written inside an ordinary Mermaid diagram: a flowchart, a state diagram or any of the [other types](/diagrams/other) that can be animated. Mermaid skips comment lines, so it draws the diagram as usual; mermaid-stepper reads them and plays the steps they describe.

```mermaid
flowchart LR
  src[Intake] --> q[Queue] --> w[Worker] --> done[Done]

  %% @title A queue in front of a worker
  %% @claim Requests wait in the queue while the worker is busy
  %% @cap q 2
  %% @step Arrive: request A joins the queue
  %% @do A src -> q
  %% @step Start: the worker takes A
  %% @do A -> w
  %% @do busy w working…
  %% @step Finish: A is done
  %% @do A -> done
```

<ScriptColours />

## The rules

<!--@include: ../../docs/syntax.md#lines-->

## What a script is made of

- **[Directives](/syntax/directives)**: the word after `%% @`. Some describe the whole diagram (`@title`, `@item`, `@cap`…), and some write the steps (`@step`, `@do`…).
- **[Events](/syntax/events)**: what follows `@do`, such as `A -> y` (A moves to y) or `busy x` (time is spent at x).
- **[Naming parts](/syntax/naming)**: how a script names a node, a message, a task or a commit: by ID, by text in quotes or by number.
- **[Options](/reference/options)**: display settings, written as `@option <name> <value>`.
- **[Legend](/syntax/legend)**: the effects the legend under a diagram explains, and how to reword them.
- **[Mistakes](/syntax/mistakes)**: what mermaid-stepper reports, and the five lines that break Mermaid.
- **[Limits](/syntax/limits)**: how large a script can be, and the range of each value.

The whole syntax is also on one Markdown page in the repository, [docs/syntax.md](https://github.com/koedame/mermaid-stepper/blob/main/docs/syntax.md), which is in the npm package too.

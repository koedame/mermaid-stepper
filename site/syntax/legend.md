---
description: The effects the legend under a mermaid-stepper diagram explains, their default wording, and how to reword or hide a row with @legend.
---

# Legend

Every diagram with a script gets a legend under it, which lists only the effects that diagram uses. It is closed at first; `@option legend open` opens it, and `@option legend none` leaves it out.

```mermaid
flowchart LR
  src[Intake] --> q[Queue] --> w[Worker] --> done[Done]
  q -. full .-> lost[Turned away]

  %% @option legend open
  %% @cap q 1
  %% @legend bounce Turning back at the queue means it was full
  %% @step Arrive: A joins the queue
  %% @do A src -> q
  %% @step Start: the worker takes A
  %% @do A -> w
  %% @do busy w 2 working…
  %% @step Arrive: B fills the queue
  %% @do B src -> q
  %% @step Overflow: C is turned away
  %% @do C src ~> q -> lost
  %% @do flag q ng
```

## Legend effects

<!--@include: ../../docs/syntax.md#legend-effects-->

## What the effects mean

<!--@include: ../../skills/mermaid-stepper/SKILL.md#what-the-effects-mean-->

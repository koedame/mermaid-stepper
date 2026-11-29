---
layout: home
title: mermaid-stepper
titleTemplate: Step-by-step animation for Mermaid diagrams
description: Step-by-step animation for Mermaid flowcharts and state diagrams, written as plain Mermaid comments. Any other Mermaid tool still draws the same source as a static diagram.

hero:
  name: mermaid-stepper
  text: Step-by-step animation for Mermaid diagrams
  tagline: Write the animation as comment lines in an ordinary flowchart or state diagram. Items move along the arrows, queue up, get turned away and take one path and not the other. Anywhere else, the same source is still a plain diagram.
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Open the playground
      link: /playground
    - theme: alt
      text: See the examples
      link: /examples/

---

<main class="ms-home">

## See it move

This is an ordinary Mermaid flowchart. The lines that start with `%% @` are the script: press **Next** or **Play**, or focus the diagram and use the arrow keys.

```mermaid
flowchart LR
  src[Intake] --> q[Queue] --> w[Worker] --> done[Done]
  q -. full .-> lost[Turned away]

  %% @title A queue in front of a worker
  %% @claim When requests arrive faster than they are handled, the queue fills up and new ones are turned away
  %% @cap q 2
  %% @legend bounce Turning back at the queue means it was full

  %% @step Arrive: A joins the queue
  %% @do A src -> q
  %% @step Start: the worker takes A. The work takes a while
  %% @do A -> w
  %% @do busy w 4 working…
  %% @step Arrive: B waits while A is handled
  %% @do B src -> q
  %% @step Arrive: C fills the queue
  %% @do C src -> q
  %% @step Overflow: there is no room, so D is turned away
  %% @do D src ~> q -> lost
  %% @do flag q ng
  %% @step Hand over: A is done and the worker takes B. A place opens
  %% @do A -> done
  %% @do B -> w
```

Remove every `%% @` line and what is left is still valid Mermaid. Diagrams without any `%% @` line are left exactly as Mermaid draws them.

## Start with two lines

Load mermaid-stepper after Mermaid, and every diagram Mermaid draws on the page gets the controls:

<!--@include: ../README.md#add-one-line-after-mermaid{2,5}-->

With npm, there are two more ways, and a way for diagrams drawn from a string: see [Getting started](/guide/getting-started).

## Highlights

<div class="ms-highlights">

<!--@include: ../README.md#highlights-->

</div>

## Where to go next

- [Your first diagram](/guide/first-diagram) builds the diagram above one line at a time.
- [Designing a diagram](/guide/design) is about making the motion say something.
- [Syntax](/syntax/) has every directive and event, each with a diagram that plays.
- The [playground](/playground) draws what you type, and lists the mistakes as you go.

</main>

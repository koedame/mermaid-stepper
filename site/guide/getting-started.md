---
description: Load mermaid-stepper with one script tag after Mermaid, or from npm next to Mermaid or in place of it, and draw diagrams from a string.
---

# Getting started

mermaid-stepper attaches to Mermaid. You keep loading Mermaid as you do now and add mermaid-stepper next to it; from then on, every diagram Mermaid draws with a script of `%% @` lines gets step controls, in the 31 types mermaid-stepper animates: every type Mermaid draws but info, ZenUML and railroad diagrams ([Diagram types](/diagrams/other) lists them). Diagrams without a script are left exactly as Mermaid draws them.

There are three ways to load it. Pick the one that matches how your page loads Mermaid.

<!--@include: ../../README.md#getting-started-->

## Check that it works

Paste this into a page that loads Mermaid and mermaid-stepper. It should show a heading, **Previous**, **Play** and **Next**, and a small item that moves from *Client* to *Queue* when you press **Next**.

```mermaid
flowchart LR
  src[Client] --> q[Queue] --> w[Worker] --> done[Done]

  %% @title A queue in front of a slow worker
  %% @cap q 3
  %% @step Arrive: request A joins the queue
  %% @do A src -> q
  %% @step Start: the worker picks up A
  %% @do A -> w
  %% @do busy w working…
  %% @step Finish: A is done
  %% @do A -> done
```

If the diagram shows without controls, see [Supported versions and limitations](/reference/limitations): the usual causes are a script tag that loads after Mermaid has drawn the page, and Mermaid's `securityLevel: 'sandbox'`. Mistakes in the script are listed under the diagram, with their line numbers.

## Next

- [Your first diagram](/guide/first-diagram): write a script one line at a time.
- [Using it on a site](/guide/integrations): plain HTML pages, Markdown sites and components.
- [API](/reference/api): `install`, `parse`, `attach` and the player of each diagram.

---
description: Animating Mermaid state diagrams with mermaid-stepper - states as places, transitions as paths, and what cannot be a place.
---

# State diagram

`stateDiagram-v2` and `stateDiagram` diagrams can be animated. States are the places; an item moving between them is the thing whose state changes: a claim, an order, a session.

```mermaid
<!--@include: ../../examples/approval.mmd-->
```

## Places and paths

- Every named state can be a place. Name it by its ID (`mgr` in `mgr: Manager review`).
- Items follow the transition between two states, in either direction. Without a transition, they go in a straight line.
- The start and end, `[*]`, cannot be places, and neither can a composite state; the states inside a composite state can. Draw a named state where an item should wait.
- A note (`note right of Idle`) is hidden with its state; a composite state is hidden with the states in it and the transitions that end at it.
- Write `direction LR` at the top: items wait above their state in a left-to-right diagram, where they have the most room. Without a direction, a state diagram is drawn top to bottom, and items wait to the right of their state.

## A start and an end

`[*]` can be in the diagram, as long as no item is sent to it. Here the item starts on the first named state and stops on the last.

```mermaid
stateDiagram-v2
  direction LR
  [*] --> idle
  idle: Idle
  run: Running
  done: Finished
  idle --> run: start
  run --> done: finish
  done --> [*]

  %% @item job job at=idle
  %% @step Start
  %% @do job -> run
  %% @do busy run running…
  %% @step Finish
  %% @do job -> done
  %% @do job ok
```

## Examples

State diagrams in the gallery: [an expense claim](/examples/approval), [signing in](/examples/login) and [an order](/examples/order).

---
description: Animating Mermaid flowcharts with mermaid-stepper - every direction, items following edges, nodes inside subgraphs, and wider spacing for crowded diagrams.
---

# Flowchart

`flowchart` and `graph` diagrams can be animated, in every direction. Nodes are the places items move between; edges are the paths they follow.

```mermaid
<!--@include: ../../examples/cache.mmd-->
```

## Places and paths

- Every node can be a place, whatever its shape: `[box]`, `(round)`, `[(database)]`, `{decision}` and the others. Name it by its ID.
- Items follow Mermaid's edge between two nodes, in either direction. Without an edge, they go in a straight line. Draw an edge for every path an item takes.
- A subgraph cannot be a place, but the nodes inside it can.
- Edge labels and anything else Mermaid can say belong in the Mermaid code: the *Mermaid* view and every other Mermaid tool show them without the animation.

## Directions

Items wait in a row above their node in a left-to-right (`LR`) or right-to-left (`RL`) diagram, and in a column to its right in a top-down (`TB`, `TD`) or bottom-up (`BT`) one. Where that would cover something, they wait on another side, or smaller. `LR` gives items the most room, and is the best first choice.

```mermaid
flowchart TB
  intake[Intake] --> sort{Sort}
  sort --> a[Letters]
  sort --> b[Parcels]

  %% @item l letter
  %% @item p parcel tone=3
  %% @step Arrive: a letter and a parcel come in
  %% @do l intake -> sort
  %% @do p intake -> sort
  %% @step Sort: each goes its own way
  %% @do l -> a not b
  %% @do p -> b not a
```

## Nodes in a subgraph

```mermaid
flowchart LR
  subgraph shop[Shop]
    shelf[Shelf] --> till[Till]
  end
  till --> home[Home]

  %% @step Pick: an item is taken from the shelf
  %% @do x shelf -> till
  %% @step Leave: and taken home
  %% @do x -> home
```

## When items have no room

When nodes are close together, items are drawn smaller. `@option spacing wide` draws one diagram with Mermaid's dagre layout and wider gaps, so the items have room. It changes the layout of that diagram only.

```mermaid
flowchart LR
  a[In] --> b[Sort] --> c[Out]
  b --> d[Reject]

  %% @option spacing wide
  %% @cap b 3
  %% @step Arrive: three items wait at the sorter
  %% @do i1 a -> b
  %% @do i2 a -> b
  %% @do i3 a -> b
  %% @step Sort: one goes out, one is rejected
  %% @do i1 -> c not d
  %% @do i2 -> d not c
```

## Examples

Flowcharts in the gallery: [an HTTP request](/examples/http), [a queue](/examples/queue), [a cache](/examples/cache), [load balancing](/examples/load-balancer), [retries](/examples/retry), [a circuit breaker](/examples/circuit-breaker), [the TCP handshake](/examples/tcp), [a CPU](/examples/cpu), [a CI pipeline](/examples/ci) and [Git](/examples/git).

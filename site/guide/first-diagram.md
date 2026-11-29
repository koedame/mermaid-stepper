---
description: Write the script of a diagram one line at a time, from a plain Mermaid flowchart to a queue that fills up and turns requests away.
---

# Your first diagram

This page builds one diagram in six small steps: a queue in front of a worker, where requests wait, and where one is turned away when the queue is full. Each step adds a few lines, and each diagram below plays what its source says. Open any of them in the [playground](/playground) by copying its source there.

## 1. Start from plain Mermaid

Draw the places first, with ordinary Mermaid. Give every node a short ID (`src`, `q`, `w`): the script names nodes by their ID, never by their label.

```mermaid
flowchart LR
  src[Intake] --> q[Queue] --> w[Worker] --> done[Done]
```

There is no `%% @` line yet, so mermaid-stepper leaves this diagram exactly as Mermaid draws it.

## 2. Add a heading and one step

A script line is a comment line of its own that starts with `%% @`. `@step` starts a step; the text after the first `:` is its caption. `@do` says what happens in the step before it: here an item called `A` appears at `src` and moves to `q`.

```mermaid
flowchart LR
  src[Intake] --> q[Queue] --> w[Worker] --> done[Done]

  %% @title A queue in front of a worker
  %% @step Arrive: request A joins the queue
  %% @do A src -> q
```

`A` was never declared, so it shows its ID as its label. Declare it with [`@item`](/syntax/directives#item) to give it a label, a colour or a width.

## 3. Let the work take time

`A -> w` moves `A` on from the node it is on. `busy w 4 working…` shows a bar on the worker that fills over four steps, so other things can happen while it works.

```mermaid
flowchart LR
  src[Intake] --> q[Queue] --> w[Worker] --> done[Done]

  %% @title A queue in front of a worker
  %% @step Arrive: request A joins the queue
  %% @do A src -> q
  %% @step Start: the worker takes A. The work takes a while
  %% @do A -> w
  %% @do busy w 4 working…
```

## 4. Give the queue a size

`@cap q 2` says two items fit on the queue; the free places show as dashed boxes. While the worker is busy, two more requests arrive and fill them.

```mermaid
flowchart LR
  src[Intake] --> q[Queue] --> w[Worker] --> done[Done]

  %% @title A queue in front of a worker
  %% @cap q 2
  %% @step Arrive: request A joins the queue
  %% @do A src -> q
  %% @step Start: the worker takes A. The work takes a while
  %% @do A -> w
  %% @do busy w 4 working…
  %% @step Arrive: B waits while A is handled
  %% @do B src -> q
  %% @step Arrive: C fills the queue
  %% @do C src -> q
```

## 5. Turn one away

`D src ~> q -> lost` sends `D` to the queue, turns it back there and moves it to `lost`. `flag q ng` marks the queue for that step. A dashed edge in the Mermaid code gives `D` an arrow to follow, and tells the same story in the plain diagram. `@legend bounce` rewords the legend row for turning back, in the words of this subject.

```mermaid
flowchart LR
  src[Intake] --> q[Queue] --> w[Worker] --> done[Done]
  q -. full .-> lost[Turned away]

  %% @title A queue in front of a worker
  %% @cap q 2
  %% @legend bounce Turning back at the queue means it was full
  %% @step Arrive: request A joins the queue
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
```

## 6. Say what it shows

`@claim` is one sentence under the heading: what the viewer should take away. Write it first when you design a diagram of your own (see [Designing a diagram](/guide/design)). A last step hands `A` over and lets the queue move up.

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

Switch this last one to the *Mermaid* view with its controls: with the animation off, the diagram still makes sense, because the edge label "full" is in the Mermaid code.

## Check the script

- Mistakes are listed under the diagram, each with its line number. The [playground](/playground) lists them as you type.
- `parse()` reads a script without a browser and without Mermaid: see [For AI agents](/reference/ai-agents#check-the-script) for a script that checks a `.mmd` file.
- `parse()` cannot see the drawing, so it does not find a node ID that the diagram does not have. Those are listed under the diagram when it is drawn.

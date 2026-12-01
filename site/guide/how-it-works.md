---
description: What mermaid-stepper does with a Mermaid diagram, shown with diagrams that play - how it hooks into Mermaid, how a script line becomes a picture, what a mistake does, what a script can reach, and how its changes come off.
---

# How it works

- Mermaid draws every diagram as it always does. mermaid-stepper reads the same source for its script, reads the finished drawing for where the parts are, and lays its own layer over it.
- A wrong line of a script is left out on its own, and the rest plays. A line the library finds would break Mermaid keeps the whole diagram as Mermaid drew it.
- Text from a script is shown only as text, mermaid-stepper sends nothing anywhere, and what it adds to a drawing comes off again.

Each diagram below plays one part of this. Press **Next** to step through it, or **Mermaid** to see the same drawing without the animation layer.

## One source, read twice

```mermaid
flowchart TB
  src[Source] --> mer[Mermaid] --> svg[SVG] --> layer[Layer]
  src --> scr[Script] --> layer

  %% @title One source, read twice
  %% @claim Mermaid draws the diagram as usual; mermaid-stepper reads the script from the same source and lays its layer over the finished drawing
  %% @item s source at=src
  %% @item k script tone=2
  %% @legend copy A tag coming out of another tag is read from it; the source itself goes on to Mermaid
  %% @step Read: before Mermaid draws, mermaid-stepper keeps the source and reads the script in it
  %% @do s copy k -> scr
  %% @step Draw: Mermaid draws the same source, and skips the script lines as comments
  %% @do s -> mer
  %% @do busy mer drawing
  %% @step Put in: Mermaid's SVG is put into the page
  %% @do s -> svg
  %% @do s = SVG
  %% @step Look: mermaid-stepper reads where each node and each line is, and changes nothing in the SVG
  %% @do s = map
  %% @step Lay over: the map and the script make the layer, drawn on top of the SVG
  %% @do s -> layer
  %% @do k -> layer
```

Mermaid lays the diagram out on its own: with mermaid-stepper, the nodes of a diagram are where Mermaid alone puts them. The one exception is [`@option spacing wide`](/reference/options), which gives Mermaid the source with one more `%%{init: …}%%` line that widens the gaps. The drawing is read in `src/diagram/`, by readers that know how Mermaid draws each type: when a Mermaid release draws a type in a way they cannot read, the diagram is left static and listed as `unreadable-diagram`.

## How it hooks into Mermaid

```mermaid
sequenceDiagram
  participant P as Page
  participant S as mermaid-stepper
  participant M as Mermaid
  P->>S: mermaid.run()
  Note over S: keeps each source
  S->>M: its own run(), plus a callback
  Note over M: draws each diagram
  M->>S: callback with the SVG's id
  Note over S: attaches a player
  S->>P: the page's callback, if any
  S-->>P: what Mermaid's run() gave

  %% @title Inside mermaid.run()
  %% @claim The page calls Mermaid as before: Mermaid still draws every diagram, and the player is attached from a callback Mermaid calls once each drawing is in place
  %% @hide #2.. "keeps each source" "draws each diagram" "attaches a player"
  %% @step Call: the page calls mermaid.run(), which install() has wrapped
  %% @do focus #1
  %% @step Keep: the wrapper keeps the source of each element and reads its script, before Mermaid draws over it
  %% @do show "keeps each source"
  %% @step Hand on: Mermaid's own run() does the drawing, given a copy of the page's options with one callback added
  %% @do show #2
  %% @step Draw: Mermaid draws every diagram, with a script or without one
  %% @do show "draws each diagram"
  %% @step Called back: once an SVG is in its element, Mermaid calls back with its id
  %% @do show #3
  %% @step Attach: a diagram with a script gets its player; one without a script is left alone
  %% @do show "attaches a player"
  %% @step Page's turn: the page's own callback runs next, with the same id
  %% @do show #4
  %% @step Settle: the page gets what Mermaid's run() gives, also when it fails
  %% @do show #5
```

`mermaid.init()` is wrapped the same way. `mermaid.render()` gives back the drawing as a string, so there is no element yet: mermaid-stepper keeps the source with the render id and the text of the drawing, and attaches the player when the SVG is put into the page (see [Drawing from a string](/guide/getting-started#drawing-from-a-string)). When something goes wrong inside mermaid-stepper, Mermaid's own call still runs, the diagram is left as Mermaid drew it, and the mistake `internal` is listed with it.

## From a script line to a picture

```mermaid
flowchart TB
  line["@do A src -> q"] --> event[Event: A moves from src to q]
  event --> match[src and q found in the drawing]
  match --> played[After step 1: A is on q]
  played --> pic[Step 1, halfway: A on the edge]

  %% @title From a script line to a picture
  %% @claim A picture is worked out from the script and the drawing alone, so a step at a given progress looks the same however you got there
  %% @item d line at=line
  %% @legend flag A tick on the picture: the same step and progress give the same picture
  %% @step Read: parse() reads the line on its own, without the drawing
  %% @do d -> event
  %% @step Match: src and q are looked up among the parts Mermaid drew; A will follow the edge between them
  %% @do d -> match
  %% @step Play: the whole script is played once, and where each item is after each step is kept
  %% @do d -> played
  %% @step Draw: a picture comes from where things are before and after the step, and how far along it is
  %% @do d -> pic
  %% @step Same: going to that step and progress straight away, or by playing, gives this picture
  %% @do flag pic ok
```

The player plays the script through once, when it attaches, and keeps where every item is and what is hidden after each step; **Previous**, **Next** and `goto()` only choose which step to draw, and how far along. `src/script/` reads and plays the script, and `src/player/` draws it. Where the items of a node wait is also chosen from all the steps at once, so a crowded step does not move or shrink the items at the others. Only [`push()`](/reference/api) changes this: it adds a step, and plays and plans that step only; where the items wait is still chosen again from all the steps.

## When a script has a mistake

```mermaid
flowchart TB
  lines[Script lines] --> check{Breaks Mermaid?}
  check -->|no| skip[Only this line left out]
  check -->|yes| still[Diagram left static]
  skip --> list[Listed with its line number]
  still --> list

  %% @title When a script has a mistake
  %% @claim A wrong line is left out on its own, but a line found to break Mermaid keeps the whole diagram as Mermaid drew it
  %% @item a line 4 at=lines w=64
  %% @item b line 9 tone=5 at=lines w=64
  %% @legend alt A dashed line with × is the way this line did not go
  %% @step Read: mermaid-stepper reads every script line before Mermaid draws
  %% @do focus lines
  %% @step Line 4: an event that matches no form of event
  %% @do a -> check
  %% @step Left out: to Mermaid it is a comment, so only this line is ignored
  %% @do a -> skip not still
  %% @step Line 9: a script written after diagram code, on the same line
  %% @do b -> check
  %% @step Static: Mermaid may fail on that line, so the diagram is not animated at all
  %% @do b -> still not skip
  %% @step Listed: both mistakes are listed under the diagram, with their line numbers
  %% @do a -> list
  %% @do b -> list
```

Some ways of writing a comment break Mermaid. Five of them are found before Mermaid draws, and two are not reported: see [Lines that break Mermaid](/syntax/mistakes#lines-that-break-mermaid). A diagram is also left static when it is not a type that can be animated, its script is over one of the [limits](/syntax/limits), its drawing cannot be read, or Mermaid draws it in a sandboxed frame. A name the drawing does not have (`unknown-node`, `unknown-text`) is found only once Mermaid has drawn, and leaves out only its directive or event. `parse()` lists every mistake it can find without the drawing, and the [skill for AI agents](/reference/ai-agents#check-the-script) uses it to check a script before it reaches a page.

## What a script can reach

```mermaid
flowchart TB
  src[Source] --> mer[Mermaid at the page's securityLevel]
  src --> scr[mermaid-stepper]
  mer --> page[Page]
  scr --> page
  scr -. no requests .- out[Other sites]

  %% @title What a script can reach
  %% @claim Text from a script reaches the page only as text, and mermaid-stepper sends nothing out of it
  %% @item h <b>hi</b> at=src w=84
  %% @legend flag A tick on the tag: it was shown as text and did nothing
  %% @step Labels: Mermaid cleans the diagram's own text at the page's securityLevel, which mermaid-stepper never sets
  %% @do focus mer
  %% @step Script: a caption, a label or a note can hold anything, here a tag
  %% @do h -> scr
  %% @step As text: it goes into the page as text, so the tag shows as written and does nothing
  %% @do h -> page
  %% @do h ok
  %% @step Nothing out: mermaid-stepper fetches nothing and sends nothing
  %% @do focus scr
```

Keep `securityLevel` as your page needs it: with `sandbox`, Mermaid draws each diagram in a frame that nothing can be laid over, and the diagram stays a plain picture with the mistake `sandboxed`. A script can ask for a diagram that plays by itself; a page that shows diagrams written by others can install with `enforce: { mode: 'step' }`, so that none does (see [Security](/reference/security)). The labels Mermaid drew are read as text too: SVG written into a label is never taken for one of Mermaid's nodes. The [limits](/syntax/limits) keep a very large script from freezing the page.

## What it changes, and how it comes off

```mermaid
flowchart LR
  svg[Mermaid's SVG] --> wrap[Wrapper with the controls]
  svg --> layer[Layer on top]
  svg --> mark[Marks on hidden parts]
  svg -. "destroy()" .-> back[SVG as Mermaid drew it]

  %% @title What it changes, and how it comes off
  %% @claim Everything mermaid-stepper adds to Mermaid's drawing is its own and comes off again, so destroy() leaves the SVG as Mermaid drew it
  %% @hide back
  %% @step Wrap: the SVG is moved into a wrapper that holds the controls, and its frame grows where items need room
  %% @do focus wrap
  %% @step Layer: items, notes and bars go in one group at the end of the SVG, with the rules that light Mermaid's shapes
  %% @do focus layer
  %% @step Hide: a hidden part stays where Mermaid put it, with a mark that a rule of this diagram hides
  %% @do focus mark
  %% @step Mermaid view: the layer is set aside and the marks come off, so every part is drawn
  %% @do focus layer mark
  %% @step destroy(): the wrapper, the layer and the marks go, and the SVG gets its own attributes back
  %% @do hide wrap layer mark
  %% @do show back
```

This diagram hides its last box until the last step: press **Mermaid** to see it from the start. A mark is an attribute whose value is made at random for each diagram, never anything from the source, and the rules that hide what is marked apply inside that diagram's drawing only; the overview takes the marks off too. A diagram the page takes out of the page loses its player the same way, and gets a new one when it is put back.

## Read more

- [Security](/reference/security): text shown as text, no network requests, and `enforce` for pages that show diagrams written by others.
- [API](/reference/api): `install`, `parse`, `attach`, the player of each diagram, and its events.
- [Supported versions and limitations](/reference/limitations): the Mermaid releases it is tested with, and what it cannot do.
- The source on GitHub: [`src/intercept/`](https://github.com/koedame/mermaid-stepper/tree/main/src/intercept) wraps Mermaid, [`src/script/`](https://github.com/koedame/mermaid-stepper/tree/main/src/script) reads and plays the script, [`src/diagram/`](https://github.com/koedame/mermaid-stepper/tree/main/src/diagram) reads the drawing, and [`src/player/`](https://github.com/koedame/mermaid-stepper/tree/main/src/player) draws the layer and the controls.

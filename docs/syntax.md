# mermaid-stepper script syntax

The whole script language on one page. A script is a set of Mermaid comment lines that start with `%% @`, written inside an ordinary Mermaid diagram of one of the [types below](#diagram-types). For how to design a diagram, see the [skill](../skills/mermaid-stepper/SKILL.md); for loading the library, the [README](../README.md).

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

## Lines

- A script line is a whole line of its own: optional indentation, `%%`, optional spaces, `@` and a directive name, then a space and the rest of the line. Spaces around the rest are dropped. Anything other than a space right after the name is part of the name: `@step:Go` is the unknown directive `@step:Go`.
- Lines that do not start with `%% @` are not part of the script: they are Mermaid, or ordinary comments.
- A source with no `%% @` anywhere is not a scripted diagram. mermaid-stepper leaves it alone and reports nothing.
- Directives name nodes by their Mermaid node ID, not by their label.
- Removing every `%% @` line must leave valid Mermaid.
- The hand-drawn look (`look: handDrawn`) is not supported; such diagrams stay static and are listed as a mistake (`unreadable-diagram`).
- The diagram type and direction are read from the first line after any front matter (`---` … `---`), `%%{…}%%` directives, comments and blank lines, as Mermaid reads them:
  - A flowchart, a swimlane and an agentflow take their direction from that line (`flowchart LR`), and are top to bottom without one: Mermaid ignores a `direction` line at the top of them, and applies one in a subgraph only there.
  - A state, class, ER, requirement or use case diagram takes it from its last `direction` line outside `{ … }` blocks (composite states, classes, entities); without one, it is top to bottom, and a use case diagram left to right. A `direction` line in a composite state turns only that state.
  - A block diagram has no direction: its blocks fill rows from left to right, and items wait as in a left-to-right diagram.
- Line numbers in mistakes count from 1 at the first line of the source Mermaid reads: the string given to `mermaid.render()` or `parse()`, or the text of the element after Mermaid trims it and removes the common indentation.
- Numbers are plain decimals: `3`, `1.5`, `.5`. Forms such as `1e3` are not numbers.

## Diagram types

A diagram is animated when its first line starts with one of the words below (after any front matter, `%%{…}%%` directives and comments), as Mermaid reads them. Places are named by the IDs written in the source, never by labels, and items follow the lines Mermaid draws between them. A place whose name has a space (a quoted requirement, element or entity name, a class name in backquotes) is drawn, but a script cannot name it: give it a name without spaces. A generic class such as `List~T~` is named `List`. With Mermaid 11, a relation of a class, ER or requirement diagram from a node to itself cannot be followed (Mermaid draws it in pieces). "Mermaid 12 only": Mermaid 11 does not have the kind, so such a diagram is not drawn there, and is listed as `unsupported-diagram`. "beta": Mermaid may change how it is written or drawn; if a later Mermaid draws it in a way that cannot be read, it stays static and is listed as `unreadable-diagram`.

<!-- list: diagram-types -->
| Diagram | First words | Animated | Places (what a script names) | Lines items follow |
|---|---|---|---|---|
| Flowchart | `flowchart` `graph` `flowchart-elk` | Yes | Node IDs, not subgraphs | Arrows |
| State diagram | `stateDiagram-v2` `stateDiagram` | Yes | State IDs, not composite states or `[*]` | Transitions |
| Class diagram | `classDiagram` `classDiagram-v2` | Yes | Class names | Relations |
| ER diagram | `erDiagram` | Yes | Entity names | Relationships |
| Requirement diagram | `requirementDiagram` | Yes | Requirement and element names | Relationships (`satisfies`, `verifies`…) |
| Block diagram | `block-beta` `block` | Yes | Block IDs, not blocks that hold other blocks | Arrows |
| Swimlane | `swimlane-beta` | Yes (beta) | Node IDs, not lanes | Arrows |
| Use case diagram | `usecase-beta` | Mermaid 12 only (beta) | Actor and use case IDs, not system boundaries | Arrows |
| Agentflow | `agentflow-beta` `agentflow` | Mermaid 12 only (`agentflow` from 12.4.0) | Node IDs, not flows | Arrows |
| Sequence diagram | `sequenceDiagram` | Not yet | — | — |
| Gantt | `gantt` | Not yet | — | — |
| User journey | `journey` | Not yet | — | — |
| Pie chart | `pie` | Not yet | — | — |
| Quadrant chart | `quadrantChart` | Not yet | — | — |
| Git graph | `gitGraph` | Not yet | — | — |
| C4 | `C4Context` `C4Container` `C4Component` `C4Dynamic` `C4Deployment` | Not yet | — | — |
| Mindmap | `mindmap` | Not yet | — | — |
| Timeline | `timeline` | Not yet | — | — |
| Sankey | `sankey` `sankey-beta` | Not yet | — | — |
| XY chart | `xychart` `xychart-beta` | Not yet | — | — |
| Packet | `packet` `packet-beta` | Not yet | — | — |
| Kanban | `kanban` | Not yet | — | — |
| Architecture | `architecture-beta` | Not yet (beta) | — | — |
| Radar | `radar-beta` | Not yet (beta) | — | — |
| Treemap | `treemap` `treemap-beta` | Not yet | — | — |
| Venn | `venn-beta` | Not yet (beta) | — | — |
| Ishikawa | `ishikawa` `ishikawa-beta` | Not yet | — | — |
| Wardley map | `wardley-beta` | Not yet (beta) | — | — |
| Cynefin | `cynefin-beta` | Not yet (beta) | — | — |
| Tree view | `treeView-beta` | Not yet (beta) | — | — |
| Event modeling | `eventmodeling` | Not yet | — | — |
| Info | `info` | No: it draws only the version of Mermaid, so nothing can move | — | — |
| ZenUML | `zenuml` | No: it is not bundled with Mermaid but added as an external diagram | — | — |
| Railroad | `railroad-beta` `railroad-ebnf-beta` `railroad-abnf-beta` `railroad-peg-beta` | No (beta): its lines nest as a grammar rather than going from place to place | — | — |

## Whole-diagram directives

<!-- list: directives -->
| Directive | Form | Meaning | When left out |
|---|---|---|---|
| `@title` | `@title <text>` | Heading above the diagram | No heading |
| `@claim` | `@claim <text>` | One sentence under the heading: what the diagram shows | Nothing shown |
| `@item` | `@item <id> [label…] [tone=<1-6>] [at=<node>] [w=<24-240>]` | Declares an item. Words that do not start with `tone=`, `at=` or `w=` form the label (so `a=b` is part of the label). With `at`, the item is on that node from the start | An undeclared item is created when it first appears, with its ID as the label, tone 1 and the diagram's item width |
| `@cap` | `@cap <node> [<1-50>]` | How many items fit on the node; free places show as dashed boxes. Without a count, 1. Given again for the same node, the later line replaces the earlier one, and only its count is added up towards the limit | No boxes |
| `@note` | `@note <node> <text>` | Text under the node at the start | No text |
| `@legend` | `@legend <effect> <text>` or `@legend <effect> off` | Rewords a row of the legend, or hides it. Effects are listed [below](#legend-effects) | The default wording |
| `@option` | `@option <name> <value>` | A display setting (next table) | The default |

## Options

`@option` settings win over the defaults a page passes to `install(mermaid, options)`, which win over the built-in defaults. Values the page passes as `install(mermaid, { enforce: { … } })` win over all of them: a page that shows diagrams written by others can use `{ enforce: { mode: 'step' } }`, so that no diagram plays by itself.

<!-- list: options -->
| Name | Values | Default | Meaning |
|---|---|---|---|
| `mode` | `step` `play` `static` | `step` | `play` starts playing when the diagram opens, unless the first view is not `anim` or the system asks for reduced motion; it plays through the steps by itself, and the reader can pause it (with `controls off`, a single Play/Pause button is shown). `static` shows the picture of `step` and `t` with no controls, whatever `controls` says |
| `step` | integer, 0 or more | `0` | The step shown first; 0 is before the first step |
| `t` | 0 to 1 | `0.45` with `mode static`, otherwise `1` | Progress within that step |
| `group` | integer, 1 or more | `1` | The round the overview shows; past the last round, the last one |
| `speed` | `0.5` `1` `2` | `1` | Playback speed |
| `loop` | `on` `off` | `off` | Start again after the last step |
| `view` | `anim` `mermaid` `overview` | `anim` | The first view: animated, plain Mermaid, or the overview (the step numbers of one round on the edges they use) |
| `legend` | `closed` `open` `none` | `closed` | The legend |
| `controls` | `on` `off` | `on` | Show the controls |
| `stepMs` | 200 to 20000 | `1700` | Length of one step in milliseconds, at `@dur 1`, divided by the speed. While the diagram plays by itself, a step and the pause after it last at least 200 ms together, whatever `@dur`, `speed`, `stepMs` and `holdMs` say |
| `holdMs` | 0 to 20000 | `600` | Pause between steps while playing, in milliseconds divided by the speed |
| `item` | 24 to 240 | `60` | Width of items |
| `spacing` | `keep` `wide` | `keep` | `wide` draws this one diagram with wider gaps, so items have room: with Mermaid's dagre layout, except swimlanes (which keep their lanes) and block diagrams (which keep their grid, with wider gaps between blocks) |

## Step directives

<!-- list: directives -->
| Directive | Form | Meaning |
|---|---|---|
| `@beat` | `@beat <name>` | A new round (group) starts at the next `@step`. The first step is always in round 1. Items stay where they are: to run the same input again, use new item IDs and take the old items off with `end` |
| `@step` | `@step <name>[: <caption>]` | Starts a step. The first `:` or `：` separates the name from the caption |
| `@dur` | `@dur <factor>` | Length of the latest step, as a factor: above 0, up to 20. Default 1 |
| `@do` | `@do <event>` | Something that happens in the latest step. Several `@do` lines in a step happen at the same time |

## Events

What can follow `@do`. Words are separated by spaces. `A` and `B` are item IDs; `x`, `y` and `z` are node IDs.

| Event | Form | Meaning |
|---|---|---|
| Appear and move | `A x -> y` | A appears at x, unless it is already on the diagram (then x is skipped), and moves to y |
| Move | `A -> y` | A moves from the node it is on to y |
| Choose a path | `A [x] -> y not z [z2…]` | A moves to y; the paths to z, z2… are left dashed with an × |
| Go and come back | `A [x] ~> y` | A goes to y and back to its node, keeping its place in the queue |
| Turned back | `A [x] ~> y -> z` | A goes to y, turns back and moves to z |
| Appear | `A at x` | A appears at x. If A is already on the diagram, nothing happens |
| Copy | `A copy B -> y` | A copy of A, called B, is put on y; A stays. With an `@item B`, B looks as that declares (its ID as the label when it gives none); without one, B takes A's label, tone and width, but not A's mark. If B is already on the diagram, nothing happens |
| Leave | `A end` | A fades out and leaves the diagram |
| Be lost | `A lost` | A disappears and leaves an × |
| Relabel | `A = <text>` | Changes A's label |
| Recolour | `A tone <1-6>` | Changes A's colour |
| Mark | `A ok` / `A ng` / `A wait` / `A clear` | Puts a mark on A's corner, or removes it |
| Take time | `busy x [<steps>] [<label>]` | A progress bar on x, over that many steps (default 1). A count past the last step stops at the last step |
| Result | `flag x [ok / ng / wait]` | A result on x's corner for this step only (default `ng`) |
| Note | `note x <text>` / `note x -` | Changes the text under x, or removes it |

- Items follow Mermaid's edge between the two nodes, in either direction. Without an edge, they go in a straight line.
- Items wait at a node in a row above it in a left-to-right or right-to-left diagram, and in a column to its right in a top-down or bottom-up one; the first in the queue is the one nearest the way the diagram flows. Where they would cover another node, the text on an edge, the title of a subgraph or composite state, the text under another node (its note, or the label of its bar), or the items or free places of a node near it, they wait elsewhere. The places are tried in this order: each side at full size, then each side at three quarters, then at half size, with the sides in this order: above, below, right, left in a left-to-right diagram; above, below, left, right in a right-to-left one; right, left, below, above in a top-down one; right, left, above, below in a bottom-up one. At each size, they wait on the first side that has room and that no edge passes through, or else on the first side that has room; only when no side has room at that size is the next size tried. An edge passing through never makes items smaller. A place is chosen this way for each number of items a node has (or of its free places, when it has more of those), so crowding a node at one step does not shrink or move its items at the steps where it has fewer; when the number changes, the items move to their new places during the step. Each item takes the room of the widest item that is ever on that node. Where items wait depends only on the drawing and the script, so a step always looks the same.
- Events for the same item in one step take effect in the order they are written.
- Item IDs and node IDs are case-sensitive.
- After `A ~> y`, A is on the node it left, in the same place in its queue. `A ~> y -> z` goes from y to z in a straight line. Neither needs an edge to y.
- `not z` needs z to be a node, not an edge to it: without an edge from A's node to z, a dashed straight line shows the path not taken.
- A node's `flag` shows during its step only. An item's mark (`A ok`, `A ng`, `A wait`) stays until `A clear` or another mark, also while the item moves.
- The six tones are blue, teal, orange, purple, crimson and slate grey, in that order, with lighter shades on a dark diagram. An item without a tone has tone 1. The nodes lit in a step take the tone of the first item the step names: each is outlined in it, and its own fill takes a little of it, in the shade made for that fill (the lighter one on a dark node) and never so much that its label falls below a contrast of 4.5:1.
- Subgraphs, composite states, lanes, system boundaries, flows and blocks that hold other blocks cannot be used as places.

### Reserved words

<!-- list: node-event-words -->
A first word of `busy`, `flag` or `note` starts a node event. These three cannot be item IDs.

<!-- list: item-event-words -->
Otherwise the first word is an item ID, and these second words name the event: `=` `ok` `ng` `wait` `clear` `tone` `at` `end` `lost` `copy` `->` `~>`.

Any other second word is the node the item appears at. So when a node has the same ID as one of these words (a node called `ok`, say), write "appear and move" as two events: `A at ok`, then `A -> y`. Words left over after an event is read are a `bad-do`, not ignored.

## Value ranges

| Value | From | To | Outside the range |
|---|---|---|---|
| `tone` (in `@item` and events) | 1 | 6 | `bad-value`; the directive or event is ignored |
| `@cap` count (1 when left out) | 1 | 50 | Same |
| `@item` `w=` | 24 | 240 | Same |
| `@dur` factor | above 0 | 20 | Same |
| `busy` steps | 1 | the steps that are left | Not a whole number, or below 1: `bad-value`. Past the last step: stops at the last step, no mistake |
| `@option` numbers | the table above | the table above | `bad-value`; the default is used |

## Lines that break Mermaid

These four are reported, and a diagram that has any of them is left exactly as Mermaid drew it. They are looked for only in sources that have at least one `%% @`, before Mermaid draws, so they are reported even when Mermaid fails.

1. A script after diagram code on the same line. Mermaid fails to read a flowchart written like this; a state diagram still draws, but the script is not read.

<!-- invalid-example -->
```mermaid
flowchart LR
  a --> b %% @do A a -> b
```

2. `%%{` in a script line. Mermaid reads it as a directive, even inside a comment, and may drop the lines that follow.

<!-- invalid-example -->
```mermaid
flowchart LR
  a --> b
  %% @title %%{init: {}}%%
```

3. A line with only `%%`. In a flowchart, a block diagram or a swimlane, Mermaid reads it as a node called `%%` (and a flowchart fails when it is the first line); an ER diagram fails.

<!-- invalid-example -->
```mermaid
flowchart LR
  a --> b
  %%
  %% @step Go
```

4. A script line at the start of a line inside the front matter, between the `---` lines at the top. Mermaid reads the front matter as YAML and cannot read a line that starts with `%%`, so it fails to draw the diagram, whatever its type. In the front matter, `%% @` in an indented line, a YAML comment or a quoted value is YAML text: it is neither read as script nor listed. The front matter ends at the next line that is `---` at its start, as in Mermaid. Write the script after the closing `---`.

<!-- invalid-example -->
```mermaid
---
title: A queue
%% @title A queue in front of a worker
---
flowchart LR
  a --> b
  %% @step Go
```

## Mistakes

Each mistake has a `kind`, a `line` (or `null` when it belongs to no line) and a `message`. They are listed under the diagram, returned by `parse(source).errors`, and kept in `player.errors`. `parse()` reads the source alone, so the kinds that need the drawn diagram are found only when the diagram is drawn.

<!-- list: error-kinds -->
| Kind | When | Effect on the diagram | Found by `parse()` |
|---|---|---|---|
| `unknown-directive` | `@` is followed by a word that is not a directive. When no `%% @` word in the source is a directive (an old `%% @todo` comment), the diagram has no script at all: it is left as Mermaid drew it, and only `parse()` lists these | The line is ignored | Yes |
| `do-before-step` | `@do` or `@dur` before the first `@step` | The line is ignored | Yes |
| `bad-do` | An `@do` matches none of the event forms, is empty, or has words left over; `A at x` when A is already on the diagram; `A copy B -> y` when B is already on the diagram | The line is ignored | Yes |
| `bad-value` | A value is out of range, not a number or not one of the choices; an unknown option or legend effect; `busy`, `flag` or `note` as an item ID; `spacing wide` with a Mermaid that cannot register its diagram types first; `push()` given something other than a step object, or `do` that is not an array | The directive is ignored, or the default is used; a pushed step that is not a step object is not added | Yes, except the last two |
| `unknown-node` | A directive or event names a node the diagram does not have | It is ignored; for `@item … at=`, only `at` is | No |
| `unknown-item` | An event moves, changes or removes an item that has not appeared yet or has already left | The event is ignored | Yes, except those that follow from what `unknown-node` drops |
| `trailing-script` | A script after diagram code on the same line | The diagram stays static | Yes |
| `directive-in-script` | `%%{` in a script line | The diagram stays static | Yes |
| `bare-comment` | A line with only `%%` | The diagram stays static | Yes |
| `script-in-front-matter` | A script line at the start of a line inside the front matter (`---` … `---` at the top) | The diagram stays static | Yes |
| `unsupported-diagram` | The diagram is not one of the types that can be animated (see Diagram types above), its front matter is not closed, or the page's Mermaid does not know its first word (`usecase-beta` and `agentflow-beta` before Mermaid 12, `agentflow` before 12.4) | The diagram stays static | Yes, except a type the page's Mermaid does not have |
| `over-limit` | The script is larger than one of the limits below; or `push()` has added 100 mistakes | The diagram stays static; a step added with `push()` is not added. After 100 mistakes from `push()`, one entry says so and later ones are not listed | Yes, except the last |
| `unreadable-diagram` | No node could be found in what Mermaid drew: the diagram has none, it uses the hand-drawn look, an element with the same id was on the page while Mermaid drew it, or the Mermaid version is not supported. The message names these reasons | The diagram stays static | No |
| `sandboxed` | Mermaid's `securityLevel` is `sandbox` | The diagram stays static | No |
| `internal` | Something went wrong inside mermaid-stepper; the message says what it was doing, and the console names the diagram | The diagram stays static, also when it happens later (while playing, say): the player stops and the diagram is put back as Mermaid drew it | No |

## Limits

They are checked before anything is played through or drawn. Steps added with `push()` count towards the same limits, after they are added.

<!-- list: limits -->
| Limit on | At most |
|---|---|
| Steps | 500 |
| Items, declared and appearing | 200 |
| `@do` lines in one step | 100 |
| Characters in the source (Mermaid's own default limit) | 50,000 |
| Nodes with a note, from `@note` or `note` | 200 |
| Different paths not taken in one `-> y not …` | 20 |
| Characters in one script line, or in one event given to `push()` | 2,000 |
| Characters of all the text given to `push()`, added up | 50,000 |
| Free places from `@cap`, added up over the nodes | 1,000 |

However long Mermaid draws an edge, items follow it by at most 200 points along one edge and 20,000 along all the edges of a diagram; a longer edge is followed with points further apart, so reading the drawing and playing it stay quick.

## Legend effects

The legend lists only the effects a diagram uses. `@legend <effect> <text>` rewords a row; `@legend <effect> off` hides it.

<!-- list: effects -->
| Effect | Used by | Default wording |
|---|---|---|
| `item` | every diagram | A coloured tag is a thing that flows. While it sits on a node, it is there. |
| `move` | `->`, `~>` | A thick line with an arrow is the path being taken, and its direction. |
| `active` | every diagram | A coloured node takes part in what is happening now. |
| `slot` | `@cap` | Dashed boxes are free places: how many more fit. |
| `work` | `busy` | A bar means time is spent there; its length is the progress. |
| `alt` | `-> y not z` | A dashed line with × is a path that was not taken. |
| `bounce` | `~>` | Going and turning back means it only checked, or could not get in. |
| `flag` | `flag`, and `ok` / `ng` / `wait` on an item | A mark on a corner is a result: on a node, the check made there; on a tag, the state of that thing. |
| `note` | `@note`, `note` | Text under a node is its current state. |
| `copy` | `copy` | A tag coming out of another tag is a copy; the original stays. |
| `gone` | `end` | A tag that fades out has done its part and left. |
| `drop` | `lost` | A tag that disappears and leaves × was lost. |

## About this page

Tests read this page, the skill and the README: every `mermaid` block must have no mistakes, except a block whose previous line is `<!-- invalid-example -->`, which must have at least one; and each table or paragraph after a `<!-- list: <name> -->` line must list exactly what the parser accepts (the table of limits, exactly the library's limits).

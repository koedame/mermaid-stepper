---
name: mermaid-stepper
description: Write Mermaid diagrams (flowcharts, state, class, ER, requirement, block, swimlane and sequence diagrams, Gantt charts, user journeys, timelines, git graphs, kanban boards, mindmaps, tree views, Ishikawa, architecture and C4 diagrams, event models, Wardley maps, pie, XY, quadrant, radar and packet charts, Venn, Cynefin and Sankey diagrams, treemaps, and with Mermaid 12 use case diagrams and agentflows) that play step by step with mermaid-stepper, by adding a script of `%% @` comment lines to plain Mermaid, and put them on a web page. Use this skill when someone wants to animate a Mermaid diagram, to explain a process, a queue, a state machine, a cache, a loop, an algorithm, a protocol, a plan, shares of a whole or a trend by showing items moving through it or its parts lit and brought in one step at a time, or asks for a diagram that can be played or stepped through. Also use it when a Mermaid source already has `%% @` lines or a page loads mermaid-stepper. Not for info, ZenUML and railroad diagrams.
---

# mermaid-stepper

mermaid-stepper adds time to a Mermaid diagram. You write an ordinary Mermaid diagram (a flowchart, a state, class, ER, requirement, block or sequence diagram, a Gantt chart, a git graph and the other types below), then a script in comment lines that start with `%% @`: items move along the arrows, queue up, get turned away, take one path and not the other, and parts of the diagram are lit, or brought in only when the story reaches them. Mermaid lays out the diagram; you never write coordinates.

The script is only comments, so the same source still renders as a static diagram anywhere Mermaid runs. On a page that loads mermaid-stepper, it gets step controls, a legend, a plain Mermaid view and an overview.

**Use it** when the point is a change over time: something arrives, waits, is processed, is sent back, or goes round a loop.

**Do not use it** when:

- The diagram is not one of the types in the table below. The types marked "No" (info, ZenUML, railroad) stay static.
- Items would have to sit on a subgraph, a composite state, a state diagram's `[*]`, a lane, a system boundary, a flow or a block that holds other blocks. Those cannot be places; draw a named node instead.
- Nothing changes over time. A plain diagram says it better.
- The page draws Mermaid with `securityLevel: 'sandbox'`. Nothing can be laid over such diagrams.
- The diagram uses the hand-drawn look (`look: handDrawn`) and Mermaid draws its shapes with it, as it does in the diagrams of nodes and edges, kanban boards and Venn diagrams: such diagrams stay static and are listed as a mistake. (Mermaid 11 draws block diagrams without the look, so they are animated as usual there; Mermaid 12 draws them with it.) (Mermaid draws sequence diagrams, Gantt charts, user journeys, timelines, git graphs, pie, XY, quadrant, radar and packet charts, Cynefin and Sankey diagrams and treemaps the same with it; mindmaps, tree views, Ishikawa, architecture and C4 diagrams, event models and Wardley maps are animated with it too.)

**More to read**: every rule of the syntax is in [docs/syntax.md](https://github.com/koedame/mermaid-stepper/blob/main/docs/syntax.md), and four worked examples are in [examples/](https://github.com/koedame/mermaid-stepper/tree/main/examples): a queue (`queue.mmd`), an approval state diagram (`approval.mmd`), a CPU loop (`cpu.mmd`) and a cache with a hit and a miss (`cache.mmd`). There is also one example of each other type: `class.mmd`, `er.mmd`, `requirement.mmd`, `block.mmd`, `swimlane.mmd`, `usecase.mmd`, `agentflow.mmd`, `sequence.mmd`, `gantt.mmd`, `journey.mmd`, `timeline.mmd`, `gitgraph.mmd`, `kanban.mmd`, `mindmap.mmd`, `treeview.mmd`, `ishikawa.mmd`, `architecture.mmd`, `c4.mmd`, `eventmodeling.mmd` and `wardley.mmd`. The links go to the repository, so they work wherever this folder was copied to; the same files are in the npm package, under `node_modules/mermaid-stepper/`.

## Diagram types

A diagram is animated when its first line starts with one of the words below (after any front matter, `%%{…}%%` directives and comments), as Mermaid reads them. Places are the parts items can be on; a script names them, and the other parts of a diagram, by their ID, their text in quotes or their number. Items follow the lines Mermaid draws between places, or go in a straight line where there is none. A place whose name has a space (a quoted requirement, element or entity name, a class name in backquotes) is named by its text in quotes (`"ORDER LINE"`). A generic class such as `List~T~` is named `List`, or `"List<T>"` in quotes. With Mermaid 11, a relation of a class, ER or requirement diagram from a node to itself cannot be followed (Mermaid draws it in pieces). "Mermaid 12 only": Mermaid 11 does not have the kind, so such a diagram is not drawn there, and is listed as `unsupported-diagram`. "beta": Mermaid may change how it is written or drawn; if a later Mermaid draws it in a way that cannot be read, it stays static and is listed as `unreadable-diagram`.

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
| Sequence diagram | `sequenceDiagram` | Yes | Participants, and the messages (`A -> #2`: A rides the message); not notes, activations or frames, which are lit with the message they belong to | Along the message it rides |
| Gantt | `gantt` | Yes | Tasks (milestones too) | None: straight lines |
| User journey | `journey` | Yes | Tasks | None: straight lines |
| Pie chart | `pie` | Yes | None: items cannot be used; slices can be lit, shown and hidden | None |
| Quadrant chart | `quadrantChart` | Yes | Points and quadrants | None: straight lines |
| Git graph | `gitGraph` | Yes | Commits | Arrows from parent to child |
| C4 | `C4Context` `C4Container` `C4Component` `C4Dynamic` `C4Deployment` | Yes | Elements (people, systems, containers, components) by alias, not boundaries | Relations |
| Mindmap | `mindmap` | Yes | Nodes, by the ID written before their shape | Branches |
| Timeline | `timeline` | Yes | Time points | None: straight lines |
| Sankey | `sankey` `sankey-beta` | Yes | Nodes | Flows |
| XY chart | `xychart` `xychart-beta` | Yes | None: items cannot be used; columns can be lit, shown and hidden | None |
| Packet | `packet` `packet-beta` | Yes | None: items cannot be used; fields can be lit, shown and hidden | None |
| Kanban | `kanban` | Yes | Columns and cards | None: straight lines |
| Architecture | `architecture-beta` | Yes (beta) | Service and junction IDs, not groups | Edges |
| Radar | `radar-beta` | Yes (beta) | None: items cannot be used; curves and axes can be lit, shown and hidden | None |
| Treemap | `treemap` `treemap-beta` | Yes | None: items cannot be used; sections and leaves can be lit, shown and hidden | None |
| Venn | `venn-beta` | Yes (beta) | Sets, and the overlaps written with `union` | None: straight lines |
| Ishikawa | `ishikawa` `ishikawa-beta` | Yes | None: items cannot be used; the effect and its causes can be lit, shown and hidden | None |
| Wardley map | `wardley-beta` | Yes (beta) | Anchors and components, by their names in quotes | Links |
| Cynefin | `cynefin-beta` | Yes (beta) | Domains | Transitions |
| Tree view | `treeView-beta` | Yes (beta) | Files and folders, and the root | None: straight lines |
| Event modeling | `eventmodeling` | Yes | Frames | Relations |
| Info | `info` | No: it draws only the version of Mermaid, so nothing can move | — | — |
| ZenUML | `zenuml` | No: it is not bundled with Mermaid but added as an external diagram | — | — |
| Railroad | `railroad-beta` `railroad-ebnf-beta` `railroad-abnf-beta` `railroad-peg-beta` | No (beta): its lines nest as a grammar rather than going from place to place | — | — |

## Design the diagram

Go through these five before writing a line. When the motion does not match what the subject is about, the diagram moves but says nothing.

1. **Write the claim in one sentence**: what the viewer should take away, as "because X, Y happens". It goes in `@claim`.
   - Weak: "The queue processing flow"
   - Strong: "When requests arrive faster than they are handled, the queue fills up and new ones are turned away"

   If you cannot write it, ask who the diagram is for and what they should understand. Do not guess.
2. **Pick the shape from the kind of subject.**

   | Kind | Examples | Mermaid | What the motion shows |
   |---|---|---|---|
   | Hand-over | a protocol, a document passed for sign-off | `flowchart LR`, one row | An item passed along in order |
   | Transformation | data processing, a production line | `flowchart LR` through the stages | `busy` at each stage; the label changes with `=` |
   | Build-up and draw-down | a queue, stock, a buffer | `flowchart LR`, `@cap` on the node that fills | Items line up, fill the places, get turned away with `~>` |
   | States | an approval, a life cycle | `stateDiagram-v2` with `direction LR` | One item moving between states |
   | Decision | routing, a cache hit or miss | `flowchart` with the fork drawn | `not` leaves the path not taken on the diagram |
   | Failure and recovery | a timeout, a retry | `flowchart` | `~>` turned back, `lost` |
   | Loop | a CPU cycle, a scheduled job | `flowchart` with an arrow back to the start | Items go round; `@beat` marks each round |

   Other types fit other subjects; the motion still runs along their lines:

   | Type | Good for | What moves |
   |---|---|---|
   | Class diagram | A call through layers (controller, service, repository) | The call, down the relations and back up |
   | ER diagram | Following joins (customer, orders, line items) | One row; `copy` for each row it joins to |
   | Requirement diagram | From a requirement to what meets it and what proves it | The requirement, to its element and to its test |
   | Block diagram | A request through the parts of a system | The request, from part to part |
   | Swimlane | Who does what, in turn | The work, across the lanes |
   | Use case diagram (Mermaid 12) | What an actor does with the system | The actor's visit, to each use case |
   | Agentflow (Mermaid 12) | Agents and their checks | The task, through each step and back when a check fails |
   | Mindmap | The parts of a topic | Something passed along the branches; or the branches opened one at a time with `@hide #2..` and `show` |
   | Tree view | Where code or files live | A piece of code moved from one file to another, in a straight line |
   | Architecture diagram | A request through the services of a system | The request, along the edges |
   | C4 diagram | What crosses the boundary of a system | A request or a piece of data, along the relations; relations shown one by one by number |
   | Event modeling | One action, from the screen to the event and back | The action, along the relations, with each frame shown as it is reached |
   | Wardley map | A need, down the value chain | The need, along the links, to the component worth buying |

   Types where nothing needs to move work by bringing parts in and lighting them, with `@hide`, `show` and `focus`:

   | Type | Good for | What the steps show |
   |---|---|---|
   | Sequence diagram | A protocol, a request and its answers | One message at a time: `@hide #2..`, then `show #2`, `show #3`… (items can ride the messages: `A -> #2`) |
   | Gantt | A plan, and what a delay does to it | The planned tasks lit, then a second section of late tasks shown one by one |
   | User journey | How a customer feels at each step | The low points lit by number or text, with a `note` on each |
   | Timeline | A history | One time point at a time, with its events |
   | Git graph | Branching and merging | Commits shown in order; an item (a HEAD) can move along the arrows |
| Pie chart | Shares of a whole | The slices that matter lit by text or number, with a `note`; items cannot be used |
| XY chart | A trend, and where it breaks | Columns lit or shown from one month on (`@hide #4..`, then `show #4..`); items cannot be used |
| Quadrant chart | Ranking things on two scales | A quadrant lit, then a point hidden while an item with its name moves to another quadrant |
| Radar | Comparing a few options on several axes | One curve, then the next shown, then the axis that decides lit |
| Packet | What the fields of a header mean | Fields lit in groups, with a `note`; items cannot be used |
| Venn | What belongs to more than one set | An item moving from a set into an overlap; a set shown when it starts to matter |
| Cynefin | How a situation changes in kind | An item moving along the transitions, domain by domain |
| Sankey | Where an amount goes | Flows shown one by one while an item follows them |
| Treemap | What a whole is made of | The largest part lit, a part hidden to show what is saved; items cannot be used |
   | Kanban | Work crossing a board | A card hidden in one column while an item with its name moves to the next |
   | Ishikawa | The causes of a problem | One cause at a time, by its text in quotes, with a `flag` on the main one (items cannot be used) |

   Mermaid does the layout, so a loop is drawn as a row with an arrow back, not a circle. Prefer `LR`: items sit above the nodes in a left-to-right diagram and to their right in a top-down one, and where nodes are close (the children of one node in a top-down diagram, say) they move to another side or are drawn smaller.
3. **Choose the items and the places.** Items are what the eye follows: a request, a form, an instruction. Make them countable nouns. Places are Mermaid nodes; in a state diagram they are states, not people or parts. A count or an amount at a place (searches so far, stock left) goes in a `note`, not in an item. Keep to 3 to 8 nodes and leave out anything the claim does not need.
4. **Write the steps.** For each step, write down what happens, the `@do` lines, and what that motion tells the viewer. Drop any line whose third part you cannot write. A claim such as "faster" or "safer" needs a comparison: run the same input twice and start each run with `@beat`. Items stay where they are across `@beat`, so give the second run new item IDs and take the old ones off with `end`.
5. **Watch it without the text.** Skip the captions and watch only the motion (if you cannot open a browser, ask the person to). If the claim does not come through, go back to steps 2 to 4 rather than adding words. Then switch to the Mermaid view: with the animation off, the diagram must still make sense, so put edge labels and anything else Mermaid can say into the Mermaid code.

## Cheat sheet

A script line is a line of its own: indentation, `%%`, `@directive`, a space, then its text. Write it with a space after `%%` (`%% @step`): in an agentflow, Mermaid 12 cannot read a line that starts with `%%@` (`script-without-space`). Name a part by its ID, by its text in quotes as drawn (`"Make tea"`), or, in a sequence diagram, a Gantt chart, a user journey, a timeline, a git graph, a kanban board, a pie, XY, quadrant, radar or packet chart or a Sankey diagram, by its number in the order written (`#3`; `#3..#5` or `#3..` in a list). A user journey, a timeline and the charts other than radar and Venn have no IDs: use quotes or numbers there. In flowcharts and the other types of 0.2.0, `#3` is an ID. With every `%% @` line removed, the rest must be valid Mermaid.

In a mindmap, a tree view, an Ishikawa diagram, a C4 diagram, an event model and a Wardley map, `#3` is a number too: nodes, files and folders, causes, relations, frames and components, in the order written. A tree view, an Ishikawa diagram, an event model and a Wardley map have no IDs (use quotes or numbers; a tree view's folder is quoted without its `/`); every part of an architecture diagram has an ID, and `#3` there is an ID.

<!-- list: directives -->
| Directive | Form | What it does |
|---|---|---|
| `@title` | `@title <text>` | Heading |
| `@claim` | `@claim <text>` | The one-sentence claim, under the heading |
| `@item` | `@item <id> [label…] [tone=1-6] [at=<node>] [w=24-240]` | Declares an item. Optional: an undeclared item shows its ID |
| `@cap` | `@cap <node> [1-50]` | Places on a node, shown as dashed boxes |
| `@note` | `@note <node> <text>` | Text under a node at the start |
| `@hide` | `@hide <part> [<part>…]` | Parts hidden from the start, until `show` |
| `@legend` | `@legend <effect> <text>` or `@legend <effect> off` | Rewords or hides a row of the legend |
| `@option` | `@option <name> <value>` | A display setting |
| `@beat` | `@beat <name>` | A new round starts at the next step |
| `@step` | `@step <name>[: <caption>]` | Starts a step; the caption follows the first `:` or `：` |
| `@dur` | `@dur <factor>` | Length of this step, above 0 and up to 20 |
| `@do` | `@do <event>` | Something that happens in this step. Several `@do` lines happen together |

Events after `@do` (`A`, `B` are items; `x`, `y`, `z` are nodes; `[x]` is where A appears, skipped when A is already on the diagram):

| Event | Form |
|---|---|
| Appear at x, move to y | `A x -> y` |
| Move | `A -> y` |
| Take y; show the paths not taken | `A [x] -> y not z` |
| Go to y and come back | `A [x] ~> y` |
| Turned back at y, then to z | `A [x] ~> y -> z` |
| Appear | `A at x` |
| Copy to y; A stays | `A copy B -> y` |
| Leave (fades) / be lost (leaves ×) | `A end` / `A lost` |
| Relabel / recolour | `A = <text>` / `A tone <1-6>` |
| Mark / unmark | `A ok` / `A ng` / `A wait` / `A clear` |
| Take time on x | `busy x [steps] [label]` |
| Result on x, this step only | `flag x [ok / ng / wait]` |
| Change / remove the note of x | `note x <text>` / `note x -` |
| Light parts, this step only | `focus x [y…]` |
| Light parts and dim the rest, this step only | `spotlight x [y…]` |
| Move the view to parts, from this step on / back to the whole diagram | `zoom x [y…]` / `zoom -` |
| Show hidden parts (lit this step) / hide parts | `show x [y…]` / `hide x [y…]` |
| Change the value of a pie slice, an XY chart column, a Sankey flow (`#n`) or a treemap leaf, or a curve's value on one axis of a radar chart, from this step on (an XY chart needs `y-axis "n" 0 --> 100`, a radar chart a `max`) | `value x <number>` / `value x <number> series <n>` / `value <curve> <number> axis <axis>` |

<!-- list: node-event-words -->
Reserved words: a first word of `busy`, `flag`, `note`, `focus`, `spotlight`, `zoom`, `show`, `hide` or `value` starts an event about parts, so these nine cannot be item IDs.

<!-- list: item-event-words -->
After an item ID, these second words name the event: `=` `ok` `ng` `wait` `clear` `tone` `at` `end` `lost` `copy` `->` `~>`.

Any other second word is the node the item appears at. If a node's ID is one of those words, split "appear and move" into two lines: `A at ok`, then `A -> y`.

<!-- list: options -->
| Option | Values, default first |
|---|---|
| `mode` | `step` `play` `static` (one picture, no controls) |
| `step` | First step shown: an integer, `0` (before the first step) or more |
| `t` | Progress within that step, 0 to 1: `1`, or `0.45` with `static` |
| `group` | The round the overview shows: `1` or more |
| `speed` | `1` `0.5` `2` |
| `loop` | `off` `on` |
| `view` | `anim` `mermaid` `overview` |
| `legend` | `closed` `open` `none` |
| `controls` | `on` `off` |
| `stepMs` | Milliseconds per step at `@dur 1`, divided by the speed: `1700`, 200 to 20000 |
| `holdMs` | Pause between steps when playing, in milliseconds divided by the speed: `600`, 0 to 20000 |
| `item` | Item width: `60`, 24 to 240 |
| `spacing` | `keep` `wide` (wider gaps, so items have room; swimlanes keep their lanes and block diagrams their grid; the types added in 0.3.0 keep Mermaid's spacing) |

### How the events behave

- IDs are case-sensitive: `A` and `a` are two items, and node IDs are matched exactly as Mermaid writes them. `@title`, `@claim` and `@item` are optional; an item needs `@item` only for a label, a tone, a width or a place to start at.
- `A x -> y`: `x` is only where A appears. Once A is on the diagram, write `A -> y`; a node written before `->` is then skipped.
- `A ~> y`: A goes to y and comes back to the node it left, in the same place in its queue; it is never on y. `A ~> y -> z` goes to y, turns back there and goes straight to z. Both follow the edge to y when there is one, and go in a straight line when there is none.
- `A -> y not z`: z must be a node. The edge from A's node to z is dashed with an ×; with no such edge, a dashed straight line is drawn instead.
- Sequence diagram: an item rides a message, `A -> #3` (`#n` counts messages in the order written, whatever `autonumber` draws). It appears at the sender, goes along the arrow and waits beside the receiver's life line; the next `A -> #4` must be sent by that participant (`wrong-sender` otherwise). `A -> #3 not #4` leaves message 4, which the same participant sends, dashed with an ×; `A ~> #3` rides and comes back; `A copy B -> #3` sends a copy; `A at <participant>` puts A at a participant. The frame, the branch title and the activation bar of a message ride with it, lit. `@cap` and `busy` are `unsupported-event`. Examples: `examples/sequence-login.mmd`, `examples/sequence-alt.mmd`.
- `flag x ok` (or `ng`, `wait`) shows during that one step; write it again in the next step to keep it. A mark on an item (`A ok`, `A ng`, `A wait`) stays on A, also while it moves, until `A clear` or another mark; a copy does not take it.
- Tones: 1 blue, 2 teal, 3 orange, 4 purple, 5 crimson, 6 slate grey (lighter shades on a dark diagram). An item without `tone=` is tone 1, so give `tone=` to each item that must be told apart. The nodes lit in a step take the tone of the first item the step names; each path taken, the tone of its item.
- `@option mode play`: the diagram plays through its steps by itself when it opens (not when the system asks for reduced motion), and starts again with `loop on`; the reader can always pause it. A step moves for `stepMs × @dur ÷ speed`, then pauses for `holdMs ÷ speed` (together at least 0.2 seconds).
- `@hide x` keeps x out of the first picture, and `show x` brings it in (it fades in, lit for that step); `hide x` takes it away again. A part in a hidden part, and a line with a hidden end, are not drawn either; the layout keeps the gap. Never touch a hidden part in an event, nor hide a part an item is on: both are `hidden-part`. `focus x` lights x for one step and does nothing else.
- `@dur`: set it on a step that needs more time than the others, such as a long way round or several things at once (`@dur 2`), or less, such as a step that only changes a label (`@dur 0.5`).

**Never write these seven.** Each one breaks Mermaid or changes the diagram, and keeps it static:

1. A script after diagram code on the same line, as in `a --> b %% @do A a -> b`
2. `%%{` anywhere in a script line
3. A line that is only `%%`
4. A script line inside the front matter (between the `---` lines at the top); put it after the closing `---`
5. A script line inside a `data … { … }` block of an event modeling diagram (Mermaid 12 draws it as text)
6. A script line inside a directive that has several lines (between `%%{` and `}%%`): Mermaid drops the directive without a word, or does not draw the diagram; put it outside
7. `%%@` at the start of a line in an agentflow (Mermaid 12 cannot read it); write `%% @`

## What the effects mean

Every effect means one thing, and one thing is never shown by two effects. Viewers look for a meaning in every motion, so a motion with no meaning is misread. There is nothing to add for decoration: no shaking, glowing or blinking.

The legend under the diagram lists the effects the diagram uses. Reword the ones whose meaning depends on the subject, `bounce` and `flag` above all, in the subject's own words with `@legend`, for example `%% @legend bounce Turning back at the queue means it was full`.

<!-- list: effects -->
| Effect | Comes from | Means |
|---|---|---|
| `item` | every diagram | A thing that flows. While it sits on a node, it is there |
| `move` | `->`, `~>` | The lit arrow is the path being taken, and its direction |
| `active` | every diagram | The node takes part in what happens now |
| `show` | `show`, `@hide` | New at this step, and stays |
| `hide` | `hide` | No longer needed from this step on |
| `slot` | `@cap` | Free places: how many more fit |
| `work` | `busy` | Time is spent there; the bar is the progress |
| `alt` | `not` | A path that was not taken |
| `bounce` | `~>` | It only checked, or could not get in |
| `flag` | `flag`, `ok` / `ng` / `wait` | A result: on a node, the check made there; on an item, its state |
| `note` | `@note`, `note` | The current state of a place |
| `copy` | `copy` | A copy; the original stays |
| `gone` | `end` | Done, and out of the system |
| `drop` | `lost` | Lost, as opposed to leaving normally |
| `value` | `value` | A value changed: Mermaid draws the part again, and the picture moves to it |

## Writing tips

- Keep labels short: a word or two at the default item width of 60. Widen with `@option item 80`.
- Step names: one or two words. Captions: one short sentence. `busy` labels: one word. 4 to 8 steps per round and 16 in all; split a longer story into several diagrams.
- Do not put more items on a node than its `@cap`; when it is full, turn arrivals away with `~>`. Draw an arrow for every path an item takes, or it flies in a straight line.
- `busy w 5 working…` spans 5 steps, and other events can happen meanwhile: that is how "arrivals while it works" is drawn.
- Quote Mermaid labels that contain brackets or symbols: `pc["PC (next address)"]`.

## Put it on a page

Pin every URL to an exact version. Pick one of three ways:

1. **One `<script>` line after Mermaid.** Diagrams Mermaid draws after it loads get the controls.

   ```html
   <pre class="mermaid">
   flowchart LR
     ...
   </pre>
   <script src="https://cdn.jsdelivr.net/npm/mermaid@12.4.0/dist/mermaid.min.js"></script>
   <script src="https://cdn.jsdelivr.net/npm/mermaid-stepper@0.6.0/dist/mermaid-stepper.min.js" integrity="sha384-sFSQUoSFEXCBW39fwCEzQmsOznvCSqdjqGrYO1Y3qzDOElg8jS9UHHzheI8EoCHC" crossorigin="anonymous"></script>
   ```

   Inside HTML, write `<` as `&lt;` and `&` as `&amp;`. The second line must load before Mermaid draws the page.
2. **npm, next to Mermaid**: `npm install mermaid mermaid-stepper`, then

   ```js
   import mermaid from 'mermaid';
   import { install } from 'mermaid-stepper';

   install(mermaid);
   ```
3. **npm, in place of Mermaid**: change the import to `import mermaid from 'mermaid-stepper/mermaid';` and nothing else.

Diagrams drawn with `mermaid.render()` get the controls once the SVG is put into the page. To attach by hand, call `attach(container, source)`.

When the page shows diagrams that other people write, install with `install(mermaid, { enforce: { mode: 'step' } })` (with the `<script>` file, call `mermaidStepper.install(mermaid, { enforce: { mode: 'step' } })` right after it): no diagram can then play by itself, whatever its `@option` lines say. `enforce` takes the same names and values as `@option`.

## Check the script

`parse()` reads a source the way the page will and lists its mistakes, with no browser and no Mermaid. Save this as `check.mjs` inside a project that has `mermaid-stepper` installed (any folder after `npm install mermaid-stepper` will do, even when the page itself only uses the `<script>` file), save the diagram as `diagram.mmd`, and run `node check.mjs diagram.mmd`:

```js
import { readFileSync } from 'node:fs';
import { parse } from 'mermaid-stepper';

const { script, errors } = parse(readFileSync(process.argv[2], 'utf8'));
for (const e of errors) console.log(`line ${e.line ?? '-'}: ${e.kind}: ${e.message}`);
console.log(script ? `${script.steps.length} steps, ${errors.length} mistakes` : 'Not animated: no "%% @" line, or not a type of diagram that can be animated');
process.exitCode = script && errors.length === 0 ? 0 : 1;
```

It exits with 0 only when there is a script with no mistakes. Line numbers count from the first line of the file.

Where the mermaid-stepper MCP server is connected (`claude mcp add --transport http mermaid-stepper https://mermaid-stepper.koeda.me/mcp`), its `check_script` tool does the same without a project: pass the whole Mermaid source, and it answers with the mistakes and their line numbers. It has the same blind spot as `parse()`, described next.

`parse()` does not see the drawing, so it cannot find `unknown-node` (a node ID the diagram does not have), `unknown-text`, `ambiguous-text`, `ambiguous-id`, `unknown-number`, `number-unavailable` in a Gantt chart, `wrong-sender` (it does not know who sends a message) and most of `hidden-part`, nor any `unknown-item` that follows from them. Check every node ID in the script against the Mermaid code, then open the page (or ask the person to): mistakes are listed under each diagram. On a page that uses the `<script>` file, `mermaidStepper.players.flatMap((p) => p.errors)` in the console lists those of every diagram that plays; with npm, import `players` from `mermaid-stepper`.

<!-- list: error-kinds -->
| Kind | How to fix it |
|---|---|
| `unknown-directive` | A typo after `@`. Use a directive from the cheat sheet. When no `%% @` word is a directive, the diagram is left as Mermaid drew it |
| `do-before-step` | Move the `@do` or `@dur` below a `@step` |
| `bad-do` | The event matches no form, or has words left over. Compare it with the event table. `A at x` needs an item that is not on the diagram yet, and `A copy B -> y` a new ID for B. Close every quote, and write a space after it. `show` only a hidden part, `hide` only a shown one |
| `bad-value` | A value out of range, an unknown option or effect, a reserved word as an item ID, or a number written `#0`, `#03` or `#5..#2` |
| `unknown-node` | Use the part's Mermaid ID, or its text in quotes. Items go only on places (nodes, not subgraphs) |
| `unknown-text` | Copy the text as the diagram shows it, in quotes; case counts |
| `ambiguous-text` | Two parts show that text: name the one you mean by its number or ID, or change one text |
| `ambiguous-id` | Two parts have that ID (two Gantt tasks, kanban cards, mindmap nodes, radar curves or Venn sets given one ID): name the one you mean by its number or its text in quotes, or give one another ID |
| `unknown-number` | Count the parts the type numbers (messages, tasks, time points, commits, cards) in the order written |
| `number-unavailable` | Name the part by its ID or its text in quotes: `#n` cannot be used in a timeline with time points before its first section, nor in a Gantt chart whose tasks share rows (`displayMode: compact`) or whose drawing does not match its source, nor in a Wardley map whose source does not give the components drawn, nor in a quadrant chart whose points are not drawn where its source puts them |
| `unsupported-name` | Name parts of a type without IDs (a user journey, a timeline, a tree view, an Ishikawa diagram, an event model, a pie chart…) in quotes or by number, and the parts of a Wardley map in quotes |
| `unsupported-event` | Items cannot be used in an Ishikawa, pie, XY, radar, packet or treemap chart; use `focus`, `show` and `hide`. `@cap` and `busy` cannot be used in a sequence diagram. A quadrant of a quadrant chart and a Cynefin domain are the background: light them, but do not show or hide them; nor a column of an XY chart that has nothing of its own (a line over numbers on both axes) |
| `hidden-part` | `show` the part first (in that step or before), and move items off a part before hiding it |
| `unknown-item` | The item is not on the diagram at that step. Bring it in first with `A x -> y` or `A at x`; do not use it after `end` or `lost` |
| `wrong-sender` | In a sequence diagram, the item rides a message that is sent by a participant it is not at. Ride the message that leaves the participant the item is at (a message it rode ends at the participant that receives it), or start the item at the sender with `A at <participant>` |
| `trailing-script` | Move the `%% @` part to a line of its own |
| `directive-in-script` | Remove `%%{` from the script line |
| `bare-comment` | Remove the line with only `%%`, or write text after it |
| `script-in-front-matter` | Move the script line below the closing `---` of the front matter |
| `script-in-data` | Move the script line out of the `data { … }` block |
| `script-in-directive` | Move the script line out of the `%%{ … }%%` directive |
| `script-without-space` | Write `%% @`, with a space, at the start of an agentflow's script line |
| `unsupported-diagram` | Use one of the types in the table at the top. Use case diagrams and agentflows need Mermaid 12 |
| `over-limit` | Over 500 steps, 200 items, 100 `@do` lines in a step, 50,000 characters in the source, 200 nodes with a note, 20 paths not taken in one choice, 50 steps that give a value, 20 series in a `value`, 2,000 characters in a script line, 50,000 characters given to `push()` in all, 1,000 free places from `@cap` in all, 100 parts in one `focus`, `spotlight`, `zoom`, `show`, `hide` or `@hide` line, or 1,000,000 parts named in all of those lines and in pushed steps (a range counting the parts it reaches). Split the diagram |
| `unreadable-diagram` | No node could be read from the drawing. Give the diagram nodes; remove `look: handDrawn` (not supported); give each drawing on the page its own id; make the first word of the source the type Mermaid draws; use Mermaid 11.16.1 or later, or 12.2.0 or later. When the message starts "What Mermaid drew could not be matched with the source, because", it says which line of the source or which part of the drawing did not match: write that line in the plain form of Mermaid's documentation |
| `sandboxed` | The page draws Mermaid in sandboxed frames (`securityLevel: 'sandbox'`), and nothing can be laid over them: the diagram stays a plain picture there. Leave the page's `securityLevel` as it is: it is the page owner's choice, and it may be what keeps diagrams written by others from doing harm |
| `internal` | A fault in mermaid-stepper. Report it with the source |

## Example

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

## Before you hand it over

- With every `%% @` line removed, the source is valid Mermaid, and the Mermaid view makes sense on its own.
- The claim is in `@claim`, and it comes through when you watch without the text.
- You can say in one sentence what each motion means and why it is there. Remove the ones you cannot.
- `bounce`, `flag` and any other effect whose meaning depends on the subject are reworded with `@legend`.
- Each item can be followed as the same thing from the moment it appears until it leaves.
- The check script reports no mistakes, every ID and quoted text in the script is a part of the diagram, and the page shows no mistakes under the diagram.
- With it, hand over the Mermaid source (it can be pasted into any Mermaid tool) and three to five lines on what each effect means for this subject.

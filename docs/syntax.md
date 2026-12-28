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

- A script line is a whole line of its own: optional indentation, `%%`, optional spaces, `@` and a directive name, then a space and the rest of the line. Spaces around the rest are dropped. Anything other than a space right after the name is part of the name: `@step:Go` is the unknown directive `@step:Go`. In an agentflow, write a space between `%%` and `@` on a line that is not indented: Mermaid 12 cannot read a line that starts with `%%@` there, and does not draw the diagram (`script-without-space`).
- Lines that do not start with `%% @` are not part of the script: they are Mermaid, or ordinary comments.
- A source with no `%% @` anywhere is not a scripted diagram. mermaid-stepper leaves it alone and reports nothing.
- Directives and events name the parts of a diagram (nodes, and the other parts a type has) by their ID, by their text in quotes, or by their number: see [Naming parts](#naming-parts).
- Removing every `%% @` line must leave valid Mermaid.
- The hand-drawn look (`look: handDrawn`) is not supported where Mermaid draws the shapes of a diagram with it, which it does in the diagrams of nodes and edges, in kanban boards and in Venn diagrams; such diagrams stay static and are listed as a mistake (`unreadable-diagram`). Mermaid draws sequence diagrams, Gantt charts, user journeys, timelines, git graphs, pie, XY, quadrant, radar and packet charts, Cynefin and Sankey diagrams and treemaps the same with it, so they are animated as usual. Mindmaps, Ishikawa diagrams and C4 diagrams are animated with it too, their lit parts outlined by the borders of their hand-drawn shapes, and Mermaid draws tree views, architecture diagrams, event models and Wardley maps the same with it. Mermaid 11 draws block diagrams without the look, so there they are animated as usual (Mermaid 12 draws them with it, and they stay static).
- The diagram type and direction are read from the first line after any front matter (`---` … `---`, the closing line indented as the opening one), `%%{…}%%` directives, comments and blank lines, as Mermaid reads them:
  - A flowchart, a swimlane and an agentflow take their direction from that line (`flowchart LR`), and are top to bottom without one: Mermaid ignores a `direction` line at the top of them, and applies one in a subgraph only there.
  - A state, class, ER, requirement or use case diagram takes it from its last `direction` line outside `{ … }` blocks (composite states, classes, entities); without one, it is top to bottom, and a use case diagram left to right. A `direction` line in a composite state turns only that state.
  - A block diagram has no direction: its blocks fill rows from left to right, and items wait as in a left-to-right diagram.
- Line numbers in mistakes count from 1 at the first line of the source Mermaid reads: the string given to `mermaid.render()` or `parse()`, or the text of the element after Mermaid trims it and removes the common indentation.
- Numbers are plain decimals: `3`, `1.5`, `.5`. Forms such as `1e3` are not numbers.

## Diagram types

A diagram is animated when its first line starts with one of the words below (after any front matter, `%%{…}%%` directives and comments), as Mermaid reads them: `ishikawa` and `ishikawa-beta` may be written in any case (`Ishikawa`), the other words only as below. Places are the parts items can be on; a script names them, and the other parts of a diagram, by their ID, their text in quotes or their number. Items follow the lines Mermaid draws between places, or go in a straight line where there is none. A place whose name has a space (a quoted requirement, element or entity name, a class name in backquotes) is named by its text in quotes (`"ORDER LINE"`). A generic class such as `List~T~` is named `List`, or `"List<T>"` in quotes. With Mermaid 11, a relation of a class, ER or requirement diagram from a node to itself cannot be followed (Mermaid draws it in pieces). "Mermaid 12 only": Mermaid 11 does not have the kind, so such a diagram is not drawn there, and is listed as `unsupported-diagram`. "beta": Mermaid may change how it is written or drawn; if a later Mermaid draws it in a way that cannot be read, it stays static and is listed as `unreadable-diagram`.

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

### Parts of each type

The parts a script can name, how, and what `#n` counts. In the types not listed here (flowcharts, state, class, ER, requirement and block diagrams, swimlanes, use case diagrams and agentflows), the parts are the nodes and the groups that hold nodes (subgraphs, composite states, lanes, system boundaries, flows, blocks that hold blocks), named by ID or by their text in quotes; they are not numbered, so `#3` there is an ID, as Mermaid can draw a node called `#3`. Only nodes are places.

| Type | Parts (places in bold) | Named by ID | `#n` counts | Items |
|---|---|---|---|---|
| Sequence diagram | Participants, messages, notes | Participants | Messages, in the order written, from 1 whatever numbers `autonumber` draws (messages to oneself too; notes, activations and frames not) | Along the message, from the participant that sends it to the one that gets it; see below |
| Gantt | **Tasks** (milestones too), sections | Tasks, by the ID written after the colon (`:t1,`) | Tasks, in the order written (top to bottom) | Straight lines between tasks |
| User journey | **Tasks**, sections | None: name them by text in quotes or by number | Tasks, in the order written (left to right) | Straight lines between tasks |
| Timeline | **Time points**, their events, sections | None: name them by text in quotes or by number | Time points, in the order written | Straight lines between time points |
| Git graph | **Commits**, branches | Commits, by their `id:`; branches by their name in quotes | Commits, in the order written (a commit without `id:` is named by its number only) | Along the arrows, from parent to child |
| Pie chart | Slices (a section too small to have a slice is its row in the legend) | None: name them by text in quotes or by number | Slices, in the order written (of two sections with one label, Mermaid keeps the first) | Cannot be used |
| XY chart | Columns: the bars, the texts over them and the category of one place on the x-axis | None: name them by text in quotes or by number | Columns, from the first category or value | Cannot be used |
| Quadrant chart | **Points**, **quadrants** | None: name them by text in quotes or by number | Points, in the order written | Straight lines |
| Radar | Curves (with their rows in the legend), axes | Curves and axes, by the IDs written (`curve a["Alice"]{…}`) | Curves, in the order written | Cannot be used |
| Packet | Fields (one part, however many rows it spans) | None: name them by text in quotes or by number | Fields, in the order written | Cannot be used |
| Venn | **Sets**, **overlaps** written with `union` | Sets, by the IDs written | Not numbered: `#3` is an ID | Straight lines |
| Cynefin | **Domains**, items | None: name them by text in quotes | Not numbered | Along the transitions, or in straight lines |
| Sankey | **Nodes**, flows | None: name nodes by text in quotes, flows by number | Flows, in the order of the rows | Along the flows |
| Treemap | Sections, leaves | None: name them by text in quotes | Not numbered | Cannot be used |
| Kanban | **Columns**, **cards** | Columns and cards (one written without an ID takes its text as its ID) | Cards, over the whole board in the order written | Straight lines |
| Mindmap | **Nodes** | Nodes, by the ID written before their shape (`eq[Equipment]`); a node written without one is named by its text or number | Nodes, in the order written (the root is `#1`) | Along the branches |
| Tree view | **Files and folders**, **the root** (`/`) | None: name them by text in quotes (a folder as drawn, without its `/`) or by number | Files and folders, in the order written (top to bottom; the root is not counted) | Straight lines |
| Ishikawa | The effect, causes (at every depth) | None: name them by text in quotes or by number | Causes, in the order written (the effect, the first line, is named by its text) | Cannot be used |
| Architecture | **Services**, **junctions**, groups | Services, junctions and groups | Nothing: `#3` is an ID | Along the edges |
| C4 | **Elements** (people, systems, containers, components), boundaries and deployment nodes, relations | Elements, boundaries and deployment nodes, by alias | Relations, in the order written (two in the same direction between the same two parts are one, as Mermaid draws them) | Along the relations |
| Event modeling | **Frames** (`tf` and `rf`), lanes | None: name them by text in quotes or by number | Frames, in the order written | Along the relations |
| Wardley map | **Anchors**, **components** | None: name them by their names in quotes | Components (those in pipelines too), in the order written | Along the links |

- A part in another part is drawn only while that one is: a task in its section, a commit on its branch, a card in its column, an event under its time point, a node in its subgraph. A message is drawn only while both its participants are, a note of a sequence diagram while the participants it is written beside or over are, a note of a state diagram while its state is, and an edge or an arrow only while both its ends are (an edge that ends at a subgraph, a composite state or a block that holds blocks, while that one is).
- Parts of these types are lit by an outline in the item's colour, drawn over their own shape, so that a fill that shows a value or a state (a bar, a commit) keeps its colour. Nodes of the other types are lit as before; the groups that hold nodes are outlined.
- Not parts: activations, frames (`loop`, `alt`…) and boxes of a sequence diagram; the vertical markers (`vert`), axis and today line of a Gantt chart; the tags of a git graph (hidden with their commit); titles and legends.
- `#n` cannot be used where the drawing does not keep the order written, and says why (`number-unavailable`): a timeline with time points written before its first section (Mermaid does not draw those), and a Gantt chart whose tasks share rows (`displayMode: compact`) or whose drawing does not match its source. Name such parts by ID or text instead. In a Gantt chart, `#n` and the section of each task are found by the IDs Mermaid gives the tasks, and checked against the drawing: each task has a row of its own in the order Mermaid read them (or, in a compact chart, the row Mermaid gives it by its start), under the section it is written in. When the source is read otherwise than Mermaid reads it, `#n` cannot be used, and tasks and sections are named by ID and text as they are drawn. Two tasks given one ID are not named by it (`ambiguous-id`). A git graph whose branches are put in another order with `order:` keeps the numbers of its commits.
- A git graph's direction is written after its first word (`gitGraph TB:`, `gitGraph BT:`); without one, it is left to right. The other new types have none: items wait above the parts of a user journey and a timeline, and to the right of those of a Gantt chart and a kanban board, or on another side where they would cover something.
- Charts of values and regions (pie, XY, quadrant, radar, packet, Venn, Cynefin, Sankey and treemap):
  - Their parts are outlined by their own shapes: a wedge of a pie (with its row in the legend), the bars of a column, a curve, the circle of a set and the lens of an overlap, the blocks of a field that spans two rows, the two edges of a flow. A fill that shows a value keeps its colour.
  - In a pie, XY, radar, packet or treemap chart nothing moves: items, `@cap` and `busy` cannot be used there (`unsupported-event`); `focus`, `spotlight`, `zoom`, `show`, `hide`, `note` and `flag` can, and `value` can in a pie, an XY, a radar, a Sankey and a treemap chart. Hiding a slice leaves a gap: the other slices keep their angles.
  - A line of an XY chart is one path: hiding a column hides its bars, the texts over them and its category, not its point on a line. A horizontal chart is read the same, whether its first line (`xychart-beta horizontal`) or the configuration (`xyChart.chartOrientation`) makes it so: its categories are then on the left, and the numbers along the top are never taken for them.
  - The quadrants of a quadrant chart and the domains of a Cynefin diagram are the background of the chart: they can be lit, and items can go there (they wait by its name), but `show`, `hide` and `@hide` cannot name them (`unsupported-event`). A point of a quadrant chart cannot move: hide it, and move an item with its name.
  - A part is named by its text as drawn. A category of an XY chart written without quotes loses its spaces when drawn (`[A long name]` is drawn `Alongname`). A slice is named by its label, without the value `showData` adds; a node of a Sankey diagram by its name, without its value. A section of a treemap is named by the name written, as Mermaid cuts long ones to fit (`A section with a v...`).
  - An overlap written with `union` is drawn only while all its sets are. The overlaps Mermaid adds (pairs of sets in a `union` of three or more, not written) are not parts: each is drawn while both its sets are. The `text` items of a Venn diagram are hidden with the area they are in, and a leaf of a treemap with its section.
  - Mermaid draws the points of a quadrant chart, the items of a Cynefin diagram and the parts of a treemap in another order than written (the points backwards, the items domain by domain, the parts by value). The source is read to put them back in the order written. When the drawing does not match the source, a quadrant chart is animated without its numbers (`#n` is `number-unavailable`: its points are still named by their texts), and the others stay static (`unreadable-diagram`), as what is in what is not known either. The same holds for the fields of a packet diagram, the rows of a Sankey diagram, the IDs of a radar chart and the sets of a Venn diagram, which are read from the source. The mistake says what did not match: the line of the source that is not read, or the part drawn where the source has another. As many parts as the source writes is not enough: where a part shows a text, it must be the text written for it (the `text` items of a Venn diagram too), and the curves of a radar chart that has no legend must reach as far along each axis as their values say (a larger value no nearer the middle than a smaller one, the same value as far). The source is read as Mermaid reads it where its grammar allows more than one way: a comment at the end of a line (`%% …`) in a radar chart, a Venn diagram and a Cynefin diagram; a label in single quotes; a first statement on the first line (`radar-beta axis …`, `packet-beta 0-7: "A"`); an `accDescr { … }` block; the items of a Cynefin domain on its own line (`complex "a" "b"`); a treemap value after `,` or with thousands separators (`"A", 1,000`).
  - Mermaid does not draw a set of size 0, nor the items of the confusion domain after the third (it draws "+N more"), and draws a curve whose values do not match its axes as its row in the legend only. A part Mermaid does not draw cannot be named.
- `spacing wide` does not change these types: they keep Mermaid's spacing.
- In a mindmap, a node is drawn only while the node it branches from is, so hiding a node hides every node under it. So it is with the files and folders of a tree view, the causes of an Ishikawa diagram, the services and groups of an architecture diagram, the elements and boundaries of a C4 diagram, the frames and lanes of an event model, and the components of a Wardley map's pipeline. A C4 relation is drawn only while both its ends are, and can be hidden by its number on its own. A tree view's folder keeps its line down to its last child when a child is hidden.
- The text of these types is compared as drawn: a tree view shows a folder without its `/` (`"src"`), a C4Dynamic diagram puts the number of a relation before its label (`"1: Signs in"`), and an event model shows the name of a frame without its namespace.
- Not parts: the axes, stages, notes and annotations of a Wardley map, whose evolve arrows and pipeline boxes are hidden with their component; the spine of an Ishikawa diagram, hidden with the effect; the icons and edge labels of an architecture diagram, hidden with their service or edge.
- A mindmap, a C4 diagram and a Wardley map are read with their source: the drawing of a mindmap has no IDs, and Mermaid draws the elements of a C4 diagram (with no alias at all in Mermaid 11.16) and the components of a Wardley map in another order than written. When the source and the drawing of a mindmap or a C4 diagram do not match, the diagram stays static and is listed as `unreadable-diagram`, with what did not match; in a Wardley map, only `#n` cannot be used (`number-unavailable`), and its parts are named by their text. The source is read as Mermaid reads it: the first node of a mindmap may be on its first line (`mindmap root((Root))`), and a text in quotes, which opens only right after the mark of a shape (`a["…`), may run over several lines, while any other quote mark is text (`a[5" tall]`); each node must show the text written for it; a C4 boundary may open with `{` on the next line, a `<br/>` in a label is a line break, and an alias written again takes the label and the boundary of the last line that writes it. A C4 argument may be named (`$label="…"`, `$descr="…"`): `$label` after the label is the label of the element, and in the place of the label a named argument is no text (Mermaid 11.17 and 12 draw the element with no name, so name it by its alias; 11.16 cannot draw it); an alias or the end of a relation that is a named argument is not read. Characters a C4 label writes by name or code (`#copy;`, `#35;`) are matched with the drawing as each Mermaid version draws them. In an architecture diagram, the group of a service is read from its line (a comment at its end and `accDescr { … }` blocks left out), or from the box it is drawn in.

### Items in a sequence diagram

In a sequence diagram an item rides a message: `A -> #3` sends A along the third message, from the life line of the participant that sends it to the one that gets it, where A waits beside the life line, at the height of the arrow's end. The example `examples/sequence-login.mmd` is a password and a session id riding the messages of a login.

- **`A -> #n`**: the item rides message n. An item that is not on the diagram yet appears at the sender of the message (`A at <participant>` puts it at a participant, with a participant's ID or its text in quotes). One that is on it must be where the message starts: the participant it last arrived at, or the participant it was put at. Otherwise it is a `wrong-sender`.
- **`A -> #n not #m`**: the item rides message n, and message m, which the same participant sends, is the way not taken: it is drawn dashed with an × on its arrow, and may stay hidden (see `@hide`), as a branch of `alt` that does not run.
- **`A ~> #n`**: the item rides message n and comes back to the participant it left, keeping its place there. It cannot go on from there in the same event: `A ~> #n -> #m` is a `bad-do`.
- **`A copy B -> #n`**: a copy of A, called B, rides message n from the participant A is at; A stays.
- **`A -> <participant>`**: the item moves in a straight line to the life line of that participant, below its box. The same holds for `A at <participant>`.
- A message the item rides is lit for the step, and if it was hidden it is shown: it fades in as the item sets out. If one of its participants is hidden, that is a `hidden-part`.
- What is drawn on the message is lit with it: the frame of a `loop`, `alt`, `opt`… it is in, and the title of its branch, and the activation bar its arrow ends at. They are not parts and cannot be named; nothing hides them.
- A message goes from the participant written first to the one written second, whichever way its arrowhead points (`A /|- B` is still sent by A).
- `#n` counts the messages in the order written, whatever `autonumber` draws: the numbers in the picture are those of `#n` only when `autonumber` is given with no arguments.
- In a sequence diagram `@cap` and `busy` are mistakes (`unsupported-event`): an item waits at no node there. `focus`, `spotlight`, `zoom`, `show`, `hide`, `note` and `flag` work as before.
- `spacing wide` does not change a sequence diagram: it keeps Mermaid's spacing.

## Naming parts

Where a script names a part, it can write it three ways:

| Way | Example | Names |
|---|---|---|
| ID | `cache` | The part with that ID in the source |
| Text in quotes | `"Make tea"` | The part that shows that text |
| Number | `#3`, and `#3..#5` or `#3..` in a list | The third part (from the third to the fifth, or to the last) of the parts the type numbers, in the order written |

- **Text in quotes** starts at `"` and ends at the next `"`; `\"` is a quote mark and `\\` a backslash in it, and any other `\` is itself. A space or the end of the line must follow the closing quote. The text is compared with the text the part shows as drawn: lines and line breaks count as one space, a run of spaces as one, spaces at either end are dropped, and case counts. Only the name of a part is compared (the name of a class, not its members; the name of an entity, not its attributes). Curly quotes (“ ”) are not quotes.
- **Numbers** are whole numbers from 1, written without a leading 0. A range goes from the smaller number to the larger, and can be written only where several parts are listed (`focus`, `spotlight`, `zoom`, `show`, `hide`, `@hide`); it reaches the last part at most, however large its end is written (`#2..#999` is the same as `#2..`). In the types whose parts are not numbered, a word that starts with `#` is an ID, as before. `#` followed by anything but a number (`#a`, `#msg3`) is kept for later versions, and is a mistake.
- Quotes and numbers are read only where a part is named: in `@cap`, `@note`, `@hide`, the `at=` of `@item`, and the parts of events. Everywhere else (labels, notes, captions, the text of `busy`, `A = <text>`, item IDs) `"` and `#` are text, as before.
- A text two parts show (of the same role or not), a text no part shows, an ID two parts have (two tasks of a Gantt chart, cards of a kanban board, nodes of a mindmap, curves of a radar chart or sets of a Venn diagram given one ID), and a number past the last part are mistakes (`ambiguous-text`, `unknown-text`, `ambiguous-id`, `unknown-number`), found when the diagram is drawn. The message of `ambiguous-text` lists the parts it names (the first five, and how many more), and suggests a name only of a kind they have: a number, an ID, or another text.

```mermaid
flowchart LR
  req[Request] --> cache{In cache?}
  cache -->|hit| reply[Reply]
  cache -->|miss| db[(Database)]
  db --> fill[Fill the cache] --> reply

  %% @title A cache in front of a database
  %% @claim Only a miss goes on to the database; a hit is answered at once
  %% @hide db fill
  %% @step Look up: every request asks the cache first
  %% @do focus "In cache?"
  %% @step Hit: request A finds its answer in the cache
  %% @do A req -> cache
  %% @do A ok
  %% @step Reply: the answer goes straight back
  %% @do A -> reply
  %% @step Miss: when the answer is not in the cache, a second path is needed
  %% @do A end
  %% @do show db fill
  %% @step Fetch: request B checks the cache, misses, and goes on to the database
  %% @do B req ~> cache -> db
  %% @step Keep: the answer is put in the cache on its way back
  %% @do B -> fill
  %% @step Reply: the next request for it will be a hit
  %% @do B -> reply
```

## Whole-diagram directives

<!-- list: directives -->
| Directive | Form | Meaning | When left out |
|---|---|---|---|
| `@title` | `@title <text>` | Heading above the diagram | No heading |
| `@claim` | `@claim <text>` | One sentence under the heading: what the diagram shows | Nothing shown |
| `@item` | `@item <id> [label…] [tone=<1-6>] [at=<node>] [w=<24-240>]` | Declares an item. Words that do not start with `tone=`, `at=` or `w=` form the label (so `a=b` is part of the label). With `at`, the item is on that node from the start; `at="Make tea"` names it by its text | An undeclared item is created when it first appears, with its ID as the label, tone 1 and the diagram's item width |
| `@cap` | `@cap <node> [<1-50>]` | How many items fit on the node; free places show as dashed boxes. Without a count, 1. Given again for the same node, the later line replaces the earlier one, and only its count is added up towards the limit | No boxes |
| `@note` | `@note <node> <text>` | Text under the node at the start | No text |
| `@hide` | `@hide <part> [<part>…]` | Parts hidden from the start, until `show`. Several lines add up | Nothing hidden |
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
| `spacing` | `keep` `wide` | `keep` | `wide` draws this one diagram with wider gaps, so items have room: with Mermaid's dagre layout, except swimlanes (which keep their lanes) and block diagrams (which keep their grid, with wider gaps between blocks). Sequence, Gantt, user journey, timeline, git graph and kanban diagrams keep Mermaid's spacing |

## Step directives

<!-- list: directives -->
| Directive | Form | Meaning |
|---|---|---|
| `@beat` | `@beat <name>` | A new round (group) starts at the next `@step`. The first step is always in round 1. Items stay where they are: to run the same input again, use new item IDs and take the old items off with `end` |
| `@step` | `@step <name>[: <caption>]` | Starts a step. The first `:` or `：` separates the name from the caption |
| `@dur` | `@dur <factor>` | Length of the latest step, as a factor: above 0, up to 20. Default 1 |
| `@do` | `@do <event>` | Something that happens in the latest step. Several `@do` lines in a step happen at the same time |

## Events

What can follow `@do`. Words are separated by spaces. `A` and `B` are item IDs; `x`, `y` and `z` are parts, by ID, text in quotes or number.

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
| Light | `focus x [y…]` | Lights the parts for this step only. Nothing else happens |
| Spotlight | `spotlight x [y…]` | Lights the parts for this step only, as `focus` does, and dims every part the step does not light: the parts the step names, the parts items move between or sit on, and the lines between them stay as they are, and everything else fades to 30% as the step begins. A line is dimmed only when neither of its ends is lit. Nothing is dimmed in the overview or the Mermaid view; the next step shows every part again |
| Zoom | `zoom x [y…]` / `zoom -` | Moves the view to the parts, from this step on, until the next `zoom`: the picture moves and scales to a view that holds all the parts named, with some room round them, in the first half of the step. `zoom -` goes back to the whole diagram. Nothing is lit by it (use `focus` or `spotlight` for that) |
| Show | `show x [y…]` | Shows hidden parts from this step on: they fade in, and are lit during this step |
| Hide | `hide x [y…]` | Hides parts from this step on: they fade out |
| Value | `value x <number>` / `value x <number> series <n>` / `value <curve> <number> axis <axis>` | Sets the value written in the source for one part, from this step on, until the next `value` for it: `x` is the slice of a pie chart, the column of an XY chart, the flow of a Sankey diagram (`#n`, as the rows are written) or the leaf of a treemap (by its name or `#n`), `<number>` is written in full (`-1e15` to `1e15`; a pie chart, a Sankey diagram and a treemap take no negative one), `series` (an XY chart only, from 1, counting the `bar` and `line` lines in the order written; 1 without it) is the line of the column, and in a radar chart `x` is a curve and `axis` (an axis by its ID, text or number) the one of its values to set. The value is the new value itself, not a change to the one before. Mermaid draws the diagram again from the source with the values written in, and the picture moves from the old drawing to the new one: a pie chart's slices turn from the old angles to the new, the bars and lines of an XY chart grow or shrink; where the two drawings have different shapes (a slice that comes or goes) it switches halfway. The step lights the part. An XY chart needs a range on its y-axis (`y-axis "n" 0 --> 100`), and a value must be in it; a radar chart needs a `max` (and a `min` if not 0) and a value must be in that range, as without them Mermaid draws the scale from the values and every value would change the whole picture; the source's own values are the first ones, and the Mermaid view shows them. In a Sankey diagram the sizes of the nodes and the paths of the flows move between the two drawings, and the number written in a node's text switches halfway, as Mermaid writes the total of its flows there; a node has no value of its own, only a flow does. In a treemap the leaves move, and where the new value changes the order Mermaid draws the leaves in (it draws them by value), the picture switches halfway as a whole rather than slide a leaf into another's place; a section has no value of its own, and a leaf must have a value written in the source (a leaf written without one cannot be given one). Where the value is not written as a plain number alone on its own line (a Sankey row that is quoted or shares a line with a directive, a treemap line with more than the number, a curve written on the `radar-beta` line) the step is a mistake and the diagram is left as drawn. A Gantt chart and a packet diagram cannot have `value`: the length of a task moves the dates on the time axis of a Gantt chart, and the width of a field changes how the rows of a packet diagram are laid out, so that the drawing before and after are made of different parts and no step between them can be drawn (`unsupported-event`, saying so). A step added with `push()` cannot have `value` |

- Items follow Mermaid's edge between the two nodes, in either direction. Without an edge, they go in a straight line.
- Items wait at a node in a row above it in a left-to-right or right-to-left diagram, and in a column to its right in a top-down or bottom-up one; the first in the queue is the one nearest the way the diagram flows. Where they would cover another node, the text on an edge, the title of a subgraph or composite state, the text under another node (its note, or the label of its bar), or the items or free places of a node near it, they wait elsewhere. The places are tried in this order: each side at full size, then each side at three quarters, then at half size, with the sides in this order: above, below, right, left in a left-to-right diagram; above, below, left, right in a right-to-left one; right, left, below, above in a top-down one; right, left, above, below in a bottom-up one. At each size, they wait on the first side that has room and that no edge passes through, or else on the first side that has room; only when no side has room at that size is the next size tried. An edge passing through never makes items smaller. A place is chosen this way for each number of items a node has (or of its free places, when it has more of those), so crowding a node at one step does not shrink or move its items at the steps where it has fewer; when the number changes, the items move to their new places during the step. Each item takes the room of the widest item that is ever on that node. Where items wait depends only on the drawing and the script, so a step always looks the same.
- Events for the same item in one step take effect in the order they are written.
- `zoom` moves the picture's view, not the page: the diagram keeps the room it has on the page, and what is in the view is drawn larger. The view holds the box round all the parts named, with 12% of its longer side (at least 16 units of the drawing) round it, in the shape of the whole diagram; a view that would be as large as the whole diagram leaves the diagram as it is. The view goes from the old one to the new one in the first half of the step (the size at the same rate, the centre in a line), so items start to move after it has mostly arrived. A later `zoom` replaces an earlier one; `zoom -` takes nothing after it. A part that is hidden at that point of the step cannot be zoomed to (`hidden-part`), as with `focus`.
- What lies outside the view is not seen: an item that moves out of it, a note under a part there, and the parts at the edge are cut off by it. Name the part an item moves to in the `zoom` line, or zoom back out before it moves. The overview and the Mermaid view always show the whole diagram. With reduced motion the view goes to the new one at once. The step is read out with "Zoomed to: …" or "Zoomed out: the whole diagram.", and the label of the diagram says that its view moves. A drawing with no `viewBox` cannot be zoomed: its `zoom` events do nothing, and the console says so once.
- Item IDs and node IDs are case-sensitive.
- After `A ~> y`, A is on the node it left, in the same place in its queue. `A ~> y -> z` goes from y to z in a straight line. Neither needs an edge to y.
- `not z` needs z to be a node, not an edge to it: without an edge from A's node to z, a dashed straight line shows the path not taken.
- A node's `flag` shows during its step only. An item's mark (`A ok`, `A ng`, `A wait`) stays until `A clear` or another mark, also while the item moves.
- The six tones are blue, teal, orange, purple, crimson and slate grey, in that order, with lighter shades on a dark diagram. An item without a tone has tone 1. The nodes lit in a step take the tone of the first item the step names: each is outlined in it, and its own fill takes a little of it, in the shade made for that fill (the lighter one on a dark node) and never so much that its label falls below a contrast of 4.5:1.
- Subgraphs, composite states, lanes, system boundaries, flows and blocks that hold other blocks cannot be used as places; they can be lit, shown and hidden.
- `focus` lights for one step, as `flag` does; `show` and `hide` last until the next `hide` or `show`, as `note` does. The parts lit in a step take the tone of the first item it names, or tone 1. `focus`, `show` and `hide` take no text: a word after the parts is another part.
- Hiding removes a part from the picture: it is not drawn faded, it is not read out, and Tab does not reach a link in it. Mermaid's layout stays as it is, with a gap where the part was. A part in a hidden part is not drawn either, nor is a line with a hidden end, nor what mermaid-stepper draws on a hidden part (its note, flag, bar or free places). The Mermaid view and the overview always show every part.
- An event that touches a part that is not drawn (lights it, moves an item to or from it, puts a note, flag or bar on it) is a `hidden-part`, and so is hiding a part an item is on, or a part that holds one. Showing a part that is shown, or hiding one that is hidden, is a `bad-do`. A part shown is drawn only once the part it is in is shown too: write both in one `show`.
- Events of one step take effect in the order written: after `show x`, an item can move to x in the same step; after `A x -> y`, x can be hidden in the same step. A part that a step lights and hides (or whose holder it hides) is outlined only while it is drawn: its outline fades out with it, and nothing is outlined where nothing is drawn.
- With reduced motion, a part that is shown or hidden is drawn as it ends, without fading. Screen readers hear what a step lights, shows and hides after its name ("Look at: …", "Now shown: …", "No longer shown: …"), and the label of a diagram that hides parts says that the Mermaid view shows them all.

### Reserved words

<!-- list: node-event-words -->
A first word of `busy`, `flag`, `note`, `focus`, `spotlight`, `zoom`, `show`, `hide` or `value` starts an event about parts. These nine cannot be item IDs.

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

These seven are reported, and a diagram that has any of them is left exactly as Mermaid drew it. They are looked for only in sources that have at least one `%% @`, before Mermaid draws, so they are reported even when Mermaid fails.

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

4. A script line inside the front matter, between the `---` lines at the top, that is not indented further than the opening `---`. Mermaid reads the front matter as YAML and cannot read a line that starts with `%%`, so it fails to draw the diagram, whatever its type. In the front matter, `%% @` in a line indented further, a YAML comment or a quoted value is YAML text: it is neither read as script nor listed. The front matter ends at the next line that is `---` indented as the opening one, as in Mermaid 11 and 12. Write the script after the closing `---`.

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

5. A script line inside a `data … { … }` block of an event modeling diagram. Mermaid 12 draws every line of the block, comments too, as text in its box; write the script outside the block.

<!-- invalid-example -->
```mermaid
eventmodeling
data ItemData {
  %% @step Go
  name: string
}
```

6. A script line inside a directive that has several lines, between the line with `%%{` and the line with `}%%`, indented or not. Mermaid then drops the whole directive without a word and draws the diagram without its settings. When the script line is the first line after `%%{`, Mermaid 11.16.1 and later also fail to draw most types (flowchart, sequence, state, class, ER, Gantt, agentflow), and a mindmap fails whichever line it is on. Write the script outside the directive. An ordinary comment (`%% memo`) in the directive breaks Mermaid in the same way, but it is not a script line, so it is not looked for, as in the front matter.

<!-- invalid-example -->
```mermaid
flowchart LR
  %%{
    init: {"theme": "dark"}
    %% @title A queue
  }%%
  a --> b
```

7. In an agentflow, a line that starts with `%%@`, with no indentation and no space, wherever it is in the diagram. Mermaid 12 (12.2.0 and 12.4.0 tested) cannot read it, and does not draw the diagram. Write `%% @`: with a space after `%%` the line is read, and so is an indented `%%@`.

<!-- invalid-example -->
```mermaid
agentflow-beta TB
  a["Write"]@{ shape: task }
  b["Check"]@{ shape: decision }
  a --> b
%%@step Go
```

Only script lines are looked for in 6 and 7, as in 4 and 5. An ordinary comment (`%% memo`, `%%memo`) is not read by the library.

## Mistakes

Each mistake has a `kind`, a `line` (or `null` when it belongs to no line) and a `message`. They are listed under the diagram (the first 200, then how many more there are), returned by `parse(source).errors`, and kept in `player.errors`. `parse()` reads the source alone, so the kinds that need the drawn diagram are found only when the diagram is drawn.

<!-- list: error-kinds -->
| Kind | When | Effect on the diagram | Found by `parse()` |
|---|---|---|---|
| `unknown-directive` | `@` is followed by a word that is not a directive. When no `%% @` word in the source is a directive (an old `%% @todo` comment), the diagram has no script at all: it is left as Mermaid drew it, and only `parse()` lists these | The line is ignored | Yes |
| `do-before-step` | `@do` or `@dur` before the first `@step` | The line is ignored | Yes |
| `bad-do` | An `@do` matches none of the event forms, is empty, or has words left over; `A at x` when A is already on the diagram; `A copy B -> y` when B is already on the diagram; a quote that is not closed, is empty, or has no space after it; `#` not followed by a number; a range where one part is named; `focus`, `show` or `hide` with no part, or with `->` (an item called `focus`); `show` of a part that is shown, or `hide` of one that is hidden; `A ~> #n -> z` when #n is a message of a sequence diagram | The line is ignored | Yes, except a `show` or `hide` of a part named another way than where it was hidden or shown |
| `bad-value` | A value is out of range, not a number or not one of the choices; an unknown option or legend effect; a reserved word as an item ID; a number from 0 or with a leading 0, or a range that goes down; a mistake in a part named in a directive; `spacing wide` with a Mermaid that cannot register its diagram types first; `push()` given something other than a step object, or `do` that is not an array | The directive is ignored, or the default is used; a pushed step that is not a step object is not added | Yes, except the last two |
| `unknown-node` | A directive or event names an ID no part of the diagram has, or a part that cannot be used there (a subgraph as a place; a section of a Gantt chart for a note) | It is ignored; for `@item … at=`, only `at` is | No |
| `unknown-text` | A text in quotes that no part of the diagram shows | It is ignored, as for `unknown-node` | No |
| `ambiguous-text` | A text in quotes that two or more parts show. The message lists the first five (by number where the type numbers them) and how many more | It is ignored, as for `unknown-node` | No |
| `ambiguous-id` | An ID two or more parts have (two tasks of a Gantt chart, cards of a kanban board, nodes of a mindmap, curves of a radar chart or sets of a Venn diagram given one ID) | It is ignored, as for `unknown-node` | No |
| `unknown-number` | A number, or the start of a range, past the last part the type numbers | It is ignored, as for `unknown-node` | No |
| `number-unavailable` | `#n` where the drawing does not keep the order written: a timeline with time points before its first section, a Gantt chart whose tasks share rows (`displayMode: compact`) or whose drawing does not match its source, a Wardley map whose source does not give the components drawn, a quadrant chart whose points are not drawn where its source puts them | It is ignored, as for `unknown-node` | For a timeline; for a Gantt chart, a Wardley map or a quadrant chart, only when it is drawn |
| `unsupported-name` | A part of a type whose parts have no IDs (a user journey, a timeline, a tree view, an Ishikawa diagram, an event model, a Wardley map, a pie chart…) named by a word without quotes | The directive or event is ignored | Yes |
| `unsupported-event` | Items, `@item`, `@cap` or `busy` in a type where items cannot be used (an Ishikawa diagram, which has no places; a pie, XY, radar, packet or treemap chart); `@cap` or `busy` in a sequence diagram (items can ride messages there, but wait at no node, and no participant is working while an activation bar shows it); `show`, `hide` or `@hide` of a quadrant of a quadrant chart or a domain of a Cynefin diagram, the background of the chart, or of a column of an XY chart that has nothing of its own (no bar, its points on lines, and numbers on its axis) | The directive or event is ignored | Yes, but for a part named by its number and a column of an XY chart, found once the diagram is drawn |
| `hidden-part` | An event that touches a part that is not drawn at that point of its step; hiding a part an item is on, or one that holds such a part; showing a part in a part that stays hidden | The event is ignored | Only for a part named the same way where it was hidden |
| `unknown-item` | An event moves, changes or removes an item that has not appeared yet or has already left | The event is ignored | Yes, except those that follow from what `unknown-node` drops |
| `wrong-sender` | In a sequence diagram, an item rides a message (or copies itself onto one) from a participant it is not at; or a `not` message that is sent by another participant than the one it is ridden from | The event is ignored | In a sequence diagram, once the diagram is drawn (the script alone does not know who sends a message) |
| `trailing-script` | A script after diagram code on the same line | The diagram stays static | Yes |
| `directive-in-script` | `%%{` in a script line | The diagram stays static | Yes |
| `bare-comment` | A line with only `%%` | The diagram stays static | Yes |
| `script-in-front-matter` | A script line inside the front matter (`---` … `---` at the top), not indented further than the opening `---` | The diagram stays static | Yes |
| `script-in-data` | A script line inside a `data … { … }` block of an event modeling diagram, which Mermaid 12 draws as text | The diagram stays static | Yes |
| `script-in-directive` | A script line inside a directive that has several lines (`%%{` … `}%%`), which Mermaid drops without a word | The diagram stays static | Yes |
| `script-without-space` | A line that starts with `%%@` in an agentflow, which Mermaid 12 cannot read | The diagram stays static | Yes |
| `unsupported-diagram` | The diagram is not one of the types that can be animated (see Diagram types above), its front matter is not closed, or the page's Mermaid does not know its first word (`usecase-beta` and `agentflow-beta` before Mermaid 12, `agentflow` before 12.4) | The diagram stays static | Yes, except a type the page's Mermaid does not have |
| `over-limit` | The script is larger than one of the limits below; or `push()` has added 100 mistakes | The diagram stays static; a step added with `push()` is not added. After 100 mistakes from `push()`, one entry says so and later ones are not listed | Yes, but for the parts named, which are counted once the diagram is drawn, and the mistakes from `push()` |
| `unreadable-diagram` | No node could be found in what Mermaid drew: the diagram has none, it uses the hand-drawn look, an element with the same id was on the page while Mermaid drew it, the drawing says it is another type than the source starts (its `aria-roledescription`), or the Mermaid version is not supported (the drawing says which version drew it in `data-mermaid-version`; when that is outside the supported range, the message names that version instead of listing reasons); the message names these reasons. Or, in a type that is read with its source, what Mermaid drew does not match the source as mermaid-stepper reads it; the message then says what did not match (which line of the source, or which part of the drawing) | The diagram stays static | No |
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
| Steps that give a value with `value` | 50 |
| Series of an XY chart a `value … series` can name | 20 |
| Characters in one script line, or in one event given to `push()` | 2,000 |
| Characters of all the text given to `push()`, added up | 50,000 |
| Free places from `@cap`, added up over the nodes | 1,000 |
| Parts named in one `focus`, `spotlight`, `zoom`, `show`, `hide` or `@hide` line (a range counts as one) | 100 |
| Parts named in all the `focus`, `spotlight`, `zoom`, `show`, `hide` and `@hide` lines and pushed steps, a range counting the parts it reaches (told once the diagram is drawn) | 1,000,000 |

However long Mermaid draws an edge, items follow it by at most 200 points along one edge and 20,000 along all the edges of a diagram; a longer edge is followed with points further apart, so reading the drawing and playing it stay quick. The flows of a Sankey diagram are the one exception: their points are worked out from the curve, 8 to 48 for a flow, when they are first needed.

## Legend effects

The legend lists only the effects a diagram uses. `@legend <effect> <text>` rewords a row; `@legend <effect> off` hides it. In the types added in 0.3.0 (every type but flowcharts, state diagrams and the types added in 0.2.0), `item` is listed only when the script has items, and the default wording of `active` is "A part outlined in colour takes part in what happens in this step."

<!-- list: effects -->
| Effect | Used by | Default wording |
|---|---|---|
| `item` | every diagram | A coloured tag is a thing that flows. While it sits on a node, it is there. |
| `move` | `->`, `~>` | A thick line with an arrow is the path being taken, and its direction. |
| `active` | every diagram | A coloured node takes part in what is happening now. |
| `show` | `show`, `@hide` | Parts appear step by step: one that fades in is new at this step and stays. The Mermaid view shows them all. |
| `hide` | `hide` | A part that fades out is no longer needed from this step on. |
| `slot` | `@cap` | Dashed boxes are free places: how many more fit. |
| `work` | `busy` | A bar means time is spent there; its length is the progress. |
| `alt` | `-> y not z` | A dashed line with × is a path that was not taken. |
| `bounce` | `~>` | Going and turning back means it only checked, or could not get in. |
| `flag` | `flag`, and `ok` / `ng` / `wait` on an item | A mark on a corner is a result: on a node, the check made there; on a tag, the state of that thing. |
| `note` | `@note`, `note` | Text under a node is its current state. |
| `copy` | `copy` | A tag coming out of another tag is a copy; the original stays. |
| `gone` | `end` | A tag that fades out has done its part and left. |
| `drop` | `lost` | A tag that disappears and leaves × was lost. |
| `value` | `value` | A part whose value changes is drawn again by Mermaid with the new value; the picture moves from the old drawing to the new one. The Mermaid view shows the first values. |

## About this page

Tests read this page, the skill and the README: every `mermaid` block must have no mistakes, except a block whose previous line is `<!-- invalid-example -->`, which must have at least one; and each table or paragraph after a `<!-- list: <name> -->` line must list exactly what the parser accepts (the table of limits, exactly the library's limits).

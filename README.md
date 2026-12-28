<div align="center">

# mermaid-stepper

**Step-by-step animation for [Mermaid](https://mermaid.js.org/) diagrams, written as plain Mermaid comments.**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.gif">
  <img alt="A flowchart of a queue in front of a worker, stepped through: requests move along the arrows into a queue with three places, one is turned away when the queue is full, and finished work moves on to Done" src="docs/images/hero-light.gif">
</picture>

[![CI](https://github.com/koedame/mermaid-stepper/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/koedame/mermaid-stepper/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/mermaid-stepper?color=2c6cb0)](https://www.npmjs.com/package/mermaid-stepper)
![Mermaid 11 | 12](https://img.shields.io/badge/mermaid-11%20%7C%2012-2c6cb0)
[![License: MIT](https://img.shields.io/badge/license-MIT-2c6cb0)](./LICENSE)

[Website](https://mermaid-stepper.koeda.me) · [Getting started](#getting-started) · [Diagram types](#diagram-types) · [The script](#the-script) · [Controls](#controls) · [API](#api) · [For AI agents](#for-ai-agents) · [Limitations](#limitations)

Documentation and a playground: [mermaid-stepper.koeda.me](https://mermaid-stepper.koeda.me)

</div>

You write an ordinary Mermaid diagram (of 31 types: every type Mermaid draws but info, ZenUML and railroad diagrams; see [Diagram types](#diagram-types)), then add a script for the animation in comment lines that start with `%% @`. Because the script lives in comments:

- Any tool that renders Mermaid (GitHub, GitLab, editors) still shows the diagram as a normal static diagram, with no errors.
- With mermaid-stepper loaded, the same source becomes a diagram you can step through: items move along the arrows, queue up, get turned away, take one path and not the other, and parts of the diagram are lit, or appear only when the story reaches them.

GitHub draws the source below with Mermaid alone, so on GitHub it shows as a plain static diagram; the animation at the top is [`examples/queue.mmd`](./examples/queue.mmd) with mermaid-stepper loaded.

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

Remove every `%% @` line and what is left is still valid Mermaid. Diagrams without any `%% @` line are left exactly as Mermaid draws them.

More examples are in [`examples/`](./examples/).

## Highlights

- **Still plain Mermaid.** The script is comment lines, so GitHub, GitLab and editors draw the same source as an ordinary static diagram, with no errors.
- **31 types of diagram.** Flowcharts and state diagrams, sequence diagrams and Gantt charts, mindmaps and C4 diagrams, pie charts and Sankey diagrams: every type Mermaid draws but info, ZenUML and railroad diagrams.
- **One line to add.** Put one `<script>` tag after Mermaid, or change one import with npm; diagrams Mermaid draws from then on get the controls.
- **Parts appear when they are needed.** `focus` lights parts for one step, `spotlight` lights them and dims the rest, `zoom` moves the view to them in a large diagram, `show` and `hide` bring them in and take them away, and `@hide` keeps them out of the first picture. Parts are named by their ID, their text in quotes (`"Make tea"`) or their number (`#2`).
- **Mistakes listed, not hidden.** A wrong script line is listed under its diagram with its line number, and a diagram that cannot be animated is left as Mermaid drew it.
- **Keyboard and reduced motion.** The arrow keys, Space and Home step through a focused diagram, and with reduced motion each step is shown finished, without the movement.
- **Mermaid 11 and 12.** Tested against the lowest supported and the newest release of each series.
- **No network requests, no dependencies.** It sends nothing anywhere, and Mermaid is its only peer dependency.

## For AI agents

An AI agent can read the documentation and check a script without cloning anything: the website runs a read-only [MCP](https://modelcontextprotocol.io) server, and the repository is a plugin or extension, with the skill, for Claude Code, Codex, Gemini CLI, GitHub Copilot CLI and Cursor.

The MCP server (Streamable HTTP, no sign-in, nothing is stored) is at `https://mermaid-stepper.koeda.me/mcp`, and it is listed in the [MCP Registry](https://registry.modelcontextprotocol.io) as `io.github.koedame/mermaid-stepper`. Its tools are `search`, `get_page` and `list_pages` for the documentation, and `check_script`, which reads the whole Mermaid source with `parse()` and lists the mistakes of its script by line number. The skill is served over MCP as the resource `skill://mermaid-stepper/SKILL.md`. `check_script` cannot see the drawing, so a node ID the diagram does not have is found only on the page, under the diagram.

Pick your agent; each row is meant to be copied as it stands.

**Add the MCP server**

| Agent | Add the MCP server |
|---|---|
| Claude Code | `claude mcp add --transport http mermaid-stepper https://mermaid-stepper.koeda.me/mcp` |
| Codex (CLI, IDE extension) | `codex mcp add mermaid-stepper --url https://mermaid-stepper.koeda.me/mcp` |
| Gemini CLI | `gemini mcp add --scope user --transport http mermaid-stepper https://mermaid-stepper.koeda.me/mcp` |
| GitHub Copilot CLI | In `~/.copilot/mcp-config.json`: `{"mcpServers":{"mermaid-stepper":{"type":"http","url":"https://mermaid-stepper.koeda.me/mcp","tools":["*"]}}}` |
| VS Code (GitHub Copilot) | In `.vscode/mcp.json`: `{"servers":{"mermaid-stepper":{"type":"http","url":"https://mermaid-stepper.koeda.me/mcp"}}}` |
| Cursor | In `.cursor/mcp.json`: `{"mcpServers":{"mermaid-stepper":{"url":"https://mermaid-stepper.koeda.me/mcp"}}}`, or open the [link that adds it](cursor://anysphere.cursor-deeplink/mcp/install?name=mermaid-stepper&config=eyJ1cmwiOiJodHRwczovL21lcm1haWQtc3RlcHBlci5rb2VkYS5tZS9tY3AifQ%3D%3D) |
| Windsurf (Devin Desktop) | In `mcp_config.json` (`~/.codeium/windsurf/`, or `~/.config/devin/` in newer versions): `{"mcpServers":{"mermaid-stepper":{"serverUrl":"https://mermaid-stepper.koeda.me/mcp"}}}` |
| OpenCode | `opencode mcp add mermaid-stepper --url https://mermaid-stepper.koeda.me/mcp` |
| Claude Desktop, claude.ai | Customize, Connectors, Add custom connector; give the address https://mermaid-stepper.koeda.me/mcp |
| ChatGPT | Plugins page, Add custom MCP server; give the address https://mermaid-stepper.koeda.me/mcp and choose no authentication |
| Any other agent | A client that takes the address of a Streamable HTTP server: https://mermaid-stepper.koeda.me/mcp |

**Install the skill**

| Agent | Install the skill |
|---|---|
| Claude Code | `claude plugin marketplace add koedame/mermaid-stepper`, then `claude plugin install koedame@mermaid-stepper` |
| Codex (CLI, IDE extension) | `codex plugin marketplace add koedame/mermaid-stepper`, then `codex plugin add koedame@mermaid-stepper` |
| Gemini CLI | `gemini extensions install https://github.com/koedame/mermaid-stepper` (the skill and the server together) |
| GitHub Copilot CLI | `copilot plugin marketplace add koedame/mermaid-stepper`, then `copilot plugin install koedame@mermaid-stepper` |
| VS Code (GitHub Copilot) | `npx skills add koedame/mermaid-stepper -a github-copilot` |
| Cursor | `npx skills add koedame/mermaid-stepper -a cursor` |
| Windsurf (Devin Desktop) | `npx skills add koedame/mermaid-stepper -a windsurf` |
| OpenCode | `npx skills add koedame/mermaid-stepper -a opencode` |
| Claude Desktop, claude.ai | Zip the `skills/mermaid-stepper` folder; Customize, Skills, upload the zip |
| Any other agent | `npx skills add koedame/mermaid-stepper` asks which agents to install for; or copy `skills/mermaid-stepper` to `~/.agents/skills/` |

- **Skill, by hand:** [`skills/mermaid-stepper/`](./skills/mermaid-stepper/SKILL.md) covers how to design a diagram, the syntax in short, how to put it on a page, and how to check a script with `parse()`. Copy the `skills/mermaid-stepper` folder into the folder your agent loads skills from: `~/.agents/skills/` is read by Codex, Gemini CLI, Cursor, GitHub Copilot, OpenCode and Windsurf, and Claude Code reads `~/.claude/skills/`. The folder works on its own: its links go to the repository.
- [`docs/syntax.md`](./docs/syntax.md) has the whole syntax on one page, and [`llms.txt`](./llms.txt) points to these files and the examples. The skill, the syntax page and `llms.txt` are also in the npm package.

## Getting started

### Add one line after Mermaid

```html
<script src="https://cdn.jsdelivr.net/npm/mermaid@12.4.0/dist/mermaid.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/mermaid-stepper@0.7.0/dist/mermaid-stepper.min.js" integrity="sha384-ic40kRZ/6Al0j8VL/8acrB47o47z54GcDoGRdZn8tgROLdEAsEPZa0WA/Lo9zrwt" crossorigin="anonymous"></script>
```

The second line may be plain, `async` or `defer`, as long as it comes after Mermaid. It attaches to `window.mermaid` when it loads (if the page later gives `window.mermaid` another object, the console warns once that diagrams that one draws get no controls), so diagrams Mermaid draws from then on (on page load, or when the page calls `mermaid.run()` or `mermaid.init()`) get the controls. If it loads after Mermaid has already drawn the page, it says so in the console and those diagrams stay static.

The `integrity` value is that of `dist/mermaid-stepper.min.js` of the release in the URL; the value for each release is in [CHANGELOG.md](./CHANGELOG.md).

### npm, next to Mermaid

```sh
npm install mermaid mermaid-stepper
```

```js
import mermaid from 'mermaid';
import { install } from 'mermaid-stepper';

install(mermaid);
```

### npm, in place of Mermaid

Change the import and nothing else. The default export is the Mermaid you installed, with mermaid-stepper already attached; it is the same object as `import mermaid from 'mermaid'`.

```js
import mermaid from 'mermaid-stepper/mermaid';
```

### Drawing from a string

Diagrams drawn with `mermaid.render()` get the controls once the SVG is put into the page (calling the returned `bindFunctions` is not required):

```js
const { svg, bindFunctions } = await mermaid.render('diagram-1', source);
container.innerHTML = svg;
bindFunctions?.(container);
```

If you need to attach by hand, call `attach(container, source)`. A copy of a drawing that already has a player (in a zoom view, say) gets no player of its own. The source is found from the drawing that is put in: for the latest 100 drawings Mermaid finished from a string and the page has not put in yet, mermaid-stepper keeps the render id, the source and the text of the drawing (the returned SVG is not changed). A drawing put in takes the source kept with its id and its text, which is then used up, so drawings made under one id each get their own source, in whatever order they are put in. Two drawings under one id with the same text (sources that differ only in their `%% @` lines) cannot be told apart: the one put in takes the source of the later. When no drawing under its id has its text (the page changed the text before mermaid-stepper saw the drawing put in), it takes the source of the latest drawing under its id. A drawing without a script counts too: put in, it gets no player.

A diagram that the page takes out and puts back (a tab that is detached while hidden, say) keeps its drawing, and gets a new player when it is back.

### Slidev

Slidev's own `mermaid` block leaves the diagram static: it draws into a shadow root and loads Mermaid as a module. Replace its component with one of your own, `components/Mermaid.vue`, that draws into an ordinary element and passes `install()` the build of Mermaid Slidev bundles:

```js
import mermaid from 'mermaid/dist/mermaid.esm.mjs'; // not 'mermaid-stepper/mermaid': it does not load in Slidev's dev server
import { get, install } from 'mermaid-stepper';

install(mermaid);
// … in the component: draw, put the SVG into a plain element, then
const { svg, bindFunctions } = await mermaid.render(id, source);
host.innerHTML = svg;
bindFunctions?.(host); // the diagram gets its controls
const player = get(host); // player.goto(n) shows step n, for the clicks of the slide
```

With `{clicks: true}` after the language of the block (`mermaid {clicks: true}`), click *n* of the slide shows step *n*. The whole component (about 50 lines), the style for the step list and the way to write the slides are in [Using it on a site](https://mermaid-stepper.koeda.me/guide/integrations#slidev), and a project that runs is in [`examples/slidev`](./examples/slidev), which CI builds and steps through in Chromium.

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

## The script

A script line is a whole line of its own: optional indentation, `%%`, optional spaces, `@word`, a space, and the rest of the line. In an agentflow, write a space between `%%` and `@` on a line that is not indented: Mermaid 12 cannot read a line that starts with `%%@` there (`script-without-space`). Line numbers in error messages count from the first line of the source Mermaid reads.

Where a script names a part of the diagram (a node, a subgraph, a task, a message…), it writes its ID (`cache`), its text in quotes as it is drawn (`"Make tea"`; `\"` for a quote mark inside), or, in the types that number their parts, its number in the order written (`#3`, and `#3..#5` or `#3..` where several parts are listed). In the types that do not number their parts (flowcharts and the other types of 0.2.0), `#3` is an ID, as before. What each type's parts are, and what `#n` counts, is in [the syntax page](./docs/syntax.md#parts-of-each-type).

### Whole-diagram directives

<!-- list: directives -->
| Directive | Form | Meaning |
|---|---|---|
| `@title` | `@title <text>` | Heading above the diagram |
| `@claim` | `@claim <text>` | One sentence under the heading: what the diagram shows |
| `@item` | `@item <id> [label…] [tone=1-6] [at=<node>] [w=24-240]` | Declares an item. Words not starting with `tone=`, `at=` or `w=` are the label. With `at`, the item is on that node from the start (`at="Make tea"` names it by its text). Undeclared items appear with their ID as the label |
| `@cap` | `@cap <node> [1-50]` | How many items fit on a node; free places show as dashed boxes. Without a count, 1. Given again for a node, the later line replaces the earlier one |
| `@note` | `@note <node> <text>` | Text under a node at the start |
| `@hide` | `@hide <part> [<part>…]` | Parts hidden from the start, until `show` |
| `@legend` | `@legend <effect> <text>` or `@legend <effect> off` | Rewords or hides a row of the legend (effects below) |
| `@option` | `@option <name> <value>` | A display setting (below) |

<!-- list: effects -->
The legend effects are `item` `move` `active` `show` `hide` `slot` `work` `alt` `bounce` `flag` `note` `copy` `gone` `drop` `value`.

<!-- list: options -->
| Option | Values | Default | Meaning |
|---|---|---|---|
| `mode` | `step` `play` `static` | `step` | `play` starts playing when the diagram opens, and can always be paused; `static` shows one picture without controls |
| `step` | integer ≥ 0 | `0` | The step shown first (0 is before the first step) |
| `t` | 0 to 1 | `0.45` with `static`, else `1` | Progress within that step |
| `group` | integer ≥ 1 | `1` | The group shown by the overview |
| `speed` | `0.5` `1` `2` | `1` | Playback speed |
| `loop` | `on` `off` | `off` | Start again after the last step |
| `view` | `anim` `mermaid` `overview` | `anim` | First view: animated, plain Mermaid, or the overview of one group |
| `legend` | `closed` `open` `none` | `closed` | The legend |
| `controls` | `on` `off` | `on` | Show the controls |
| `stepMs` | 200 to 20000 | `1700` | Length of one step in milliseconds (at `@dur 1`), divided by the speed. While playing, a step and the pause after it last at least 200 ms together |
| `holdMs` | 0 to 20000 | `600` | Pause between steps while playing, in milliseconds divided by the speed |
| `item` | 24 to 240 | `60` | Width of items |
| `spacing` | `keep` `wide` | `keep` | `wide` draws this one diagram with wider gaps, so items have room: with Mermaid's dagre layout, except swimlanes (which keep their lanes) and block diagrams (which keep their grid). The types added in 0.3.0 keep Mermaid's spacing |

### Steps

<!-- list: directives -->
| Directive | Form | Meaning |
|---|---|---|
| `@beat` | `@beat <name>` | A new group starts at the next step |
| `@step` | `@step <name>[: <caption>]` | Starts a step. The first `:` (or `：`) separates the name from the caption |
| `@dur` | `@dur <factor>` | Length of the step before it, as a factor (above 0, up to 20) |
| `@do` | `@do <event>` | Something that happens in the step before it. Several `@do` lines happen at the same time |

### Events

`A` and `B` are item IDs; `x`, `y` and `z` are parts (by ID, text in quotes or number).

| Event | Form | Meaning |
|---|---|---|
| Appear and move | `A x -> y` | A appears at x (unless it is already on the diagram) and moves to y |
| Move | `A -> y` | A moves from its node to y |
| Choose a path | `A -> y not z [z2…]` | Moves to y and leaves the paths not taken dashed with an ×. `x` may come first |
| Go and come back | `A ~> y` | Goes to y and back to its node. `x` may come first |
| Turned back | `A ~> y -> z` | Goes to y, turns back and moves to z. `x` may come first |
| Appear | `A at x` | A appears at x |
| Copy | `A copy B -> y` | A copy of A, called B, is put on y; A stays |
| Leave | `A end` | A fades out |
| Be lost | `A lost` | A disappears and leaves an × |
| Relabel | `A = <text>` | Changes A's label |
| Recolour | `A tone <1-6>` | Changes A's colour |
| Mark | `A ok` / `A ng` / `A wait` / `A clear` | Puts a mark on A's corner, or removes it |
| Take time | `busy x [steps] [label]` | Shows a progress bar on x, over that many steps (default 1) |
| Result | `flag x [ok / ng / wait]` | Shows a result on x's corner for this step (default `ng`) |
| Note | `note x <text>` / `note x -` | Changes or removes the text under x |
| Light | `focus x [y…]` | Lights parts for this step only |
| Spotlight | `spotlight x [y…]` | Lights parts for this step only, and dims every part that is not lit (and the lines between them) |
| Zoom | `zoom x [y…]` / `zoom -` | Moves the view to the parts from this step on, or back to the whole diagram |
| Show | `show x [y…]` | Shows hidden parts from this step on; they fade in and are lit during the step |
| Hide | `hide x [y…]` | Hides parts from this step on; they fade out |
| Value | `value x <number>` / `value x <number> series <n>` / `value <curve> <number> axis <axis>` | Sets the value of a slice of a pie chart, a column of an XY chart (in series `n`, 1 without it), a flow of a Sankey diagram (`#n`), a leaf of a treemap or one value of a curve of a radar chart (`value pg 4 axis speed`, with a `max` in the chart), from this step on; Mermaid draws the diagram again with it, and the picture moves from the old drawing to the new one |

Hiding takes a part out of the picture (it is not read out, and Tab does not reach a link in it), with the parts in it, its notes and the lines that end at it; the layout stays as Mermaid drew it. The Mermaid view and the overview always show every part. An event that touches a hidden part, or hiding a part an item is on, is a `hidden-part`.

Items follow Mermaid's edge between two nodes, in either direction; without an edge they go in a straight line. They wait above a node in a left-to-right diagram and to its right in a top-down one, or, where that would cover another node, another node's items, the text on an edge, a title or the text under another node, on another side or smaller; at each size they keep off the edges where a side allows it, but an edge alone never makes them smaller.

In a sequence diagram an item rides a message: `A -> #3` sends A along the third message (`#n` counts the messages in the order written), `A -> #3 not #4` leaves message 4 dashed with an ×, `A ~> #3` rides it and comes back, `A copy B -> #3` sends a copy, and `A at <participant>` puts A at a participant. An item can ride a message only from the participant it is at (`wrong-sender` otherwise); `@cap` and `busy` cannot be used. See [the sequence diagram page](https://mermaid-stepper.koeda.me/diagrams/sequence).

<!-- list: node-event-words -->
The words `busy`, `flag`, `note`, `focus`, `spotlight`, `zoom`, `show`, `hide` and `value` start events about parts, so they cannot be item IDs.

When a node has the same ID as an event word (for example a node called `ok`), split "appear and move" into `A at ok` and `A -> y`. The full syntax, with every value range, is in [docs/syntax.md](./docs/syntax.md).

### Lines that break Mermaid

These seven are reported, and a diagram that has one is left as Mermaid drew it:

1. A script after diagram code on the same line (`a --> b %% @do …`).
2. `%%{` inside a script line (Mermaid reads it as a directive).
3. A bare `%%` line with nothing after it.
4. A script line inside the front matter (between the `---` lines at the top) that is not indented further than the opening `---`. Mermaid reads the front matter as YAML and cannot read a line that starts with `%%`. In the front matter, `%% @` in a line indented further, a YAML comment or a quoted value is YAML text: it is neither read as script nor listed.
5. A script line inside a `data … { … }` block of an event modeling diagram: Mermaid 12 draws it as text in the box.
6. A script line inside a directive that has several lines, between the line with `%%{` and the line with `}%%`: Mermaid drops the whole directive without a word and draws the diagram without its settings, or does not draw it at all. Write the script after the directive.
7. In an agentflow, a line that starts with `%%@`, with no indentation and no space: Mermaid 12 cannot read it and does not draw the diagram. Write `%% @`.

Only script lines are looked for in 6 and 7; an ordinary comment there breaks Mermaid in the same way, but it is not a script line, and the library does not read it.

### Mistakes

Mistakes are listed under the diagram with their line numbers (for a diagram that stays static, inside its element, right after the drawing): the first 200, then how many more there are. All of them are available from `player.errors`. Each has a `kind`, a `line` (or `null`) and a `message`.

<!-- list: error-kinds -->
| Kind | When | Effect |
|---|---|---|
| `unknown-directive` | `@` is followed by a word that is not a directive | The line is ignored. When no `%% @` word in the source is a directive (an old `%% @todo` comment), the diagram has no script: it is left as Mermaid drew it |
| `do-before-step` | `@do` or `@dur` before the first `@step` | The line is ignored |
| `bad-do` | An `@do` matches none of the forms; `A at x` when A is already on the diagram; `A copy B -> y` when B already is; a quote that is not closed or empty; `#` not followed by a number; `show` of a part that is shown, `hide` of one that is hidden | The line is ignored |
| `bad-value` | A value is out of range, not a number or not one of the choices; an unknown option or legend effect; a reserved word as an item ID; `spacing wide` with a Mermaid that cannot register its diagram types first; `push()` given something other than a step object | The directive is ignored or the default is used; such a pushed step is not added |
| `unknown-node` | A directive or event names an ID no part of the diagram has, or a part that cannot be used there | The directive or event is ignored |
| `unknown-text` | A text in quotes that no part shows | The directive or event is ignored |
| `ambiguous-text` | A text in quotes that two or more parts show | The directive or event is ignored |
| `ambiguous-id` | An ID two or more parts have (two tasks of a Gantt chart, cards of a kanban board, nodes of a mindmap, curves of a radar chart or sets of a Venn diagram given one ID) | The directive or event is ignored |
| `unknown-number` | A number past the last part | The directive or event is ignored |
| `number-unavailable` | `#n` where the drawing does not keep the order written (a timeline with time points before its first section, a Gantt chart whose tasks share rows with `displayMode: compact` or whose drawing does not match its source, a Wardley map whose source does not give the components drawn, a quadrant chart whose points are not drawn where its source puts them) | The directive or event is ignored |
| `unsupported-name` | A part of a type whose parts have no IDs (a user journey, a timeline, a tree view, an Ishikawa diagram, an event model, a Wardley map, a pie chart…) named without quotes | The directive or event is ignored |
| `unsupported-event` | Items, `@item`, `@cap` or `busy` in an Ishikawa, pie, XY, radar, packet or treemap chart; `@cap` or `busy` in a sequence diagram; showing or hiding a quadrant of a quadrant chart or a Cynefin domain (the background), or a column of an XY chart that has nothing of its own (a line over numbers on both axes) | The directive or event is ignored |
| `hidden-part` | An event that touches a hidden part; hiding a part an item is on | The event is ignored |
| `unknown-item` | An event moves, changes or removes an item that is not on the diagram | The event is ignored |
| `wrong-sender` | In a sequence diagram, an item rides a message from a participant it is not at | The event is ignored |
| `trailing-script` | A script after diagram code on the same line | The diagram stays static |
| `directive-in-script` | `%%{` in a script line | The diagram stays static |
| `bare-comment` | A bare `%%` line | The diagram stays static |
| `script-in-front-matter` | A script line inside the front matter, not indented further than the opening `---` | The diagram stays static |
| `script-in-data` | A script line inside a `data { … }` block of an event modeling diagram | The diagram stays static |
| `script-in-directive` | A script line inside a directive that has several lines (`%%{` … `}%%`) | The diagram stays static |
| `script-without-space` | A line that starts with `%%@` in an agentflow | The diagram stays static |
| `unsupported-diagram` | The diagram is not one of the [types](#diagram-types) that can be animated, its front matter is not closed, or the page's Mermaid does not know its first word (`usecase-beta` and `agentflow-beta` before Mermaid 12, `agentflow` before 12.4) | The diagram stays static |
| `over-limit` | The script is larger than one of the limits below; or `push()` has added 100 mistakes | The diagram stays static; a pushed step is not added. After 100 mistakes from `push()`, later ones are not listed |
| `unreadable-diagram` | No node could be found in what Mermaid drew: the diagram has none, it uses the hand-drawn look, an element with the same id was on the page while Mermaid drew it, the drawing says it is another type than the source starts (its `aria-roledescription`), or the Mermaid version is not supported (the drawing says which version drew it in `data-mermaid-version`; when that is outside the supported range, the message names that version instead of listing reasons); the message names these reasons. Or, in a type that is read with its source, what Mermaid drew does not match the source as mermaid-stepper reads it; the message then says what did not match (which line of the source, or which part of the drawing) | The diagram stays static |
| `sandboxed` | Mermaid's `securityLevel` is `sandbox` | The diagram stays static |
| `internal` | Something went wrong inside mermaid-stepper. The message says what it was doing; the console names the diagram | The diagram stays static. When it happens later (while playing, say), the player stops and the diagram is put back as Mermaid drew it |

### Limits

They are checked before anything is played through or drawn. Steps added with `push()` count towards the same limits, after they are added.

<!-- list: limits -->
| Limit on | Limit |
|---|---|
| Steps | 500 |
| Items (declared and appearing) | 200 |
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

## Controls

Each scripted diagram gets its own controls: the list of steps (press a name to go to that step), Previous, Play/Pause, Next, speed, loop, and the views *Animated*, *Mermaid* (the same drawing without the animation layer) and *Overview* (the step numbers of one group on the edges they use), and a legend that lists only the effects the diagram uses.

With the diagram focused, ← and → go back and forward, Space plays and pauses, and Home goes back to the start. Keys are not taken when anything else on the page has focus. When the system asks for reduced motion, Next and Play show each step finished without the movement, and `mode play` does not start by itself. The name and caption of each step you go to with the controls are announced to screen readers, with the parts the step lights, shows or hides; while the diagram plays by itself, only the step it stops at is, also when its only control is the single Play/Pause button of `controls off`.

A diagram that plays by itself (`mode play`, or after `play()`) can always be paused: with `controls off` it gets a single Play/Pause button. While it plays, each step lasts at least 0.2 seconds, its movement and the pause after it together, whatever `@dur`, `speed`, `stepMs` and `holdMs` say.

The parts use the page's font and text colour, and take their colours from the diagram. Each part has a `data-ms-part` attribute (`title`, `claim`, `stage`, `steps`, `caption`, `prev`, `next`, `play`, `speed`, `loop`, `view`, `legend`, `errors`) for styling.

## API

In a page that uses the `<script>` file, the API is `window.mermaidStepper`. With npm, import it from `mermaid-stepper`.

| Name | What it does |
|---|---|
| `install(mermaid, options?)` | Attaches to a Mermaid object and returns it. `options` are defaults for the `@option` names, for example `{ speed: 2 }`, which a diagram's `@option` lines override. `options.enforce` holds values that no `@option` line can change, with the same names and values, for example `{ enforce: { mode: 'step' } }`. Unknown names and wrong values are left out, and the console says which. Calling it again only changes the defaults and the enforced values |
| `parse(source)` | Reads the script of a source without drawing: `{ script, errors }`; `script` is `null` without `%% @` lines, or when no `%% @` word is a directive. Never throws |
| `attach(element, source?)` | Attaches to a diagram already drawn in `element`. Without `source`, the source kept when Mermaid drew it is used. On a diagram that already has a player, a different `source` replaces that player. Returns the player, or `null` |
| `get(target)` | The player of a diagram, found by its element, an element inside it, or the id of its SVG |
| `players` | The players on the page, in the order they were attached |
| `version` | The version of mermaid-stepper |

A player has:

| Name | What it does |
|---|---|
| `next()` / `prev()` | One step forward or back. Only in the *Animated* view; in the other views they do nothing |
| `goto(step, t = 1)` | Shows that step at that progress. The picture depends only on the script and the drawing, so the same `goto` shows the same picture until `push()` adds a step; where items wait is then chosen again from all the steps, so a step shown before can look different (its items on another side of a node, or at another size). A `step` that is not a finite number changes nothing, and the console says so |
| `play()` / `pause()` | Starts or stops playing. `play()` works only in the *Animated* view |
| `reset()` | Goes back to before the first step |
| `view(name, group?)` | `'anim'`, `'mermaid'` or `'overview'`. Another name changes nothing, and the console says so |
| `push(step)` | Adds a step at the end: `{ name, caption?, do: ['A -> y', …], dur?, beat? }`, where `dur` is a number or a decimal written as text. Its text is shown as text. Its events name parts as script lines do, under the same rules: where `#n` cannot be used in the diagram (`number-unavailable`), an event that uses it is left out of the step. Anything else, or a step over the limits, is not added and is listed as a mistake. The first 100 mistakes from `push()` are kept in `errors`; after them, one `over-limit` entry says that later ones are not. Under the diagram they are listed while the list has room (it shows the first 200 mistakes in all, then how many more there are) |
| `state` | `{ step, t, total, playing, view, group }` |
| `errors` | The list of mistakes |
| `element` | The element that holds the diagram |
| `destroy()` | Removes the animation and leaves the diagram as Mermaid drew it. After it, the player's other methods do nothing |

Events bubble up from the diagram's element: `mermaid-stepper:ready` (`detail: { total, errors }`), `mermaid-stepper:step` when the step shown changes (`detail: { step, total }`), and `mermaid-stepper:error` when mistakes are added later (`detail: { errors }`).

## Supported Mermaid versions

- Mermaid 11 and Mermaid 12 (the peer dependency is `^11.16.1 || ^12.2.0`).
- Tested with 11.16.1, 11.17.2, 12.2.0 and 12.4.0: the lowest supported and the newest release of each series, in Chromium. The main tests (attaching, stepping, playing, switching views, listing mistakes, diagrams drawn while hidden) also run in Firefox and WebKit with 12.4.0.
- Mermaid 13.0.0 is attached through the extension entry Mermaid 13 provides (`mermaid.registerPlugins`), which also reaches diagrams drawn at page load. It is tested for every type that is read (see the table of diagram types above) with the `<script>` file and as an ES module; a drawing that cannot be read stays static, and the `unreadable-diagram` mistake and the console warning name Mermaid 13. `spacing wide` is not supported with Mermaid 13 yet and is listed as a mistake. The peer dependency does not include Mermaid 13 yet.
- The lowest supported releases are the first ones without known security advisories of their own. Every Mermaid 11 release depends on a KaTeX release with a known advisory; Mermaid uses KaTeX only to draw math in labels, and Mermaid 12.2.0 and later depend on a fixed KaTeX. Use the latest release of your series.
- Diagram types: see the table of diagram types above. Use case diagrams and agentflows need Mermaid 12.

## Limitations

- **The hand-drawn look** (`look: handDrawn`) is not supported where Mermaid draws the shapes of a diagram with it, which it does in the diagrams of nodes and edges, in kanban boards and in Venn diagrams; such diagrams stay static and are listed as a mistake (`unreadable-diagram`), state diagrams with composite states too (0.2.0 read them in part). Mermaid draws sequence diagrams, Gantt charts, user journeys, timelines, git graphs, pie, XY, quadrant, radar and packet charts, Cynefin and Sankey diagrams and treemaps the same with it, so they are animated as usual. Mindmaps, Ishikawa diagrams and C4 diagrams are animated with it too, their lit parts outlined by the borders of their hand-drawn shapes, and Mermaid draws tree views, architecture diagrams, event models and Wardley maps the same with it. Mermaid 11 draws block diagrams without the look, so there they are animated as usual (Mermaid 12 draws them with it, and they stay static).
- **Two copies of Mermaid on one page**: diagrams drawn by a copy mermaid-stepper is not attached to stay static. The console says so once in two cases: `window.mermaid` is given another object after the `<script>` file attached to it, and a diagram with a script is drawn into an element by a copy that is not attached (found when the drawing replaces the element's text, so only once the `<script>` file or `install` is on the page). A diagram drawn before mermaid-stepper loaded, or from a string with `render()` by a copy that is not attached, cannot be told from one without a script, and is not reported. Attach to the copy that draws with `mermaidStepper.install(mermaid)`, or import `mermaid-stepper/mermaid` with ES modules.
- **`securityLevel: 'sandbox'`**: Mermaid draws each diagram inside a sandboxed frame, so nothing can be laid over it; such diagrams stay static and say so. Mermaid 13 no longer has this level and draws them as with `strict`, so there they get the controls.
- **Loading late**: the `<script>` file must load before Mermaid draws the page (that is, before the page's `load` event). Diagrams drawn earlier stay static, and the console says how many.
- **Hidden elements**: Mermaid lays a diagram out in the element it draws into, so a diagram it draws inside a hidden element (`display: none`) comes out squeezed, with or without mermaid-stepper. Draw it once it is shown, or draw it from a string and put the drawing into the hidden element; mermaid-stepper lays its own part out once the diagram is shown, and `mode play` starts then.
- **Shadow DOM**: the stylesheet goes into the shadow root that holds a diagram. A diagram drawn from a string and put into a shadow root gets its controls only when the page calls the returned `bindFunctions`, since only the main document is watched. For the same reason, a player whose diagram is removed from inside a shadow root is dropped at the next change to the main document.
- **`mermaid.run(options)`**: Mermaid is given a copy of the page's options, whose `postRenderCallback` attaches the player and then calls the page's own; the page's object is not changed. Called with no options, Mermaid is given `{ querySelector: '.mermaid' }`, which it draws then anyway. A call whose options name no elements (neither `nodes` nor `querySelector`) fails as it does without mermaid-stepper. With `suppressErrors: true` Mermaid swallows that failure and draws nothing, so nothing is listed either; give it `querySelector` or `nodes`, and a diagram it cannot draw (such as a ZenUML one) gets the same mistake as without `suppressErrors`.

## Privacy

mermaid-stepper makes no network requests and sends nothing anywhere.

The library is the only thing meant here. The website [mermaid-stepper.koeda.me](https://mermaid-stepper.koeda.me) sets no cookies, runs no analytics and loads nothing from other sites. Its MCP server (`/mcp`) receives what a client sends it, such as the Mermaid source (up to 50,000 characters) given to `check_script`, only to answer that call; the source is not stored and not logged. It counts the calls from one IP address (at most 60 in 60 seconds, using Cloudflare's rate limiting) and uses the address for nothing else. The site is served by Cloudflare, which keeps access records of the requests it handles under its own terms.

## Contributing

Pull requests are not accepted yet. Issues with ideas and use cases are welcome.

To work on it: `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e` (browser tests against each supported Mermaid version) and `npm run test:package`. `npm run screenshots` saves pictures of the examples in `screenshots/` for checking the layout by eye.

## Security

mermaid-stepper shows every text of a script as text, and adds no network requests. A script can still ask for a diagram that plays by itself: for pages that show diagrams written by others, use `install(mermaid, { enforce: { mode: 'step' } })`, so that a diagram moves only when the reader steps or presses Play. Keep Mermaid's own `securityLevel` as such a page needs; mermaid-stepper does not change it.

To report a vulnerability, see [SECURITY.md](./SECURITY.md).

## Trademarks

This project is not affiliated with, endorsed by, or sponsored by the Mermaid project or Mermaid Chart Inc. Mermaid Chart Inc. has registered or applied for the trademarks MERMAID CHART and MERMAID in the United States. All other trademarks are the property of their respective owners.

## License

MIT — see [LICENSE](./LICENSE). The npm package has no dependencies of its own. The scripts of the [website](https://mermaid-stepper.koeda.me) include Mermaid and the packages it uses, under their own licences: see the [third-party notices](https://mermaid-stepper.koeda.me/reference/third-party).

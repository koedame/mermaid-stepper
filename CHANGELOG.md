# Changelog

## 0.2.0 (unreleased)

- Animate seven more types of Mermaid diagram with the same script: class, ER, requirement and block diagrams, swimlanes (`swimlane-beta`), and, with Mermaid 12, use case diagrams (`usecase-beta`) and agentflows (`agentflow-beta`; `agentflow` from Mermaid 12.4). `flowchart-elk` is read as a flowchart. Places are named by the IDs written in the source (class, entity, requirement and element names, block, node, actor and use case IDs), and items follow the lines Mermaid draws between them. The README, the syntax page, the skill and `llms.txt` list every type of Mermaid diagram with whether it is animated, what its places are and which lines items follow, and there is an example of each new type in `examples/`.
- Each type takes its direction where Mermaid does: after the first word for flowcharts, swimlanes and agentflows; from the last `direction` line outside `{ … }` blocks for state, class, ER, requirement and use case diagrams (a use case diagram is left to right without one); a block diagram has none, and its items wait as in a left-to-right diagram.
- A lit relation of a class, ER or requirement diagram keeps its own end marks (an inheritance triangle, a cardinality) in the item's tone, rather than an arrowhead the way the item goes.
- `@option spacing wide` widens each type with that type's own Mermaid settings; swimlanes keep their lanes and block diagrams their grid, with wider gaps.
- With a Mermaid that does not know a first word (`usecase-beta` or `agentflow-beta` with Mermaid 11, `agentflow` before Mermaid 12.4), a scripted diagram is listed as `unsupported-diagram`, with the release the word needs.
- An edge to a block that holds other blocks, or (in a flowchart, a swimlane or an agentflow) to a subgraph, is not followed: it used to be read as an edge to a block or node near its end, which ELK puts close to it.
- New mistake `script-in-front-matter`: a script line at the start of a line inside the front matter (`---` … `---` at the top), which Mermaid cannot read as YAML, so it fails to draw the diagram, of any type. `%% @` in an indented line, a YAML comment or a quoted value of the front matter is YAML text, and is no longer read as script or as `trailing-script`. The front matter ends where Mermaid ends it (at the next line that is `---` at its start), and front matter that is not closed is said to be not closed.
- A quoted name in an event (a place whose name has a space) is a `bad-do` that says such a place cannot be named.
- Opening a large diagram is quicker: the points along an edge are read only when an item uses the edge or waits near it.
- Fixed: a state diagram with more than one `direction` line outside composite states took its direction from the first of them, while Mermaid lays it out by the last. Items now wait on the sides that match the drawing.
- Fixed: the fill of a node is read from the first shape of it that is seen, not from a group of shapes or a hidden box, so a lit node keeps its label readable however its box is drawn.

Integrity of `dist/mermaid-stepper.min.js` (for the `integrity` attribute): `sha384-2iKlNrCo7UKHunKmEjrKajpbx30QnvhcXkfzPXmaDjmVCbXawvt3rbCpxhtS0cOj`

## 0.1.0 (2026-11-29)

First release.

- Animate Mermaid `flowchart` / `graph` and `stateDiagram-v2` diagrams step by step from `%% @` comment lines. Sources stay valid Mermaid and render as static diagrams elsewhere.
- Load it with one `<script>` line after Mermaid, with `install(mermaid)` from `mermaid-stepper`, or by importing Mermaid from `mermaid-stepper/mermaid` (also with `require()`, on Node versions that can require ES modules). Mermaid is a peer dependency (`^11.16.1 || ^12.2.0`, the first releases of each series without known advisories of their own); there are no runtime dependencies.
- Step forward and back, play, pause, loop, change speed, and switch between the animated view, the plain Mermaid view and an overview of the step numbers. Keyboard support and reduced-motion support.
- Items wait above a node in a left-to-right diagram and to its right in a top-down one; where that would cover another node, another node's items, the text on an edge, the title of a subgraph or the text under another node, they wait on another side or are drawn smaller; they keep off the edges where a side at the same size allows it, but an edge alone never makes them smaller. Where they wait is chosen for each number of items a node has, so one crowded step leaves the other steps as they are. A lit node is tinted from its own fill, keeping its label readable.
- A diagram that plays by itself can always be paused (with `controls off`, it gets a single Play/Pause button), each of its steps lasts at least 0.2 seconds, and screen readers hear the step it stops at rather than every step. `install(mermaid, { enforce: { … } })` fixes option values that no `@option` line can change; a page that shows diagrams written by others can use `{ enforce: { mode: 'step' } }`.
- Mistakes in a script are listed under the diagram with line numbers, including the three comment forms that break Mermaid. Diagrams whose `%% @` words name no directive are left as Mermaid drew them. The hand-drawn look (`look: handDrawn`) is not supported: such diagrams stay static and say so.
- Limits keep a large script from freezing the page: 500 steps, 200 items, 100 `@do` lines in a step, 50,000 characters in the source, 200 nodes with a note, 20 paths not taken in one choice, 2,000 characters in a script line, 50,000 characters given to `push()` in all, and 1,000 free places from `@cap` in all. A diagram over a limit stays static and says so. However long Mermaid draws an edge, items follow it by at most 200 points, and 20,000 for all the edges of a diagram; at most 100 mistakes from `push()` are listed.
- A failure inside the library, also one while playing, stops that diagram's player and leaves the diagram as Mermaid drew it, with the mistake listed.
- JavaScript API: `install`, `parse`, `attach`, `get`, `players`, `version`, and per-diagram `next`, `prev`, `goto`, `play`, `pause`, `reset`, `view`, `push`, `state`, `errors`, `destroy`, with `mermaid-stepper:ready`, `mermaid-stepper:step` and `mermaid-stepper:error` events.
- For AI agents, the package and the repository include a skill (`skills/mermaid-stepper/SKILL.md`), the whole script syntax on one page (`docs/syntax.md`), `llms.txt` and the example sources (`examples/*.mmd`).

Integrity of `dist/mermaid-stepper.min.js` (for the `integrity` attribute): `sha384-QN8UN43C5iG5FtaDlyrvAwK4l+JKlYOb0tCOOuaI/Z+4lD357kmUJ0qIWvPVnISw`

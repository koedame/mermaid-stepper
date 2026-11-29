# Changelog

## 0.1.0 (unreleased)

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

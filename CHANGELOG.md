# Changelog

## 0.1.0 (unreleased)

First release.

- Animate Mermaid `flowchart` / `graph` and `stateDiagram-v2` diagrams step by step from `%% @` comment lines. Sources stay valid Mermaid and render as static diagrams elsewhere.
- Load it with one `<script>` line after Mermaid, with `install(mermaid)` from `mermaid-stepper`, or by importing Mermaid from `mermaid-stepper/mermaid`. Mermaid is a peer dependency (`^11.0.0 || ^12.0.0`); there are no runtime dependencies.
- Step forward and back, play, pause, loop, change speed, and switch between the animated view, the plain Mermaid view and an overview of the step numbers. Keyboard support and reduced-motion support.
- Mistakes in a script are listed under the diagram with line numbers, including the three comment forms that break Mermaid.
- JavaScript API: `install`, `parse`, `attach`, `get`, `players`, `version`, and per-diagram `next`, `prev`, `goto`, `play`, `pause`, `reset`, `view`, `push`, `state`, `errors`, `destroy`, with `mermaid-stepper:ready`, `mermaid-stepper:step` and `mermaid-stepper:error` events.
- For AI agents, the package and the repository include a skill (`skills/mermaid-stepper/SKILL.md`), the whole script syntax on one page (`docs/syntax.md`), `llms.txt` and the example sources (`examples/*.mmd`).

Integrity of `dist/mermaid-stepper.min.js` (for the `integrity` attribute): `sha384-WYaC+kClQnOaNrkQiGYHEsJBQe83oryEFf0J7ehbRxs6Z8i5GzXb79YsGxaZmeML`

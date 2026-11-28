# mermaid-stepper

Step-by-step animation for [Mermaid](https://mermaid.js.org/) diagrams, written as plain Mermaid comments.

> **Status: design stage.** Nothing is published to npm or a CDN yet, and the syntax below may still change. This README describes what the library is meant to do.

## What it is

You write an ordinary Mermaid `flowchart` or `stateDiagram-v2`, then add a script for the animation in comment lines that start with `%% @`. Because the script lives in comments:

- Any tool that renders Mermaid (GitHub, GitLab, editors) still shows the diagram as a normal static diagram, with no errors.
- With mermaid-stepper loaded, the same source becomes a diagram you can step through: items move along the arrows, queue up, get rejected, take one branch and not the other.

```mermaid
flowchart LR
  src[Client] --> q[Queue] --> w[Worker] --> done[Done]

  %% @title A queue in front of a slow worker
  %% @cap q 3
  %% @step Arrive: request A joins the queue
  %% @do A src -> q
  %% @step Start: the worker picks up A
  %% @do A -> w
  %% @step Finish: A is done
  %% @do A -> done
```

Remove every `%% @` line and what is left is still valid Mermaid.

## Planned usage

Not available yet. The intended ways to load it:

- **Add one line** after Mermaid:

  ```html
  <script src="https://cdn.jsdelivr.net/npm/mermaid@12/dist/mermaid.min.js"></script>
  <script src="…/mermaid-stepper.min.js"></script>
  ```

- **npm / ESM**: import it next to `mermaid`, or import `mermaid` from this package instead. Mermaid itself stays a peer dependency, so you keep the Mermaid version you already use.

Diagrams without any `%% @` line are left exactly as Mermaid renders them.

## Scope

- Diagram types: `flowchart` / `graph` and `stateDiagram-v2`.
- Mermaid versions: 11 and 12 are the first targets.
- The library does not send anything over the network.

## Rules for the comment lines

A script line must be a whole line starting with `%% @`. Three things break Mermaid itself and are not allowed:

1. A script after diagram code on the same line (`a --> b %% @do …`).
2. `%%{` inside a script line (Mermaid reads it as a directive).
3. A bare `%%` line with nothing after it.

## Contributing

The design is still moving, so pull requests are not accepted yet. Issues with ideas and use cases are welcome.

## Security

See [SECURITY.md](./SECURITY.md).

## Trademarks

This project is not affiliated with, endorsed by, or sponsored by the Mermaid project or Mermaid Chart Inc. Mermaid Chart Inc. has registered or applied for the trademarks MERMAID CHART and MERMAID in the United States. All other trademarks are the property of their respective owners.

## License

MIT — see [LICENSE](./LICENSE).

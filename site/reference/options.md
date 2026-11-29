---
description: The display options of mermaid-stepper - mode, step, speed, loop, view, legend, controls, timing, item width and spacing - and how a page sets defaults or enforces values.
---

# Options

A diagram sets an option with an `@option <name> <value>` line. A page can give its own defaults, and can fix values that no diagram can change.

<!--@include: ../../docs/syntax.md#options-->

## Defaults and enforced values for a page

```js
import mermaid from 'mermaid';
import { install } from 'mermaid-stepper';

// Defaults for every diagram on the page; a diagram's @option lines win over them.
// enforce: values no @option line can change, here so that no diagram plays by itself.
install(mermaid, { speed: 2, enforce: { mode: 'step' } });
```

`install` takes the same names and values as `@option`. Unknown names and wrong values are left out, and the console says which. Calling it again only changes the defaults and the enforced values.

## A few options at work

### `mode play`

The diagram plays by itself when it opens, unless the system asks for reduced motion. The reader can always pause it.

```mermaid
flowchart LR
  a[Sun] --> b[Panel] --> c[Battery]

  %% @option mode play
  %% @option loop on
  %% @step Light: sunlight reaches the panel
  %% @do e a -> b
  %% @step Store: the energy goes into the battery
  %% @do e -> c
  %% @do e end
```

### `mode static`

One picture, with no controls: the step `step` at the progress `t`.

```mermaid
flowchart LR
  a[Sun] --> b[Panel] --> c[Battery]

  %% @option mode static
  %% @option step 1
  %% @step Light: sunlight reaches the panel
  %% @do e a -> b
  %% @step Store: the energy goes into the battery
  %% @do e -> c
```

### `view overview`

The step numbers of one round, on the edges they use.

```mermaid
flowchart LR
  a[Home] --> b[Station] --> c[Office]
  b --> d[Cafe]

  %% @option view overview
  %% @step Walk
  %% @do p a -> b
  %% @step Train
  %% @do p -> c not d
```

### `controls off`

No controls. A diagram that plays by itself still gets a single Play/Pause button.

```mermaid
flowchart LR
  a[Tap] --> b[Glass]

  %% @option controls off
  %% @option mode play
  %% @option loop on
  %% @step Pour
  %% @do w a -> b
  %% @do w end
```

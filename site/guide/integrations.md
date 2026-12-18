---
description: Putting mermaid-stepper diagrams on a site - a plain HTML page, React and Vue components, a VitePress site, Slidev slides and a Docusaurus site - with the versions each was checked with.
---

# Using it on a site

mermaid-stepper attaches to the Mermaid object, and gives a player to each diagram that Mermaid draws. So on any site, the question is only how the site calls Mermaid:

- Mermaid draws elements already on the page (`<pre class="mermaid">`, `mermaid.run()`). Load mermaid-stepper before Mermaid draws.
- The site draws a source with `mermaid.render()` and puts the SVG into the page. The diagram gets its player when the SVG is put in. Give each drawing its own id: a drawing whose id is already on the page cannot be read.

Each way below was built and opened in Chromium, with the versions it names: the diagram got its controls, stepped with **Next**, and listed no mistakes. Frameworks that are not listed have not been checked.

## A plain HTML page

Write the source in a `<pre class="mermaid">` element and load mermaid-stepper right after Mermaid. Inside HTML, write `<` as `&lt;`, `>` as `&gt;` and `&` as `&amp;`.

```html
<pre class="mermaid">
flowchart LR
  src[Client] --&gt; q[Queue] --&gt; w[Worker] --&gt; done[Done]

  %% @title A queue in front of a slow worker
  %% @cap q 3
  %% @step Arrive: request A joins the queue
  %% @do A src -&gt; q
  %% @step Start: the worker picks up A
  %% @do A -&gt; w
</pre>
<script src="https://cdn.jsdelivr.net/npm/mermaid@12.4.0/dist/mermaid.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/mermaid-stepper@0.6.0/dist/mermaid-stepper.min.js" integrity="sha384-sFSQUoSFEXCBW39fwCEzQmsOznvCSqdjqGrYO1Y3qzDOElg8jS9UHHzheI8EoCHC" crossorigin="anonymous"></script>
```

Checked with Mermaid 12.4.0 and mermaid-stepper 0.1.0 (the same two files, served from the page's own site).

## React

Draw in an effect, and draw again when the source changes. The `cancelled` flag drops a drawing that finishes after the component has moved on, so React's Strict Mode, which runs effects twice while developing, leaves one diagram.

```jsx
import { useEffect, useRef } from 'react';
import mermaid from 'mermaid';
import 'd3-transition';
import { install } from 'mermaid-stepper';

install(mermaid);
mermaid.initialize({ startOnLoad: false });

let drawn = 0;

export function Diagram({ source }) {
  const ref = useRef(null);
  useEffect(() => {
    let cancelled = false;
    mermaid.render(`diagram-${++drawn}`, source).then(({ svg, bindFunctions }) => {
      if (cancelled || !ref.current) return;
      ref.current.innerHTML = svg;
      bindFunctions?.(ref.current);
    });
    return () => {
      cancelled = true;
    };
  }, [source]);
  return <div ref={ref} />;
}
```

`import 'd3-transition'` is for Mermaid's own tooltips on the nodes of a flowchart. In a production build of Mermaid 12.4.0 from npm, made with Vite 8.4.0 or esbuild 0.28.2, the console shows `TypeError: … transition is not a function` each time the pointer leaves a node of a flowchart, with or without mermaid-stepper; with the import (d3-transition 3.0.2), it does not. Vite's development server does not show it. Install it next to Mermaid (`npm install d3-transition`). Mermaid's `mermaid.min.js`, loaded with a script tag as on the plain HTML page above, does not need it.

Checked with React 19.3.1, Vite 8.4.0 and Mermaid 12.4.0, in a production build and in the development server with Strict Mode: a diagram, a new source given to it, and the component taken out and put back.

## Vue

```vue
<script>
import mermaid from 'mermaid';
import 'd3-transition';
import { install } from 'mermaid-stepper';

install(mermaid);
mermaid.initialize({ startOnLoad: false });

let drawn = 0;
</script>

<script setup>
import { onMounted, ref, watch } from 'vue';

const props = defineProps({ source: { type: String, required: true } });
const host = ref(null);

async function draw() {
  const { svg, bindFunctions } = await mermaid.render(`diagram-${++drawn}`, props.source);
  if (!host.value) return;
  host.value.innerHTML = svg;
  bindFunctions?.(host.value);
}

onMounted(draw);
watch(() => props.source, draw);
</script>

<template>
  <div ref="host"></div>
</template>
```

`import 'd3-transition'` is there for the same reason as in the React example.

Checked with Vue 3.5.46, Vite 8.4.0 and Mermaid 12.4.0, in a production build: a diagram, a new source given to it, and the component taken out and put back.

## VitePress

This site is a VitePress site, and every diagram on it is drawn this way:

1. A Markdown plugin turns each ` ```mermaid ` block into a component, with the source as a property ([`site/.vitepress/markdown.ts`](https://github.com/koedame/mermaid-stepper/blob/main/site/.vitepress/markdown.ts)).
2. The component draws the source when it is mounted, so it draws again after every page change and never while the pages are built on the server, and it draws again in the other theme when the reader switches between light and dark ([`site/.vitepress/theme/components/MermaidDiagram.vue`](https://github.com/koedame/mermaid-stepper/blob/main/site/.vitepress/theme/components/MermaidDiagram.vue)).
3. Both use this module, which loads Mermaid and mermaid-stepper the first time a page needs them:

<<< ../.vitepress/theme/mermaid.ts

The rules of the page win over the controls' own styles, which the library writes with `:where()` for that reason. VitePress's default theme numbers the lists of a page, so this site puts back the layout of the player's lists:

<<< ../.vitepress/theme/style.css#player-lists

Checked with VitePress 2.0.0-alpha.21 and Mermaid 12.4.0: this site.

## Slidev

[Slidev](https://sli.dev) slides are Markdown, and a code block in the language `mermaid` is a diagram. Slidev's own component for it does not give the diagram its controls, for two reasons: it puts the drawing into a shadow root, where mermaid-stepper cannot find the element that holds it (`attach()` says it has no source), and it loads Mermaid as a module, so `window.mermaid` does not exist for the `<script>` file. A component of your project with the name of a built-in one replaces it, so put this one in `components/Mermaid.vue` and the blocks of your slides stay ordinary Mermaid:

<<< ../../examples/slidev/components/Mermaid.vue

Slidev styles the lists of a slide as prose, which numbers the list of steps twice. Put this in `style.css` next to `slides.md`:

<<< ../../examples/slidev/style.css

Then write the diagram in a block, with its script:

````md
```mermaid {scale: 0.8}
flowchart LR
  src[Client] --> q[Queue] --> w[Worker] --> done[Done]

  %% @step Arrive: request A joins the queue
  %% @do A src -> q
  %% @step Start: the worker picks up A
  %% @do A -> w
```
````

- A plain block has the controls of mermaid-stepper: the list of steps, **Previous**, **Next**, **Play**.
- Write `{clicks: true}` after the language (as in `mermaid {clicks: true}`) and the steps are tied to the clicks of the slide: click *n* shows step *n*, and before the first click the diagram is as it starts. The component tells Slidev how many clicks the script needs, so the slide needs no `clicks:` of its own. Add `%% @option controls off` when the clicks are the only control.
- `{scale: 0.55}` makes the diagram that part of the width of the slide; a tall one, a sequence diagram say, does not fit a slide without it.

The component imports `mermaid/dist/mermaid.esm.mjs`, the build Slidev bundles, and passes it to `install()`. `import mermaid from 'mermaid-stepper/mermaid'` does not load in Slidev's development server (the console shows `The requested module 'dayjs' does not provide an export named 'default'`). The component also imports `lz-string`, which Slidev uses to pass the source to the component, and `mermaid` itself, so the example's `package.json` lists both.

The component relies on Slidev's own Mermaid component: the properties it takes (`codeLz`, `scale`, `theme`) are Slidev's, not a public API, so check it after a new Slidev release.

Checked with Slidev 53.2.1, Vue 3.5.47 and Mermaid 12.4.1, in the development server and in a production build (`slidev build`): a flowchart stepped with **Next**, and a sequence diagram stepped forward and back by the arrow keys of the slide. Not checked: export to PDF, the presenter view, dark mode, other package managers.

A complete project, with two slides, is in [`examples/slidev`](https://github.com/koedame/mermaid-stepper/tree/main/examples/slidev) (`npm install`, then `npm run dev`). CI builds it with the mermaid-stepper of the commit and steps through it in Chromium (`npm run check:slidev`), so the code above stays working.

## Docusaurus

Docusaurus draws Mermaid with its `@docusaurus/theme-mermaid` theme, from a string. Attach mermaid-stepper to the same Mermaid in a client module:

```js
// docusaurus.config.js
export default {
  markdown: { mermaid: true },
  themes: ['@docusaurus/theme-mermaid'],
  clientModules: ['./src/mermaid-stepper.js'],
  // …the rest of your configuration
};
```

```js
// src/mermaid-stepper.js
import mermaid from 'mermaid';
import 'd3-transition';
import { install } from 'mermaid-stepper';

install(mermaid);
```

`import 'd3-transition'` is there for the same reason as in the React example: without it, a production build with Docusaurus 3.10.2 (webpack 5.113.0) and Mermaid 11.17.2 shows the same error when the pointer leaves a node of a flowchart.

Install Mermaid in the site itself, next to mermaid-stepper, so the theme and mermaid-stepper share one copy (`npm ls mermaid` shows one, the others "deduped"). With two copies, diagrams drawn by the other copy stay static.

Checked with Docusaurus 3.10.2 and Mermaid 11.17.2: a page, a change to another page and back, and a switch between light and dark. That version of the theme asks for `@mermaid-js/layout-elk` 0.1, which works with Mermaid 11, so Mermaid 12 was not tried with it.

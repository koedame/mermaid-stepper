---
description: Putting mermaid-stepper diagrams on a site - a plain HTML page, React and Vue components, a VitePress site and a Docusaurus site - with the versions each was checked with.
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
<script src="https://cdn.jsdelivr.net/npm/mermaid-stepper@0.2.0/dist/mermaid-stepper.min.js" integrity="sha384-2iKlNrCo7UKHunKmEjrKajpbx30QnvhcXkfzPXmaDjmVCbXawvt3rbCpxhtS0cOj" crossorigin="anonymous"></script>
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

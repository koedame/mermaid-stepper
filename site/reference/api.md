---
description: The JavaScript API of mermaid-stepper - install, parse, attach, get, players and version - the player of each diagram, and its events.
---

# API

<!--@include: ../../README.md#api-->

## Listening for steps

The events bubble, so one listener on the page hears every diagram:

```js
document.addEventListener('mermaid-stepper:step', (event) => {
  console.log(`step ${event.detail.step} of ${event.detail.total}`);
});
```

## Styling the controls

The controls use the page's font and text colour, and take their colours from the diagram. Each part has a `data-ms-part` attribute for styling: `title`, `claim`, `stage`, `steps`, `caption`, `prev`, `next`, `play`, `speed`, `loop`, `view`, `legend` and `errors`. The keys and what screen readers hear are on the [Accessibility](/reference/accessibility) page.

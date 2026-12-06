---
description: Animating Mermaid Ishikawa (fishbone) diagrams with mermaid-stepper - the effect and its causes lit, shown and hidden one by one.
---

# Ishikawa diagram

`ishikawa` and `ishikawa-beta` diagrams can be animated. Nothing moves in them: a step lights, shows or hides the effect and its causes, so the causes can be brought in one at a time.

```mermaid
<!--@include: ../../examples/ishikawa.mmd-->
```

## Parts

- The **effect** (the first line) and the **causes** under it, at every depth, are the parts.
- They have no IDs: name them by their text in quotes or by a number. The text is compared as drawn, with its lines joined by one space.
- `#n` counts the causes in the order written, at every depth; the effect is named by its text. Mermaid draws the causes above the spine in another order; the numbers follow the source.
- A cause is drawn only while the cause it is under is, and every cause only while the effect is. The spine is hidden with the effect, and the bone of a cause with the cause.
- Items cannot be used: `@item`, `@cap`, `busy` and the item events are listed as `unsupported-event`. `note` and `flag` can be put on any part.
- A lit cause is outlined in the item's colour; one with no box of its own gets a box around its text.

## Examples

In the gallery: [why deliveries are late](/examples/ishikawa), [finding why the nightly backup fails](/examples/ishikawa-backup) and [why the checkout page is slow](/examples/ishikawa-slow-page). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

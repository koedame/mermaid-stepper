---
description: Animating Mermaid Cynefin diagrams with mermaid-stepper - domains as places, so a situation can be shown moving along the transitions from one domain to the next.
---

# Cynefin diagram

`cynefin-beta` diagrams can be animated (Mermaid may still change how they are written). The domains are the places. Items follow the transitions between domains, or go in straight lines, and a step can light domains and items, and show or hide items.

```mermaid
<!--@include: ../../examples/cynefin.mmd-->
```

## Parts

- **Domains** are the places; items wait by a domain's name. The **items** written in a domain are parts, but not places.
- Domains and items have no IDs. Name a domain by its name as drawn (`"Complex"`, `"Confusion"`) and an item by its text, in quotes.
- Domains and items are not numbered.
- The domains are the background of the diagram: `show`, `hide` and `@hide` cannot name them (`unsupported-event`). Items can be shown and hidden.
- Mermaid draws the items domain by domain, keeps only the last block of a domain written twice, and draws only the first three items of confusion. The source is read to match them; a diagram whose items do not match its source stays static.
- A lit domain is outlined around its square (confusion around its ellipse), a lit item around its box.

## Examples

In the gallery: [an outage moves through the domains](/examples/cynefin), [complacency is the edge of the cliff](/examples/cynefin-checklist) and [hunting a flaky test](/examples/cynefin-flaky-test). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

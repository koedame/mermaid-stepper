---
description: Animating Mermaid architecture diagrams with mermaid-stepper - services and junctions as places and edges as paths, to show where a request goes.
---

# Architecture diagram

`architecture-beta` diagrams can be animated. Services and junctions are the places, and items follow the edges between them. A step can light, show or hide services, junctions and groups.

```mermaid
<!--@include: ../../examples/architecture.mmd-->
```

## Parts

- **Services** and **junctions** are the places. **Groups** are parts too, but not places.
- Name a service, a junction or a group by its ID (`service db(database)[Database]`, so `db`), or by its text in quotes. The parts are not numbered, so `#3` is an ID, as every part has one.
- A service or a junction is drawn only while its group is, and an edge only while both its ends are. Hiding a service hides its edges, their arrows and their labels.
- Items follow the edges.
- `spacing wide` does not change an architecture diagram.
- With Mermaid 11.16, the title of a service can hold only letters, digits, `_` and spaces; Mermaid cannot draw the diagram otherwise.
- Mermaid may change how it writes or draws an architecture diagram (it is a beta); if a later Mermaid draws it in a way that cannot be read, it stays static, with the mistake `unreadable-diagram`.

## Examples

In the gallery: [a cache takes reads off the database](/examples/architecture), [failing over to a second region](/examples/architecture-failover) and [a photo upload takes two paths](/examples/architecture-upload). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

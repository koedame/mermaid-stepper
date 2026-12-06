---
description: Animating Mermaid tree views with mermaid-stepper - files and folders as places, so a step can bring in a folder or move something from one file to another.
---

# Tree view

`treeView-beta` diagrams can be animated. Files and folders are the places, and items go in straight lines between them. A step can light, show or hide files and folders; a hidden folder takes everything in it away with it.

```mermaid
<!--@include: ../../examples/treeview.mmd-->
```

## Parts

- **Files and folders** are the places, and so is the **root** Mermaid draws at the top as `/`.
- They have no IDs: name them by their text in quotes, as drawn, or by a number. Mermaid draws a folder without the `/` that ends its name, so the folder `src/` is `"src"`.
- `#n` counts the files and folders in the order written, from top to bottom. The root is not counted; name it `"/"`.
- A file or folder is drawn only while the folder it is in is. A folder keeps its line down to its last child when one of its children is hidden.
- Items go in straight lines.
- `spacing wide` does not change a tree view.
- Mermaid may change how it writes or draws a tree view (it is a beta); if a later Mermaid draws it in a way that cannot be read, it stays static, with the mistake `unreadable-diagram`.

## Examples

In the gallery: [splitting a helpers file](/examples/treeview), [what a build leaves behind](/examples/treeview-build) and [tracking down a failing test](/examples/treeview-failing-check). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

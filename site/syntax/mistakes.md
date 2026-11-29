---
description: The mistakes mermaid-stepper reports in a script, what each does to the diagram, which ones parse() finds, the three lines that break Mermaid, and the reserved words.
---

# Mistakes

A wrong line does not stop the rest of the script. mermaid-stepper lists each mistake under the diagram with its line number and leaves that line out; a mistake that makes the whole script unusable leaves the diagram as Mermaid drew it, with the list inside it. In the diagram below, the two `@do` lines are wrong; mermaid-stepper lists them under it and plays the rest:

<!-- invalid-example -->
```mermaid live
flowchart LR
  a[Start] --> b[End]

  %% @step Go
  %% @do A a => b
  %% @do A tone 9
```

## Kinds of mistakes

<!--@include: ../../docs/syntax.md#mistakes-->

## Lines that break Mermaid

<!--@include: ../../docs/syntax.md#lines-that-break-mermaid-->

## Reserved words

<!--@include: ../../docs/syntax.md#reserved-words-->

## Finding mistakes before the page

`parse(source)` reads a script without a browser and without Mermaid, and returns the same mistakes, except the kinds that need the drawing. The [playground](/playground) lists them as you type, and [For AI agents](/reference/ai-agents#check-the-script) has a small script that checks a file.

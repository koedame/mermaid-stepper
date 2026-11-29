---
description: Using mermaid-stepper diagrams with the keyboard, with a screen reader and with reduced motion, and writing diagrams that work without the animation.
---

# Accessibility

<!--@include: ../../README.md#controls-->

## Writing diagrams that work for everyone

- Put what the viewer must take away in `@claim`, and say what happens in each step's caption: the caption is what a screen reader hears.
- Make the diagram make sense without the animation. Edge labels and anything else Mermaid can say belong in the Mermaid code, where the *Mermaid* view and every other Mermaid tool show them.
- Do not tell items apart by colour alone. Give them labels, and use marks (`A ok`, `A ng`, `A wait`) for results.
- Each item can be followed as the same thing from the moment it appears until it leaves.

[Designing a diagram](/guide/design) has the whole method, including watching a diagram without its text.

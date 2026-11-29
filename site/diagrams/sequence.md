---
description: Animating Mermaid sequence diagrams with mermaid-stepper - participants, messages and notes can be lit, shown and hidden, so a conversation builds up one message at a time.
---

# Sequence diagram

`sequenceDiagram` diagrams can be animated. Items cannot be used in them yet: a step lights, shows and hides the participants, messages and notes, so the conversation appears one message at a time.

```mermaid
<!--@include: ../../examples/sequence.mmd-->
```

## Parts

- **Participants**, **messages** and **notes** can be named. None of them is a place, so items cannot be used.
- Name a participant by its ID (`B` in `participant B as Browser`) or by its text in quotes (`"Browser"`). Participants are not numbered.
- Name a message by its text in quotes or by `#n`. `#n` counts the messages in the order written, messages to oneself included. Notes, activations and frames (`loop`, `alt`...) are not counted. With `autonumber 10 5`, the messages are drawn with 10, 15, 20...; `#2` is still the second one, drawn with 15.
- A message is drawn only while both its participants are. Hide a participant and the messages that reach it go too, with its activations and the notes written beside or over it.
- Activations, frames and boxes are not parts. They cannot be lit, shown or hidden.
- `@item`, `@cap`, `busy` and items in events are mistakes here (`unsupported-event`).
- `spacing wide` does not change a sequence diagram: it keeps Mermaid's spacing.
- A lit part is outlined in the colour of the step, drawn over its own shape; the outline of a numbered message goes round its number.

## Example

In the gallery: [logging in, then using the session](/examples/sequence). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

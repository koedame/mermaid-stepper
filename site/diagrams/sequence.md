---
description: Animating Mermaid sequence diagrams with mermaid-stepper - a password, a request or a session id rides the messages, and the participants, messages and notes can be lit, shown and hidden, so a conversation builds up one message at a time.
---

# Sequence diagram

`sequenceDiagram` diagrams can be animated. An item rides a message: `A -> #3` sends A along the third message, from the life line of the participant that sends it to the one that gets it. A step can also light, show and hide the participants, messages and notes, so the conversation appears one message at a time.

```mermaid
<!--@include: ../../examples/sequence.mmd-->
```

## Items ride messages

A password and a session id go through a login. Each step sends an item along a message, and the item waits beside the life line it reached until the next step sends it on. The messages after the first are hidden until an item rides them.

```mermaid
<!--@include: ../../examples/sequence-login.mmd-->
```

A message that is not ridden can be left out on purpose. Here one charge gets one of two answers: `A -> #2 not #4` rides the approved answer and leaves the declined one dashed with an ×. The frame of the `alt`, the title of its branch and the activation bar the arrow ends at are lit with the message.

```mermaid
<!--@include: ../../examples/sequence-alt.mmd-->
```

- `A -> #n`: A rides message n. If A is not on the diagram yet, it appears at the participant that sends the message. If it is, it must be where the message starts, at the participant it last arrived at, or it is a `wrong-sender`.
- `A -> #n not #m`: A rides n, and m, sent by the same participant, is the way not taken. m may stay hidden.
- `A ~> #n`: A rides n and comes back. `A copy B -> #n`: a copy of A rides n from the participant A is at.
- `A at <participant>` puts A at a participant, by ID or its text in quotes; `A -> <participant>` moves it there in a straight line.
- A message that is ridden is lit, and shown if it was hidden. If a participant it joins is hidden, that is a `hidden-part`.

## Parts

- **Participants**, **messages** and **notes** can be named. Participants and messages are places for items: a message is where an item rides, a participant is where it waits when it is put there.
- Name a participant by its ID (`B` in `participant B as Browser`) or by its text in quotes (`"Browser"`). Participants are not numbered.
- Name a message by its text in quotes or by `#n`. `#n` counts the messages in the order written, messages to oneself included. Notes, activations and frames (`loop`, `alt`...) are not counted. With `autonumber 10 5`, the messages are drawn with 10, 15, 20...; `#2` is still the second one, drawn with 15.
- A message is drawn only while both its participants are. Hide a participant and the messages that reach it go too, with its activations and the notes written beside or over it.
- Activations, frames and boxes are not parts. They cannot be named, lit or hidden by a script; they are lit with the message that ends at them.
- `@cap` and `busy` are mistakes here (`unsupported-event`): an item waits at no node.
- `spacing wide` does not change a sequence diagram: it keeps Mermaid's spacing.
- A lit part is outlined in the colour of the step, drawn over its own shape; the outline of a numbered message goes round its number.

## Examples

In the gallery: [logging in, then using the session](/examples/sequence), [one charge, two possible answers](/examples/sequence-alt) and [what each message of a login carries](/examples/sequence-login). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

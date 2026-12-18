---
description: Animating Mermaid packet diagrams with mermaid-stepper - fields lit, shown and hidden by their name or number, to explain a header field by field.
---

# Packet diagram

`packet` and `packet-beta` diagrams can be animated. Nothing moves in a packet diagram: a step lights, shows or hides fields, and can put a note by one.

```mermaid
<!--@include: ../../examples/packet.mmd-->
```

## Parts

- **Fields** are the parts. A field that spans two rows is one part, drawn as two blocks.
- Fields have no IDs. Name one by its name in quotes (`"Window"`) or by a number. A field with an empty name is named by its number only.
- `#n` counts the fields in the order written (`+16` fields too).
- A lit field is outlined around each of its blocks. Hiding it takes away its blocks, its name and its bit numbers.
- The source is read to tell which blocks make up a field; a diagram whose blocks do not match its source stays static.
- Items, `@cap` and `busy` cannot be used (`unsupported-event`). `focus`, `show`, `hide`, `note` and `flag` can.
- `value` cannot be used either: the width of a field changes how the rows are laid out, so the drawings before and after are made of different parts and no step between them can be drawn.

## Examples

In the gallery: [what a TCP header tells the receiver](/examples/packet), [what a router reads in an IPv4 header](/examples/packet-ipv4) and [what a UDP header leaves out](/examples/packet-udp). For how parts are named, see [naming parts](/syntax/naming); the script syntax is the same for every diagram type: see [the syntax](/syntax/).

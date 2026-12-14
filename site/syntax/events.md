---
description: Every event that can follow @do in a mermaid-stepper script - moving, choosing a path, turning back, copying, marks, progress bars, results and notes - each with a diagram that plays.
---

# Events

An event is what follows `@do`. Words are separated by spaces. `A` and `B` are item IDs; `x`, `y` and `z` are parts, named by ID, by text in quotes or by number (see [naming parts](/syntax/naming)). Each section gives the form and meaning of one event, and a diagram that uses it; the rules for all of them are [at the end](#all-events-and-the-rules).

## Moving

### Appear and move

<!-- @row events: Appear and move -->

```mermaid
flowchart LR
  a[Mailbox] --> b[Sorting] --> c[Door]

  %% @step Post: a letter appears in the mailbox and goes to sorting
  %% @do L a -> b
  %% @step Deliver: it is already on the diagram, so only the place it goes to is written
  %% @do L -> c
```

### Move

<!-- @row events: Move -->

```mermaid
flowchart LR
  a[To do] --> b[Doing] --> c[Done]

  %% @item t task at=a
  %% @step Start
  %% @do t -> b
  %% @step Finish
  %% @do t -> c
```

### Choose a path

<!-- @row events: Choose a path -->

```mermaid
flowchart LR
  a[Parcel] --> check{Fits the box?}
  check -- yes --> small[Small box]
  check -- no --> big[Large box]

  %% @step Measure: the parcel is checked
  %% @do p a -> check
  %% @step Pack: it fits, so it goes into the small box
  %% @do p -> small not big
```

### Go and come back

<!-- @row events: Go and come back -->

```mermaid
flowchart LR
  app[App] --> cache[(Cache)]

  %% @item q question at=app
  %% @step Look: the app looks in the cache and comes back
  %% @do q ~> cache
```

### Turned back

<!-- @row events: Turned back -->

```mermaid
flowchart LR
  a[Guest] --> door[Club] -. full .-> b[Street]

  %% @cap door 1
  %% @step Enter: the first guest gets in
  %% @do g1 a -> door
  %% @step Refused: the club is full, so the second is sent to the street
  %% @do g2 a ~> door -> b
```

## Appearing and leaving

### Appear

<!-- @row events: Appear -->

```mermaid
flowchart LR
  a[Oven] --> b[Counter]

  %% @step Bake: a loaf appears in the oven
  %% @do bread at a
  %% @do busy a baking…
  %% @step Sell: it goes to the counter
  %% @do bread -> b
```

### Copy

<!-- @row events: Copy -->

```mermaid
flowchart LR
  a[Original] --> b[Backup]

  %% @item f file at=a
  %% @step Back up: a copy goes to the backup; the file stays
  %% @do f copy f2 -> b
```

### Leave

<!-- @row events: Leave -->

```mermaid
flowchart LR
  a[Arrivals] --> b[Exit]

  %% @item p passenger at=a
  %% @step Walk out: the passenger reaches the exit
  %% @do p -> b
  %% @step Gone: and leaves the diagram
  %% @do p end
```

### Be lost

<!-- @row events: Be lost -->

```mermaid
flowchart LR
  a[Sender] --> b[Network] --> c[Receiver]

  %% @step Send: a packet goes into the network
  %% @do pk a -> b
  %% @step Drop: it is lost on the way
  %% @do pk lost
```

## Changing an item

### Relabel

<!-- @row events: Relabel -->

```mermaid
flowchart LR
  a[Beans] --> b[Grinder] --> c[Cup]

  %% @item x beans at=a
  %% @step Grind
  %% @do x -> b
  %% @do x = powder
  %% @step Brew
  %% @do x -> c
  %% @do x = coffee
```

### Recolour

<!-- @row events: Recolour -->

The six tones are blue, teal, orange, purple, crimson and slate grey.

```mermaid
flowchart LR
  a[Raw] --> b[Oven] --> c[Cooked]

  %% @item b1 bread at=a
  %% @step Bake: in the oven it changes colour
  %% @do b1 -> b
  %% @do b1 tone 3
  %% @step Done
  %% @do b1 -> c
```

### Mark

<!-- @row events: Mark -->

A mark stays on the item while it moves, until `clear` or another mark.

```mermaid
flowchart LR
  a[Inbox] --> b[Check] --> c[Archive]

  %% @item i1 invoice at=a
  %% @step Check: something is missing
  %% @do i1 -> b
  %% @do i1 wait
  %% @step Fixed: the mark changes
  %% @do i1 ok
  %% @step File: the mark goes with it
  %% @do i1 -> c
  %% @step Clear
  %% @do i1 clear
```

## Changing a node

### Take time

<!-- @row events: Take time -->

```mermaid
flowchart LR
  a[Upload] --> b[Encoder] --> c[Player]

  %% @step Upload: the video arrives
  %% @do v a -> b
  %% @do busy b 3 encoding…
  %% @step Wait: the encoder is still working
  %% @step Wait: almost done
  %% @step Play: the video is ready
  %% @do v -> c
```

### Result

<!-- @row events: Result -->

```mermaid
flowchart LR
  a[Form] --> b[Validation] --> c[Saved]

  %% @step Submit: the form is checked, and fails
  %% @do f1 a ~> b
  %% @do flag b ng
  %% @step Submit again: this time it passes
  %% @do f2 a -> b
  %% @do flag b ok
  %% @step Save
  %% @do f2 -> c
```

### Note

<!-- @row events: Note -->

```mermaid
flowchart LR
  a[Buyer] --> s[(Stock)]

  %% @note s 2 left
  %% @step Buy
  %% @do x1 s -> a
  %% @do note s 1 left
  %% @step Buy the last one
  %% @do x2 s -> a
  %% @do note s sold out
  %% @step Restock: the note is removed
  %% @do note s -
```

## Lighting, showing and hiding

`focus`, `spotlight`, `zoom`, `show` and `hide` take parts, not items, and no text: a word after the parts is another part. Several parts can be written in one line, and where several are listed, a range such as `#2..#4` is allowed.

### Light

<!-- @row events: Light -->

```mermaid
flowchart LR
  a[Order] --> b[Kitchen] --> c[Table]

  %% @step Look: the kitchen is where the work happens
  %% @do focus b
  %% @step Serve: the dish goes to the table
  %% @do d b -> c
```

### Spotlight

<!-- @row events: Spotlight -->

Where `focus` outlines a part and leaves the rest as it is, `spotlight` also lets the rest recede, so that one slice, one task or one commit in a crowded drawing is the only thing to look at. It works in every type, the charts of values included, where items cannot be used.

```mermaid
pie title Support tickets in March
  "Login page" : 46
  "Billing" : 21
  "Mobile app" : 18

  %% @step Login: the largest slice is the login page
  %% @do spotlight "Login page"
  %% @step Two more: billing and the app
  %% @do spotlight #2 #3
```

### Zoom

<!-- @row events: Zoom -->

In a large drawing a lit part is still small. `zoom` moves the view to the parts it names, from that step on, and `zoom -` goes back to the whole diagram. Items, notes and outlines are drawn with the diagram, so they move and scale with it. Nothing is lit by `zoom`: write a `focus` or a `spotlight` beside it.

```mermaid
mindmap
  root((Launch a podcast))
    eq[Equipment]
      mic[Microphone]
      head[Headphones]
      mixer[Mixer]
    plan[Planning]
      topics[Topics]
      guests[Guests]
      format[Format]
    pub[Publishing]
      host[Hosting]
      feed[RSS feed]
      art[Cover art]

  %% @step Equipment: what to record with
  %% @do zoom eq mic head mixer
  %% @do focus mic
  %% @step Publishing: where the files live
  %% @do zoom pub host feed art
  %% @do focus feed
  %% @step Back to the whole map
  %% @do zoom -
```

The view has the shape of the whole diagram, so the diagram keeps the room the page has made for it. What lies outside the view is not seen, so an item that moves to a part outside it is cut off: name that part in the `zoom` line too. With reduced motion the view changes at once, and the overview and the Mermaid view show the whole diagram.

### Show

<!-- @row events: Show -->

The part is hidden from the start with [`@hide`](/syntax/directives#hide). A part shown is drawn only once the part it is in is shown too: write both in one `show`.

```mermaid
flowchart LR
  a[Order] --> b[Kitchen] --> c[Table]
  b --> d[Dishwasher]

  %% @hide d
  %% @step Cook: the dish is made
  %% @do o a -> b
  %% @step Serve: the dish goes out
  %% @do o -> c
  %% @step Clean up: the dishwasher is needed now
  %% @do show d
```

### Hide

<!-- @row events: Hide -->

A hidden part is taken out of the picture, with the parts in it, its notes and the lines that end at it (at a subgraph or a composite state too). The layout stays as it is, with a gap where the part was.

```mermaid
flowchart LR
  phone[Phone] --> b[Kitchen] --> c[Table]

  %% @step Ring: an order comes in by phone
  %% @do o phone -> b
  %% @step Hang up: the phone is not needed any more
  %% @do hide phone
  %% @step Serve: the dish goes to the table
  %% @do o -> c
```

## Changing a value

### Value

<!-- @row events: Value -->

In a pie chart, an XY chart, a radar chart, a Sankey diagram and a treemap the numbers are written in the source. `value` sets one of them from that step on: `value "Billing" 35` gives the slice the number 35 (a slice is named by its label, or by `#n`), and in an XY chart `value "feb" 90 series 2` gives the column of the second `bar` or `line` line (the lines are counted together, in the order written; without `series`, the first). Mermaid draws the diagram again with the new numbers, and the picture moves from the old drawing to the new one. The number is the new value, not a change to the one before.

```mermaid
pie showData title Support tickets in March
  "Login page" : 46
  "Billing" : 21
  "Mobile app" : 18

  %% @step Fixed: the login page is fixed
  %% @do value "Login page" 12
  %% @step New ones: billing grows
  %% @do value "Billing" 40
```

An XY chart needs a range on its y-axis (`y-axis "Orders" 0 --> 100`): without one, Mermaid draws the axis from the numbers, and every number would change the whole picture. A number outside the range is a mistake.

```mermaid
xychart-beta
  title "Orders"
  x-axis [jan, feb, mar]
  y-axis "Orders" 0 --> 100
  bar [40, 70, 55]

  %% @step February: the best month
  %% @do value "feb" 95
  %% @step March catches up
  %% @do value "mar" 90
```

A radar chart needs a `max` (and a `min`, if it is not 0) for the same reason, and a number must be inside that range. A curve has one number on each axis, so `value` names the axis too: `value pg 5 axis speed` gives the curve `pg` the number 5 on the axis `speed`.

```mermaid
radar-beta
  title Two databases
  axis speed["Speed"], scale["Scale"], ops["Easy to run"]
  curve pg["Postgres"]{4, 3, 5}
  curve cass["Cassandra"]{4, 5, 2}
  max 5
  min 0

  %% @step Postgres is slow to scale
  %% @do value pg 1 axis scale
  %% @step Cassandra is quicker to run
  %% @do value cass 4 axis ops
```

In a Sankey diagram a flow has the value, a node has none: `value #3 1800` gives the third row written the number 1800 (the rows are counted in the order written, and the number must not be negative). The sizes of the nodes and the paths of the flows move between the two drawings. A node's text shows the total of its flows, which Mermaid writes again, so it changes halfway through the step.

```mermaid
sankey-beta

Salary,Budget,3000
Freelance,Budget,800
Budget,Rent,1200
Budget,Savings,1000
Budget,Food,600

%% @step A raise
%% @do value #1 4000
%% @step A cheaper flat
%% @do value #3 900
```

In a treemap a leaf has the value, named by its text or `#n` (a section has none, and a leaf written without a number cannot be given one). Mermaid draws the leaves in order of their value, so a value that changes the order switches the whole picture halfway rather than slide one leaf into another's place.

```mermaid
treemap-beta
"Page weight"
    "Scripts"
        "Framework": 180
        "App code": 120
    "Images"
        "Hero image": 400
    "Fonts": 60

%% @step The app grows
%% @do value "App code" 260
%% @step Fonts are added
%% @do value "Fonts" 200
```

A Gantt chart and a packet diagram cannot have `value`: the length of a task moves the dates drawn on the time axis of a Gantt chart, and the width of a field changes how the rows of a packet diagram are laid out. The drawing before and after are made of different parts, so no step between them can be drawn, and the line is `unsupported-event`, with the reason.

A step added with `push()` cannot have `value`, and a script can give a value in 50 steps at most.

<!-- @rows-covered events -->

## All events, and the rules

<!--@include: ../../docs/syntax.md#events-->

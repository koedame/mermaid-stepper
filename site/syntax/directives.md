---
description: Every mermaid-stepper directive - @title, @claim, @item, @cap, @note, @legend, @option, @beat, @step, @dur and @do - each with a diagram that plays.
---

# Directives

A directive is the word after `%% @`. The first eight describe the whole diagram and can be written anywhere in the source; the last four write the steps, in order. Each section below gives the form and meaning of one directive, and a diagram that uses it.

## Whole-diagram directives

### `@title`

<!-- @row directives: @title -->

```mermaid
flowchart LR
  a[Order] --> b[Kitchen]

  %% @title An order goes to the kitchen
  %% @step Send: the order goes to the kitchen
  %% @do o a -> b
```

### `@claim`

<!-- @row directives: @claim -->

```mermaid
flowchart LR
  a[Order] --> b[Kitchen] --> c[Table]

  %% @title An order goes to the kitchen
  %% @claim Every order passes through the kitchen before it reaches a table
  %% @step Send: the order goes to the kitchen
  %% @do o a -> b
  %% @step Serve: the dish goes to the table
  %% @do o -> c
```

### `@item`

<!-- @row directives: @item -->

Here `t1` starts on the shelf (`at=shelf`), `t2` has its own colour, and `t3` is wider so its label fits.

```mermaid
flowchart LR
  shelf[Shelf] --> cart[Cart] --> pay[Checkout]

  %% @item t1 tea at=shelf
  %% @item t2 milk tone=2
  %% @item t3 sourdough bread tone=3 w=120
  %% @step Pick: the tea goes into the cart
  %% @do t1 -> cart
  %% @step More: milk and bread too
  %% @do t2 shelf -> cart
  %% @do t3 shelf -> cart
  %% @step Pay: everything goes through the checkout
  %% @do t1 -> pay
  %% @do t2 -> pay
  %% @do t3 -> pay
```

### `@cap`

<!-- @row directives: @cap -->

```mermaid
flowchart LR
  door[Door] --> room[Waiting room] --> doc[Doctor]

  %% @cap room 3
  %% @step Arrive: one patient sits down. Two seats are free
  %% @do p1 door -> room
  %% @step Arrive: two more. The room is full
  %% @do p2 door -> room
  %% @do p3 door -> room
  %% @step Call: the first goes in, and a seat is free again
  %% @do p1 -> doc
```

### `@note`

<!-- @row directives: @note -->

The text can change later with the [`note`](/syntax/events#note) event.

```mermaid
flowchart LR
  shop[Shop] --> store[(Stock)]

  %% @note store 12 left
  %% @step Sell: one is sold
  %% @do s store -> shop
  %% @do note store 11 left
```

### `@hide`

<!-- @row directives: @hide -->

The parts come back with [`show`](/syntax/events#show). Here the dishwasher is out of the first picture.

```mermaid
flowchart LR
  a[Order] --> b[Kitchen] --> c[Table]
  b --> d[Dishwasher]

  %% @hide d
  %% @step Cook: the dish is made
  %% @do o a -> b
  %% @step Serve: the dish goes out
  %% @do o -> c
  %% @step Clean up: the dishwasher comes into the picture
  %% @do show d
```

### `@legend`

<!-- @row directives: @legend -->

This diagram opens with its legend shown (`@option legend open`). The row for turning back is reworded for the subject, and the row for coloured nodes is hidden.

```mermaid
flowchart LR
  a[Visitor] --> gate[Ticket gate] --> hall[Hall]

  %% @option legend open
  %% @legend bounce Turning back at the gate means the ticket was not valid
  %% @legend active off
  %% @step Enter: a valid ticket gets through
  %% @do v1 a -> gate
  %% @do v1 -> hall
  %% @step Refused: this one is turned back
  %% @do v2 a ~> gate
  %% @do flag gate ng
```

### `@option`

<!-- @row directives: @option -->

Every option, with its values and default, is on the [Options](/reference/options) page. This diagram plays twice as fast and starts again after the last step.

```mermaid
flowchart LR
  a[Sensor] --> b[Hub] --> c[Dashboard]

  %% @option speed 2
  %% @option loop on
  %% @step Read: a reading is taken
  %% @do r a -> b
  %% @step Show: it reaches the dashboard
  %% @do r -> c
  %% @do note c 21.5 °C
```

## Step directives

### `@beat`

<!-- @row directives: @beat -->

Rounds let a diagram show the same thing twice and compare. In the *Overview* view, the step numbers of one round are drawn on the edges they use.

```mermaid
flowchart LR
  a[Request] --> b[Server] --> c[Response]

  %% @beat Cold start
  %% @step Arrive: the first request
  %% @do r1 a -> b
  %% @step Start up: the server has to start first
  %% @dur 2
  %% @do busy b starting…
  %% @step Reply: the answer goes back
  %% @do r1 -> c

  %% @beat Warm
  %% @step Arrive: the next request
  %% @do r1 end
  %% @do r2 a -> b
  %% @step Reply: the server is running, so it answers at once
  %% @do r2 -> c
```

### `@step`

<!-- @row directives: @step -->

The name is shown in the list of steps; the caption under the diagram while the step plays.

```mermaid
flowchart LR
  a[Draft] --> b[Review] --> c[Published]

  %% @step Submit: the draft goes to review
  %% @do d a -> b
  %% @step Publish
  %% @do d -> c
```

### `@dur`

<!-- @row directives: @dur -->

```mermaid
flowchart LR
  a[Here] --> b[Nearby]
  a --> c[Far away]

  %% @step Short trip
  %% @do x a -> b
  %% @step Long trip: this step takes three times as long
  %% @dur 3
  %% @do y a -> c
```

### `@do`

<!-- @row directives: @do -->

The two items below move in the same step. Every event that can follow `@do` is on the [Events](/syntax/events) page.

```mermaid
flowchart LR
  a[Kitchen] --> b[Table 1]
  a --> c[Table 2]

  %% @item s1 soup
  %% @item s2 salad tone=2
  %% @step Serve: both dishes leave the kitchen together
  %% @do s1 a -> b
  %% @do s2 a -> c
```

<!-- @rows-covered directives -->

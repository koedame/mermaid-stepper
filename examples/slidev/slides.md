---
theme: default
title: mermaid-stepper in Slidev
---

# A queue in front of a worker

The diagram has its own controls: the step list, Previous, Next and Play.

```mermaid {scale: 0.8}
flowchart LR
  src[Intake] --> q[Queue] --> w[Worker] --> done[Done]
  q -. full .-> lost[Turned away]

  %% @title A queue in front of a worker
  %% @claim When requests arrive faster than they are handled, the queue fills up and new ones are turned away
  %% @cap q 3
  %% @legend bounce Turning back at the queue means it was full

  %% @step Arrive: request A joins the queue
  %% @do A src -> q
  %% @step Start: the worker is free and starts on A at once. The work takes a while
  %% @do A -> w
  %% @do busy w 5 working…
  %% @step Arrive: B comes in while A is being handled and waits
  %% @do B src -> q
  %% @step Arrive: C comes in too
  %% @do C src -> q
  %% @step Arrive: D fills the queue
  %% @do D src -> q
  %% @step Overflow: there is no room, so E is turned away
  %% @do E src ~> q -> lost
  %% @do flag q ng
  %% @do E ng
  %% @step Hand over: A is done and the worker takes B. The queue moves up and a slot opens
  %% @do A -> done
  %% @do A ok
  %% @do B -> w
  %% @do busy w 2 working…
  %% @step Arrive: F takes the open slot
  %% @do F src -> q
```

---

# A login, one step per click

`{clicks: true}` ties the steps to the clicks of the slide: the arrow keys step through the diagram.

```mermaid {clicks: true, scale: 0.55}
sequenceDiagram
  autonumber
  participant B as Browser
  participant A as App server
  participant D as User database
  B->>A: POST /login with email and password
  activate A
  A->>D: find the user by email
  D-->>A: the stored password hash
  A->>A: check the password against the hash
  A-->>B: a session id in a cookie
  deactivate A
  B->>A: GET /account with the cookie
  A-->>B: the account page

  %% @title What each message of a login carries
  %% @claim The password stops at the server, and only a session id goes back to the browser
  %% @item P password tone=5 w=80
  %% @item Q email w=60
  %% @item S session tone=2 w=70
  %% @item G page tone=3 w=60
  %% @hide #2..
  %% @step Send: the browser sends the email and password once
  %% @do P -> #1
  %% @step Look up: the server asks the database for that user
  %% @do Q -> #2
  %% @step Hash: the database answers with the stored hash, never the password
  %% @do Q = hash
  %% @do Q -> #3
  %% @step Check: the server compares the password with the hash
  %% @do P -> #4
  %% @do P ok
  %% @step Session: the password is dropped and a session id goes back
  %% @do P end
  %% @do Q end
  %% @do S -> #5
  %% @step Reuse: the next request carries only the cookie
  %% @do S -> #6
  %% @step Answer: the page comes back, and no password was needed
  %% @do G -> #7
%% @option controls off
```

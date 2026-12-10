---
description: Security of pages that use mermaid-stepper - text shown as text, no network requests, enforce for diagrams written by others, Mermaid's securityLevel, and pinned script tags with integrity.
---

# Security

<!--@include: ../../README.md#security-->

## Privacy

<!--@include: ../../README.md#privacy-->

## Pages that show diagrams written by others

- Install with `install(mermaid, { enforce: { mode: 'step' } })`. With the script file, call `mermaidStepper.install(mermaid, { enforce: { mode: 'step' } })` right after it. No diagram can then play by itself, whatever its `@option` lines say. A diagram that plays by itself can always be paused, and each of its steps lasts at least 0.2 seconds.
- Leave Mermaid's `securityLevel` as the page needs it. With `securityLevel: 'sandbox'`, Mermaid draws each diagram in a sandboxed frame, nothing can be laid over it, and the diagram stays a plain picture with the mistake `sandboxed`.
- The limits on the size of a script keep a large one from freezing the page: see [Limits](/syntax/limits).

## Loading from a CDN

Pin the URL to an exact version, and give the `integrity` of that release, so the browser refuses a file that is not the one released:

<!--@include: ../../README.md#add-one-line-after-mermaid{2,5}-->

The `integrity` value of each release is in the [changelog](/reference/changelog).

## This website

This website sets no cookies, runs no analytics and loads nothing from other sites. The playground keeps your source in the part of the address after `#`, which the browser does not send to the server.

The one thing the website receives is a call to its MCP server at `/mcp`. A call to `check_script` carries the Mermaid source you give it, up to 50,000 characters, and the server reads it only to answer that call: the source is not stored, and the server's log holds no part of it (only the method name of a call that failed, and the error). The server counts the calls from one IP address, at most 60 in 60 seconds, and answers the rest with 429 (Cloudflare's rate limiting). The address is used only as the key of that count. The site is served by Cloudflare, which keeps access records of the requests it handles under its own terms.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect, ROOT, waitForDone, type Site } from '../support/fixtures';
import { scriptPage } from '../support/pages';
import { parse } from '../../../src/script/parse.js';

/** The first line of a diagram, after the script lines, tells its kind. */
const GRAPH_KIND = /^(flowchart|graph|stateDiagram|classDiagram|erDiagram|requirementDiagram|block|usecase|agentflow|swimlane)\b/;

const firstLine = (source: string): string => source.split('\n').find((l) => l.trim() !== '' && !/^\s*(%%|---)/.test(l))?.trim() ?? '';

/** Every example of the kinds drawn as nodes and edges, of the package and of the website. */
const EXAMPLES = ['examples', 'site/examples'].flatMap((dir) =>
  readdirSync(path.join(ROOT, dir))
    .filter((f) => f.endsWith('.mmd'))
    .sort()
    .map((f) => ({ where: `${dir}/${f}`, source: readFileSync(path.join(ROOT, dir, f), 'utf8').replace(/\n+$/, '') }))
    .filter((e) => GRAPH_KIND.test(firstLine(e.source))),
);

test('when the examples are listed, every kind drawn as nodes and edges has some', () => {
  const kinds = new Set(EXAMPLES.map((e) => GRAPH_KIND.exec(firstLine(e.source))![1]!.replace(/^graph$/, 'flowchart')));
  expect([...kinds].sort()).toEqual(['agentflow', 'block', 'classDiagram', 'erDiagram', 'flowchart', 'requirementDiagram', 'stateDiagram', 'swimlane', 'usecase']);
});

/** Plays every step of a drawn diagram to its end; what the page reported, and whether the drawing changed. */
async function playAll(page: Page, site: Site, source: string) {
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; }, (e) => { window.failure = String(e); window.done = true; });' }));
  await waitForDone(page);
  return page.evaluate(() => {
    const p = window.mermaidStepper.players[0];
    if (!p) return null;
    const svg = document.querySelector('#d1 svg')!;
    p.goto(0, 0);
    const before = svg.outerHTML;
    const reached: number[] = [];
    let changed = false;
    for (let step = 1; step <= p.state.total; step++) {
      for (const progress of [0, 0.5, 1]) {
        p.goto(step, progress);
        if (svg.outerHTML !== before) changed = true;
      }
      reached.push(p.state.step);
    }
    p.goto(0, 0);
    return { errors: p.errors.map((e) => ({ kind: e.kind, line: e.line, message: e.message })), total: p.state.total, reached, changed };
  });
}

for (const { where, source } of EXAMPLES) {
  test(`when ${where} is drawn by Mermaid 13 and every step of it is played to its end, the library reports no mistake other than spacing wide not being supported, has every step the script has, and the drawing changes`, async ({ page, site }) => {
    const { script } = parse(source);
    expect(script, `${where} is a script`).not.toBeNull();
    const wide = source.split('\n').findIndex((l) => /^\s*%%\s*@option\s+spacing\s+wide\b/.test(l)) + 1;
    const played = await playAll(page, site, source);
    expect(played, `${where} has a player`).not.toBeNull();
    expect(played!.errors, `${where} mistakes`).toEqual(wide ? [{ kind: 'bad-value', line: wide, message: expect.stringContaining('"spacing wide" is not supported with Mermaid 13 yet') }] : []);
    expect(played!.total).toBe(script!.steps.length);
    expect(played!.reached).toEqual(script!.steps.map((_, k) => k + 1));
    expect(played!.changed, `${where} changes while it is played`).toBe(true);
  });
}

const SHAPES_OF_GROUPS: [string, string][] = [
  ['a flowchart with a subgraph and an edge to it', `flowchart LR
  subgraph app [Application]
    a[Web] --> b[Api]
  end
  c[User] --> app
  b --> d[(DB)]
  %% @hide app d
  %% @step Application: the application and what it holds appear
  %% @do show app
  %% @step Database: the database appears
  %% @do show d`],
  ['a state diagram with a composite state, start and end marks, and a note', `stateDiagram-v2
  [*] --> Idle
  state Working {
    [*] --> Run
    Run --> Done
  }
  Idle --> Working : go
  Working --> [*]
  note right of Idle : waiting
  %% @hide Idle Working
  %% @step Idle: the state and its note appear
  %% @do show Idle
  %% @step Working: the composite state appears
  %% @do show Working`],
  ['a block diagram with a block that holds blocks', `block-beta
  columns 3
  a["A"] b["B"]
  block:grp:1
    c["C"]
    d["D"]
  end
  a --> b
  b --> c
  %% @item r Message at=a
  %% @step Hop: it goes to B
  %% @do r -> b
  %% @step Hop: and into the group
  %% @do r -> c`],
];

for (const [what, source] of SHAPES_OF_GROUPS) {
  test(`when ${what} is drawn by Mermaid 13 and every step of it is played to its end, the library reports no mistake and the drawing changes`, async ({ page, site }) => {
    const { script } = parse(source);
    const played = await playAll(page, site, source);
    expect(played, 'has a player').not.toBeNull();
    expect(played!.errors).toEqual([]);
    expect(played!.reached).toEqual(script!.steps.map((_, k) => k + 1));
    expect(played!.changed).toBe(true);
  });
}

test('when a state with a note is hidden and then shown on Mermaid 13, its note and the line to it go with it', async ({ page, site }) => {
  const source = SHAPES_OF_GROUPS[1]![1];
  await playAll(page, site, source);
  const seen = await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    const note = document.querySelector('#d1 g.statediagram-note')!;
    const line = document.querySelector('#d1 g.note-edge')!;
    p.goto(0, 0);
    const before = [window.__T.isSeen(note), window.__T.isSeen(line)];
    p.goto(1, 1);
    return { before, after: [window.__T.isSeen(note), window.__T.isSeen(line)] };
  });
  expect(seen).toEqual({ before: [false, false], after: [true, true] });
});

test('when a subgraph is hidden and then shown on Mermaid 13, the edge to it and its arrowhead go with it', async ({ page, site }) => {
  const source = SHAPES_OF_GROUPS[0]![1];
  await playAll(page, site, source);
  const seen = await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    const edge = document.querySelector('#d1 g.edge[data-ast="e:c>app"]')!;
    const arrow = edge.querySelector('path.marker')!;
    p.goto(0, 0);
    const before = [window.__T.isSeen(edge.querySelector('path:not(.marker)')!), window.__T.isSeen(arrow)];
    p.goto(1, 1);
    return { before, after: [window.__T.isSeen(edge.querySelector('path:not(.marker)')!), window.__T.isSeen(arrow)] };
  });
  expect(seen).toEqual({ before: [false, false], after: [true, true] });
});

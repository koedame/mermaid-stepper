import type { Page } from '@playwright/test';
import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';

/*
 * The mistakes in naming a part or using an event, found for a step added with `push` as for the same line
 * in a script: the same kind and the same message, each time the diagram is read with its drawing.
 */

interface Case {
  name: string;
  /** The diagram, without any script. */
  source: string[];
  /** Script lines before the lines under test (a step that hides a part, say). */
  preface?: string[];
  /** The events under test, each in a step of its own. */
  lines: string[];
  /** The kinds of mistake they make, in order. */
  kinds: string[];
}

const CASES: Case[] = [
  {
    name: 'a text no part shows, a text two parts show and a number past the last (a journey)',
    source: ['journey', '  section A', '    Make tea: 5: Me', '    Make tea: 3: Me', '    Drink: 4: Me'],
    lines: ['focus "Make coffee"', 'focus "Make tea"', 'focus #4'],
    kinds: ['unknown-text', 'ambiguous-text', 'unknown-number'],
  },
  {
    name: 'a text two parts show and a number past the last (a mind map)',
    source: ['mindmap', '  top', '    a[Same]', '    b[Same]'],
    lines: ['focus "Same"', 'focus #9'],
    kinds: ['ambiguous-text', 'unknown-number'],
  },
  {
    name: '#n in a Cynefin diagram, which has no IDs',
    source: ['cynefin-beta', '  complex', '    "x"'],
    lines: ['focus #1'],
    kinds: ['unsupported-name'],
  },
  {
    name: '#n in a treemap, which has no IDs',
    source: ['treemap-beta', '"S"', '    "a": 1'],
    lines: ['focus #1'],
    kinds: ['unsupported-name'],
  },
  {
    name: '#n in a Venn diagram, where it is an ID that no set has',
    source: ['venn-beta', '  set A', '  set B'],
    lines: ['focus #1'],
    kinds: ['unknown-node'],
  },
  {
    name: 'a word without quotes in a packet diagram, which has no IDs',
    source: ['packet-beta', '  0-15: "Same"', '  16-31: "Data"'],
    lines: ['focus Data'],
    kinds: ['unsupported-name'],
  },
  {
    name: 'items and busy in a radar chart, which cannot use them',
    source: ['radar-beta', '  axis a, b, c', '  curve x{1, 2, 3}'],
    lines: ['A at x', 'busy x'],
    kinds: ['unsupported-event', 'unsupported-event'],
  },
  {
    name: 'busy in a sequence diagram, which cannot use it',
    source: ['sequenceDiagram', '  A->>B: hi'],
    lines: ['busy A'],
    kinds: ['unsupported-event'],
  },
  {
    name: 'hiding the background of a quadrant chart',
    source: ['quadrantChart', '  quadrant-2 "Do now"', '  A: [0.2, 0.8]'],
    lines: ['hide "Do now"'],
    kinds: ['unsupported-event'],
  },
  {
    name: 'showing a node in a subgraph that is hidden at that step',
    source: ['flowchart LR', '  x[Out] --> a', '  subgraph box[The box]', '    a[In one] --> b[In two]', '  end'],
    preface: ['  %% @step Hide the box', '  %% @do hide box'],
    lines: ['show a'],
    kinds: ['hidden-part'],
  },
];

const open = async (page: Page, site: { open(html: string): Promise<void> }, source: string) => {
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false, deterministicIds: true, handDrawnSeed: 1 }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
};
const mistakes = (page: Page) => page.evaluate(() => window.mermaidStepper.players[0]!.errors.map((e) => [e.kind, e.message]));

for (const c of CASES) {
  test(`when a step added with push has ${c.name}, the mistake is the same as in a script line, and the step is added`, async ({ page, site }) => {
    const start = ['  %% @step Start', ...(c.preface ?? [])];
    const written = [...c.source, ...start, ...c.lines.flatMap((l, k) => [`  %% @step Pushed ${k + 1}`, `  %% @do ${l}`])].join('\n');
    await open(page, site, written);
    const inScript = await mistakes(page);
    expect(inScript.map(([kind]) => kind)).toEqual(c.kinds);

    await open(page, site, [...c.source, ...start].join('\n'));
    expect(await mistakes(page)).toEqual([]);
    const total = await page.evaluate(() => window.mermaidStepper.players[0]!.state.total);
    await page.evaluate((lines) => {
      const p = window.mermaidStepper.players[0]!;
      lines.forEach((l, k) => p.push({ name: `Pushed ${k + 1}`, do: [l] }));
    }, c.lines);
    expect(await mistakes(page)).toEqual(inScript);
    expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.total)).toBe(total + c.lines.length);
    expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind))).toEqual(c.kinds);
  });
}

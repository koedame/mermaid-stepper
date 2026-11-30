import type { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { scriptPage } from './support/pages';
import { DIAGRAM_POINTS, EDGE_POINTS } from '../../src/diagram/read.js';

/*
 * How the time the library takes to read a drawing grows with what the source writes: many
 * statements of one kind, or a large value in its settings. Each source is drawn by Mermaid at a
 * small and a large size, and the library is attached to each, or reads its parts alone where
 * attaching its many parts takes long whatever the reader does (Mermaid's own drawing left out):
 * its time may grow at most twice as fast as the size, so that a reading that takes the square of
 * the size fails on any machine. Where the size should not matter at all (a setting), the limit is
 * twice the time at the small size.
 */

/** Has Mermaid draw each `[id, source]` into a `div` of that id. The sources are handed to the page as arguments, not written into its script. */
const drawAll = async (page: Page, drawings: [string, string][]) => {
  await page.evaluate(async (all) => {
    for (const [id, src] of all) {
      const r = await window.mermaid.render(`${id}-svg`, src);
      document.body.insertAdjacentHTML('beforeend', `<div id="${id}">${r.svg}</div>`);
    }
  }, drawings);
};

interface Case {
  what: string;
  /** The source at size `n`, with a script. */
  make: (n: number) => string;
  /** The source Mermaid draws, when it is not the one the library is given. */
  drawn?: (n: number) => string;
  sizes: [number, number];
  /** How many times the time may grow; twice the ratio of the sizes when not given. */
  limit?: number;
  /** Time reading the parts alone, for a drawing whose many parts take long to attach whatever the reader does. */
  reading?: boolean;
}

const step = (target: string) => `  %% @step s\n  %% @do focus ${target}`;

/** A Wardley map of `n` components spread over the map, each linked to the next with a label, and `more` lines. */
const wardley = (n: number, more: string[]) => [
  'wardley-beta',
  ...Array.from({ length: n }, (_, i) => `component c${i} [${(0.05 + (0.9 * ((i * 37) % n)) / n).toFixed(3)}, ${(0.05 + (0.9 * i) / n).toFixed(3)}]`),
  ...Array.from({ length: n - 1 }, (_, i) => `c${i}+'l${i}'>c${i + 1}`),
  ...more,
  step('"c0"'),
].join('\n');

const CASES: Case[] = [
  {
    what: 'a packet diagram puts many fields in one row (a row of 100,000 bits)',
    make: (n) => ['---', 'config:', '  packet:', '    bitsPerRow: 100000', '---', 'packet-beta', ...Array.from({ length: n }, () => '  +1: "a"'), step('#1')].join('\n'),
    sizes: [250, 1500],
  },
  {
    what: 'a packet diagram without bit numbers has rows of many bits',
    make: (n) => ['---', 'config:', '  packet:', '    showBits: false', `    bitsPerRow: ${n}`, '---', 'packet-beta', `  0-${10 * n - 1}: "x"`, step('#1')].join('\n'),
    sizes: [1000, 1000000],
    limit: 2,
  },
  {
    what: 'an XY chart has a line with a label on every point',
    make: (n) => ['xychart-beta', `  line [${Array.from({ length: n }, () => '1 "a"').join(',')}]`, step('#1')].join('\n'),
    sizes: [1000, 7000],
    reading: true,
  },
  {
    what: 'an Ishikawa diagram has a cause with many sub-causes',
    make: (n) => ['ishikawa', ' E', '  C', ...Array.from({ length: n }, () => '   s'), step('#1')].join('\n'),
    sizes: [1000, 8000],
    reading: true,
  },
  {
    what: 'a quadrant chart has many points of the same text at the same place',
    make: (n) => ['quadrantChart', ...Array.from({ length: n }, () => 'p:[0.5,0.5]'), step('"p"')].join('\n'),
    sizes: [500, 4000],
    reading: true,
  },
  {
    what: 'a Wardley map has many labelled links, and one with an empty label',
    make: (n) => ['wardley-beta', 'component a [0.10, 0.10]', 'component b [0.90, 0.90]', "a+''>b", ...Array.from({ length: n }, () => "a+'x'>b"), step('"a"')].join('\n'),
    sizes: [100, 800],
  },
  {
    what: 'a Wardley map has many labelled links, and its drawing a link more than the source it is given',
    make: (n) => wardley(n, []),
    drawn: (n) => wardley(n, ['c0->c2']),
    sizes: [100, 800],
  },
  {
    what: 'a sequence diagram has an alt with many else branches, and an item rides its last message',
    make: (n) => ['sequenceDiagram', '  A->>B: go', '  alt first', '  B->>A: x', ...Array.from({ length: n }, (_, i) => `  else b${i}\n  B->>A: y${i}`), '  end', '  %% @step s', `  %% @do P -> #${n + 2}`].join('\n'),
    sizes: [100, 800],
  },
  {
    what: 'a sequence diagram has many activations of one participant, and an item rides a message to it',
    make: (n) => ['sequenceDiagram', ...Array.from({ length: n }, () => '  A->>+B: go\n  B-->>-A: back'), '  %% @step s', '  %% @do P -> #1'].join('\n'),
    sizes: [100, 800],
  },
  {
    what: 'a sequence diagram has many frames one after another, and an item rides a message in the last',
    make: (n) => ['sequenceDiagram', ...Array.from({ length: n }, (_, i) => `  loop l${i}\n  A->>B: m${i}\n  end`), '  %% @step s', `  %% @do P -> #${n}`].join('\n'),
    sizes: [100, 800],
  },
];

for (const { what, make, drawn = make, sizes, limit, reading } of CASES) {
  test(`when ${what}, the time to read it grows no faster than the source`, async ({ page, site }) => {
    test.setTimeout(240_000);
    const [small, large] = sizes;
    // Drawn without the library, so that nothing attaches before the library is timed attaching it.
    const plain = (n: number) => drawn(n).split('\n').filter((l) => !/^\s*%%\s*@/.test(l)).join('\n');
    await site.open(scriptPage({
      diagrams: [],
      harness: true,
      init: { startOnLoad: false, maxTextSize: 1_000_000, maxEdges: 10_000 },
    }));
    await drawAll(page, [['few', plain(small)], ['many', plain(large)]]);
    const cost = (target: string, src: string) => page.evaluate(({ target, src, reading }) => {
      if (!reading) return window.__T.attachCost(target, src);
      return { ...window.__T.readCost(target, src), errors: [] };
    }, { target, src, reading: reading === true });
    const few = await cost('#few', make(small));
    const many = await cost('#many', make(large));
    const most = limit ?? 2 * (large / small);
    const ratio = (many.ms + 20) / (few.ms + 20);
    const said = `${few.ms.toFixed(1)} ms at ${small}, ${many.ms.toFixed(1)} ms at ${large}: ${ratio.toFixed(1)} times, at most ${most}`;
    test.info().annotations.push({ type: 'attach', description: said });
    expect([few.errors, many.errors]).toEqual([[], []]);
    expect([few.parts > 0, many.parts > 0], 'both drawings are read').toEqual([true, true]);
    expect(ratio, said).toBeLessThanOrEqual(most);
  });
}

/** Drawings with so many lines that the points along them, read as for a few, would pass the diagram's limit. */
const MANY_LINES: { what: string; source: string; lines: number }[] = [
  {
    what: 'a Cynefin diagram with 1,600 transitions',
    source: ['cynefin-beta', '  complex', '    "a"', '  clear', '    "b"', ...Array.from({ length: 1600 }, (_, i) => (i % 2 ? '  clear --> complex' : '  complex --> clear'))].join('\n'),
    lines: 1600,
  },
  {
    what: 'a Wardley map with 1,300 links',
    source: ['wardley-beta', 'component a [0.10, 0.10]', 'component b [0.90, 0.90]', ...Array.from({ length: 1300 }, () => 'a -> b')].join('\n'),
    lines: 1300,
  },
];

test(`when a drawing has so many lines that reading as many points along each as along a few would pass ${DIAGRAM_POINTS.toLocaleString('en-US')} (a Cynefin diagram, a Wardley map), attaching reads only their ends, and all of them are followed by at most that many points`, async ({ page, site }) => {
  test.setTimeout(240_000);
  await site.open(scriptPage({
    diagrams: [],
    harness: true,
    init: { startOnLoad: false, maxTextSize: 1_000_000, maxEdges: 10_000 },
  }));
  await drawAll(page, MANY_LINES.map((m, k) => [`m${k}`, m.source]));
  const read = await page.evaluate((cases) => cases.map(({ source }, k) => {
    const scripted = `${source}\n%% @step s\n%% @do focus #1`;
    return { attach: window.__T.attachCost(`#m${k}`, scripted).points, ...window.__T.edgePoints(`#m${k}`, scripted) };
  }), MANY_LINES);
  for (const [k, { what, lines }] of MANY_LINES.entries()) {
    const r = read[k] as { attach: number; edges: number; points: number };
    test.info().annotations.push({ type: 'points', description: `${what}: ${r.attach} read while attaching, ${r.points} along all ${r.edges} lines` });
    expect(r.edges, what).toBe(lines);
    expect(r.attach, `${what}: points read while attaching`).toBeLessThanOrEqual(2 * lines);
    expect(r.points, `${what}: points along all the lines`).toBeLessThanOrEqual(DIAGRAM_POINTS);
  }
});

/** A flowchart whose edges Mermaid draws millions of units long (across a long label in a huge font): `across` edges go from A to C past B. */
const longEdges = (across: number) =>
  `flowchart LR\n  A --> B["${'x'.repeat(1000)}"] --> C\n${'  A --> C\n'.repeat(across)}  style B font-size:10000px`;

const LONG_EDGES: { what: string; source: string; edges: number; most: number; least: number }[] = [
  { what: 'a flowchart of three edges that are millions of units long', source: longEdges(1), edges: 3, most: 3 * EDGE_POINTS, least: 2 * EDGE_POINTS },
  { what: 'a flowchart of 602 edges, 601 of them millions of units long', source: longEdges(600), edges: 602, most: DIAGRAM_POINTS, least: DIAGRAM_POINTS / 2 },
];

test(`when the edges of a flowchart are millions of units long, at most ${EDGE_POINTS} points are read along each, and when they are many, at most ${DIAGRAM_POINTS.toLocaleString('en-US')} along all of them`, async ({ page, site }) => {
  test.setTimeout(240_000);
  await site.open(scriptPage({
    diagrams: [],
    harness: true,
    init: { startOnLoad: false, maxTextSize: 1_000_000, maxEdges: 10_000 },
  }));
  await drawAll(page, LONG_EDGES.map((m, k) => [`m${k}`, m.source]));
  const read = await page.evaluate((cases) => cases.map(({ source }, k) => window.__T.edgePoints(`#m${k}`, `${source}\n  %% @step s\n  %% @do focus A`)), LONG_EDGES);
  for (const [k, { what, edges, most, least }] of LONG_EDGES.entries()) {
    const r = read[k] as { edges: number; points: number };
    test.info().annotations.push({ type: 'points', description: `${what}: ${r.points} along ${r.edges} edges` });
    expect(r.edges, what).toBe(edges);
    expect(r.points, `${what}: points along all the edges`).toBeLessThanOrEqual(most);
    // The points are read to the limit, so the limit is what holds them back.
    expect(r.points, `${what}: points along all the edges`).toBeGreaterThanOrEqual(least);
  }
});

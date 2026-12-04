import type { Page } from '@playwright/test';
import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';
import { kindExample, withoutScript } from './support/examples';
import { growthOf } from '../support/growth';
import type { PartSeen, TextShown } from './support/harness';

/*
 * The kinds that show values and regions, played: what can be seen and what is outlined at each
 * step of their examples, how parts are named, what cannot be used in them, and that the drawing
 * stays Mermaid's own.
 */

const EXAMPLES = ['pie', 'xychart', 'quadrant', 'radar', 'packet', 'venn', 'cynefin', 'sankey', 'treemap'] as const;

const open = async (page: Page, site: { open(html: string): Promise<void> }, sources: string | string[], addOn: AddOn = 'sync') => {
  await site.open(scriptPage({ diagrams: Array.isArray(sources) ? sources : [sources], addOn, harness: true, init: { startOnLoad: false, deterministicIds: true, handDrawnSeed: 1 }, script: 'mermaid.run().then(() => { window.done = true; }, (e) => { window.failure = String(e); window.done = true; });' }));
  await waitForDone(page);
};
const seen = (page: Page) => page.evaluate(() => window.__T.partsSeen('#d1'));
const at = (page: Page, step: number, t = 1) => page.evaluate(([s, p]) => window.mermaidStepper.players[0]!.goto(s!, p), [step, t]);
const keys = (parts: Record<string, PartSeen>, test: (p: PartSeen) => boolean) => Object.values(parts).filter(test).map((p) => p.key).sort();
const errors = (page: Page, id = 'd1') => page.evaluate((i) => window.__T.shownErrors(i).map((e) => [e.kind, e.line, e.text]), id);
/** How each text of the drawing is shown, read from the page (not by the library), and those shown in a way. */
const texts = (page: Page) => page.evaluate(() => window.__T.drawnTexts('#d1'));
const textsShown = (page: Page, how: TextShown) => page.evaluate((h) => window.__T.textsShown('#d1', h), how);
/** The texts of the parts with these keys, and other texts, sorted. */
const textsOf = (parts: Record<string, PartSeen>, keys: string[], more: string[] = []) => [...keys.map((k) => parts[k]?.text).filter((t): t is string => !!t), ...more].sort();
/** Which of the elements a selector finds in the drawing (outside the overlay) the page does not show, by their place among them, from 1. */
const hiddenElements = (page: Page, selector: string) => page.evaluate((sel) => Array.from(document.querySelectorAll(`#d1 svg ${sel}`)).filter((e) => !e.closest('.ms-overlay')).flatMap((e, k) => (getComputedStyle(e).visibility === 'hidden' ? [k + 1] : [])), selector);

/**
 * For each example: the parts that are hidden, and those outlined, after each step; with the
 * texts hidden with them that are not their names (the value of a treemap's leaf), and, for parts
 * that show no text (the flows of a Sankey diagram), the elements the page must not show.
 */
interface Want { hidden: string[]; outlined: string[]; more?: string[]; elements?: [string, number[]] }
const STEPS: Record<(typeof EXAMPLES)[number], Want[]> = {
  pie: [
    { hidden: [], outlined: [] },
    { hidden: [], outlined: ['slice:1'] },
    { hidden: [], outlined: ['slice:2', 'slice:3'] },
    { hidden: [], outlined: ['slice:1', 'slice:2', 'slice:3'] },
    { hidden: [], outlined: ['slice:4', 'slice:5'] },
  ],
  xychart: [
    { hidden: ['column:4', 'column:5', 'column:6'], outlined: [] },
    { hidden: ['column:4', 'column:5', 'column:6'], outlined: ['column:1', 'column:2'] },
    { hidden: ['column:4', 'column:5', 'column:6'], outlined: ['column:3'] },
    { hidden: [], outlined: ['column:4', 'column:5', 'column:6'] },
  ],
  quadrant: [
    { hidden: [], outlined: [] },
    { hidden: [], outlined: ['quadrant:2'] },
    { hidden: [], outlined: ['point:2'] },
    // The point the item leaves is hidden in the same step: its outline goes with it.
    { hidden: ['point:2'], outlined: ['quadrant:2'] },
  ],
  radar: [
    { hidden: ['curve:2'], outlined: [] },
    { hidden: ['curve:2'], outlined: ['curve:1'] },
    { hidden: [], outlined: ['curve:2'] },
    { hidden: [], outlined: ['axis:2'] },
    { hidden: [], outlined: ['axis:3'] },
  ],
  packet: [
    { hidden: [], outlined: [] },
    { hidden: [], outlined: ['field:1', 'field:2'] },
    { hidden: [], outlined: ['field:3', 'field:4'] },
    { hidden: [], outlined: ['field:8'] },
    { hidden: [], outlined: ['field:9'] },
  ],
  venn: [
    { hidden: ['overlap:2', 'set:3'], outlined: [] },
    { hidden: ['overlap:2', 'set:3'], outlined: ['set:1'] },
    { hidden: ['overlap:2', 'set:3'], outlined: ['overlap:1', 'set:1'] },
    { hidden: [], outlined: ['set:3'] },
    { hidden: [], outlined: ['overlap:1', 'overlap:2'] },
  ],
  cynefin: [
    { hidden: ['item:4'], outlined: [] },
    { hidden: ['item:4'], outlined: ['domain:3', 'item:1'] },
    { hidden: ['item:4'], outlined: ['domain:1', 'domain:3', 'item:2'] },
    { hidden: ['item:4'], outlined: ['domain:1', 'domain:2', 'item:3'] },
    { hidden: [], outlined: ['domain:2', 'domain:4', 'item:4'] },
  ],
  sankey: [
    { hidden: ['flow:3', 'flow:4', 'flow:5', 'flow:6'], outlined: [], elements: ['g.link', [3, 4, 5, 6]] },
    { hidden: ['flow:3', 'flow:4', 'flow:5', 'flow:6'], outlined: ['flow:1', 'flow:2', 'node:1', 'node:2'], elements: ['g.link', [3, 4, 5, 6]] },
    { hidden: ['flow:3', 'flow:5', 'flow:6'], outlined: ['flow:4', 'node:2', 'node:5'], elements: ['g.link', [3, 5, 6]] },
    { hidden: ['flow:5', 'flow:6'], outlined: ['flow:3'], elements: ['g.link', [5, 6]] },
    { hidden: [], outlined: ['flow:5', 'flow:6'], elements: ['g.link', []] },
  ],
  treemap: [
    { hidden: [], outlined: [] },
    { hidden: [], outlined: ['section:2'] },
    { hidden: [], outlined: ['leaf:4'] },
    { hidden: ['leaf:3'], outlined: [], more: ['90'] },
    { hidden: ['leaf:3'], outlined: ['leaf:6'], more: ['90'] },
  ],
};

for (const name of EXAMPLES) {
  test(`when the ${name} example is shown step by step, the parts it hides cannot be seen, the parts it lights are outlined inside the drawing around their own shapes, and the rest can be seen`, async ({ page, site }) => {
    await open(page, site, kindExample(name));
    expect(await errors(page)).toEqual([]);
    for (const [step, want] of STEPS[name].entries()) {
      await at(page, step);
      const parts = await seen(page);
      // The texts of the parts it hides are hidden, and every other text is shown, as the page shows them.
      expect(await textsShown(page, 'hidden'), `step ${step}: hidden`).toEqual(textsOf(parts, want.hidden, want.more));
      expect(Object.entries(await texts(page)).filter(([, s]) => s !== 'hidden' && s !== 'shown'), `step ${step}: neither hidden nor shown`).toEqual([]);
      if (want.elements) expect(await hiddenElements(page, want.elements[0]), `step ${step}: ${want.elements[0]} hidden`).toEqual(want.elements[1]);
      // The shapes without text (wedges, bars, bands) are hidden and shown with the texts they go with.
      expect(await page.evaluate(() => window.__T.shapesApart('#d1')), `step ${step}: shapes`).toEqual([]);
      expect(keys(parts, (p) => p.outlined), `step ${step}: outlined`).toEqual(want.outlined);
      expect(await page.evaluate(() => document.querySelectorAll('#d1 .ms-outline:not([display="none"])').length), `step ${step}: outlines drawn`).toBe(want.outlined.length);
      for (const p of Object.values(parts).filter((x) => x.outlined)) expect(p.inside, `step ${step}: ${p.key} is inside the drawing`).toBe(true);
    }
    await page.evaluate(() => window.mermaidStepper.players[0]!.view('mermaid'));
    expect(Object.entries(await texts(page)).filter(([, s]) => s !== 'shown'), 'Mermaid view: every text is shown').toEqual([]);
    if (STEPS[name][0]?.elements) expect(await hiddenElements(page, STEPS[name][0].elements[0]), 'Mermaid view: every element is shown').toEqual([]);
    expect(keys(await seen(page), (p) => p.outlined), 'Mermaid view: nothing is outlined').toEqual([]);
  });
}

test('when a part is lit, its outline follows its own shape: a wedge of a pie, a curve of a radar chart, the lens of an overlap, the blocks of a field across two rows, the two edges of a flow', async ({ page, site }) => {
  const sources = [
    ['pie', '  "A" : 30', '  "B" : 70', '  %% @step s', '  %% @do focus #1'],
    ['radar-beta', '  axis a, b, c', '  curve x{1, 2, 3}', '  %% @step s', '  %% @do focus x'],
    ['venn-beta', '  set A', '  set B', '  union A,B["Both"]', '  %% @step s', '  %% @do focus "Both"'],
    ['packet-beta', '  0-23: "Head"', '  24-47: "Across"', '  %% @step s', '  %% @do focus #2'],
    ['sankey-beta', 'a,b,10', 'a,c,5', '  %% @step s', '  %% @do focus #1'],
  ].map((l) => l.join('\n'));
  await open(page, site, sources);
  const shapes = await page.evaluate(() => [1, 2, 3, 4, 5].map((i) => {
    window.mermaidStepper.players[i - 1]!.goto(1);
    const g = document.querySelector(`#d${i} .ms-outline:not([display="none"])`);
    // Each shape is copied twice (a line in the colour of the surface under one in the item's colour).
    // A band (a flow) is drawn wider than itself with the band masked out.
    return Array.from(g?.querySelectorAll('.ms-trace') ?? []).map((s) => s.localName + (s.getAttribute('d')?.includes('A') ? ' (arcs)' : '') + (s.hasAttribute('mask') ? ' (band)' : ''));
  }));
  expect(shapes).toEqual([['path (arcs)', 'rect'], ['path'], ['path (arcs)'], ['rect', 'rect'], ['path (band)']]);
  const band = await page.evaluate(() => {
    const trace = document.querySelector('#d5 .ms-outline:not([display="none"]) .ms-trace') as SVGPathElement;
    const flow = document.querySelector('#d5 g.link path') as SVGPathElement;
    return [parseFloat(trace.style.strokeWidth), parseFloat(flow.getAttribute('stroke-width') ?? '0')];
  });
  expect(band[0]).toBeGreaterThan(band[1]!);
  // A lit wedge keeps the colour it shows: only its outline is drawn over it.
  const fill = await page.evaluate(() => getComputedStyle(document.querySelector('#d1 path.pieCircle') as Element).fill);
  await open(page, site, sources[0]!, 'none');
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('#d1 path.pieCircle') as Element).fill)).toBe(fill);
});

test('when a script names a part of these kinds by a word without quotes where they have no IDs, by a text no part shows, by a text two parts show, or by a number past the last, the event is dropped with the mistake that says so', async ({ page, site }) => {
  const source = ['packet-beta', '  0-15: "Same"', '  16-31: "Same"', '  32-63: "Data"', '  %% @step s', '  %% @do focus Data', '  %% @do focus "Body"', '  %% @do focus "Same"', '  %% @do focus #4', '  %% @do focus "Data" #1..#9'].join('\n');
  await open(page, site, source);
  expect(await errors(page)).toEqual([
    ['unsupported-name', 6, 'Line 6: @do focus Data: "Data" is read as an ID, and the parts of a packet diagram have none: write it in quotes ("Data") or by its number (#1)'],
    ['unknown-text', 7, 'Line 7: @do focus: "Body": no part of this diagram shows that text; quote the text as it is drawn (case counts; spaces between words count as one)'],
    ['ambiguous-text', 8, 'Line 8: @do focus: "Same" is the text of 2 fields (#1 and #2): name the one you mean by its number'],
    ['unknown-number', 9, 'Line 9: @do focus: "#4" is past the last field: this diagram has 3 fields'],
  ]);
  await at(page, 1);
  expect(keys(await seen(page), (p) => p.outlined)).toEqual(['field:1', 'field:2', 'field:3']);
});

test('when a text in quotes is shown by an axis and a curve of a radar chart, it is ambiguous-text, and the message lists both; their IDs name them apart', async ({ page, site }) => {
  const source = ['radar-beta', '  axis a["Same"], b["B"], c["C"]', '  curve s["Same"]{1, 2, 3}', '  %% @step s', '  %% @do focus "Same"', '  %% @step t', '  %% @do focus a s'].join('\n');
  await open(page, site, source);
  expect(await errors(page)).toEqual([
    ['ambiguous-text', 5, 'Line 5: @do focus: "Same" is the text of 2 parts (the axis "a" and curve #1): name the one you mean by its number or its ID, or give it another text in Mermaid'],
  ]);
  await at(page, 2);
  expect(keys(await seen(page), (p) => p.outlined)).toEqual(['axis:1', 'curve:1']);
});

test('when a pie, XY, radar, packet or treemap script uses items or busy, each such line is unsupported-event, says why, and the diagram still plays its other steps', async ({ page, site }) => {
  const sources = [
    ['pie', '  "A" : 1', '  "B" : 2', '  %% @item P', '  %% @step s', '  %% @do P "A" -> "B"', '  %% @do busy "A"', '  %% @do focus "A"'],
    ['xychart-beta', '  x-axis [a, b]', '  bar [1, 2]', '  %% @cap #1 2', '  %% @step s', '  %% @do P at #1', '  %% @do focus #2'],
    ['treemap-beta', '"S"', '    "a": 1', '  %% @step s', '  %% @do busy "a" 2', '  %% @do focus "a"'],
  ].map((l) => l.join('\n'));
  await open(page, site, sources);
  expect(await errors(page, 'd1')).toEqual([
    ['unsupported-event', 4, 'Line 4: @item: items cannot be used in a pie chart; light its slices with focus, or bring them in with show'],
    ['unsupported-event', 6, 'Line 6: @do P "A" -> "B": items cannot be used in a pie chart; light its slices with focus, or bring them in with show'],
    ['unsupported-event', 7, 'Line 7: @do busy "A": "busy" cannot be used in a pie chart: its slices are shares of a whole, where no work is done'],
  ]);
  expect(await errors(page, 'd2')).toEqual([
    ['unsupported-event', 4, 'Line 4: @cap: items cannot be used in an XY chart; light its columns with focus, or bring them in with show'],
    ['unsupported-event', 6, 'Line 6: @do P at #1: items cannot be used in an XY chart; light its columns with focus, or bring them in with show'],
  ]);
  expect(await errors(page, 'd3')).toEqual([
    ['unsupported-event', 5, 'Line 5: @do busy "a" 2: "busy" cannot be used in a treemap: its sections are shares of a whole, where no work is done'],
  ]);
  expect(await page.evaluate(() => window.mermaidStepper.players.map((p) => p.state.total))).toEqual([1, 1, 1]);
});

test('when a quadrant or a Cynefin domain is shown or hidden, it is unsupported-event: it is the background of the chart; it can still be lit, and items can go there', async ({ page, site }) => {
  const sources = [
    ['quadrantChart', '  quadrant-2 Do now', '  A: [0.2, 0.8]', '  %% @step s', '  %% @do X "A" -> "Do now"', '  %% @do focus "Do now"'],
    ['quadrantChart', '  quadrant-2 Do now', '  A: [0.2, 0.8]', '  %% @step s', '  %% @do hide "Do now"'],
    ['cynefin-beta', '  complex', '    "Probe"', '  %% @hide "Complex"', '  %% @step s', '  %% @do hide "Complex" "Probe"'],
  ].map((l) => l.join('\n'));
  await open(page, site, sources);
  expect(await errors(page, 'd1')).toEqual([]);
  expect(await errors(page, 'd2')).toEqual([
    ['unsupported-event', 5, 'Line 5: @do hide: "Do now" cannot be shown or hidden: the quadrants of a quadrant chart are its background'],
  ]);
  expect(await errors(page, 'd3')).toEqual([
    ['unsupported-event', 4, 'Line 4: @hide: "Complex" cannot be shown or hidden: the domains of a Cynefin diagram are its background'],
    ['unsupported-event', 6, 'Line 6: @do hide: "Complex" cannot be shown or hidden: the domains of a Cynefin diagram are its background'],
  ]);
  await at(page, 1);
  expect(keys(await seen(page), (p) => p.outlined)).toEqual(['point:1', 'quadrant:2']);
  expect(await page.evaluate(() => window.__T.itemNodes('#d1'))).toEqual({ X: '@quadrant:2' });
});

test('when a column of an XY chart has nothing drawn of its own (a line over numbers on both axes), showing or hiding it is unsupported-event, which says so; a column with a bar is hidden', async ({ page, site }) => {
  const sources = [
    ['xychart-beta', '  x-axis 0 --> 10', '  y-axis 0 --> 10', '  line [1, 2, 3]', '  %% @hide #2', '  %% @step s', '  %% @do focus #1'],
    ['xychart-beta', '  x-axis 0 --> 10', '  y-axis 0 --> 10', '  bar [1, 2, 3]', '  line [1, 2, 3]', '  %% @hide #2', '  %% @step s', '  %% @do show #2'],
  ].map((l) => l.join('\n'));
  await open(page, site, sources);
  expect(await errors(page, 'd1')).toEqual([
    ['unsupported-event', 5, 'Line 5: @hide: #2 cannot be shown or hidden: Mermaid draws nothing for it alone: it has no bar, its point is on a line drawn through every column, and its axis names no category there'],
  ]);
  expect(await errors(page, 'd2')).toEqual([]);
  // The bar of the second column is hidden from the start and shown at the step that shows it; the others stay as they are.
  const bars = () => page.evaluate(() => Array.from(document.querySelectorAll('#d2 svg .bar-plot-0 rect')).map((r) => getComputedStyle(r).visibility));
  await page.evaluate(() => window.mermaidStepper.players[1]!.goto(0, 1));
  expect(await bars()).toEqual(['visible', 'hidden', 'visible']);
  await page.evaluate(() => window.mermaidStepper.players[1]!.goto(1, 1));
  expect(await bars()).toEqual(['visible', 'visible', 'visible']);
});

test('when an item goes along a flow of a Sankey diagram, it follows the flow, and the path it takes is drawn on it', async ({ page, site }) => {
  await open(page, site, kindExample('sankey'));
  await at(page, 1, 0.5);
  const { item, flow, drawn } = await page.evaluate(() => {
    const svg = document.querySelector('#d1 svg') as SVGSVGElement;
    const map = window.__T.readDiagram(svg)!;
    const d = svg.querySelector('.ms-line-on:not([display="none"])')?.getAttribute('d') ?? '';
    return {
      item: window.__T.items('#d1')['M']!,
      flow: map.edges.find((e) => e.from === '@node:1' && e.to === '@node:2')!.points,
      drawn: [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as [number, number]),
    };
  });
  expect(item.visible).toBe(true);
  expect(drawn.length).toBeGreaterThan(1);
  const far = await page.evaluate(([pts, line]) => Math.max(...pts.map((p) => window.__T.distanceToPolyline(p, line))), [drawn, flow] as const);
  expect(far).toBeLessThan(1);
  await at(page, 1);
  expect(await page.evaluate(() => window.__T.itemNodes('#d1'))).toEqual({ M: '@node:2' });
});

// The points of a flow are worked out from its curve: one for every 8 of its length, at least 8 and at most 48.
const sankeyOf = (width: number, flows: number) => [
  `---\nconfig:\n  sankey:\n    width: ${width}\n---`,
  'sankey-beta',
  '',
  ...Array.from({ length: flows }, (_, j) => `A${j},B${j},${1 + (j % 5)}`),
  ...Array.from({ length: flows }, (_, j) => `B${j},C${j % 3},${1 + (j % 5)}`),
].join('\n');

for (const [width, name, expected] of [[40, 'narrow', 8], [3000, 'wide', 48]] as const) {
  test(`when a ${name} Sankey diagram is read, each flow has ${expected} points, and the points of all the flows grow in proportion to the number of flows`, async ({ page, site }) => {
    const counts: number[][] = [];
    for (const flows of [4, 16]) {
      await open(page, site, sankeyOf(width, flows));
      counts.push(await page.evaluate(() => window.__T.readDiagram(document.querySelector('#d1 svg') as SVGSVGElement)!.edges.map((e) => e.points.length)));
    }
    expect(counts.map((c) => c.length)).toEqual([8, 32]);
    for (const c of counts) expect(c.every((n) => n >= 8 && n <= 48)).toBe(true);
    // Every flow of the diagram is as short as the fewest points, or as long as the most.
    for (const c of counts) expect(new Set(c)).toEqual(new Set([expected]));
    expect(counts[1]!.reduce((a, b) => a + b, 0)).toBe(4 * counts[0]!.reduce((a, b) => a + b, 0));
  });
}

/** Draws `drawn` without its script, and attaches the library to the drawing with the source `said`. */
const attachOther = async (page: Page, site: { open(html: string): Promise<void> }, drawn: string, said: string) => {
  await site.open(scriptPage({ diagrams: [], harness: true, init: { startOnLoad: false }, script: `mermaid.render('q', ${JSON.stringify(withoutScript(drawn))}).then((r) => { document.body.insertAdjacentHTML('beforeend', '<div id="host">' + r.svg + '</div>'); window.done = true; });` }));
  await waitForDone(page);
  return page.evaluate((source) => {
    const host = document.getElementById('host')!;
    const player = window.mermaidStepper.attach(host, source);
    return { player: player !== null, errors: window.__T.shownErrors('host').map((e) => [e.kind, e.line]) };
  }, said);
};

test('when the points of a quadrant chart are not drawn where its source puts them, it is animated, and only #n cannot be used, as their order is not known', async ({ page, site }) => {
  // The drawing is of another source than the one the script is read with: the points are swapped
  // in the source the library is given.
  const drawn = ['quadrantChart', '  A: [0.2, 0.2]', '  B: [0.8, 0.8]', '  %% @step s', '  %% @do focus #1', '  %% @do focus "B"'].join('\n');
  const said = drawn.replace('A: [0.2, 0.2]', 'A: [0.8, 0.8]').replace('B: [0.8, 0.8]', 'B: [0.2, 0.2]');
  expect(await attachOther(page, site, drawn, said)).toEqual({ player: true, errors: [['number-unavailable', 5]] });
  // The mistake says why, and names the other way to name a point (a quadrant chart has no IDs: its text in quotes).
  expect(await page.evaluate(() => window.__T.shownErrors('host').map((e) => e.text))).toEqual([
    'Line 5: @do focus: "#1" cannot be used: the points Mermaid drew could not be matched with those the source writes, so their order is not known; name the point by its text in quotes',
  ]);
  await at(page, 1);
  expect(Object.values(await page.evaluate(() => window.__T.partsSeen('#host'))).filter((p) => p.outlined).map((p) => p.text)).toEqual(['B']);
});

test('when the parts of a treemap are not those its source writes, so what is in what is not known, it stays static and says it cannot be read', async ({ page, site }) => {
  const drawn = ['treemap-beta', '"S"', '    "a": 1', '    "b": 9', '  %% @step s', '  %% @do focus "a"'].join('\n');
  const said = drawn.replace('"a": 1', '"x": 1');
  expect(await attachOther(page, site, drawn, said)).toEqual({ player: false, errors: [['unreadable-diagram', null]] });
  // The mistake says what did not match, not the reasons a drawing with no parts may have.
  const why = 'the leaf "x" of the source is drawn where Mermaid shows "a"';
  expect(await page.evaluate(() => window.__T.shownErrors('host').map((e) => e.text))).toEqual([`What Mermaid drew could not be matched with the source, because ${why}`]);
  site.expectProblems([`warning: mermaid-stepper: could not match a diagram Mermaid drew with its source, so it stays static: ${why}.`]);
});

test('when a label of these kinds holds HTML, or a text in quotes does, nothing is made of the HTML, and it is matched as text', async ({ page, site }) => {
  const sources = [
    ['pie', '  "<img src=x onerror=window.hacked=1>" : 1', '  "B" : 2', '  %% @step s', '  %% @do focus "<img src=x onerror=window.hacked=1>"'],
    ['sankey-beta', '"<b onmouseover=window.hacked=2>x</b>",B,1', '  %% @step s', '  %% @do focus "<b onmouseover=window.hacked=2>x</b>" "<script>window.hacked=3</script>"'],
  ].map((l) => l.join('\n'));
  await open(page, site, sources);
  expect(await errors(page, 'd1')).toEqual([]);
  expect((await errors(page, 'd2')).map((e) => [e[0], e[1]])).toEqual([['unknown-text', 4]]);
  expect(await page.evaluate(() => [document.querySelectorAll('#d1 img, #d2 b, #d2 script').length, (window as unknown as { hacked?: number }).hacked])).toEqual([0, undefined]);
  await at(page, 1);
  expect(keys(await seen(page), (p) => p.outlined)).toEqual(['slice:1']);
});

test('when each example is drawn by Mermaid without the library, with and without its script lines, the two drawings are the same', async ({ page, site }) => {
  const sources = EXAMPLES.flatMap((n) => [kindExample(n), withoutScript(kindExample(n))]);
  await open(page, site, sources, 'none');
  expect(await page.evaluate(() => (window as unknown as { failure?: string }).failure ?? null)).toBeNull();
  const drawings = await page.evaluate((n) => Array.from({ length: n }, (_, i) => {
    const svg = document.querySelector(`#d${i + 1} svg`);
    // The ids carry the element's id (and a count over the page in a Sankey diagram), and Mermaid
    // draws the boundaries of a Cynefin diagram with a random wobble each time; everything else
    // must be the same.
    return svg ? svg.outerHTML.replaceAll(`mermaid-${i}`, 'mermaid-x').replace(/(<path class="cynefinBoundary" d=")[^"]*/g, '$1').replace(/(node|linearGradient)-\d+/g, '$1-n') : 'not drawn';
  }), sources.length);
  EXAMPLES.forEach((name, i) => {
    expect(drawings[i * 2], `${name} is drawn`).toContain('<svg');
    expect(drawings[i * 2 + 1], `${name}: the script lines do not change the drawing`).toBe(drawings[i * 2]);
  });
});

test('when a diagram of each of these kinds that hides and lights parts is destroyed, its SVG is again the one Mermaid drew', async ({ page, site }) => {
  // Eighteen pages: one with the library and one without for each kind.
  test.setTimeout(180_000);
  for (const name of EXAMPLES) {
    await open(page, site, kindExample(name), 'none');
    const drawn = await page.evaluate(() => (document.querySelector('#d1 svg') as SVGSVGElement).outerHTML);
    await open(page, site, kindExample(name));
    await page.evaluate(() => {
      const p = window.mermaidStepper.players[0]!;
      p.goto(1, 0.5);
      p.goto(2, 0.1);
      p.destroy();
    });
    expect(await page.evaluate(() => (document.querySelector('#d1 svg') as SVGSVGElement).outerHTML), name).toBe(drawn);
  }
});

test('when the kinds that Mermaid draws the same with the hand-drawn look are drawn with it, their drawings are those of the usual look, and they are animated as usual', async ({ page, site }) => {
  const kinds = EXAMPLES.filter((n) => n !== 'venn');
  const drawings = async (look: string | null) => {
    await open(page, site, kinds.map((n) => (look ? `---\nconfig:\n  look: ${look}\n---\n${kindExample(n)}` : kindExample(n))), 'none');
    // The ids carry the element's id, a Sankey diagram counts them over the page, and a Cynefin diagram's boundaries wobble at random.
    return page.evaluate((n) => Array.from({ length: n }, (_, i) => (document.querySelector(`#d${i + 1} svg`)?.outerHTML ?? '').replaceAll(`mermaid-${i}`, 'mermaid-x').replace(/(<path class="cynefinBoundary" d=")[^"]*/g, '$1').replace(/(node|linearGradient)-\d+/g, '$1-n')), kinds.length);
  };
  const usual = await drawings(null);
  const hand = await drawings('handDrawn');
  kinds.forEach((n, i) => expect(hand[i], n).toBe(usual[i]));
  await open(page, site, kinds.map((n) => `---\nconfig:\n  look: handDrawn\n---\n${kindExample(n)}`));
  for (const [i, n] of kinds.entries()) expect(await errors(page, `d${i + 1}`), n).toEqual([]);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(kinds.length);
});

test('when a Venn diagram with a script uses the hand-drawn look, whose circles are sketches, it stays exactly as Mermaid draws it, and one unreadable-diagram mistake is listed that names the hand-drawn look', async ({ page, site }) => {
  const source = `---\nconfig:\n  look: handDrawn\n---\n${kindExample('venn')}`;
  await open(page, site, source, 'none');
  const without = await page.evaluate(() => document.querySelector('#d1 svg')?.outerHTML ?? null);
  await open(page, site, source);
  expect(await page.evaluate(() => document.querySelector('#d1 svg')?.outerHTML ?? null)).toBe(without);
  const shown = await page.evaluate(() => window.__T.shownErrors('d1'));
  expect(shown.map((e) => e.kind)).toEqual(['unreadable-diagram']);
  expect(shown[0]!.text).toContain('the hand-drawn look (look: handDrawn), which is not supported');
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
  site.expectProblems([expect.stringMatching(/^warning: mermaid-stepper: could not match a diagram Mermaid drew with its source, so it stays static: [^]*hand-drawn look/)]);
});

/**
 * For each kind, a source of about `n` elements a reader goes through (made at 50 and at 500), the
 * part a script lights in it, and how many parts it has at least.
 */
const LARGE: Record<string, { source: (n: number) => string; target: string; parts: (n: number) => number }> = {
  pie: { source: (n) => ['pie', ...Array.from({ length: n }, (_, i) => `  "Section ${i + 1}" : ${1 + (i % 7)}`)].join('\n'), target: '#1', parts: (n) => n },
  xychart: { source: (n) => ['xychart-beta', `  x-axis [${Array.from({ length: n }, (_, i) => `c${i + 1}`).join(', ')}]`, `  bar [${Array.from({ length: n }, (_, i) => 1 + (i % 9)).join(', ')}]`].join('\n'), target: '#1', parts: (n) => n },
  quadrantChart: { source: (n) => ['quadrantChart', ...Array.from({ length: n - 4 }, (_, i) => `  P${i + 1}: [${((i * 37) % 100) / 100}, ${((i * 61) % 100) / 100}]`)].join('\n'), target: '#1', parts: (n) => n },
  radar: { source: (n) => ['radar-beta', `  axis ${Array.from({ length: 10 }, (_, i) => `a${i}["Axis ${i + 1}"]`).join(', ')}`, ...Array.from({ length: Math.round(n / 2) - 5 }, (_, k) => `  curve c${k}["Curve ${k + 1}"]{${Array.from({ length: 10 }, (_, i) => 1 + ((i + k) % 9)).join(', ')}}`)].join('\n'), target: '#1', parts: (n) => Math.round(n / 2) + 5 },
  packet: { source: (n) => ['packet-beta', ...Array.from({ length: n }, (_, i) => `  +${1 + (i % 5) * 3}: "Field ${i + 1}"`)].join('\n'), target: '#1', parts: (n) => n },
  // The many elements of a Venn diagram are its text items, which go with the areas they are in.
  venn: { source: (n) => { const items = Math.round(n / 9); return ['venn-beta', ...[1, 2, 3, 4, 5].flatMap((s) => [`  set S${s}`, ...Array.from({ length: items }, (_, i) => `    text s${s}i${i}["S${s} item ${i}"]`)]), ...[1, 2, 3, 4].flatMap((s) => [`  union S${s},S${s + 1}`, ...Array.from({ length: items }, (_, i) => `    text u${s}i${i}["Both ${s} item ${i}"]`)])].join('\n'); }, target: 'S1', parts: () => 9 },
  cynefin: { source: (n) => ['cynefin-beta', ...['complex', 'complicated', 'chaotic', 'clear'].flatMap((d, k) => [`  ${d}`, ...Array.from({ length: Math.round(n / 4) }, (_, i) => `    "${d} item ${k * Math.round(n / 4) + i + 1}"`)])].join('\n'), target: '"Complex"', parts: (n) => 4 * Math.round(n / 4) + 5 },
  sankey: { source: (n) => { const k = Math.round(n / 13); return ['sankey-beta', '', ...[0, 1, 2, 3].flatMap((l) => Array.from({ length: k }, (_, j) => [`L${l}N${j},L${l + 1}N${j},${1 + (j % 5)}`, `L${l}N${j},L${l + 1}N${(j + 1) % k},${1 + ((j + 2) % 3)}`]).flat())].join('\n'); }, target: '#1', parts: (n) => 13 * Math.round(n / 13) },
  treemap: { source: (n) => ['treemap-beta', ...Array.from({ length: Math.round(n / 10) }, (_, s) => [`"Section ${s + 1}"`, ...Array.from({ length: 9 }, (_, l) => `    "Leaf ${s + 1}.${l + 1}": ${1 + ((s * 9 + l) % 13)}`)]).flat()].join('\n'), target: '"Section 1"', parts: (n) => 10 * Math.round(n / 10) },
};

for (const [kind, big] of Object.entries(LARGE)) {
  test(`when a ${kind} of about 500 elements is given a script, the library reads all its parts, and the work it does to attach grows no faster than they`, async ({ page, site }) => {
    test.setTimeout(120_000);
    const [small, large] = [50, 500];
    // Drawn without the script, so that nothing attaches before the library is measured attaching it.
    await site.open(scriptPage({
      diagrams: [],
      harness: true,
      init: { startOnLoad: false, maxTextSize: 1_000_000 },
      script: `Promise.all([[${JSON.stringify(big.source(large))}, 'host'], [${JSON.stringify(big.source(small))}, 'few']].map(([src, id]) => mermaid.render(id + '-svg', src).then((r) => { document.body.insertAdjacentHTML('beforeend', '<div id="' + id + '">' + r.svg + '</div>'); }))).then(() => { window.done = true; });`,
    }));
    await waitForDone(page);
    const scripted = (n: number) => `${big.source(n)}\n  %% @step s\n  %% @do focus ${big.target}`;
    const many = await page.evaluate((src) => window.__T.attachCost('#host', src), scripted(large));
    const few = await page.evaluate((src) => window.__T.attachCost('#few', src), scripted(small));
    const measured = `${many.ms.toFixed(1)} ms and ${many.work} asks for ${many.parts} parts; ${few.ms.toFixed(1)} ms and ${few.work} asks for ${few.parts} parts`;
    test.info().annotations.push({ type: 'attach', description: measured });
    expect([many.errors, few.errors]).toEqual([[], []]);
    expect(many.parts).toBeGreaterThanOrEqual(big.parts(large));
    // The work for each part is about the same however many parts there are.
    expect(many.work, `asks of the browser, against the small drawing (${measured})`).toBeLessThanOrEqual((many.parts / Math.max(1, few.parts)) * few.work * 1.5 + 50);
    // The time grows with the parts no more than twice as fast as they do (a few milliseconds are added to each time, so that times too short to measure make no ratio).
    const g = growthOf(few.ms, many.ms, small, large, 20);
    expect(g.ratio, `how the time to attach grows (${measured})`).toBeLessThanOrEqual(g.limit);
  });
}

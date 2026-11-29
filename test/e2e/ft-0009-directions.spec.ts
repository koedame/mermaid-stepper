import { test, expect, waitForDone, type Site } from './support/fixtures';
import { scriptPage } from './support/pages';
import type { Rect } from './support/harness';
import { ORDER, ORDER_PLACES, QUEUE } from './support/examples';
import type { Page } from '@playwright/test';

const SCRIPT = [
  '  %% @cap b 2',
  '  %% @item X at=a',
  '  %% @item Y at=a',
  '  %% @step one',
  '  %% @do X -> b',
  '  %% @step two',
  '  %% @do Y -> b',
  '  %% @step three',
  '  %% @do X -> c',
  '  %% @do Y -> c',
];

type Flow = 'LR' | 'RL' | 'TB' | 'BT';

/**
 * Diagrams that lay out their nodes in every direction, in a line, with the way they flow. Their
 * nodes are wide enough for the items of one node not to reach over the free places of the next.
 */
const DIAGRAMS: [string, string, Flow][] = [
  ['flowchart LR', 'flowchart LR\n  a[Start] --> b[Middle] --> c[End]', 'LR'],
  ['flowchart TD', 'flowchart TD\n  a[Start] --> b[Middle] --> c[End]', 'TB'],
  ['flowchart BT', 'flowchart BT\n  a[Start] --> b[Middle] --> c[End]', 'BT'],
  ['flowchart RL', 'flowchart RL\n  a[Start] --> b[Middle] --> c[End]', 'RL'],
  ['stateDiagram-v2 without a direction (top-down)', 'stateDiagram-v2\n  a: Order placed\n  b: Payment checked\n  c: Parcel shipped\n  a --> b\n  b --> c', 'TB'],
  ['stateDiagram-v2 direction LR', 'stateDiagram-v2\n  direction LR\n  a: Order placed\n  b: Payment checked\n  c: Parcel shipped\n  a --> b\n  b --> c', 'LR'],
];

/** Where the script puts each item once each step has finished. */
const EXPECTED: Record<string, string>[] = [
  { X: 'a', Y: 'a' },
  { X: 'b', Y: 'a' },
  { X: 'b', Y: 'b' },
  { X: 'c', Y: 'c' },
];

/** A node with three children, and items waiting at it and at each child. */
const BRANCH_SCRIPT = [
  '  %% @item X at=a',
  '  %% @item Y at=a',
  '  %% @item L at=b',
  '  %% @item M at=c',
  '  %% @item R at=d',
  '  %% @step one',
  '  %% @do X -> c',
  '  %% @step two',
  '  %% @do Y -> d',
];
const BRANCHING: [string, string][] = [
  ['flowchart TD', 'flowchart TD\n  a[Start] --> b[Left]\n  a --> c[Middle]\n  a --> d[Right]'],
  ['flowchart BT', 'flowchart BT\n  a[Start] --> b[Left]\n  a --> c[Middle]\n  a --> d[Right]'],
  ['flowchart LR', 'flowchart LR\n  a[Start] --> b[Top]\n  a --> c[Middle]\n  a --> d[Bottom]'],
  ['flowchart RL', 'flowchart RL\n  a[Start] --> b[Top]\n  a --> c[Middle]\n  a --> d[Bottom]'],
  ['stateDiagram-v2 without a direction (top-down)', 'stateDiagram-v2\n  a --> b\n  a --> c\n  a --> d'],
];
const BRANCH_EXPECTED: Record<string, string>[] = [
  { X: 'a', Y: 'a', L: 'b', M: 'c', R: 'd' },
  { X: 'c', Y: 'a', L: 'b', M: 'c', R: 'd' },
  { X: 'c', Y: 'd', L: 'b', M: 'c', R: 'd' },
];

const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const centre = (r: Rect): [number, number] => [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
const distance = (r: Rect, p: [number, number]) => Math.hypot(Math.max(r.x0 - p[0], 0, p[0] - r.x1), Math.max(r.y0 - p[1], 0, p[1] - r.y1));

type Seen = { svg: Rect; nodes: Record<string, Rect>; items: Record<string, Rect> };

/** Opens one scripted diagram and returns what is seen on screen once each step has finished. */
async function stepThrough(page: Page, site: Site, source: string, steps: number): Promise<Seen[]> {
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  const out: Seen[] = [];
  for (let step = 0; step <= steps; step++) {
    out.push(await page.evaluate((k) => {
      window.mermaidStepper.players[0]!.goto(k, 1);
      return window.__T.onScreen('#d1');
    }, step));
  }
  expect(site.problems).toEqual([]);
  return out;
}

/** The node nearest to each item seen: where it sits. */
const places = (seen: Seen) => Object.fromEntries(Object.entries(seen.items).map(([id, box]) => [id, Object.entries(seen.nodes).sort((a, b) => distance(a[1], centre(box)) - distance(b[1], centre(box)))[0]?.[0] ?? '']));

/** No item covers a node or another item, and every item is inside the drawing. */
function expectClear(seen: Seen, step: number): void {
  for (const [id, box] of Object.entries(seen.items)) {
    for (const [node, nodeBox] of Object.entries(seen.nodes)) expect(overlap(box, nodeBox), `step ${step}: ${id} covers ${node}`).toBe(0);
    for (const [other, otherBox] of Object.entries(seen.items)) if (other !== id) expect(overlap(box, otherBox), `step ${step}: ${id} covers ${other}`).toBe(0);
    expect(box.x0 >= seen.svg.x0 - 0.5 && box.y0 >= seen.svg.y0 - 0.5 && box.x1 <= seen.svg.x1 + 0.5 && box.y1 <= seen.svg.y1 + 0.5, `step ${step}: ${id} inside the drawing`).toBe(true);
  }
}

for (const [name, diagram, flow] of DIAGRAMS) {
  test(`FT-0009: when a ${name} diagram is stepped through, every item is seen next to the node the script says, without covering a node or another item, and inside the drawing`, { tag: '@engines' }, async ({ page, site }) => {
    const seen = await stepThrough(page, site, [diagram, ...SCRIPT].join('\n'), 3);
    seen.forEach((s, step) => {
      expectClear(s, step);
      expect(places(s), `step ${step}`).toEqual(EXPECTED[step]);
    });
  });

  const across = flow === 'LR' || flow === 'RL';
  test(`FT-0009: when a ${name} diagram is stepped through, items wait ${across ? 'above' : 'to the right of'} their node, and the one that came first is nearest the way the diagram flows`, async ({ page, site }) => {
    const seen = await stepThrough(page, site, [diagram, ...SCRIPT].join('\n'), 3);
    seen.forEach((s, step) => {
      for (const [id, node] of Object.entries(EXPECTED[step]!)) {
        const item = s.items[id]!;
        const box = s.nodes[node]!;
        const [x, y] = centre(item);
        if (across) {
          expect(item.y1, `step ${step}: ${id} above ${node}`).toBeLessThanOrEqual(box.y0 + 0.5);
          expect(x > box.x0 - (item.x1 - item.x0) && x < box.x1 + (item.x1 - item.x0), `step ${step}: ${id} over ${node}`).toBe(true);
        } else {
          expect(item.x0, `step ${step}: ${id} right of ${node}`).toBeGreaterThanOrEqual(box.x1 - 0.5);
          expect(y > box.y0 - (item.y1 - item.y0) && y < box.y1 + (item.y1 - item.y0), `step ${step}: ${id} beside ${node}`).toBe(true);
        }
      }
    });
    // At step 2 both wait at b; X came first.
    const [xx, xy] = centre(seen[2]!.items['X']!);
    const [yx, yy] = centre(seen[2]!.items['Y']!);
    const ahead = { LR: xx > yx, RL: xx < yx, TB: xy > yy, BT: xy < yy }[flow];
    expect(ahead, `X is ahead of Y towards ${flow}`).toBe(true);
  });

  test(`FT-0011: when a step of a ${name} diagram is shown at progress 0.25, 0.5 and 0.75, the moving item is on its way: each time nearer where it ends, and away from both ends`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [[diagram, ...SCRIPT].join('\n')], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
    const r = await page.evaluate(() => {
      const p = window.mermaidStepper.players[0]!;
      const at = (t: number) => {
        p.goto(1, t);
        const s = window.__T.onScreen('#d1');
        const box = s.items['X']!;
        return { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
      };
      return { start: at(0), middle: [at(0.25), at(0.5), at(0.75)], end: at(1) };
    });
    const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
    const left = [r.start, ...r.middle, r.end].map((q) => gap(q, r.end));
    for (let k = 1; k < left.length; k++) expect(left[k]!, `distance left after progress step ${k}`).toBeLessThan(left[k - 1]!);
    const travel = gap(r.start, r.end);
    expect(gap(r.middle[1]!, r.start)).toBeGreaterThan(travel * 0.2);
    expect(gap(r.middle[1]!, r.end)).toBeGreaterThan(travel * 0.2);
  });
}

for (const [name, diagram] of BRANCHING) {
  test(`FT-0009: when a ${name} diagram has a node with three children and items wait at it and at each child, every item is seen next to the node the script says, without covering a node or another item, and inside the drawing`, { tag: '@engines' }, async ({ page, site }) => {
    const seen = await stepThrough(page, site, [diagram, ...BRANCH_SCRIPT].join('\n'), 2);
    seen.forEach((s, step) => {
      expectClear(s, step);
      expect(places(s), `step ${step}`).toEqual(BRANCH_EXPECTED[step]);
    });
  });
}

test('FT-0009: when a state diagram that starts and ends with [*] is stepped through, its item is seen next to the state the script says, without covering a state, the start or the end, and inside the drawing', async ({ page, site }) => {
  const seen = await stepThrough(page, site, ORDER, ORDER_PLACES.length - 1);
  seen.forEach((s, step) => {
    expectClear(s, step);
    expect(places(s), `step ${step}`).toEqual(ORDER_PLACES[step]);
  });
});

// Mermaid lays a diagram out where it draws it: drawn inside a hidden element, its nodes come out
// squeezed. A page with tabs draws from a string and puts the drawing into the hidden tab instead.
test('FT-0009: when a diagram drawn from a string is put into a hidden section and then shown, its items are laid out next to their nodes on screen and Next moves them', { tag: '@engines' }, async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    harness: true,
    before: '<style>#tab:not(.open) { display: none; }</style><div id="tab"><div id="d1"></div></div>',
    init: { startOnLoad: false },
    script: `mermaid.render('tabbed', ${JSON.stringify([DIAGRAMS[0]![1], ...SCRIPT].join('\n'))}).then(({ svg }) => { document.getElementById('d1').innerHTML = svg; window.done = true; });`,
  }));
  await waitForDone(page);
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
  await page.evaluate(() => document.getElementById('tab')!.classList.add('open'));
  await expect.poll(() => page.evaluate(() => Object.keys(window.__T.onScreen('#d1').items).length)).toBe(2);
  const nearest = async () => places(await page.evaluate(() => window.__T.onScreen('#d1')));
  expect(await nearest()).toEqual(EXPECTED[0]);
  await page.locator('#d1 [data-ms-part="next"]').click();
  await expect.poll(() => page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }))).toMatchObject({ step: 1, t: 1 });
  expect(await nearest()).toEqual(EXPECTED[1]);
});

/** A drawing made by hand in the shape Mermaid draws: node c with a node on each side, `gap` units away. */
const surrounded = (gap: number) => {
  const node = (id: string, k: number, x: number, y: number) => `<g class="node" id="hand-flowchart-${id}-${k}"><rect x="${x}" y="${y}" width="60" height="30"></rect></g>`;
  return `<div id="d1"><svg id="hand" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400" style="max-width: 400px">
    ${node('c', 0, 170, 185)}${node('n', 1, 170, 185 - gap - 30)}${node('s', 2, 170, 215 + gap)}${node('w', 3, 110 - gap, 185)}${node('e', 4, 230 + gap, 185)}
  </svg></div>`;
};
const SURROUNDED_SOURCE = 'flowchart LR\n  c\n  n\n  s\n  w\n  e\n  %% @item X at=c\n  %% @step wait\n  %% @do X ok';

test('FT-0009: when a node has another node close on every side, its item is drawn smaller where that leaves room, rather than over a neighbour', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [], harness: true, before: surrounded(30), init: { startOnLoad: false }, script: `window.mermaidStepper.attach(document.getElementById('d1'), ${JSON.stringify(SURROUNDED_SOURCE)}); window.done = true;` }));
  await waitForDone(page);
  const seen = await page.evaluate(() => {
    window.mermaidStepper.players[0]!.goto(1, 1);
    return window.__T.onScreen('#d1');
  });
  expectClear(seen, 1);
  expect(places(seen)).toEqual({ X: 'c' });
  // The drawing is one pixel to one unit, and an item is 60 wide at full size.
  const tag = seen.items['X']!;
  expect(tag.x1 - tag.x0, 'the width of the tag').toBeLessThan(60);
});

type SideName = 'above' | 'below' | 'left' | 'right';

/** The sides the items of a node are tried on, in order, for each direction, as docs/syntax.md gives them. */
const SIDE_ORDER: Record<Flow, SideName[]> = {
  LR: ['above', 'below', 'right', 'left'],
  RL: ['above', 'below', 'left', 'right'],
  TB: ['right', 'left', 'below', 'above'],
  BT: ['right', 'left', 'above', 'below'],
};

/**
 * A drawing made by hand in the shape Mermaid draws: node c, and on each side named a node 10 units
 * away, which leaves no room there for an item at any size.
 */
const walled = (host: string, sides: SideName[]) => {
  const at: Record<SideName, [number, number]> = { above: [170, 145], below: [170, 225], left: [100, 185], right: [240, 185] };
  const node = (id: string, k: number, [x, y]: [number, number]) => `<g class="node" id="${host}-svg-flowchart-${id}-${k}"><rect x="${x}" y="${y}" width="60" height="30"></rect></g>`;
  return `<div id="${host}"><svg id="${host}-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400" style="max-width: 400px">
    ${node('c', 0, [170, 185])}${sides.map((s, k) => node(s, k + 1, at[s])).join('')}
  </svg></div>`;
};

/** Which side of a node a box is on, or null when it is on none of them. */
const sideOf = (box: Rect, node: Rect): SideName | null => {
  if (box.y1 <= node.y0 + 0.5) return 'above';
  if (box.y0 >= node.y1 - 0.5) return 'below';
  if (box.x1 <= node.x0 + 0.5) return 'left';
  if (box.x0 >= node.x1 - 0.5) return 'right';
  return null;
};

for (const flow of ['LR', 'RL', 'TB', 'BT'] as const) {
  const order = SIDE_ORDER[flow];
  test(`FT-0009: when the first sides of a node in a ${flow} diagram have no room, its item waits on the next side in the order the syntax page gives (${order.join(', ')}), at full size`, async ({ page, site }) => {
    const hosts = order.map((_, k) => `w${k}`);
    const source = (sides: SideName[]) => [`flowchart ${flow}`, '  c', ...sides.map((s) => `  ${s}`), '  %% @item X at=c', '  %% @step wait', '  %% @do X ok'].join('\n');
    await site.open(scriptPage({ diagrams: [], harness: true, before: hosts.map((h, k) => walled(h, order.slice(0, k))).join('\n'), init: { startOnLoad: false } }));
    const sources = order.map((_, k) => source(order.slice(0, k)));
    await page.evaluate(([hs, srcs]) => hs.forEach((h, k) => window.mermaidStepper.attach(document.getElementById(h)!, srcs[k])), [hosts, sources] as const);
    for (const [k, host] of hosts.entries()) {
      const seen = await page.evaluate((h) => {
        window.mermaidStepper.get(document.getElementById(h))!.goto(1, 1);
        return { ...window.__T.onScreen(`#${h}`), unit: window.__T.unitsPerPixel(`#${h}`) };
      }, host);
      const tag = seen.items['X']!;
      expect(sideOf(tag, seen.nodes['c']!), `${order.slice(0, k).join(', ') || 'nothing'} walled off`).toBe(order[k]);
      expect((tag.x1 - tag.x0) * seen.unit, 'the width of the tag, in units').toBeCloseTo(60, 0);
      for (const [node, box] of Object.entries(seen.nodes)) expect(overlap(tag, box), `X covers ${node}`).toBe(0);
    }
  });
}

test('FT-0009: when a node of a top-down diagram has a neighbour close on its right and room on its left, its items wait on its left at full size, covering no node', async ({ page, site }) => {
  const source = [
    'flowchart TB',
    '  top1[Top one] & top2[Top two] --> b[Busy node]',
    '  top2 --> c[Neighbour]',
    '  b --> d[Below one] & e[Below two]',
    '  %% @step s1',
    '  %% @do X at b',
    '  %% @do Y at b',
  ].join('\n');
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  const seen = await page.evaluate(() => {
    window.mermaidStepper.players[0]!.goto(1, 1);
    return { ...window.__T.onScreen('#d1'), unit: window.__T.unitsPerPixel('#d1') };
  });
  const busy = seen.nodes['b']!;
  for (const id of ['X', 'Y']) {
    const tag = seen.items[id]!;
    expect(sideOf(tag, busy), id).toBe('left');
    expect((tag.x1 - tag.x0) * seen.unit, `the width of ${id}, in units`).toBeCloseTo(60, 0);
    for (const [node, box] of Object.entries(seen.nodes)) expect(overlap(tag, box), `${id} covers ${node}`).toBe(0);
  }
});

/** What can be read on a diagram besides its nodes: the text on its edges, and the titles of subgraphs and composite states. */
const texts = (page: Page) => page.evaluate(() => {
  const rect = (el: Element) => { const b = el.getBoundingClientRect(); return { x0: b.left, y0: b.top, x1: b.right, y1: b.bottom }; };
  return Array.from(document.querySelectorAll('#d1 g.edgeLabel, #d1 g.cluster-label'))
    .filter((l) => (l.textContent ?? '').trim() !== '' && l.getBoundingClientRect().width > 0)
    .map((l) => ({ text: (l.textContent ?? '').trim(), ...rect(l) }));
});

const LABELLED: [string, string][] = [
  ['a top-down diagram with long labels on the edges into and out of a node, and seven items at that node', [
    'flowchart TB',
    '  a[Start] -->|a much much longer edge label text that is wide| b[Check] -->|yet another quite long edge label here| c[End]',
    '  %% @step s1',
    ...['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((id) => `  %% @do ${id} at b`),
  ].join('\n')],
  ['a left-to-right diagram whose nodes sit right under the titles of their subgraphs', [
    'flowchart LR',
    '  subgraph S1 [A subgraph with a title]',
    '    a[One] --> b[Two]',
    '  end',
    '  subgraph S2 [Second subgraph title]',
    '    c[Three] --> d[Four]',
    '  end',
    '  b --> c',
    '  %% @step s1',
    '  %% @do A at a',
    '  %% @do B at a',
    '  %% @do C at c',
    '  %% @do D at d',
  ].join('\n')],
];

for (const [name, source] of LABELLED) {
  test(`FT-0009: when ${name} is shown, no item covers the text on an edge or a title, a node or another item`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
    const seen = await page.evaluate(() => {
      window.mermaidStepper.players[0]!.goto(1, 1);
      return window.__T.onScreen('#d1');
    });
    const labels = await texts(page);
    expect(labels.length, 'texts on the diagram').toBeGreaterThan(1);
    expect(Object.keys(seen.items).length, 'items seen').toBeGreaterThan(3);
    expectClear(seen, 1);
    for (const [id, box] of Object.entries(seen.items)) {
      for (const l of labels) expect(overlap(box, l), `${id} covers "${l.text}"`).toBe(0);
    }
  });
}

test('FT-0009: when an edge comes into a node of a left-to-right diagram from above, its item waits below the node, where it covers no edge, at full size', async ({ page, site }) => {
  const drawing = `<div id="d1"><svg id="hand" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400" style="max-width: 400px">
    <g class="node" id="hand-flowchart-n-0"><rect x="170" y="60" width="60" height="30"></rect></g>
    <g class="node" id="hand-flowchart-c-1"><rect x="170" y="185" width="60" height="30"></rect></g>
    <g class="edgePaths"><path d="M200,90 L200,185" fill="none" stroke="black"></path></g>
  </svg></div>`;
  const source = 'flowchart LR\n  n --> c\n  %% @item X at=c\n  %% @step wait\n  %% @do X ok';
  await site.open(scriptPage({ diagrams: [], harness: true, before: drawing, init: { startOnLoad: false } }));
  const seen = await page.evaluate((src) => {
    window.mermaidStepper.attach(document.getElementById('d1')!, src)!.goto(1, 1);
    return { ...window.__T.onScreen('#d1'), unit: window.__T.unitsPerPixel('#d1') };
  }, source);
  const tag = seen.items['X']!;
  expect(sideOf(tag, seen.nodes['c']!)).toBe('below');
  expect((tag.x1 - tag.x0) * seen.unit, 'the width of the tag, in units').toBeCloseTo(60, 0);
});

/** Items, nodes and free places seen on screen, with the units of the drawing per pixel. */
const unitsSeen = (page: Page, step: number, host = 'd1') => page.evaluate(([k, h]) => {
  window.mermaidStepper.get(document.getElementById(h as string))!.goto(k as number, 1);
  const seen = window.__T.onScreen(`#${h}`);
  const unit = window.__T.unitsPerPixel(`#${h}`);
  const rect = (el: Element) => { const b = el.getBoundingClientRect(); return { x0: b.left, y0: b.top, x1: b.right, y1: b.bottom }; };
  const cells = Array.from(document.querySelectorAll(`#${h} .ms-cell`)).filter((c) => window.__T.isSeen(c)).map(rect);
  return { ...seen, unit, cells };
}, [step, host] as const);

test('FT-0009: when one step crowds five items onto a node with two free places, the step before, with one item there, looks as it does without the crowded step, its item in the first free place; the crowded step shows all five smaller, in and after the free places, covering nothing', async ({ page, site }) => {
  const one = ['flowchart LR', '  a[Start] --> b[Mid] --> c[End]', '  x[Above] --> b', '  %% @cap b 2', '  %% @step one', '  %% @do A at b'];
  const crowded = [...one, '  %% @step crowd', ...['B', 'C', 'D', 'E'].map((id) => `  %% @do ${id} at b`)];
  await site.open(scriptPage({ diagrams: [crowded.join('\n'), one.join('\n')], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  const same = (a: Rect, b: Rect) => Math.abs(a.x0 - b.x0) < 0.5 && Math.abs(a.y0 - b.y0) < 0.5 && Math.abs(a.x1 - b.x1) < 0.5 && Math.abs(a.y1 - b.y1) < 0.5;
  /** A box in units of the drawing, from the top left corner of node b. */
  const fromB = (r: Rect, seen: { nodes: Record<string, Rect>; unit: number }) => {
    const b = seen.nodes['b']!;
    return { x0: (r.x0 - b.x0) * seen.unit, y0: (r.y0 - b.y0) * seen.unit, x1: (r.x1 - b.x0) * seen.unit, y1: (r.y1 - b.y0) * seen.unit };
  };
  const first = await unitsSeen(page, 1, 'd1');
  const alone = await unitsSeen(page, 1, 'd2');
  const a = first.items['A']!;
  expect(same(fromB(a, first), fromB(alone.items['A']!, alone)), 'A at step 1 is where it is without the crowded step').toBe(true);
  expect(first.cells.map((c) => fromB(c, first)).every((c, k) => same(c, fromB(alone.cells[k]!, alone))), 'the free places at step 1 are where they are without the crowded step').toBe(true);
  expect(first.cells, 'free places at step 1').toHaveLength(2);
  expect(first.cells.filter((c) => same(c, a)), 'A fills a free place of its size').toHaveLength(1);
  expectClear(first, 1);
  const crowd = await unitsSeen(page, 2, 'd1');
  expect(Object.keys(crowd.items).sort()).toEqual(['A', 'B', 'C', 'D', 'E']);
  for (const [id, r] of Object.entries(crowd.items)) expect(r.x1 - r.x0, `the width of ${id} at step 2`).toBeLessThan(a.x1 - a.x0 - 1);
  expect(crowd.cells.filter((c) => same(c, crowd.items['A']!) || same(c, crowd.items['B']!)), 'A and B fill the two free places').toHaveLength(2);
  expectClear(crowd, 2);
});

test('FT-0009: when two items of a node are declared 240 wide, the items of the other nodes take the room of their own width: every item is shown at full size, covering nothing', async ({ page, site }) => {
  const source = [
    'flowchart LR',
    '  a[A node with a really quite long label inside it] --> b[Short] --> c[Another rather long label for a node]',
    '  %% @item A A very long item name that will not fit w=240',
    '  %% @item B Another very long item name w=240',
    '  %% @step s1',
    '  %% @do A at a',
    '  %% @do B at a',
    '  %% @do C at b',
    '  %% @do D at c',
  ].join('\n');
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  const seen = await unitsSeen(page, 1);
  const width = (id: string) => (seen.items[id]!.x1 - seen.items[id]!.x0) * seen.unit;
  expect({ A: width('A'), B: width('B'), C: width('C'), D: width('D') }).toEqual({ A: expect.closeTo(240, 0), B: expect.closeTo(240, 0), C: expect.closeTo(60, 0), D: expect.closeTo(60, 0) });
  expectClear(seen, 1);
});

test('FT-0009: when the queue example is shown at every step, during the step and at its end, every item and free place is drawn at full size', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [QUEUE], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  const total = await page.evaluate(() => window.mermaidStepper.players[0]!.state.total);
  for (let step = 0; step <= total; step++) {
    for (const t of [0.45, 1]) {
      const seen = await page.evaluate(([k, tt]) => {
        window.mermaidStepper.players[0]!.goto(k, tt);
        const unit = window.__T.unitsPerPixel('#d1');
        const size = (el: Element): [number, number] => { const b = el.getBoundingClientRect(); return [b.width * unit, b.height * unit]; };
        const items: Record<string, [number, number]> = {};
        for (const g of Array.from(document.querySelectorAll('#d1 [data-ms-item]'))) {
          const rect = g.querySelector('rect')!;
          if (window.__T.isSeen(rect)) items[g.getAttribute('data-ms-item')!] = size(rect);
        }
        const cells = Array.from(document.querySelectorAll('#d1 .ms-cell')).filter((c) => window.__T.isSeen(c)).map(size);
        return { items, cells };
      }, [step, t] as const);
      for (const [id, [w, h]] of Object.entries(seen.items)) {
        expect(w, `step ${step} at ${t}: the width of ${id}`).toBeCloseTo(60, 0);
        expect(h, `step ${step} at ${t}: the height of ${id}`).toBeCloseTo(24, 0);
      }
      for (const [w, h] of seen.cells) expect([Math.round(w), Math.round(h)], `step ${step} at ${t}: a free place`).toEqual([60, 24]);
    }
  }
});

test('FT-0009: when the queue example is shown at every step, during the step and at its end, no item or mark covers the text under a node', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [QUEUE], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  const total = await page.evaluate(() => window.mermaidStepper.players[0]!.state.total);
  let notesSeen = 0;
  for (let step = 0; step <= total; step++) {
    for (const t of [0.45, 1]) {
      const seen = await page.evaluate(([k, tt]) => {
        window.mermaidStepper.players[0]!.goto(k, tt);
        const rect = (el: Element) => { const b = el.getBoundingClientRect(); return { x0: b.left, y0: b.top, x1: b.right, y1: b.bottom }; };
        const notes = Array.from(document.querySelectorAll('#d1 .ms-note')).filter((n) => (n.textContent ?? '') !== '' && window.__T.isSeen(n)).map((n) => ({ text: n.textContent ?? '', ...rect(n) }));
        const tags = Array.from(document.querySelectorAll('#d1 [data-ms-item]')).flatMap((g) => {
          const id = g.getAttribute('data-ms-item') ?? '';
          const parts = [g.querySelector('rect')!, g.querySelector('.ms-mark circle')!].filter((el) => window.__T.isSeen(el));
          return parts.map((el) => ({ id, ...rect(el) }));
        });
        return { notes, tags };
      }, [step, t] as const);
      notesSeen += seen.notes.length;
      for (const tag of seen.tags) {
        for (const note of seen.notes) expect(overlap(tag, note), `step ${step} at ${t}: ${tag.id} covers "${note.text}"`).toBe(0);
      }
    }
  }
  expect(notesSeen, 'texts under nodes seen').toBeGreaterThan(0);
});

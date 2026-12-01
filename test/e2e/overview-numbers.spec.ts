import type { Page } from '@playwright/test';
import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';

/*
 * Where the overview puts the number of a step in which no item moves: at the bottom left corner of
 * the first part the step lights, beside the numbers that are there already.
 */

interface Circle { text: string; x: number; y: number; r: number }
interface Rect { x0: number; y0: number; x1: number; y1: number }

const open = async (page: Page, site: { open(html: string): Promise<void> }, source: string) => {
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  await page.evaluate(() => window.mermaidStepper.players[0]!.view('overview'));
  expect(await page.evaluate(() => window.mermaidStepper.players[0]!.errors)).toEqual([]);
};

/** The numbers on screen, with the middle and the size of each one's circle. */
const numbers = (page: Page): Promise<Circle[]> => page.evaluate(() => Array.from(document.querySelectorAll('#d1 .ms-badge')).filter((b) => window.__T.isSeen(b.querySelector('circle, rect') as Element)).map((b) => {
  const r = (b.querySelector('circle, rect') as Element).getBoundingClientRect();
  return { text: b.textContent ?? '', x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.height / 2 };
}));

/** The boxes on screen of the elements a selector finds. */
const boxes = (page: Page, selector: string): Promise<Rect[]> => page.evaluate((sel) => Array.from(document.querySelectorAll(`#d1 ${sel}`)).map((el) => {
  const r = el.getBoundingClientRect();
  return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom };
}), selector);

/** How a number and the bottom left corner of a box lie: the corner is inside the number's circle. */
function expectAtCorner(n: Circle | undefined, box: Rect, what: string): void {
  expect(n, `${what}: the number`).toBeDefined();
  expect(Math.hypot(n!.x - box.x0, n!.y - box.y1), `${what}: from the bottom left corner of the part, in circles of ${n!.r} px`).toBeLessThanOrEqual(n!.r);
}

/** The flowchart's node with this label. */
const nodeBox = async (page: Page, label: string): Promise<Rect> => {
  const at = await page.evaluate((text) => Array.from(document.querySelectorAll('#d1 g.node')).findIndex((n) => (n.querySelector('.nodeLabel, text')?.textContent ?? '').trim() === text), label);
  expect(at, `the node "${label}"`).toBeGreaterThanOrEqual(0);
  return (await boxes(page, 'g.node .label-container'))[at] as Rect;
};

const FLOW = [
  'flowchart LR',
  '  a[One] --> b[Two] --> c[Three]',
  '  c --> d[Four]',
  '  %% @hide d',
  '  %% @item X at=a',
];

for (const [what, event] of [
  ['lights a part', 'focus c'],
  ['gives a result', 'flag c ok'],
  ['shows progress', 'busy c 1 working'],
  ['writes a note', 'note c arrived'],
  ['shows a part', 'show d'],
] as const) {
  test(`when no item moves in a step that ${what}, the overview puts the step's number at the bottom left corner of that part`, async ({ page, site }) => {
    await open(page, site, [...FLOW, '  %% @step one', '  %% @do X -> b', '  %% @step two', `  %% @do ${event}`].join('\n'));
    const found = await numbers(page);
    expect(found.map((n) => n.text).sort()).toEqual(['1', '2']);
    expectAtCorner(found.find((n) => n.text === '2'), await nodeBox(page, event === 'show d' ? 'Four' : 'Three'), what);
  });
}

test('when a step in which no item moves lights several parts, the overview puts its number at the first of them, in the order they are written', async ({ page, site }) => {
  await open(page, site, [...FLOW, '  %% @step one', '  %% @do focus c a b', '  %% @step two', '  %% @do flag b ok', '  %% @do focus a c'].join('\n'));
  const found = await numbers(page);
  expect(found.map((n) => n.text).sort()).toEqual(['1', '2']);
  expectAtCorner(found.find((n) => n.text === '1'), await nodeBox(page, 'Three'), 'focus c a b');
  expectAtCorner(found.find((n) => n.text === '2'), await nodeBox(page, 'Two'), 'flag b, then focus a c');
});

test('when steps in which no item moves light the same part, the overview puts their numbers side by side from its bottom left corner, in their order, none on another', async ({ page, site }) => {
  await open(page, site, [...FLOW, '  %% @step one', '  %% @do focus b', '  %% @step two', '  %% @do focus c', '  %% @step three', '  %% @do flag b ok', '  %% @step four', '  %% @do note b hello'].join('\n'));
  const found = await numbers(page);
  const at = (text: string) => found.find((n) => n.text === text) as Circle;
  expect(found.map((n) => n.text).sort()).toEqual(['1', '2', '3', '4']);
  expectAtCorner(at('1'), await nodeBox(page, 'Two'), 'the first at Two');
  expectAtCorner(at('2'), await nodeBox(page, 'Three'), 'the only one at Three');
  for (const [left, right] of [['1', '3'], ['3', '4']] as const) {
    expect(Math.abs(at(right).y - at(left).y), `${left} and ${right} are level`).toBeLessThan(0.5);
    expect(at(right).x - at(left).x, `${right} is to the right of ${left}, clear of it`).toBeGreaterThanOrEqual(at(left).r + at(right).r);
  }
});

test('when an item moves in a step, the overview puts the step\'s number on the way it takes, and not at a part', async ({ page, site }) => {
  await open(page, site, [...FLOW, '  %% @step one', '  %% @do X -> b', '  %% @do focus c'].join('\n'));
  const found = await numbers(page);
  expect(found.map((n) => n.text)).toEqual(['1']);
  const n = found[0] as Circle;
  const from = await nodeBox(page, 'One');
  const to = await nodeBox(page, 'Two');
  expect(n.x, 'right of where it leaves').toBeGreaterThan(from.x1);
  expect(n.x, 'left of where it goes').toBeLessThan(to.x0);
  const line = await page.evaluate(([x, y]) => Math.min(...window.__T.edges('#d1').filter((e) => e.from === 'a' && e.to === 'b').map((e) => {
    const m = (document.querySelector('#d1 svg') as SVGSVGElement).getScreenCTM()!;
    return window.__T.distanceToPolyline([x!, y!], e.points.map((p) => [p[0] * m.a + m.e, p[1] * m.d + m.f]));
  })), [n.x, n.y]);
  expect(line, 'from the line, in px').toBeLessThan(1);
});

/** Parts that are not nodes: how a step names one, and where it is drawn. */
const PARTS: { what: string; source: string[]; step: string; selector: string; at: number }[] = [
  { what: 'a subgraph of a flowchart', source: ['flowchart LR', '  subgraph S[Shop]', '    a --> b', '  end', '  b --> c'], step: 'focus S', selector: 'g.cluster > rect', at: 0 },
  { what: 'a slice of a pie', source: ['pie', '  "Tea" : 50', '  "Coffee" : 30', '  "Water" : 20'], step: 'focus "Coffee"', selector: 'path.pieCircle', at: 1 },
  { what: 'a task of a Gantt chart', source: ['gantt', '  dateFormat YYYY-MM-DD', '  section Build', '  Design :t1, 2026-01-01, 10d', '  Code :t2, after t1, 20d'], step: 'focus t2', selector: 'rect.task', at: 1 },
];

for (const { what, source, step, selector, at } of PARTS) {
  test(`when a step lights ${what}, the overview puts the step's number at the bottom left corner of it, and the number of the next step that lights it beside`, async ({ page, site }) => {
    await open(page, site, [...source, '  %% @step one', `  %% @do ${step}`, '  %% @step two', `  %% @do ${step}`].join('\n'));
    const found = await numbers(page);
    expect(found.map((n) => n.text).sort()).toEqual(['1', '2']);
    const box = (await boxes(page, selector))[at];
    expect(box, `the part drawn as ${selector}`).toBeDefined();
    const first = found.find((n) => n.text === '1') as Circle;
    const second = found.find((n) => n.text === '2') as Circle;
    expectAtCorner(first, box as Rect, what);
    expect(Math.abs(second.y - first.y), 'the two are level').toBeLessThan(0.5);
    expect(second.x - first.x, 'the second is to the right of the first, clear of it').toBeGreaterThanOrEqual(first.r + second.r);
  });
}

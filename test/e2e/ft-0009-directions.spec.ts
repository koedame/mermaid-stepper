import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import type { Rect } from './support/harness';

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

/** Diagrams that lay out their nodes in every direction. */
const DIAGRAMS: [string, string][] = [
  ['flowchart LR', 'flowchart LR\n  a[Start] --> b[Middle] --> c[End]'],
  ['flowchart TD', 'flowchart TD\n  a[Start] --> b[Middle] --> c[End]'],
  ['flowchart BT', 'flowchart BT\n  a[Start] --> b[Middle] --> c[End]'],
  ['flowchart RL', 'flowchart RL\n  a[Start] --> b[Middle] --> c[End]'],
  ['stateDiagram-v2 without a direction (top-down)', 'stateDiagram-v2\n  a --> b\n  b --> c'],
  ['stateDiagram-v2 direction LR', 'stateDiagram-v2\n  direction LR\n  a --> b\n  b --> c'],
];

/** Where the script puts each item once each step has finished. */
const EXPECTED: Record<number, Record<string, string>> = {
  0: { X: 'a', Y: 'a' },
  1: { X: 'b', Y: 'a' },
  2: { X: 'b', Y: 'b' },
  3: { X: 'c', Y: 'c' },
};

const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const centre = (r: Rect): [number, number] => [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
const distance = (r: Rect, p: [number, number]) => Math.hypot(Math.max(r.x0 - p[0], 0, p[0] - r.x1), Math.max(r.y0 - p[1], 0, p[1] - r.y1));

for (const [name, diagram] of DIAGRAMS) {
  test(`FT-0009: when a ${name} diagram is stepped through, every item sits next to the node the script says, on screen, without covering a node or another item, and inside the drawing`, { tag: '@engines' }, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [[diagram, ...SCRIPT].join('\n')], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
    for (const step of [0, 1, 2, 3]) {
      const seen = await page.evaluate((k) => {
        window.mermaidStepper.players[0]!.goto(k, 1);
        return window.__T.onScreen('#d1');
      }, step);
      const where: Record<string, string> = {};
      for (const [id, box] of Object.entries(seen.items)) {
        const nearest = Object.entries(seen.nodes).sort((a, b) => distance(a[1], centre(box)) - distance(b[1], centre(box)))[0]?.[0];
        where[id] = nearest ?? '';
        for (const [node, nodeBox] of Object.entries(seen.nodes)) expect(overlap(box, nodeBox), `step ${step}: ${id} covers ${node}`).toBe(0);
        for (const [other, otherBox] of Object.entries(seen.items)) if (other !== id) expect(overlap(box, otherBox), `step ${step}: ${id} covers ${other}`).toBe(0);
        expect(box.x0 >= seen.svg.x0 - 0.5 && box.y0 >= seen.svg.y0 - 0.5 && box.x1 <= seen.svg.x1 + 0.5 && box.y1 <= seen.svg.y1 + 0.5, `step ${step}: ${id} inside the drawing`).toBe(true);
      }
      expect(where, `step ${step}`).toEqual(EXPECTED[step]);
    }
    expect(site.problems).toEqual([]);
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
  const nearest = async () => {
    const seen = await page.evaluate(() => window.__T.onScreen('#d1'));
    return Object.fromEntries(Object.entries(seen.items).map(([id, box]) => [id, Object.entries(seen.nodes).sort((a, b) => distance(a[1], centre(box)) - distance(b[1], centre(box)))[0]?.[0]]));
  };
  expect(await nearest()).toEqual(EXPECTED[0]);
  await page.locator('#d1 [data-ms-part="next"]').click();
  await expect.poll(() => page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }))).toMatchObject({ step: 1, t: 1 });
  expect(await nearest()).toEqual(EXPECTED[1]);
});

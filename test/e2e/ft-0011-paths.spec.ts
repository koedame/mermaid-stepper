import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';

const SOURCE = [
  'flowchart LR',
  '  a --> b',
  '  c',
  '  %% @item X at=a',
  '  %% @step a to b',
  '  %% @do X -> b',
  '  %% @step b to a',
  '  %% @do X -> a',
  '  %% @step a to c',
  '  %% @do X -> c',
].join('\n');

// Items ride above their node in a left-right diagram and keep that height while they travel, from
// the middle of one node to the middle of the next. The distance is measured to the edge extended to
// the two node centres, after taking away how far above its node the item rests.
test('FT-0011: when an item moves along an edge, against it, and between nodes without an edge, it stays within 30 of the edge or of the straight line between the nodes, apart from its resting height above the node', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [SOURCE], harness: true }));
  await waitForDiagrams(page);
  const r = await page.evaluate(() => {
    const T = window.__T;
    const p = window.mermaidStepper.players[0]!;
    const edge = T.edges('#d1').find((e) => e.from === 'a' && e.to === 'b')!;
    const boxes = T.nodes('#d1');
    const centre = (id: string): [number, number] => { const b = boxes[id]!; return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; };
    const out: Record<string, number[]> = {};
    for (const [step, label, from, to] of [[1, 'a to b', 'a', 'b'], [2, 'b to a', 'b', 'a'], [3, 'a to c', 'a', 'c']] as const) {
      p.goto(step, 1);
      const rise = T.items('#d1')['X']!.y - centre(to)[1];
      const way = step === 1 ? edge.points : step === 2 ? edge.points.slice().reverse() : [];
      out[label] = [0.25, 0.5, 0.75].map((t) => {
        p.goto(step, t);
        const it = T.items('#d1')['X']!;
        return T.routeDistance([it.x, it.y], rise, boxes[from]!, boxes[to]!, way);
      });
    }
    return { out, errors: p.errors };
  });
  for (const [label, distances] of Object.entries(r.out)) {
    for (const d of distances) expect(d, label).toBeLessThanOrEqual(30);
  }
  expect(r.errors).toEqual([]);
});

/** A drawing made by hand in the shape Mermaid draws: nodes a, b and c in a row, an edge from a to b, and one from a that ends at no node. */
const handMade = (viewBox: boolean, id: string) => `<div id="${id}"><svg id="${id}-svg" xmlns="http://www.w3.org/2000/svg" ${viewBox ? 'viewBox="0 0 400 300"' : ''} width="400" height="300">
  <g class="edgePaths"><path id="${id}-ab" d="M80,135 L160,135"></path><path id="${id}-loose" d="M50,150 L50,290"></path></g>
  <g class="node" id="${id}-svg-flowchart-a-0"><rect x="20" y="120" width="60" height="30"></rect></g>
  <g class="node" id="${id}-svg-flowchart-b-1"><rect x="160" y="120" width="60" height="30"></rect></g>
  <g class="node" id="${id}-svg-flowchart-c-2"><rect x="300" y="120" width="60" height="30"></rect></g>
</svg></div>`;

test('FT-0011: when edges Mermaid drew do not end at two nodes and items go between nodes no edge joins, the console says once for that diagram which ways are straight lines; moves along edges say nothing', async ({ page, site }) => {
  const along = 'flowchart LR\n  a --> b\n  %% @item X at=a\n  %% @step one\n  %% @do X -> b';
  const straight = `${along}\n  %% @step two\n  %% @do X -> c\n  %% @step three\n  %% @do X -> a`;
  await site.open(scriptPage({
    diagrams: [],
    before: handMade(true, 'h1') + handMade(true, 'h2'),
    init: { startOnLoad: false },
    script: `mermaidStepper.attach(document.getElementById('h1'), ${JSON.stringify(along)}); mermaidStepper.attach(document.getElementById('h2'), ${JSON.stringify(straight)}); window.done = true;`,
  }));
  await page.waitForFunction(() => window.done === true);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(2);
  expect(site.problems).toEqual([
    'warning: mermaid-stepper: in the diagram "h2", items go in a straight line (b -> c, c -> a): no edge joins those nodes, and 1 edge(s) Mermaid drew do not end at two nodes (an edge to a subgraph, say), so they cannot be followed.',
  ]);
});

test('FT-0011: when drawings have no viewBox, the console says once that items beside their outer nodes may be cut off', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b\n  %% @item X at=a\n  %% @step one\n  %% @do X -> b';
  await site.open(scriptPage({
    diagrams: [],
    before: handMade(false, 'h1') + handMade(false, 'h2'),
    init: { startOnLoad: false },
    script: `for (const id of ['h1', 'h2']) mermaidStepper.attach(document.getElementById(id), ${JSON.stringify(source)}); window.done = true;`,
  }));
  await page.waitForFunction(() => window.done === true);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(2);
  expect(site.problems).toEqual(['warning: mermaid-stepper: a diagram has no viewBox, so the drawing cannot be widened, and items beside its outer nodes may be cut off.']);
});

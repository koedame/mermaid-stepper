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

import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR } from './support/examples';

const FIRST_MOVE: Record<string, [string, string, string]> = {
  'queue (flowchart)': ['A', 'src', 'q'],
  'approval (stateDiagram-v2)': ['r', 'draft', 'mgr'],
};

for (const [name, source] of PAIR) {
  // Items ride above their node and keep that height while they travel, from the middle of one node
  // to the middle of the next. The distance is measured to the edge extended to the two node centres,
  // after taking away how far above its node the item rests.
  test(`ST-0015: when the first step of ${name} is shown at progress 0.5, the item is within 30 of the edge between the two nodes it moves between, apart from its resting height`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source], harness: true }));
    await waitForDiagrams(page);
    const [item, from, to] = FIRST_MOVE[name] as [string, string, string];
    const d = await page.evaluate(([item, from, to]) => {
      const T = window.__T;
      const p = window.mermaidStepper.players[0]!;
      const boxes = T.nodes('#d1');
      const box = boxes[to]!;
      p.goto(1, 1);
      const rise = T.items('#d1')[item]!.y - (box.y0 + box.y1) / 2;
      p.goto(1, 0.5);
      const it = T.items('#d1')[item]!;
      const edge = T.edges('#d1').find((e) => e.from === from && e.to === to)!;
      return T.routeDistance([it.x, it.y], rise, boxes[from]!, box, edge.points);
    }, [item, from, to] as const);
    expect(d).toBeLessThanOrEqual(30);
  });
}

test('ST-0015: when a sequence diagram has a script, it is drawn as Mermaid draws it and one unsupported-diagram error is listed', async ({ page, site }) => {
  const sequence = 'sequenceDiagram\n  Client->>Server: request\n  Server-->>Client: reply\n  %% @step Ask\n  %% @do X Client -> Server';
  await site.open(scriptPage({ diagrams: [sequence], harness: true }));
  await waitForDiagrams(page);
  await expect.poll(() => page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind))).toEqual(['unsupported-diagram']);
  expect(await page.locator('#d1 > svg').count()).toBe(1);
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
});

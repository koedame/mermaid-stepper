import { test, expect, waitForDiagrams, waitForDone } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';
import { PAIR } from './support/examples';

const FIRST_MOVE: Record<string, [string, string, string]> = {
  'queue (flowchart)': ['A', 'src', 'q'],
  'approval (stateDiagram-v2)': ['r', 'draft', 'mgr'],
};

for (const [name, source] of PAIR) {
  // Items ride above their node and keep that height while they travel, from the middle of one node
  // to the middle of the next. The distance is measured to the edge extended to the two node centres,
  // after taking away how far above its node the item rests.
  test(`when the first step of ${name} is shown at progress 0.5, the item is within 30 of the edge between the two nodes it moves between, apart from its resting height`, async ({ page, site }) => {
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

test('when a sequence diagram has a script, it is drawn exactly as Mermaid draws it and one unsupported-diagram error is listed', async ({ page, site }) => {
  const sequence = 'sequenceDiagram\n  Client->>Server: request\n  Server-->>Client: reply\n  %% @step Ask\n  %% @do X Client -> Server';
  const drawn = async (addOn: AddOn) => {
    await site.open(scriptPage({ diagrams: [sequence], addOn, harness: true, init: { startOnLoad: false, deterministicIds: true }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
    return page.evaluate(() => document.querySelector('#d1 > svg')?.outerHTML ?? null);
  };
  const without = await drawn('none');
  expect(without).not.toBeNull();
  expect(await drawn('sync')).toBe(without);
  expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind))).toEqual(['unsupported-diagram']);
  expect(await page.locator('#d1 > svg').count()).toBe(1);
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
});

const HAND_DRAWN: [string, string][] = [
  ['flowchart', '---\nconfig:\n  look: handDrawn\n---\nflowchart LR\n  a[One] --> b[Two]\n  %% @step Go\n  %% @do A a -> b'],
  ['state diagram', '---\nconfig:\n  look: handDrawn\n---\nstateDiagram-v2\n  A --> B\n  %% @step Go\n  %% @do X A -> B'],
];

for (const [name, source] of HAND_DRAWN) {
  test(`when a ${name} with a script uses the hand-drawn look, it stays exactly as Mermaid draws it, and one unreadable-diagram mistake is listed that names the hand-drawn look`, async ({ page, site }) => {
    const drawn = async (addOn: AddOn) => {
      await site.open(scriptPage({ diagrams: [source], addOn, harness: true, init: { startOnLoad: false, deterministicIds: true, handDrawnSeed: 1 }, script: 'mermaid.run().then(() => { window.done = true; });' }));
      await waitForDone(page);
      return page.evaluate(() => document.querySelector('#d1 > svg')?.outerHTML ?? null);
    };
    const without = await drawn('none');
    expect(without).not.toBeNull();
    const withLib = await drawn('sync');
    expect(withLib).toBe(without);
    const shown = await page.evaluate(() => window.__T.shownErrors('d1'));
    expect(shown.map((e) => e.kind)).toEqual(['unreadable-diagram']);
    expect(shown[0]!.text).toContain('the hand-drawn look (look: handDrawn), which is not supported');
    expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
    site.expectProblems([expect.stringMatching(/^warning: mermaid-stepper: could not find the nodes in a diagram Mermaid drew, so it stays static[^]*hand-drawn look/)]);
  });
}

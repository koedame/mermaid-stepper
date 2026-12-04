import { test, expect, waitForDiagrams, waitForDone, waitForProcessed } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';
import { KIND_EXAMPLES, PAIR, kindExample } from './support/examples';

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

test('when an info diagram has a script, it is drawn exactly as Mermaid draws it and one unsupported-diagram error is listed', async ({ page, site }) => {
  const sequence = 'info\n  %% @step Ask\n  %% @do focus "Dogs"';
  const drawn = async (addOn: AddOn) => {
    await site.open(scriptPage({ diagrams: [sequence], addOn, harness: true, init: { startOnLoad: false, deterministicIds: true }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
    return page.evaluate(() => document.querySelector('#d1 > svg')?.outerHTML ?? null);
  };
  const without = await drawn('none');
  expect(without).not.toBeNull();
  expect(await drawn('sync')).toBe(without);
  const shown = await page.evaluate(() => window.__T.shownErrors('d1'));
  expect(shown.map((e) => e.kind)).toEqual(['unsupported-diagram']);
  // The mistake says which kinds can be animated.
  expect(shown[0]!.text).toMatch(/"info" diagrams cannot be animated; only flowchart/);
  expect(await page.locator('#d1 > svg').count()).toBe(1);
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
});

// ZenUML is not bundled with Mermaid, and railroad diagrams nest as a grammar, so neither is animated.
// A script on one is left to Mermaid: it draws the diagram if it can (railroad with Mermaid 12.4) and
// otherwise draws its own error picture, the same with or without the library.
const NOT_ANIMATED: [string, string][] = [
  ['ZenUML', 'zenuml\n  %% @step Ask\n  %% @do focus "Alice"\n  Alice->Bob: Hello'],
  ['railroad', 'railroad-beta\n  %% @step Ask\n  %% @do focus "Dogs"\n  rule = "a" , "b" ;'],
];

for (const [name, source] of NOT_ANIMATED) {
  test(`when a ${name} diagram has a script, it is drawn exactly as Mermaid draws it without the library and one unsupported-diagram error is listed that names the kinds that can be animated`, async ({ page, site }) => {
    const left = async (addOn: AddOn) => {
      await site.open(scriptPage({ diagrams: [source], addOn, harness: true, init: { startOnLoad: false, deterministicIds: true }, script: 'mermaid.run().then(() => { window.done = true; }, () => { window.done = true; });' }));
      await waitForDone(page);
      return page.evaluate(() => document.querySelector('#d1 > div > svg')?.outerHTML ?? null);
    };
    const without = await left('none');
    expect(without).not.toBeNull();
    expect(await left('sync')).toBe(without);
    const shown = await page.evaluate(() => window.__T.shownErrors('d1'));
    expect(shown.map((e) => e.kind)).toEqual(['unsupported-diagram']);
    expect(shown[0]!.text).toMatch(/diagrams cannot be animated; only flowchart/);
    expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
  });
}

// With `suppressErrors: true` Mermaid leaves a diagram it cannot draw as its source text and tells no
// one; the library still lists why it could not be drawn, the same mistake as without `suppressErrors`.
for (const [name, source] of NOT_ANIMATED) {
  test(`when a ${name} diagram has a script and mermaid.run({ querySelector: '.mermaid', suppressErrors: true }) draws it, the same one unsupported-diagram error is listed as without suppressErrors`, async ({ page, site }) => {
    const listed = async (run: string) => {
      await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false, deterministicIds: true }, script: `${run}.then(() => { window.done = true; }, () => { window.done = true; });` }));
      await waitForDone(page);
      return page.evaluate(() => window.__T.shownErrors('d1'));
    };
    const plain = await listed('mermaid.run()');
    expect(plain.map((e) => e.kind)).toEqual(['unsupported-diagram']);
    expect(await listed("mermaid.run({ querySelector: '.mermaid', suppressErrors: true })")).toEqual(plain);
  });
}

// `mermaid.run({ suppressErrors: true })` with neither `nodes` nor `querySelector` draws nothing in
// Mermaid itself: it throws "Nodes and querySelector are both undefined" and swallows it. So the diagram
// stays as its source text, and the library has no drawing to list mistakes under, with or without it.
test('when mermaid.run({ suppressErrors: true }) names no elements, a ZenUML diagram with a script is left as its source text, the same with or without the library, and no mistake is listed', async ({ page, site }) => {
  const source = NOT_ANIMATED[0]![1];
  const left = async (addOn: AddOn) => {
    await site.open(scriptPage({ diagrams: [source], addOn, harness: true, init: { startOnLoad: false, deterministicIds: true }, script: 'mermaid.run({ suppressErrors: true }).then(() => { window.done = true; }, () => { window.done = true; });' }));
    await waitForDone(page);
    return page.evaluate(() => document.getElementById('d1')!.outerHTML);
  };
  const without = await left('none');
  expect(await left('sync')).toBe(without);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
});

const HAND_DRAWN_LOOK = '---\nconfig:\n  look: handDrawn\n---\n';
const seriesOf = (alias: string) => Number(/^mermaid-(\d+)/.exec(alias)?.[1]);

/** Each entry: the name, the source, and the first Mermaid series that knows the kind (an older Mermaid cannot draw it, so it is not drawn, and one unsupported-diagram mistake says so). */
const HAND_DRAWN: [string, string, number?][] = [
  ['flowchart', '---\nconfig:\n  look: handDrawn\n---\nflowchart LR\n  a[One] --> b[Two]\n  %% @step Go\n  %% @do A a -> b'],
  ['state diagram', '---\nconfig:\n  look: handDrawn\n---\nstateDiagram-v2\n  A --> B\n  %% @step Go\n  %% @do X A -> B'],
  ['state diagram with a composite state', '---\nconfig:\n  look: handDrawn\n---\nstateDiagram-v2\n  [*] --> Outer\n  state Outer {\n    Inner --> Done\n  }\n  %% @step Go\n  %% @do focus Outer'],
  ['kanban board', '---\nconfig:\n  look: handDrawn\n---\nkanban\n  todo[To do]\n    t1[Review the API]\n  doing[Doing]\n    t2[Set up CI]\n  %% @step Go\n  %% @do focus todo'],
  ...KIND_EXAMPLES.map((k): [string, string, number] => [k.name, `${HAND_DRAWN_LOOK}${kindExample(k.file)}`, k.since]),
];

for (const [name, source, since = 11] of HAND_DRAWN) {
  test(`when a ${name} with a script uses the hand-drawn look, it stays exactly as Mermaid draws it, and one unreadable-diagram mistake is listed that names the hand-drawn look`, async ({ page, site, mermaid }) => {
    if (seriesOf(mermaid) < since) {
      // A Mermaid without the kind does not draw it, with the hand-drawn look or without.
      await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false, deterministicIds: true, handDrawnSeed: 1 }, script: 'mermaid.run().then(() => { window.done = true; }, () => { window.done = true; });' }));
      await waitForDone(page);
      await waitForProcessed(page);
      const shown = await page.evaluate(() => window.__T.shownErrors('d1'));
      expect(shown.map((e) => [e.kind, e.line])).toEqual([['unsupported-diagram', null]]);
      expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
      return;
    }
    if (name === 'block diagram' && seriesOf(mermaid) < 12) {
      // Mermaid 11 does not use the hand-drawn look for a block diagram: it is drawn as usual, so it is animated as usual.
      await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false, deterministicIds: true, handDrawnSeed: 1 }, script: 'mermaid.run().then(() => { window.done = true; });' }));
      await waitForDone(page);
      expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
      expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
      return;
    }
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

for (const kind of ['sequence', 'gantt', 'journey', 'timeline', 'gitgraph'] as const) {
  test(`when a ${kind} diagram is drawn with the hand-drawn look, which Mermaid does not use for it, it is animated as usual`, async ({ page, site }) => {
    const source = `---\nconfig:\n  look: handDrawn\n---\n${kindExample(kind)}`;
    await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false, deterministicIds: true, handDrawnSeed: 1 }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
    expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
    // Its parts are read: at the start or at the first step, one is hidden or lit.
    const lightsOrHides = async (step: number) => {
      await page.evaluate((s) => window.mermaidStepper.players[0]!.goto(s), step);
      return page.evaluate(() => Object.values(window.__T.partsSeen('#d1')).some((p) => p.outlined) || window.__T.textsShown('#d1', 'hidden').length > 0);
    };
    expect([await lightsOrHides(0), await lightsOrHides(1)]).toContain(true);
  });
}

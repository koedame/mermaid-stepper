import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { FAST, withLines } from './support/examples';

const [queueName, queue] = FAST[0] as [string, string];

test(`ST-0018: when a line moves an item to a missing node and another is unreadable (${queueName}), both are listed below with their line numbers, the same list comes from the API, and the other steps still play`, { tag: '@engines' }, async ({ page, site }) => {
  const source = withLines(queue, '  %% @do A -> zzz', '  %% @do A =>');
  const lines = source.split('\n').length;
  await site.open(scriptPage({ diagrams: [source, queue, FAST[1]?.[1] as string], harness: true }));
  await waitForDiagrams(page);
  const shown = await page.evaluate(() => window.__T.shownErrors('d1'));
  expect(shown.map((e) => [e.kind, e.line])).toEqual([['unknown-node', lines - 1], ['bad-do', lines]]);
  for (const e of shown) expect(e.text).toMatch(new RegExp(`^Line ${e.line}: .+`));
  const fromApi = await page.evaluate(() => window.mermaidStepper.players[0]!.errors.map((e) => [e.kind, e.line]));
  expect(fromApi).toEqual(shown.map((e) => [e.kind, e.line]));

  const total = await page.evaluate(() => window.mermaidStepper.players[0]!.state.total);
  for (let k = 1; k <= total; k++) {
    const seen = await page.evaluate((k) => { window.mermaidStepper.players[0]!.goto(k); return window.__T.itemNodes('#d1'); }, k);
    expect(seen, `step ${k}`).toEqual(await page.evaluate(([s, k]) => window.__T.expectedNodes(s, k), [queue, k] as const));
  }
  expect(await page.evaluate(() => [window.__T.shownErrors('d2'), window.__T.shownErrors('d3')])).toEqual([[], []]);
  expect(await page.locator('#d2 [data-ms-part="errors"]').isHidden()).toBe(true);
});

/** A diagram Mermaid draws, with a script that keeps it static: pie charts cannot be animated. */
const STATIC_PIE = 'pie\n  "a" : 1\n  "b" : 2\n  %% @step one';

/** Every list of mistakes on the page, as the kinds it lists. */
const allLists = (page: import('@playwright/test').Page) => page.evaluate(() => Array.from(document.querySelectorAll('[data-ms-part="errors"]')).filter((b) => !(b as HTMLElement).hidden).map((b) => Array.from(b.querySelectorAll('li')).map((li) => li.getAttribute('data-ms-kind'))));

test('ST-0018: when a diagram that lists mistakes is drawn again from a source without a script, as a live editor does, the old list is gone', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [STATIC_PIE], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await page.waitForFunction(() => window.done === true);
  expect(await allLists(page)).toEqual([['unsupported-diagram']]);
  await page.evaluate(async () => {
    const el = document.getElementById('d1') as HTMLElement;
    el.textContent = 'pie\n  "a" : 1\n  "b" : 3';
    el.removeAttribute('data-processed');
    await window.mermaid.run({ nodes: [el] });
  });
  expect(await allLists(page)).toEqual([]);
});

test('ST-0018: when the page removes a diagram that lists mistakes, its list goes with it', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [STATIC_PIE], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await page.waitForFunction(() => window.done === true);
  await page.evaluate(() => document.getElementById('d1')!.remove());
  expect(await allLists(page)).toEqual([]);
});

test('ST-0018: when two diagrams with different mistakes are drawn from strings into one element, each keeps its own list', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="out"></div>',
    init: { startOnLoad: false },
    script: `
      (async () => {
        const out = document.getElementById('out');
        out.insertAdjacentHTML('beforeend', (await mermaid.render('pie1', ${JSON.stringify(STATIC_PIE)})).svg);
        out.insertAdjacentHTML('beforeend', (await mermaid.render('pie2', ${JSON.stringify(['flowchart LR', '  a --> b', ...Array.from({ length: 501 }, (_, i) => `  %% @step s${i}`)].join('\n'))})).svg);
        window.done = true;
      })();`,
  }));
  await page.waitForFunction(() => window.done === true);
  await expect.poll(() => allLists(page)).toEqual([['unsupported-diagram'], ['over-limit']]);
});

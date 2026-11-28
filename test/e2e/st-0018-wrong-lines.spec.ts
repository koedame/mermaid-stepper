import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { FAST, withLines } from './support/examples';

const [queueName, queue] = FAST[0] as [string, string];

test(`ST-0018: when a line moves an item to a missing node and another is unreadable (${queueName}), both are listed below with their line numbers, the same list comes from the API, and the other steps still play`, async ({ page, site }) => {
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

import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { example, EXAMPLE_NAMES, withOptions } from './support/examples';

test('ST-0020: when the four examples are played to the end, their legends opened and their views switched, the library makes no request outside the page', async ({ page, site }) => {
  const sources = EXAMPLE_NAMES.map((n) => withOptions(example(n), 'stepMs 200', 'holdMs 0'));
  await site.open(scriptPage({ diagrams: sources }));
  await waitForDiagrams(page);
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.length)).toBe(4);
  await page.evaluate(() => window.mermaidStepper.players.forEach((p) => p.play()));
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.every((p) => !p.state.playing && p.state.step === p.state.total)), { timeout: 20_000 }).toBe(true);
  for (let i = 1; i <= 4; i++) {
    await page.locator(`#d${i} [data-ms-part="legend"] summary`).click();
    for (const v of ['mermaid', 'overview', 'anim']) await page.locator(`#d${i} [data-ms-view="${v}"]`).click();
  }
  expect(site.blocked).toEqual([]);
});

test('ST-0020: when the test site is asked, with an encoded "../", for a file outside the folder a route serves, it answers 404 for every route', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [] }));
  const up = '..%2f'.repeat(30);
  const statuses = await page.evaluate(async (paths) => Promise.all(paths.map(async (p) => [p, (await fetch(p)).status] as const)), [
    `/node_modules/mermaid/${up}etc%2fhosts`,
    '/node_modules/mermaid/..%2f..%2fpackage.json',
    `/dist/${up}etc%2fhosts`,
    '/dist/..%2fpackage.json',
    `/examples/${up}etc%2fhosts`,
    `/node_modules/${up}etc%2fhosts`,
  ]);
  for (const [p, status] of statuses) expect(status, p).toBe(404);
  // The same routes still serve their own files.
  const own = await page.evaluate(async () => Promise.all(['/node_modules/mermaid/package.json', '/dist/mermaid-stepper.min.js'].map(async (p) => (await fetch(p)).status)));
  expect(own).toEqual([200, 200]);
  // The browser reports the two refused requests under /dist/ on the console, and nothing else.
  expect(site.problems).toEqual(Array.from({ length: 2 }, () => expect.stringMatching(/^error: Failed to load resource: the server responded with a status of 404\b/)));
});

import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';

/*
 * How many parts one script line can name: 100 are read; a line that names 101 leaves the diagram
 * as Mermaid drew it.
 */

const LINE = (count: number) => ['flowchart LR', '  a[Start] --> b[End]', '  %% @step s', `  %% @do focus ${Array.from({ length: count }, (_, k) => `"n${k}"`).join(' ')}`].join('\n');

const open = async (page: import('@playwright/test').Page, site: { open(html: string): Promise<void> }, source: string) => {
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
};
const mistakes = (page: import('@playwright/test').Page) => page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line]));

test('when one line names 100 parts, the script is read and the controls are there', async ({ page, site }) => {
  await open(page, site, LINE(100));
  expect(await mistakes(page)).toEqual([['unknown-text', 4]]);
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
});

test('when one line names 101 parts, the diagram stays as Mermaid drew it with no controls and one over-limit mistake', async ({ page, site }) => {
  await open(page, site, LINE(101));
  expect(await mistakes(page)).toEqual([['over-limit', 4]]);
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
});

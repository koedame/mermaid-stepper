import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR } from './support/examples';

test('when the add-on is loaded after Mermaid has drawn two diagrams, the diagrams stay as drawn and one warning tells that 2 drawn diagrams cannot be animated even if they have a script', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: PAIR.map(([, s]) => s), addOn: 'none' }));
  await waitForDiagrams(page);
  const before = await page.evaluate(() => document.getElementById('wrap')?.innerHTML);
  await page.addScriptTag({ url: '/dist/mermaid-stepper.min.js' });
  await expect.poll(() => site.problems.length).toBeGreaterThan(0);
  site.expectProblems([expect.stringMatching(/^warning: mermaid-stepper: loaded too late: Mermaid had already drawn 2 diagram\(s\), and they cannot be animated even if they have a script\./)]);
  expect(await page.evaluate(() => document.getElementById('wrap')?.innerHTML)).toBe(before);
  expect(await page.locator('[data-ms-part]').count()).toBe(0);
});

test('when the add-on is loaded after Mermaid has drawn one diagram, one warning tells that 1 drawn diagram cannot be animated even if it has a script', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [PAIR[0]![1]], addOn: 'none' }));
  await waitForDiagrams(page);
  const before = await page.evaluate(() => document.getElementById('wrap')?.innerHTML);
  await page.addScriptTag({ url: '/dist/mermaid-stepper.min.js' });
  await expect.poll(() => site.problems.length).toBeGreaterThan(0);
  site.expectProblems([expect.stringMatching(/^warning: mermaid-stepper: loaded too late: Mermaid had already drawn 1 diagram\(s\), and they cannot be animated even if they have a script\./)]);
  expect(await page.evaluate(() => document.getElementById('wrap')?.innerHTML)).toBe(before);
  expect(await page.locator('[data-ms-part]').count()).toBe(0);
});

test('when the add-on is loaded after Mermaid on a page where Mermaid has drawn no diagram, no warning is given and the add-on is ready', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [], addOn: 'none' }));
  expect(await page.locator('[data-processed]').count()).toBe(0);
  await page.addScriptTag({ url: '/dist/mermaid-stepper.min.js' });
  await page.waitForFunction(() => typeof window.mermaidStepper !== 'undefined');
  expect(site.problems).toEqual([]);
});

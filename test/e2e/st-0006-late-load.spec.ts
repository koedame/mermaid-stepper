import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR } from './support/examples';

test('ST-0006: when the add-on is loaded after Mermaid has drawn two diagrams, the diagrams stay as drawn and one warning tells that 2 drawn diagrams cannot be animated even if they have a script', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: PAIR.map(([, s]) => s), addOn: 'none' }));
  await waitForDiagrams(page);
  const before = await page.evaluate(() => document.getElementById('wrap')?.innerHTML);
  await page.addScriptTag({ url: '/dist/mermaid-stepper.min.js' });
  await expect.poll(() => site.problems.length).toBeGreaterThan(0);
  expect(site.problems).toHaveLength(1);
  expect(site.problems[0]).toMatch(/^warning: mermaid-stepper: loaded too late: Mermaid had already drawn 2 diagram\(s\), and they cannot be animated even if they have a script\./);
  expect(await page.evaluate(() => document.getElementById('wrap')?.innerHTML)).toBe(before);
  expect(await page.locator('[data-ms-part]').count()).toBe(0);
});

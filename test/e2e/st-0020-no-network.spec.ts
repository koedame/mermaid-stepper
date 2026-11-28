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

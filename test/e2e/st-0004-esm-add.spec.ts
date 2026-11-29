import { test, expect, waitForDone } from './support/fixtures';
import { modulePage } from './support/pages';
import { PAIR } from './support/examples';

test('ST-0004: when a module page imports Mermaid and calls install once, the scripted diagrams get controls and no global mermaid or mermaidStepper is created', async ({ page, site }) => {
  await site.open(modulePage({
    diagrams: PAIR.map(([, s]) => s),
    module: `
      import mermaid from 'mermaid';
      import { install, players } from 'mermaid-stepper';
      install(mermaid);
      mermaid.initialize({ startOnLoad: false });
      await mermaid.run();
      window.playerCount = players.length;
      window.done = true;`,
  }));
  await waitForDone(page);
  expect(await page.evaluate(() => window.playerCount)).toBe(2);
  expect(await page.locator('[data-ms-part="next"]').count()).toBe(2);
  expect(await page.evaluate(() => [typeof window.mermaid, typeof window.mermaidStepper])).toEqual(['undefined', 'undefined']);
  expect(site.problems).toEqual([]);
});

import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';
import { APPROVAL, QUEUE } from './support/examples';

for (const addOn of ['sync', 'async', 'defer'] as AddOn[]) {
  test(`ST-0002: when the add-on script is placed after Mermaid (${addOn}), the scripted diagrams get controls and "Next" puts the first item on its node, with no console warning`, { tag: '@engines' }, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [QUEUE, APPROVAL], addOn, harness: true }));
    await waitForDiagrams(page);
    for (const id of ['d1', 'd2']) {
      await expect(page.locator(`#${id} [data-ms-part="next"]`)).toHaveCount(1);
    }
    await page.locator('#d1 [data-ms-part="next"]').click();
    await page.locator('#d2 [data-ms-part="next"]').click();
    await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.map((p) => p.state.t))).toEqual([1, 1]);
    // The queue's first step brings A to the queue; the approval's moves r to the manager.
    expect(await page.evaluate(() => window.__T.itemNodes('#d1'))).toEqual({ A: 'q' });
    expect(await page.evaluate(() => window.__T.itemNodes('#d2'))).toEqual({ r: 'mgr' });
    expect(site.problems).toEqual([]);
  });
}

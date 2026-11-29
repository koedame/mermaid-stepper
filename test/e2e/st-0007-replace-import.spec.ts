import { test, expect, waitForDone } from './support/fixtures';
import { modulePage } from './support/pages';
import { QUEUE, APPROVAL } from './support/examples';

const PLAIN = 'flowchart LR\n  a[Start] --> b{Check} --> c[End]';

function pageImporting(from: string): string {
  return modulePage({
    diagrams: [PLAIN, QUEUE, APPROVAL],
    module: `
      import mermaid from '${from}';
      import direct from '/direct.js';
      mermaid.initialize({ startOnLoad: false, deterministicIds: true });
      await mermaid.run();
      window.same = direct === mermaid;
      window.plain = document.querySelector('#d1 svg').outerHTML;
      window.done = true;`,
  });
}

test('ST-0007: when the import of mermaid is switched to mermaid-stepper/mermaid, Mermaid works as before, scripted diagrams get controls, and it is the same object as a direct import', async ({ page, site }) => {
  site.serve('/direct.js', "import mermaid from 'mermaid'; export default mermaid;");
  await site.open(pageImporting('mermaid'));
  await waitForDone(page);
  const plainBefore = await page.evaluate(() => window.plain);

  await site.open(pageImporting('mermaid-stepper/mermaid'));
  await waitForDone(page);
  expect(await page.evaluate(() => window.same)).toBe(true);
  expect(await page.evaluate(() => window.plain)).toBe(plainBefore);
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
  expect(await page.locator('#d2 [data-ms-part="next"]').count()).toBe(1);
  expect(await page.locator('#d3 [data-ms-part="next"]').count()).toBe(1);
  expect(site.problems).toEqual([]);
});

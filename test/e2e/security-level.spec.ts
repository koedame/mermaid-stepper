import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';

const HTML_LABELS = {
  flowchart: 'flowchart LR\n  a["<b>bold</b> <img src=x onerror=window.pwned=1> start"] --> b["<i>end</i>"]\n  %% @step Go\n  %% @do X a -> b',
  stateDiagram: 'stateDiagram-v2\n  a: <b>bold</b> <img src=x onerror=window.pwned=1> start\n  a --> b\n  %% @item X at=a\n  %% @step Go\n  %% @do X -> b',
};

/** The security levels at which Mermaid draws the diagram in the page and cleans the HTML of its labels itself. */
const CLEANING_LEVELS = ['strict', 'antiscript', 'loose'] as const;

for (const [name, source] of Object.entries(HTML_LABELS)) {
  for (const level of CLEANING_LEVELS) {
    test(`when the security level is ${level}, the labels Mermaid cleaned are the same with and without the add-on (${name})`, async ({ page, site }) => {
      const labels = async (addOn: AddOn) => {
        await site.open(scriptPage({
          diagrams: [source],
          addOn,
          init: { startOnLoad: false, securityLevel: level, deterministicIds: true },
          script: 'mermaid.run().then(() => { window.done = true; });',
        }));
        await waitForDone(page);
        return page.evaluate(() => Array.from(document.querySelectorAll('#d1 g.node')).map((n) => n.querySelector('.label, text')?.innerHTML ?? ''));
      };
      const without = await labels('none');
      const withLib = await labels('sync');
      expect(without.join('')).toContain('bold');
      expect(withLib).toEqual(without);
      expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
      expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    });
  }

  test(`when the security level is sandbox, the diagram stays in Mermaid's frame without controls and one sandboxed error is listed (${name})`, async ({ page, site }) => {
    await site.open(scriptPage({
      diagrams: [source],
      harness: true,
      init: { startOnLoad: false, securityLevel: 'sandbox' },
      script: 'mermaid.run().then(() => { window.done = true; });',
    }));
    await waitForDone(page);
    expect(await page.locator('#d1 > iframe').count()).toBe(1);
    expect(await page.locator('[data-ms-part="next"]').count()).toBe(0);
    expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind))).toEqual(['sandboxed']);
  });
}

test('when the security level is sandbox and a scripted diagram is drawn from a string and put into the page, it stays in Mermaid\'s frame and one sandboxed error is listed after it', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="box"></div>',
    harness: true,
    init: { startOnLoad: false, securityLevel: 'sandbox' },
    script: `
      (async () => {
        const { svg, bindFunctions } = await mermaid.render('boxed', ${JSON.stringify(HTML_LABELS.flowchart)});
        const box = document.getElementById('box');
        box.innerHTML = svg;
        bindFunctions?.(box);
        window.done = true;
      })();`,
  }));
  await waitForDone(page);
  expect(await page.locator('#box > iframe').count()).toBe(1);
  await expect.poll(() => page.evaluate(() => window.__T.shownErrors('box').map((e) => e.kind))).toEqual(['sandboxed']);
  expect(await page.locator('#box > iframe + [data-ms-part="errors"]').count()).toBe(1);
  expect(await page.locator('[data-ms-part="next"]').count()).toBe(0);
});

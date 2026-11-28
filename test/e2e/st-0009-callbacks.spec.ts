import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';
import { PAIR } from './support/examples';

test('ST-0009: when the page passes a callback with a selector, it is called the same number of times with the same arguments with and without the add-on', async ({ page, site }) => {
  const calls = async (addOn: AddOn) => {
    await site.open(scriptPage({
      diagrams: [...PAIR.map(([, s]) => s), 'flowchart LR\n  a --> b'],
      addOn,
      init: { startOnLoad: false, deterministicIds: true },
      script: 'window.calls = []; mermaid.run({ querySelector: ".mermaid", postRenderCallback: (...args) => window.calls.push(args) }).then(() => { window.done = true; });',
    }));
    await waitForDone(page);
    return page.evaluate(() => window.calls);
  };
  const without = await calls('none');
  const withLib = await calls('sync');
  expect(without).toHaveLength(3);
  expect(withLib).toEqual(without);
});

test('ST-0009: when the page passes only a callback and no element selector, with the add-on the diagrams are drawn and the callback is called for each', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: PAIR.map(([, s]) => s),
    init: { startOnLoad: false },
    script: 'window.calls = []; mermaid.run({ postRenderCallback: (id) => window.calls.push(id) }).then(() => { window.done = true; }, (e) => { window.failure = String(e); window.done = true; });',
  }));
  await waitForDone(page);
  expect(await page.evaluate(() => window.failure ?? null)).toBeNull();
  expect(await page.evaluate(() => (window.calls as string[]).length)).toBe(2);
  expect(await page.locator('[data-ms-part="next"]').count()).toBe(2);
});

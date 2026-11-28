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

for (const [what, options] of [['only a callback', '{ postRenderCallback: (id) => window.calls.push(id) }'], ['suppressErrors', '{ suppressErrors: true, postRenderCallback: (id) => window.calls.push(id) }']] as const) {
  test(`ST-0009: when the page calls run with ${what} and names no elements, the outcome is Mermaid's own, the same as without the add-on`, async ({ page, site }) => {
    const outcome = async (addOn: AddOn) => {
      await site.open(scriptPage({
        diagrams: PAIR.map(([, s]) => s),
        addOn,
        init: { startOnLoad: false },
        script: `window.calls = []; mermaid.run(${options}).then(() => { window.failure = 'none'; window.done = true; }, (e) => { window.failure = String(e && e.message); window.done = true; });`,
      }));
      await waitForDone(page);
      return page.evaluate(() => ({ failure: window.failure, calls: (window.calls as string[]).length, drawn: document.querySelectorAll('.mermaid svg').length }));
    };
    const without = await outcome('none');
    const withLib = await outcome('sync');
    expect(withLib).toEqual(without);
    expect(await page.locator('[data-ms-part]').count()).toBe(0);
  });
}

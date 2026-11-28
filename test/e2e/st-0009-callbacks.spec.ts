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

test('ST-0009: when Mermaid cannot draw one of the diagrams, run rejects with the same error as without the add-on, and the other diagram still gets its player', async ({ page, site }) => {
  const outcome = async (addOn: AddOn) => {
    await site.open(scriptPage({
      diagrams: ['flowchart LR\n  a --> --> b\n  %% @step one', PAIR[0]![1]],
      addOn,
      init: { startOnLoad: false },
      script: 'mermaid.run().then(() => { window.failure = "none"; window.done = true; }, (e) => { window.failure = String(e && e.message); window.done = true; });',
    }));
    await waitForDone(page);
    return page.evaluate(() => window.failure);
  };
  const without = await outcome('none');
  const withLib = await outcome('sync');
  expect(without).not.toBe('none');
  expect(withLib).toBe(without);
  expect(await page.locator('#d2 [data-ms-part="next"]').count()).toBe(1);
});

test('ST-0009: when the page passes a selector that is not valid CSS, Mermaid rejects as without the add-on and the add-on writes nothing to the console', async ({ page, site }) => {
  const outcome = async (addOn: AddOn) => {
    await site.open(scriptPage({
      diagrams: PAIR.map(([, s]) => s),
      addOn,
      init: { startOnLoad: false },
      script: 'mermaid.run({ querySelector: "!!not a selector" }).then(() => { window.failure = "none"; window.done = true; }, (e) => { window.failure = String(e && e.name); window.done = true; });',
    }));
    await waitForDone(page);
    return page.evaluate(() => window.failure);
  };
  const without = await outcome('none');
  const withLib = await outcome('sync');
  expect(without).not.toBe('none');
  expect(withLib).toBe(without);
  expect(site.problems.filter((p) => p.includes('mermaid-stepper'))).toEqual([]);
});

for (const [what, part] of [['the bar of busy', '.ms-track'], ['the result on its corner', '.ms-flag']] as const) {
  test(`ST-0009: when a node has a click callback and ${what} is drawn over it, a real click there still reaches Mermaid's callback`, async ({ page, site }) => {
    const source = 'flowchart LR\n  a[Check the request] --> b[Done]\n  click a pressed\n  %% @step one\n  %% @do busy a 2 checking\n  %% @do flag a ok\n  %% @do X a -> b\n  %% @step two\n  %% @do X -> a';
    await site.open(scriptPage({
      diagrams: [source],
      init: { startOnLoad: false, securityLevel: 'loose' },
      // Mermaid calls the callback by its global name.
      script: "window.clicks = []; window.eval('function pressed(id) { window.clicks.push(id); }'); mermaid.run().then(() => { window.done = true; });",
    }));
    await waitForDone(page);
    await page.evaluate(() => window.mermaidStepper.players[0]!.goto(1, 1));
    const box = await page.locator(`#d1 ${part}:not([display="none"])`).first().boundingBox();
    expect(box, `${part} is drawn`).not.toBeNull();
    const node = await page.locator('#d1 g.node').first().boundingBox();
    const x = box!.x + box!.width / 2;
    const y = box!.y + box!.height / 2;
    expect(x > node!.x && x < node!.x + node!.width && y > node!.y && y < node!.y + node!.height, `${part} is over the node`).toBe(true);
    await page.mouse.click(x, y);
    await expect.poll(() => page.evaluate(() => window.clicks)).toEqual(['a']);
  });
}

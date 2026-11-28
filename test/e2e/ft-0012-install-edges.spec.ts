import { test, expect } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR } from './support/examples';

test('FT-0012: when the add-on loads on a page without Mermaid, it warns once that Mermaid was not found, and installing later makes the diagrams animated', async ({ page, site }) => {
  await site.open(`<!doctype html><meta charset="utf-8"><body><div id="wrap">${''}</div>
<script src="/dist/mermaid-stepper.min.js"></script></body>`);
  expect(site.problems).toEqual([expect.stringMatching(/^warning: mermaid-stepper: Mermaid was not found/)]);
  await page.evaluate(async (source) => {
    const pre = document.createElement('pre');
    pre.className = 'mermaid';
    pre.textContent = source;
    document.getElementById('wrap')?.appendChild(pre);
    await new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = '/node_modules/mermaid/dist/mermaid.min.js';
      s.onload = resolve;
      document.head.appendChild(s);
    });
    window.mermaidStepper.install(window.mermaid);
    window.mermaid.initialize({ startOnLoad: false });
    await window.mermaid.run();
  }, PAIR[0]?.[1] as string);
  expect(await page.locator('[data-ms-part="next"]').count()).toBe(1);
  expect(site.problems).toHaveLength(1);
});

test('FT-0012: when install is called twice before drawing, each diagram gets one set of controls and the page callback is called once per diagram', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: PAIR.map(([, s]) => s),
    init: { startOnLoad: false },
    script: 'mermaidStepper.install(mermaid); mermaidStepper.install(mermaid); window.calls = []; mermaid.run({ querySelector: ".mermaid", postRenderCallback: (id) => window.calls.push(id) }).then(() => { window.done = true; });',
  }));
  await page.waitForFunction(() => window.done === true);
  expect(await page.evaluate(() => ['d1', 'd2'].map((id) => document.querySelectorAll(`#${id} [data-ms-part="next"]`).length))).toEqual([1, 1]);
  expect(await page.evaluate(() => (window.calls as string[]).length)).toBe(2);
});

test('FT-0012: when an empty object is passed to install, nothing throws, one warning is shown, and the same object is returned', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [], addOn: 'sync', init: { startOnLoad: false } }));
  const result = await page.evaluate(() => {
    const given = {};
    return window.mermaidStepper.install(given) === given;
  });
  expect(result).toBe(true);
  expect(site.problems).toEqual([expect.stringMatching(/^warning: mermaid-stepper: install\(\) needs the Mermaid object/)]);
});

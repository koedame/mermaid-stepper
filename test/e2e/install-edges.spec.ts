import { test, expect } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR } from './support/examples';

test('when the add-on loads on a page without Mermaid, it warns once that Mermaid was not found, and installing later makes the diagrams animated', async ({ page, site }) => {
  await site.open(`<!doctype html><meta charset="utf-8"><body><div id="wrap">${''}</div>
<script src="/dist/mermaid-stepper.min.js"></script></body>`);
  site.expectProblems([expect.stringMatching(/^warning: mermaid-stepper: Mermaid was not found/)]);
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
});

test('when install is called twice before drawing, each diagram gets one set of controls and the page callback is called once per diagram', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: PAIR.map(([, s]) => s),
    init: { startOnLoad: false },
    script: 'mermaidStepper.install(mermaid); mermaidStepper.install(mermaid); window.calls = []; mermaid.run({ querySelector: ".mermaid", postRenderCallback: (id) => window.calls.push(id) }).then(() => { window.done = true; });',
  }));
  await page.waitForFunction(() => window.done === true);
  expect(await page.evaluate(() => ['d1', 'd2'].map((id) => document.querySelectorAll(`#${id} [data-ms-part="next"]`).length))).toEqual([1, 1]);
  expect(await page.evaluate(() => (window.calls as string[]).length)).toBe(2);
});

test('when install is called again with other options, the values the later call names replace the earlier defaults and enforce values, a call without options changes none, and nothing is attached twice', async ({ page, site }) => {
  const speed = async (script: string) => {
    await site.open(scriptPage({
      diagrams: PAIR.map(([, s]) => s),
      init: { startOnLoad: false },
      script: `${script} window.calls = []; mermaid.run({ querySelector: ".mermaid", postRenderCallback: (id) => window.calls.push(id) }).then(() => { window.done = true; });`,
    }));
    await page.waitForFunction(() => window.done === true);
    expect(await page.evaluate(() => ['d1', 'd2'].map((id) => document.querySelectorAll(`#${id} [data-ms-part="next"]`).length)), script).toEqual([1, 1]);
    expect(await page.evaluate(() => (window.calls as string[]).length), script).toBe(2);
    return page.locator('#d1 [data-ms-part="speed"]').inputValue();
  };
  // The later defaults win, and a call with no options keeps them.
  expect(await speed('mermaidStepper.install(mermaid, { speed: 2 }); mermaidStepper.install(mermaid, { speed: 0.5 }); mermaidStepper.install(mermaid);')).toBe('0.5');
  // A value the later call names replaces the earlier one, in the defaults and in enforce; one it does not name stays.
  expect(await speed('mermaidStepper.install(mermaid, { enforce: { speed: 2 } }); mermaidStepper.install(mermaid, { speed: 0.5 });')).toBe('2');
  expect(await speed('mermaidStepper.install(mermaid, { enforce: { speed: 2 } }); mermaidStepper.install(mermaid, { enforce: { speed: 0.5 } });')).toBe('0.5');
  // An enforce given later wins over the defaults given before it.
  expect(await speed('mermaidStepper.install(mermaid, { speed: 0.5 }); mermaidStepper.install(mermaid, { enforce: { speed: 2 } });')).toBe('2');
});

test('when install is called again on the same Mermaid, it returns that object and leaves run, init and render as the first call set them', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [], addOn: 'sync', init: { startOnLoad: false } }));
  const same = await page.evaluate(() => {
    const m = window.mermaid as unknown as Record<'run' | 'init' | 'render', unknown> & object;
    const first = window.mermaidStepper.install(m);
    const entries = { run: m.run, init: m.init, render: m.render };
    const again = window.mermaidStepper.install(m, { speed: 2 });
    const third = window.mermaidStepper.install(m);
    return { objects: first === m && again === m && third === m, run: m.run === entries.run, init: m.init === entries.init, render: m.render === entries.render };
  });
  expect(same).toEqual({ objects: true, run: true, init: true, render: true });
});

test('when an empty object is passed to install, nothing throws, one warning is shown, and the same object is returned', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [], addOn: 'sync', init: { startOnLoad: false } }));
  const result = await page.evaluate(() => {
    const given = {};
    return window.mermaidStepper.install(given) === given;
  });
  expect(result).toBe(true);
  site.expectProblems([expect.stringMatching(/^warning: mermaid-stepper: install\(\) needs the Mermaid object/)]);
});

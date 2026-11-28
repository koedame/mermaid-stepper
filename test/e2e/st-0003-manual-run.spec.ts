import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR } from './support/examples';

test('ST-0003: when rendering is called by hand three times (first diagram, second diagram, then all), each diagram ends up with exactly one set of controls', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: PAIR.map(([, s]) => s), init: { startOnLoad: false } }));
  const count = () => page.evaluate(() => ['d1', 'd2'].map((id) => document.querySelectorAll(`#${id} [data-ms-part="next"]`).length));
  await page.evaluate(() => window.mermaid.run({ nodes: [document.getElementById('d1')] }));
  expect(await count()).toEqual([1, 0]);
  await page.evaluate(() => window.mermaid.run({ querySelector: '#d2' }));
  expect(await count()).toEqual([1, 1]);
  await page.evaluate(() => window.mermaid.run());
  expect(await count()).toEqual([1, 1]);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(2);
  expect(site.problems).toEqual([]);
});

test('ST-0003: when the old entry point mermaid.init draws the diagrams, they get controls the same way', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: PAIR.map(([, s]) => s),
    init: { startOnLoad: false },
    script: 'mermaid.init(undefined, "#d1").then(() => mermaid.init(undefined, document.querySelectorAll(".mermaid"))).then(() => { window.done = true; });',
  }));
  await waitForDone(page);
  expect(await page.evaluate(() => ['d1', 'd2'].map((id) => document.querySelectorAll(`#${id} [data-ms-part="next"]`).length))).toEqual([1, 1]);
});

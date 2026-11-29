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

test('ST-0003: when a live editor puts new text into a drawn element and runs Mermaid on it again, the diagram has one player, for the new script', async ({ page, site }) => {
  const first = 'flowchart LR\n  a --> b\n  %% @step one\n  %% @do X a -> b';
  const second = `${first}\n  %% @step two\n  %% @do X -> a`;
  await site.open(scriptPage({ diagrams: [first], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await page.waitForFunction(() => window.done === true);
  await page.evaluate(async (text) => {
    window.mermaidStepper.players[0]!.next();
    const el = document.getElementById('d1') as HTMLElement;
    el.textContent = text;
    el.removeAttribute('data-processed');
    await window.mermaid.run({ nodes: [el] });
  }, second);
  const r = await page.evaluate(() => ({
    players: window.mermaidStepper.players.length,
    total: window.mermaidStepper.get(document.getElementById('d1'))?.state.total,
    wrappers: document.querySelectorAll('#d1 .ms-player').length,
    svgs: document.querySelectorAll('#d1 svg[id]').length,
  }));
  expect(r).toEqual({ players: 1, total: 2, wrappers: 1, svgs: 1 });
  expect(site.problems).toEqual([]);
});

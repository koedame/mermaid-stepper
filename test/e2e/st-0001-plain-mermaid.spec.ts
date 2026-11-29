import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { example, EXAMPLE_NAMES, withoutScript } from './support/examples';

test('ST-0001: when each example is drawn by Mermaid without the library, with and without its script lines, both draw without error and have the same nodes and edges', async ({ page, site }) => {
  const sources = EXAMPLE_NAMES.flatMap((n) => [example(n), withoutScript(example(n))]);
  await site.open(scriptPage({
    diagrams: sources,
    addOn: 'none',
    harness: true,
    init: { startOnLoad: false },
    script: 'mermaid.run().then(() => { window.done = true; }, (e) => { window.failure = String(e); window.done = true; });',
  }));
  await waitForDone(page);
  expect(await page.evaluate(() => window.failure ?? null)).toBeNull();
  const read = await page.evaluate((count) => {
    const T = window.__T;
    return Array.from({ length: count }, (_, i) => {
      const svg = document.querySelector(`#d${i + 1} svg`);
      return {
        error: !svg || !!svg.querySelector('.error-icon') || /Syntax error/i.test(svg.textContent ?? ''),
        ...T.ids(`#d${i + 1}`),
      };
    });
  }, sources.length);
  EXAMPLE_NAMES.forEach((name, i) => {
    const withScript = read[i * 2] as (typeof read)[number];
    const without = read[i * 2 + 1] as (typeof read)[number];
    expect(withScript.error, `${name} with script`).toBe(false);
    expect(without.error, `${name} without script`).toBe(false);
    expect(withScript.nodes.length, name).toBeGreaterThan(0);
    expect(withScript.nodes, name).toEqual(without.nodes);
    expect(withScript.edges, name).toEqual(without.edges);
  });
  expect(site.problems).toEqual([]);
});

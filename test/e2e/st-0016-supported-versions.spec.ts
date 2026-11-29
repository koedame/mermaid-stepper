import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, waitForDiagrams, ROOT } from './support/fixtures';
import { example, EXAMPLE_NAMES, EXAMPLE_NODES } from './support/examples';
import { parse } from '../../src/script/parse.js';
import { buildTimeline } from '../../src/script/timeline.js';

/** Pairs of nodes an item passes between in a script (in either direction). */
function passages(source: string): string[] {
  const { script } = parse(source);
  if (!script) return [];
  const { worlds, script: s } = buildTimeline(script);
  const pairs = new Set<string>();
  const add = (a: string, b: string) => { if (a !== b) pairs.add([a, b].sort().join('|')); };
  s.steps.forEach((step, k) => {
    const before = worlds[k];
    for (const e of step.events) {
      if (e.type !== 'move' && e.type !== 'bounce') continue;
      const from = before?.items.get(e.item)?.node ?? e.from;
      if (!from) continue;
      if (e.type === 'move') {
        add(from, e.to);
        for (const z of e.not) add(from, z);
      } else {
        add(from, e.via);
      }
    }
  });
  return [...pairs].sort();
}

test('ST-0016: when the example page is opened, it shows the four example sources unchanged, each with controls and no errors', async ({ page, site }) => {
  await page.goto('http://ms.test/examples/index.html');
  await waitForDiagrams(page);
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.length)).toBe(4);
  const html = readFileSync(path.join(ROOT, 'examples/index.html'), 'utf8');
  for (const name of EXAMPLE_NAMES) {
    const block = new RegExp(`<pre class="mermaid" id="${name}">([\\s\\S]*?)</pre>`).exec(html)?.[1] ?? '';
    const text = block.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
    expect(text, name).toBe(example(name));
  }
  const errors = await page.evaluate(() => window.mermaidStepper.players.map((p) => p.errors));
  expect(errors).toEqual([[], [], [], []]);
  expect(await page.locator('[data-ms-part="errors"]:not([hidden])').count()).toBe(0);
  expect(site.problems).toEqual([]);
});

for (const name of EXAMPLE_NAMES) {
  test(`ST-0016: when the ${name} example is drawn with the default layout, every node of the source is read and every pair of nodes an item passes between has an edge`, async ({ page, site }) => {
    await page.goto('http://ms.test/examples/index.html');
    await waitForDiagrams(page);
    await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.length)).toBe(4);
    await page.addScriptTag({ url: '/test-dist/harness.js' });
    const read = await page.evaluate((id) => window.__T.ids(`#${id}`, true), name);
    const { script } = parse(example(name));
    const referenced = new Set<string>();
    for (const step of script?.steps ?? []) for (const e of step.events) {
      if (e.type === 'move') [e.from, e.to, ...e.not].forEach((n) => n && referenced.add(n));
      if (e.type === 'bounce') [e.from, e.via, e.to].forEach((n) => n && referenced.add(n));
      if (e.type === 'busy' || e.type === 'flag' || e.type === 'note' || e.type === 'at') referenced.add(e.node);
    }
    expect(read.nodes).toEqual([...EXAMPLE_NODES[name]].sort());
    for (const n of referenced) expect(read.nodes, `node ${n}`).toContain(n);
    for (const pair of passages(example(name))) expect(read.edges, `edge ${pair}`).toContain(pair);
    expect(site.problems).toEqual([]);
  });
}

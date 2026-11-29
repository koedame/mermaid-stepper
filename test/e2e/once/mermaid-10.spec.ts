import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, ROOT, waitForDiagrams, waitForDone } from '../support/fixtures';
import { scriptPage, type AddOn } from '../support/pages';
import { PAIR, PLACES } from '../support/examples';

test.use({ mermaid: 'mermaid-10' });

// Mermaid 10.9 is outside the supported versions, but draws nodes and edges in a shape the library
// can read (its node ids lack the SVG id in front, which the reader accepts). Its layout is not
// checked: that is what being supported means.
test('when the add-on is used with Mermaid 10.9 (outside the supported versions), both diagrams are drawn and get players, Next goes through every step with the first item on its node, and nothing is written to the console', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: PAIR.map(([, s]) => s), harness: true }));
  await waitForDiagrams(page);
  for (const [k, [name]] of PAIR.entries()) {
    const id = `d${k + 1}`;
    const r = await page.evaluate((host) => {
      const p = window.mermaidStepper.get(document.getElementById(host));
      if (!p) return null;
      p.goto(1);
      const first = window.__T.itemNodes(`#${host}`);
      const steps: number[] = [];
      p.goto(0);
      for (let n = 0; n < p.state.total; n++) {
        p.next();
        p.goto(p.state.step);
        steps.push(p.state.step);
      }
      return { first, steps, total: p.state.total };
    }, id);
    expect(r, name).not.toBeNull();
    expect(r!.steps, name).toEqual(Array.from({ length: r!.total }, (_, n) => n + 1));
    expect(r!.first, name).toEqual(PLACES[name]![1]);
  }
  expect(site.problems).toEqual([]);
});

// A diagram the library cannot read is left as Mermaid drew it and listed as unreadable; the
// console says once which Mermaid versions are supported, whichever diagram it was.
const NO_NODES = ['flowchart LR\n  %% @step Nothing', 'stateDiagram-v2\n  %% @step Nothing'];

test('when the add-on is used with Mermaid 10.9 and a diagram with a script has no node it can read, the diagram stays exactly as Mermaid draws it, unreadable-diagram is listed for each, and the console says once which versions are supported', async ({ page, site }) => {
  const drawn = async (addOn: AddOn) => {
    await site.open(scriptPage({ diagrams: NO_NODES, addOn, harness: true, init: { startOnLoad: false, deterministicIds: true }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
    return page.evaluate(() => Array.from(document.querySelectorAll('.mermaid > svg')).map((svg) => svg.outerHTML));
  };
  const without = await drawn('none');
  expect(without).toHaveLength(2);
  const withLib = await drawn('sync');
  expect(withLib).toEqual(without);
  expect(await page.evaluate(() => ['d1', 'd2'].map((id) => window.__T.shownErrors(id).map((e) => e.kind)))).toEqual([['unreadable-diagram'], ['unreadable-diagram']]);
  expect(await page.locator('[data-ms-part="next"]').count()).toBe(0);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
  const range = (JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { peerDependencies: { mermaid: string } }).peerDependencies.mermaid;
  site.expectProblems([expect.stringContaining(`the Mermaid version is not supported (supported: ${range})`)]);
});

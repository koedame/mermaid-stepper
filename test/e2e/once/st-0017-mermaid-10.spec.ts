import { test, expect, waitForDiagrams } from '../support/fixtures';
import { scriptPage } from '../support/pages';
import { PAIR } from '../support/examples';

test.use({ mermaid: 'mermaid-10' });

// Mermaid 10.9 is outside the supported versions, but draws nodes and edges in a shape the library
// can read (its node ids lack the SVG id in front, which the reader accepts). Its layout is not
// checked: that is what being supported means.
test('ST-0017: when the add-on is used with Mermaid 10.9 (outside the supported versions), both diagrams are drawn and get players, Next goes through every step with the first item on its node, and nothing is written to the console', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: PAIR.map(([, s]) => s), harness: true }));
  await waitForDiagrams(page);
  for (const [k, [name, source]] of PAIR.entries()) {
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
    expect(r!.first, name).toEqual(await page.evaluate((src) => window.__T.expectedNodes(src, 1), source));
  }
  expect(site.problems).toEqual([]);
});

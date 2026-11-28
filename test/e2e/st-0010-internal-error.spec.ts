import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR } from './support/examples';

for (const [name, scripted] of PAIR) {
  test(`ST-0010: when reading the diagram throws inside the library (${name}), both diagrams stay as Mermaid drew them, the scripted one lists one internal error, and later scripts still run`, async ({ page, site }) => {
    const plain = 'flowchart LR\n  a --> b';
    await site.open(scriptPage({
      diagrams: [scripted, plain],
      addOn: 'faulty',
      harness: true,
      init: { startOnLoad: false, deterministicIds: true },
      script: 'mermaid.run().then(() => { window.after = true; window.done = true; });',
    }));
    await waitForDone(page);
    expect(await page.evaluate(() => window.after)).toBe(true);
    expect(await page.evaluate(() => ['d1', 'd2'].map((id) => !!document.querySelector(`#${id} > svg`)))).toEqual([true, true]);
    expect(await page.locator('[data-ms-part="next"]').count()).toBe(0);
    expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind))).toEqual(['internal']);
    expect(site.problems.some((p) => p.startsWith('error: mermaid-stepper:'))).toBe(true);
  });
}

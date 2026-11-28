import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR } from './support/examples';

for (const callBind of [true, false]) {
  test(`ST-0005: when the page renders from a string and inserts the SVG itself ${callBind ? 'calling' : 'without calling'} bindFunctions, the inserted diagram gets one set of controls, also after inserting it again`, async ({ page, site }) => {
    await site.open(scriptPage({
      diagrams: [],
      before: '<div id="box1"></div><div id="box2"></div>',
      init: { startOnLoad: false },
      script: `
        window.sources = ${JSON.stringify(PAIR.map(([, s]) => s))};
        window.draw = async (callBind) => {
          for (const [i, src] of window.sources.entries()) {
            const { svg, bindFunctions } = await mermaid.render('r' + i, src);
            const box = document.getElementById('box' + (i + 1));
            box.innerHTML = svg;
            if (callBind && bindFunctions) bindFunctions(box);
          }
        };
        window.draw(${callBind}).then(() => { window.done = true; });`,
    }));
    await waitForDone(page);
    const controls = () => page.evaluate(() => ['box1', 'box2'].map((id) => document.querySelectorAll(`#${id} [data-ms-part="next"]`).length));
    await expect.poll(controls).toEqual([1, 1]);
    await page.evaluate((b) => (window.draw as (b: boolean) => Promise<void>)(b), callBind);
    await expect.poll(controls).toEqual([1, 1]);
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(2);
    expect(site.problems).toEqual([]);
  });
}

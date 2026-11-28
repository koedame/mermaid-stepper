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

test('ST-0005: when two scripted diagrams rendered from strings are put into the same element, each gets one set of controls and the page keeps responding', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="out"></div>',
    init: { startOnLoad: false },
    script: `
      (async () => {
        const out = document.getElementById('out');
        const sources = ${JSON.stringify(PAIR.map(([, s]) => s))};
        for (const [i, src] of sources.entries()) out.insertAdjacentHTML('beforeend', (await mermaid.render('two' + i, src)).svg);
        window.done = true;
      })();`,
  }));
  await waitForDone(page);
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => ({
    controls: document.querySelectorAll('#out [data-ms-part="next"]').length,
    players: window.mermaidStepper.players.length,
    svgs: document.querySelectorAll('#out [data-ms-part="stage"] > svg').length,
  }));
  expect(r).toEqual({ controls: 2, players: 2, svgs: 2 });
});

test('ST-0005: when a page puts a newly rendered SVG into the same element several times, only the diagram on the page keeps a player', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="box"></div>',
    init: { startOnLoad: false },
    script: `
      window.source = ${JSON.stringify(PAIR[0]?.[1])};
      window.draw = async () => { document.getElementById('box').innerHTML = (await mermaid.render('again', window.source)).svg; };
      window.done = true;`,
  }));
  await waitForDone(page);
  for (let i = 0; i < 4; i++) await page.evaluate(() => (window.draw as () => Promise<void>)());
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#box [data-ms-part="next"]').length)).toBe(1);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
});

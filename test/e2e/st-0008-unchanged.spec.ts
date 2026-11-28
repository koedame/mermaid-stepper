import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';
import { PAIR } from './support/examples';

const PLAIN_FLOW = 'flowchart TD\n  a[Start] --> b{Check}\n  b -->|yes| c[Done]\n  b -->|no| a';
const SEQUENCE = 'sequenceDiagram\n  Alice->>Bob: Hello\n  Bob-->>Alice: Hi';

for (const [name, scripted] of PAIR) {
  test(`ST-0008: when the add-on is added to a page with its own theme and layout, diagrams without a script, the config, and the node positions of a scripted diagram (${name}) are unchanged`, async ({ page, site }) => {
    const capture = async (addOn: AddOn) => {
      await site.open(scriptPage({
        diagrams: [PLAIN_FLOW, SEQUENCE, scripted],
        addOn,
        harness: true,
        init: { startOnLoad: false, deterministicIds: true, theme: 'forest', layout: 'dagre', flowchart: { nodeSpacing: 60 } },
        script: 'window.configBefore = JSON.stringify(mermaid.mermaidAPI.getConfig()); mermaid.run().then(() => { window.done = true; });',
      }));
      await waitForDone(page);
      return page.evaluate(() => ({
        plain: [document.querySelector('#d1 svg')?.outerHTML, document.querySelector('#d2 svg')?.outerHTML],
        configBefore: window.configBefore,
        configAfter: JSON.stringify(window.mermaid.mermaidAPI.getConfig()),
        nodes: window.__T.nodes('#d3'),
      }));
    };
    const without = await capture('none');
    const withLib = await capture('sync');
    expect(withLib.plain).toEqual(without.plain);
    expect(withLib.configBefore).toBe(without.configBefore);
    expect(withLib.configAfter).toBe(without.configAfter);
    expect(Object.keys(withLib.nodes).sort()).toEqual(Object.keys(without.nodes).sort());
    for (const [id, box] of Object.entries(without.nodes)) {
      const other = withLib.nodes[id] as typeof box;
      for (const k of ['x0', 'y0', 'x1', 'y1'] as const) expect(Math.abs(other[k] - box[k]), `${id}.${k}`).toBeLessThan(0.01);
    }
    expect(await page.locator('#d3 [data-ms-part="next"]').count()).toBe(1);
  });
}

test('ST-0008: when a render id that drew a scripted diagram is used again for a diagram without a script, the new diagram gets no controls', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="box"></div>',
    init: { startOnLoad: false },
    script: `
      (async () => {
        const box = document.getElementById('box');
        box.innerHTML = (await mermaid.render('preview', ${JSON.stringify(PAIR[0]?.[1])})).svg;
        await new Promise((r) => setTimeout(r, 50));
        box.innerHTML = (await mermaid.render('preview', 'flowchart LR\\n  p --> q')).svg;
        window.done = true;
      })();`,
  }));
  await waitForDone(page);
  await page.waitForTimeout(300);
  expect(await page.locator('#box [data-ms-part]').count()).toBe(0);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
});
